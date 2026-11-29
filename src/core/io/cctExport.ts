/**
 * LogicWorks 4 .cct exporter.
 *
 * Output layout (reverse engineered from files saved by LogicWorks 4, see
 * docs/cct-format.md):
 *   header + property dictionary                   (verbatim template)
 *   (8 ...) one embedded symbol per distinct part  (library symbols, byte-exact)
 *   (E sheet prefix ... (5 text)* (< instance)* (B net)* )
 *
 * Library symbols come from the bundled LogicWorks .clf libraries; parts whose
 * symbol is not in those libraries are reported and left out instead of
 * producing a file LogicWorks would reject.
 */
import { buildNetlist, type Net } from '../connectivity';
import { pointOnSegment } from '../geometry';
import { pinWorld, type PartDef, type PartInstance, type Point, type Project, type Sheet } from '../model';
import { getAllDefs } from '../parts/library';
import { CCT_HEADER, CCT_SHEET_PREFIX } from './cctTemplate';
import { parseSexp, toHex, type SexpNode } from './cctSexp';
import type { LwSymbol, LwSymbolDb } from './lwSymbols';

export interface CctExportStats {
  parts: number;
  nets: number;
  segments: number;
  skippedParts: number;
  adaptedParts: number;
}

export interface CctExportResult {
  bytes: Uint8Array;
  text: string;
  warnings: string[];
  stats: CctExportStats;
}

interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface PlacedPart {
  part: PartInstance;
  def: PartDef;
  sym: LwSymbol;
  id: number;
  cls: string;
  idx: number;
  /** LogicWorks instance origin */
  ox: number;
  oy: number;
  /** our pin index -> LW pin index (0-based) */
  pinMap: Map<string, number>;
  exact: boolean;
}

const LW_GRID = 70;
const NET_PAD = 0x5b;
const NET_PAD_TOP = 0xb3;
const MAC_EPOCH_OFFSET = 2082844800;
/** symbol classes that LogicWorks flags `(G2)` on instances (interactive / interface devices) */
const DEVICE_CLASSES = new Set(['8', '9', 'A', 'B', 'C', '1F', '2B', '45', '46', '4B', '4D', '3D', '3E']);

const hx = (n: number) => n.toString(16).toUpperCase();
const lenStr = (tag: string, v: string) => `(${tag}${hx(v.length)} "${v})`;
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‑_]+/g, '-')
    .replace(/\s*([()/])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

function symbolIndex(db: LwSymbolDb): Map<string, LwSymbol> {
  const map = new Map<string, LwSymbol>();
  for (const s of db.symbols) {
    const k = norm(s.name);
    if (!map.has(k)) map.set(k, s);
  }
  return map;
}

function lookupSymbol(def: PartDef, index: Map<string, LwSymbol>): LwSymbol | undefined {
  const names = [def.name, def.libName, def.id].filter((n): n is string => !!n);
  for (const n of names) {
    const s = index.get(norm(n));
    if (s) return s;
  }
  return undefined;
}

function mapPins(def: PartDef, sym: LwSymbol): Map<string, number> | null {
  const map = new Map<string, number>();
  const used = new Set<number>();
  for (const p of def.pins) {
    let idx = sym.pins.findIndex((q, i) => !used.has(i) && q.name === p.name);
    if (idx < 0) idx = sym.pins.findIndex((q, i) => !used.has(i) && p.aliases?.includes(q.name));
    if (idx < 0) idx = sym.pins.findIndex((q, i) => !used.has(i) && norm(q.name) === norm(p.name));
    if (idx >= 0) {
      map.set(p.name, idx);
      used.add(idx);
    }
  }
  if (map.size === def.pins.length) return map;
  // fall back to pin order when the pin counts agree
  if (def.pins.length === sym.pins.length) {
    const byOrder = new Map<string, number>();
    def.pins.forEach((p, i) => byOrder.set(p.name, i));
    return byOrder;
  }
  return map.size ? map : null;
}

function normSeg(a: Point, b: Point): Seg {
  if (a.x < b.x || (a.x === b.x && a.y <= b.y)) return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  return { x1: b.x, y1: b.y, x2: a.x, y2: a.y };
}

const segKey = (s: Seg) => `${s.x1},${s.y1},${s.x2},${s.y2}`;
const ptKey = (x: number, y: number) => `${x},${y}`;

/** Split segments at every given point that lies strictly inside them. */
function splitSegments(segs: Seg[], pts: Point[]): Seg[] {
  const out = new Map<string, Seg>();
  for (const s of segs) {
    const a = { x: s.x1, y: s.y1 };
    const b = { x: s.x2, y: s.y2 };
    const inner = pts
      .filter((p) => !(p.x === a.x && p.y === a.y) && !(p.x === b.x && p.y === b.y) && pointOnSegment(p, a, b, 0.5))
      .sort((p, q) => (p.x - q.x) || (p.y - q.y));
    const chain = [a, ...inner, b];
    for (let i = 0; i + 1 < chain.length; i++) {
      if (chain[i].x === chain[i + 1].x && chain[i].y === chain[i + 1].y) continue;
      const piece = normSeg(chain[i], chain[i + 1]);
      out.set(segKey(piece), piece);
    }
  }
  return [...out.values()];
}

/**
 * Net bounding box as LogicWorks stores it: every segment is inflated by 0x5B,
 * horizontal ones get extra headroom above and vertical ones to the left (room for the pin-name text).
 */
function netBounds(segs: Seg[]): { x1: number; y1: number; x2: number; y2: number } {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const s of segs) {
    const horizontal = s.y1 === s.y2;
    x1 = Math.min(x1, s.x1 - (s.x1 === s.x2 ? NET_PAD_TOP : NET_PAD));
    x2 = Math.max(x2, s.x2 + NET_PAD);
    y1 = Math.min(y1, Math.min(s.y1, s.y2) - (horizontal ? NET_PAD_TOP : NET_PAD));
    y2 = Math.max(y2, Math.max(s.y1, s.y2) + NET_PAD);
  }
  return { x1, y1, x2, y2 };
}

function macTime(offset = 0): string {
  return String(Math.floor(Date.now() / 1000) + MAC_EPOCH_OFFSET + offset);
}

function stringProp(idHex: string, flags: string, value: string): string {
  return `(\x83(\x84${idHex})(G${flags})${lenStr('g', value)})`;
}

/** Replace the value of a dictionary-id property inside the sheet prefix. */
function setSheetProp(prefix: string, idHex: string, value: string): string {
  const re = new RegExp(`\\(\\x83\\(\\x84${idHex}\\)\\(G([0-9A-F]+)\\)\\(g[0-9A-F]+ "[^)]*\\)\\)`);
  return prefix.replace(re, (_m, flags: string) => stringProp(idHex, flags, value));
}

function buildSheetPrefix(project: Project, bounds: { x1: number; y1: number; x2: number; y2: number }): string {
  let p = CCT_SHEET_PREFIX;
  const node = parseSexp(`${p})`, 0); // the prefix stops before the sheet's last child, so close it for parsing
  // drop the saved timing-diagram signal list (it names nets of the template circuit)
  for (const k of node.kids) {
    if (k.tag === '\x83' && k.atoms === '' && p.slice(k.start, k.end).includes('(\x8464)')) {
      p = p.slice(0, k.start) + p.slice(k.end);
      break;
    }
  }
  const name = /\.cct$/i.test(project.name) ? project.name : `${project.name}.cct`;
  p = setSheetProp(p, '1B', name);
  p = setSheetProp(p, '51', macTime());
  p = setSheetProp(p, '5B', macTime());
  // content bounds of the sheet symbol/view record
  p = p.replace(/\(Z-?[0-9A-F]+ -?[0-9A-F]+ -?[0-9A-F]+ -?[0-9A-F]+\)/, `(Z${toHex(bounds.x1)} ${toHex(bounds.y1)} ${toHex(bounds.x2)} ${toHex(bounds.y2)})`);
  return p;
}

export function exportCct(project: Project, sheet: Sheet, db: LwSymbolDb): CctExportResult {
  const warnings: string[] = [];
  const allDefs = getAllDefs(project);
  const defs = new Map(allDefs.map((d) => [d.id, d]));
  const index = symbolIndex(db);
  const stats: CctExportStats = { parts: 0, nets: 0, segments: 0, skippedParts: 0, adaptedParts: 0 };

  /* ---- place parts on LogicWorks symbols ------------------------------ */
  const placed: PlacedPart[] = [];
  const byPartId = new Map<string, PlacedPart>();
  const symIdx = new Map<string, number>(); // `${cls}` -> next idx
  const symbolKey = new Map<LwSymbol, { cls: string; idx: number }>();
  const usedSymbols: LwSymbol[] = [];
  let nextId = 1;

  for (const part of sheet.parts) {
    const def = defs.get(part.defId);
    if (!def) {
      stats.skippedParts++;
      warnings.push(`${part.ref}: определение компонента не найдено — пропущен.`);
      continue;
    }
    const sym = lookupSymbol(def, index);
    if (!sym) {
      stats.skippedParts++;
      warnings.push(`${part.ref} («${def.name}»): символа нет в библиотеках LogicWorks — компонент не экспортирован.`);
      continue;
    }
    const pinMap = mapPins(def, sym);
    if (!pinMap) {
      stats.skippedParts++;
      warnings.push(`${part.ref} («${def.name}»): не удалось сопоставить выводы с символом «${sym.name}».`);
      continue;
    }
    let key = symbolKey.get(sym);
    if (!key) {
      const idx = (symIdx.get(sym.cls) ?? 0) + 1;
      symIdx.set(sym.cls, idx);
      key = { cls: sym.cls, idx };
      symbolKey.set(sym, key);
      usedSymbols.push(sym);
    }
    // origin: exact when the pin geometry is identical, otherwise aligned on the pin centroid
    const offs: Point[] = [];
    for (const p of def.pins) {
      const li = pinMap.get(p.name);
      if (li == null) continue;
      const w = pinWorld(part, p);
      offs.push({ x: w.x - sym.pins[li].x, y: w.y - sym.pins[li].y });
    }
    const exact = offs.length > 0 && offs.every((o) => Math.abs(o.x - offs[0].x) < 0.5 && Math.abs(o.y - offs[0].y) < 0.5);
    let ox: number;
    let oy: number;
    if (exact) {
      ox = Math.round(offs[0].x);
      oy = Math.round(offs[0].y);
    } else {
      const mx = offs.reduce((a, o) => a + o.x, 0) / (offs.length || 1);
      const my = offs.reduce((a, o) => a + o.y, 0) / (offs.length || 1);
      ox = Math.round(mx / LW_GRID) * LW_GRID;
      oy = Math.round(my / LW_GRID) * LW_GRID;
      stats.adaptedParts++;
    }
    const pp: PlacedPart = { part, def, sym, id: nextId++, cls: key.cls, idx: key.idx, ox, oy, pinMap, exact };
    placed.push(pp);
    byPartId.set(part.id, pp);
    stats.parts++;
  }
  if (stats.adaptedParts) {
    warnings.push(`${stats.adaptedParts} компонент(ов) нарисованы иначе, чем в LogicWorks: выводы подведены короткими проводами.`);
  }
  const rotated = placed.filter((p) => p.part.rotation !== 0 || p.part.mirror);
  if (rotated.length) {
    warnings.push(`${rotated.length} компонент(ов) повёрнуты/отражены — LogicWorks получит их без поворота, выводы соединены проводами.`);
  }

  /* ---- nets ----------------------------------------------------------- */
  const netlist = buildNetlist(sheet, defs);
  const wireById = new Map(sheet.wires.map((w) => [w.id, w]));
  const netBlocks: string[] = [];
  let netId = 1;
  let netZ = 1;
  const allBounds: { x1: number; y1: number; x2: number; y2: number }[] = [];

  const lwPinWorld = (pp: PlacedPart, pinName: string): { p: Point; li: number } | null => {
    const li = pp.pinMap.get(pinName);
    if (li == null) return null;
    return { p: { x: pp.ox + pp.sym.pins[li].x, y: pp.oy + pp.sym.pins[li].y }, li };
  };

  const labelPos = new Map<string, Point>();
  for (const l of sheet.labels) if (l.kind === 'net' && l.text.trim()) labelPos.set(l.text.trim(), { x: Math.round(l.x), y: Math.round(l.y) });

  const order = [...netlist.nets];
  for (const net of order) {
    const block = buildNet(net, netId, netZ);
    if (!block) continue;
    netBlocks.push(block.text);
    allBounds.push(block.bounds);
    stats.nets++;
    stats.segments += block.segCount;
    netId++;
    netZ++;
  }

  function buildNet(net: Net, id: number, z: number): { text: string; bounds: { x1: number; y1: number; x2: number; y2: number }; segCount: number } | null {
    // pins that exist on exported parts
    const pins: { pp: PlacedPart; li: number; world: Point; ours: Point }[] = [];
    for (const np of net.pins) {
      const pp = byPartId.get(np.partId);
      if (!pp) continue;
      const lw = lwPinWorld(pp, np.pinName);
      if (!lw) continue;
      pins.push({ pp, li: lw.li, world: lw.p, ours: { x: Math.round(np.point.x), y: Math.round(np.point.y) } });
    }
    let segs: Seg[] = [];
    for (const wid of net.wires) {
      const w = wireById.get(wid);
      if (!w) continue;
      for (let i = 0; i + 1 < w.points.length; i++) {
        const a = { x: Math.round(w.points[i].x), y: Math.round(w.points[i].y) };
        const b = { x: Math.round(w.points[i + 1].x), y: Math.round(w.points[i + 1].y) };
        if (a.x === b.x && a.y === b.y) continue;
        segs.push(normSeg(a, b));
      }
    }
    // pins that LogicWorks draws elsewhere: reach them with an L-shaped jog
    for (const pin of pins) {
      if (pin.world.x === pin.ours.x && pin.world.y === pin.ours.y) continue;
      const corner = { x: pin.world.x, y: pin.ours.y };
      for (const [a, b] of [
        [pin.ours, corner],
        [corner, pin.world],
      ] as [Point, Point][]) {
        if (a.x !== b.x || a.y !== b.y) segs.push(normSeg(a, b));
      }
    }
    if (!segs.length) return null;
    segs = splitSegments(segs, [...segs.flatMap((s) => [{ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }]), ...pins.map((p) => p.world)]);

    // choose the stub segment of every pin
    const stubOf = new Map<number, { pin: (typeof pins)[number]; atStart: boolean }>();
    pins.forEach((pin) => {
      for (let i = 0; i < segs.length; i++) {
        if (stubOf.has(i)) continue;
        const s = segs[i];
        if (s.x1 === pin.world.x && s.y1 === pin.world.y) {
          stubOf.set(i, { pin, atStart: true });
          return;
        }
        if (s.x2 === pin.world.x && s.y2 === pin.world.y) {
          stubOf.set(i, { pin, atStart: false });
          return;
        }
      }
    });
    if (stubOf.size === 0) return null;

    const bounds = netBounds(segs);
    const segText = (s: Seg, flags: number) => `(=${flags ? `(G${flags.toString(16).toUpperCase()})` : ''}${toHex(s.x1)} ${toHex(s.y1)} ${toHex(s.x2)} ${toHex(s.y2)})`;

    let body = `(z${hx(z)})(Z${toHex(bounds.x1)} ${toHex(bounds.y1)} ${toHex(bounds.x2)} ${toHex(bounds.y2)})`;
    if (net.named && net.name) {
      const where = labelPos.get(net.name) ?? longestMid(segs);
      body += `(\x83(G151106)(\x821(^(\x917)(W${toHex(where.x)} ${toHex(where.y)})))${lenStr('g', net.name)})`;
    }
    segs.forEach((s, i) => {
      if (!stubOf.has(i)) body += segText(s, 0);
    });
    let drive = 2;
    const clocks: { id: number; li: number }[] = [];
    segs.forEach((s, i) => {
      const st = stubOf.get(i);
      if (!st) return;
      const lp = st.pin.pp.sym.pins[st.pin.li];
      const isOut = lp.io === 1 || lp.io === 3;
      const flags = 0x4 | (st.atStart ? 0x8 : 0x10);
      body += `(>(Y${hx(st.pin.pp.id)} ${hx(st.pin.li + 1)})${segText(s, flags)}${isOut ? '(T0)' : ''})`;
      if (isOut) {
        drive = lp.io === 3 ? 0 : st.pin.pp.cls === 'C' ? 3 : st.pin.pp.cls === '19' ? 1 : 2;
        if (st.pin.pp.cls === 'C') clocks.push({ id: st.pin.pp.id, li: st.pin.li });
      }
    });
    let text = `(B${hx(id)}(\`${drive} 0 0 3 0 3)(@${hx(id)}(?${body}))`;
    for (const c of clocks) text += `(A0 0(Y${hx(c.id)} ${hx(c.li + 1)}))`;
    text += ')';
    return { text, bounds, segCount: segs.length };
  }

  /* ---- symbols -------------------------------------------------------- */
  const symbolText = usedSymbols.map((s) => s.block.replace('@@IDX@@', hx(symbolKey.get(s)!.idx))).join('');

  /* ---- instances ------------------------------------------------------ */
  let z = 1;
  const stamp0 = Math.floor(Date.now() / 1000) + MAC_EPOCH_OFFSET;
  const instText = placed
    .map((pp, i) => {
      let t = `(<${hx(pp.id)}`;
      if (DEVICE_CLASSES.has(pp.cls)) t += '(G2)';
      t += `(W${toHex(pp.ox)} ${toHex(pp.oy)})(X${pp.cls} ${hx(pp.idx)})(z${hx(z)})`;
      z += 1;
      // instance name (the part's reference): LogicWorks shows it next to the part, like our label does
      const nm = pp.part.props?.showRef === '1' ? pp.part.ref?.trim() : '';
      if (nm) t += `(\x83(G151106)(\x821(^(\x917)(W${toHex(pp.ox + 70)} ${toHex(pp.oy - 70)})))${lenStr('g', nm)})`;
      t += `(\x83(\x844F)(G5002)(g${hx(String(stamp0 + i).length)} "${stamp0 + i}))`;
      if (pp.cls === 'C') t += `(\x83(\x8437)(G41002)(g5 "10,10))(A0 3(Y${hx(pp.id)} FFFF))`;
      return t + ')';
    })
    .join('');

  /* ---- free text ------------------------------------------------------ */
  const textItems = sheet.labels
    .filter((l) => l.kind === 'text' && l.text.trim())
    .map((l) => `(5(W${toHex(l.x)} ${toHex(l.y)})(\x9d(g5 "Arial))(P${hx(Math.round((l.size ?? 12) * 0.75))})${lenStr('g', l.text)})`)
    .join('');

  /* ---- sheet bounds --------------------------------------------------- */
  const partPts: Point[] = placed.flatMap((pp) => [
    { x: pp.ox, y: pp.oy },
    ...pp.sym.pins.map((p) => ({ x: pp.ox + p.x, y: pp.oy + p.y })),
  ]);
  const bx = [...partPts.map((p) => p.x), ...allBounds.flatMap((b) => [b.x1, b.x2])];
  const by = [...partPts.map((p) => p.y), ...allBounds.flatMap((b) => [b.y1, b.y2])];
  const bounds = bx.length
    ? { x1: Math.min(...bx), y1: Math.min(...by), x2: Math.max(...bx), y2: Math.max(...by) }
    : { x1: -1000, y1: -1000, x2: 1000, y2: 1000 };

  const text = CCT_HEADER + symbolText + buildSheetPrefix(project, bounds) + textItems + instText + netBlocks.join('') + '))';
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
  return { bytes, text, warnings, stats };
}

function longestMid(segs: Seg[]): Point {
  let best = segs[0];
  let len = -1;
  for (const s of segs) {
    const l = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    if (l > len) {
      len = l;
      best = s;
    }
  }
  return { x: Math.round((best.x1 + best.x2) / 2), y: Math.round((best.y1 + best.y2) / 2) };
}

export type { SexpNode };
