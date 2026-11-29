/**
 * LogicCraft .cct importer.
 *
 * The file is a nested, length-prefixed S-expression-ish binary format.  We
 * decode the parts that matter for editing/simulation:
 *   - embedded symbol definitions  (8(l<id>)(j<len> "Name)(U<code>) ... pins (7(Wx y)...)
 *   - part instances               (<id(Wx y)(X<code>)(z<id>) ...)
 *   - wires / nets                 (B<id>( ... (=x1 y1 x2 y2) ... (g<len> "netname) )
 *
 * Coordinates are 1/1000 inch-ish integer units and can be negative.
 * Unsupported constructs are skipped with a warning instead of failing.
 */
import { colorFromName } from '../parts/colors';
import {
  createEmptyProject,
  localToWorld,
  nextRef,
  refPrefix,
  uid,
  type BodyDef,
  type PartDef,
  type PartInstance,
  type PinDef,
  type PinDir,
  type Point,
  type Project,
  type Wire,
} from '../model';
import { BUILTIN_DEFS, findDefByName } from '../parts/library';
import { pointKey } from '../connectivity';

export interface CctImportStats {
  symbols: number;
  parts: number;
  wires: number;
  skippedParts: number;
  skippedSegments: number;
}

export interface CctImportResult {
  project: Project;
  warnings: string[];
  stats: CctImportStats;
  bounds: { x1: number; y1: number; x2: number; y2: number };
}

interface ParsedPin {
  name: string;
  x: number;
  y: number;
  dir: PinDir;
  inverted: boolean;
  clock: boolean;
}

interface ParsedSymbol {
  code: string;
  name: string;
  pins: ParsedPin[];
}

interface ParsedInstance {
  id: string;
  x: number;
  y: number;
  code: string;
  uid: string;
  /** instance name given in LogicWorks (the "Name" property), if any */
  name?: string;
}

interface ParsedSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface ParsedNet {
  name: string;
  segments: ParsedSegment[];
}

function hex(v: string): number {
  const n = parseInt(v, 16);
  return Number.isFinite(n) ? n : 0;
}

function decodeName(s: string, start: number, lenHex: string): string {
  return s.slice(start, start + hex(lenHex));
}

function parseSymbols(s: string): ParsedSymbol[] {
  const starts: number[] = [];
  const re = /\(8\(l[0-9A-Fa-f]+\)(?:\([^)]*\))*\(j[0-9A-Fa-f]+ "/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) starts.push(m.index);
  // first real sheet object (part instance or net) after the symbol section
  let sectionStart = s.length;
  if (starts.length) {
    const after = s.slice(starts[starts.length - 1]);
    const lt = /\(<[0-9A-Fa-f]+\(/.exec(after);
    const bn = /\(B[0-9A-Fa-f]+\(/.exec(after);
    const pos = [lt?.index, bn?.index].filter((v): v is number => v != null).map((v) => v + starts[starts.length - 1]);
    if (pos.length) sectionStart = Math.min(...pos);
  }
  const out: ParsedSymbol[] = [];
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const head = /^\(8\(l([0-9A-Fa-f]+)\)(?:\([^)]*\))*\(j([0-9A-Fa-f]+) "/.exec(s.slice(start));
    if (!head) continue;
    const nameStart = start + head[0].length;
    const name = decodeName(s, nameStart, head[2]);
    const blockEnd = i + 1 < starts.length ? starts[i + 1] : sectionStart;
    const block = s.slice(nameStart + hex(head[2]), Math.max(nameStart + hex(head[2]), blockEnd));
    const u = /\(U([0-9A-Fa-f]+) ([^)]*)\)/.exec(block);
    if (!u) continue;
    const code = `${u[1]} ${u[2]}`;
    const pins: ParsedPin[] = [];
    const pinStarts: number[] = [];
    const pinRe = /\(7\(W/g;
    while ((m = pinRe.exec(block))) pinStarts.push(m.index);
    for (let j = 0; j < pinStarts.length; j++) {
      const rec = block.slice(pinStarts[j], j + 1 < pinStarts.length ? pinStarts[j + 1] : block.length);
      const cm = /\(7\(W(-?[0-9A-Fa-f]+) (-?[0-9A-Fa-f]+)\)/.exec(rec);
      const hm = /\(h([0-9A-Fa-f]+) "/.exec(rec);
      if (!cm || !hm) continue;
      const pname = decodeName(rec, hm.index + hm[0].length, hm[1]);
      if (!pname) continue;
      let marker: PinDir = 'in';
      const rest = rec.slice(cm[0].length);
      const dm = /^\(([^)]*)\)/.exec(rest);
      if (dm) {
        const last = dm[1].slice(-1);
        if (last === '1' || last === '3') marker = 'out';
        else if (last === '0') marker = 'in';
      }
      const dir = inferDirection(pname, marker);
      const inverted = rec.includes('Invert.Pin') || /\/$/.test(pname);
      const clock = /^(CLK|CK|CP|CLOCK)\b/i.test(pname);
      pins.push({ name: pname, x: hex(cm[1]), y: hex(cm[2]), dir, inverted, clock });
    }
    out.push({ code, name, pins });
  }
  return out;
}

function inferDirection(name: string, marker: PinDir): PinDir {
  const n = name.toUpperCase();
  if (/^(Q\d*|Q\/|OUT|Y\d*|Y\/|X\d*|Z\d*|RCO|CO|CARRY|EQ|GT|LT|SUM|P\d*|TC)\b/.test(n)) return 'out';
  if (/^(IN[A-Z0-9_]*|D\d*|A\d*|B\d*|C\d*|CLK|CK|CP|CLOCK|ENP?|ENT?|STB|S\d*|LD\/?|CLR\/?|PRE\/?|J\d*|K\d*|T\d*|UP|DOWN|SI|SH\/LD|G\d*|G2[AB]\/|E\/|OE\/|R\/W|WE\/?|CE\/?|CS\/?)\b/.test(n)) return 'in';
  return marker;
}

function parseInstances(s: string): ParsedInstance[] {
  const out: ParsedInstance[] = [];
  const re = /\(<([0-9A-Fa-f]+)\((?:G2\))?\(?W(-?[0-9A-Fa-f]+) (-?[0-9A-Fa-f]+)\)\(X([0-9A-Fa-f]+) ([^)]*)\)\(z([0-9A-Fa-f]+)\)/g;
  const found: { m: RegExpExecArray }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) found.push({ m });
  const firstNet = /\(B[0-9A-Fa-f]+\(`/.exec(s)?.index ?? s.length;
  found.forEach(({ m: f }, i) => {
    const end = Math.min(i + 1 < found.length ? found[i + 1].m.index : s.length, firstNet > f.index ? firstNet : s.length);
    // the instance name is the "Name" property: (\x83(G151106)(\x82N(^...))(gLEN "text))
    const block = s.slice(f.index, end);
    let name: string | undefined;
    const nm = /\(G151106\)[\s\S]*?\(g([0-9A-Fa-f]+) "/.exec(block);
    if (nm) name = decodeName(block, nm.index + nm[0].length, nm[1]).trim() || undefined;
    out.push({ id: f[1], x: hex(f[2]), y: hex(f[3]), code: `${f[4]} ${f[5]}`, uid: f[6], name });
  });
  return out;
}

function collectSegments(raw: string): ParsedSegment[] {
  const out: ParsedSegment[] = [];
  const re = /\(=(?:\([^)]*\))?([^)]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const nums = m[1].match(/-?[0-9A-Fa-f]+/g);
    if (!nums || nums.length < 4) continue;
    const [x1, y1, x2, y2] = nums.slice(0, 4).map(hex);
    if (x1 === x2 && y1 === y2) continue;
    out.push({ x1, y1, x2, y2 });
  }
  return out;
}

function parseNets(s: string): ParsedNet[] {
  const starts: number[] = [];
  const re = /\(B[0-9A-Fa-f]+\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) starts.push(m.index);
  const out: ParsedNet[] = [];
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const end = i + 1 < starts.length ? starts[i + 1] : s.length;
    const block = s.slice(start, end);
    let name = '';
    const strRe = /\(g([0-9A-Fa-f]+) "/g;
    let sm: RegExpExecArray | null;
    while ((sm = strRe.exec(block))) {
      const v = decodeName(block, sm.index + sm[0].length, sm[1]).trim();
      if (v && !/^\d+$/.test(v)) {
        name = v;
        break;
      }
    }
    const segments = collectSegments(block);
    if (segments.length) out.push({ name, segments });
  }
  return out;
}

function distToSeg(px: number, py: number, s: ParsedSegment): number {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const l2 = dx * dx + dy * dy;
  if (!l2) return Math.hypot(px - s.x1, py - s.y1);
  let t = ((px - s.x1) * dx + (py - s.y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
}

function transformPin(p: ParsedPin, rotation: 0 | 90 | 180 | 270, mirror: boolean): Point {
  let x = p.x;
  const y = p.y;
  if (mirror) x = -x;
  switch (rotation) {
    case 90:
      return { x: -y, y: x };
    case 180:
      return { x: -x, y: -y };
    case 270:
      return { x: y, y: -x };
    default:
      return { x, y };
  }
}

function chooseOrientation(inst: ParsedInstance, sym: ParsedSymbol, segments: ParsedSegment[]): { rotation: 0 | 90 | 180 | 270; mirror: boolean } {
  let best = { rotation: 0 as 0 | 90 | 180 | 270, mirror: false, score: -1 };
  for (const rotation of [0, 90, 180, 270] as const) {
    for (const mirror of [false, true]) {
      let score = 0;
      for (const p of sym.pins) {
        const q = transformPin(p, rotation, mirror);
        const wx = inst.x + q.x;
        const wy = inst.y + q.y;
        let d = Infinity;
        for (const s of segments) d = Math.min(d, distToSeg(wx, wy, s));
        if (d < 1) score += 4;
        else if (d < 12) score += 2;
        else if (d < 80) score += 1;
      }
      // prefer the identity transform on ties
      if (score > best.score || (score === best.score && rotation === 0 && !mirror)) best = { rotation, mirror, score };
    }
  }
  if (best.score <= 0) return { rotation: 0, mirror: false };
  return { rotation: best.rotation, mirror: best.mirror };
}

/**
 * If our built-in definition has the same pins as the LogicWorks symbol, only shifted by one constant
 * offset, we can use the built-in artwork and model as they are and just shift the instance.
 */
function builtinFit(sym: ParsedSymbol, matched: PartDef | undefined): { def: PartDef; dx: number; dy: number } | null {
  if (!matched || matched.pins.length !== sym.pins.length || matched.pins.length === 0) return null;
  if (/\bn\.i\./i.test(sym.name)) return null; // non-inverting variants differ in polarity: needs its own definition
  const byPos = <T extends { x: number; y: number }>(a: T[]) => [...a].sort((p, q) => p.x - q.x || p.y - q.y);
  const a = byPos(sym.pins);
  const b = byPos(matched.pins);
  const dx = a[0].x - b[0].x;
  const dy = a[0].y - b[0].y;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i].x - b[i].x - dx) > 1 || Math.abs(a[i].y - b[i].y - dy) > 1) return null;
    const bn = b[i].name.toLowerCase();
    const an = a[i].name.toLowerCase();
    if (a[i].dir !== b[i].dir && !(an === bn)) return null;
  }
  return { def: matched, dx, dy };
}

const TIGHT_KINDS = ['dff', 'jkff', 'tff', 'latch', 'reg', 'counter', 'shift', 'mux', 'decoder', 'adder', 'comparator', 'ic'];

/**
 * Box symbols of the original libraries: pins sit exactly on the body edge, and an inverted pin
 * (bubble) sits 70 units outside it. Derived from the symmetry of the flip-flop symbols
 * (D and CLK are 140 from the top and bottom edges).
 */
function tightBody(sym: ParsedSymbol, matched: PartDef | undefined): { x: number; y: number; width: number; height: number } | null {
  if (!matched || !TIGHT_KINDS.includes(matched.behavior.kind) || sym.pins.length < 3) return null;
  const nonInverting = /\bn\.i\./i.test(sym.name);
  const pins = sym.pins.map((p) => ({ ...p, bub: !!p.inverted && !(nonInverting && /^(S|R)\/?$/i.test(p.name)) }));
  const xs = pins.map((p) => p.x);
  const ys = pins.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const midX = (minX + maxX) / 2;
  const left = pins.filter((p) => p.x <= minX + 1);
  const right = pins.filter((p) => p.x > midX && p.y > minY + 1 && p.y < maxY - 1);
  const top = pins.filter((p) => p.y <= minY + 1 && p.x > minX + 1 && p.x < maxX - 1);
  const bottom = pins.filter((p) => p.y >= maxY - 1 && p.x > minX + 1 && p.x < maxX - 1);
  if (!left.length || !right.length) return null;
  const x1 = Math.max(...left.map((p) => (p.bub ? p.x + 70 : p.x)));
  const x2 = Math.min(...right.map((p) => (p.bub ? p.x - 70 : p.x)));
  const y1 = top.length ? Math.max(...top.map((p) => (p.bub ? p.y + 70 : p.y))) : minY - 70;
  const y2 = bottom.length ? Math.min(...bottom.map((p) => (p.bub ? p.y - 70 : p.y))) : maxY + 70;
  if (x2 - x1 < 100 || y2 - y1 < 100) return null;
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

function inferBody(sym: ParsedSymbol, matched: PartDef | undefined): BodyDef {
  const xs = sym.pins.map((p) => p.x);
  const ys = sym.pins.map((p) => p.y);
  const minX = Math.min(...xs, 0);
  const maxX = Math.max(...xs, 560);
  const minY = Math.min(...ys, 0);
  const maxY = Math.max(...ys, 560);
  const name = sym.name.toLowerCase();
  const isGate = /^(and|nand|or|nor|xor|xnor|not|buffer)/.test(name) || (matched?.body.kind === 'gate' && !/flip|reg|counter|mux|decoder|adder/.test(name));
  if (isGate) {
    const shape: 'and' | 'or' | 'xor' | 'not' | 'buffer' = /^(not)/.test(name)
      ? 'not'
      : /^buffer/.test(name)
        ? 'buffer'
        : /xor/.test(name)
          ? 'xor'
          : /or/.test(name)
            ? 'or'
            : 'and';
    const inputs = sym.pins.filter((p) => p.dir === 'in');
    const inMinY = inputs.length ? Math.min(...inputs.map((p) => p.y)) : 70;
    const inMaxY = inputs.length ? Math.max(...inputs.map((p) => p.y)) : 210;
    const left = sym.pins.some((p) => p.dir === 'in' && p.x < 0) ? 0 : Math.min(...inputs.map((p) => p.x + 70));
    const right = maxX - 100;
    return {
      kind: 'gate',
      shape,
      width: maxX,
      height: maxY + 70,
      left,
      right,
      top: inMinY - 70,
      bottom: inMaxY + 70,
      label: sym.name,
    };
  }
  const tight = tightBody(sym, matched);
  if (tight) return { kind: 'rect', ...tight, label: sym.name };
  const bx = minX + 70;
  const by = minY - 70;
  const bw = Math.max(100, maxX - minX - 140);
  const bh = Math.max(100, maxY - minY + 140);
  return { kind: 'rect', x: bx, y: by, width: bw, height: bh, label: sym.name };
}

function makeDef(sym: ParsedSymbol, project: Project, matched: PartDef | undefined): PartDef {
  const body = inferBody(sym, matched);
  const pins: PinDef[] = sym.pins.map((p) => ({
    name: p.name,
    x: p.x,
    y: p.y,
    dir: p.dir,
    inverted: p.inverted || (p.dir === 'out' && !!matched?.behavior.invertedOutput),
    clock: p.clock,
    activeLow: /\/$/.test(p.name),
  }));
  let behavior: PartDef['behavior'] = matched?.behavior ?? { kind: 'unknown' };
  // "n.i." (non-inverting) flip-flops: Set and Reset are active HIGH and drawn without bubbles, even
  // though the pins are still called "S/" and "R/" (confirmed by the symbol's own test vectors)
  if (/\bn\.i\./i.test(sym.name) && ['dff', 'jkff', 'tff', 'latch'].includes(behavior.kind)) {
    behavior = { ...behavior, setActiveHigh: true, clearActiveHigh: true };
    for (const pin of pins) {
      if (/^(S|R)\/?$/i.test(pin.name)) {
        pin.inverted = false;
        pin.activeLow = false;
        pin.label = pin.name.replace(/\/$/, '');
      }
    }
  }
  if (behavior.kind === 'gate') {
    // Trust the pin inversion flags embedded in the symbol: "(1-Inv)" means one
    // inverted input, not necessarily the first one.
    const gates = pins.filter((p) => p.dir === 'in');
    behavior = {
      ...behavior,
      inputs: gates.length,
      invertedInputs: gates.map((p, i) => (p.inverted ? i : -1)).filter((i) => i >= 0),
    };
  }
  if (behavior.kind === 'decoder' && /non\s*inv/i.test(sym.name)) {
    behavior = { ...behavior, outActiveLow: false };
  }
  if (['dff', 'jkff', 'tff', 'reg', 'counter', 'shift', 'latch'].includes(behavior.kind)) {
    const input = (re: RegExp) => pins.find((p) => p.dir === 'in' && re.test(p.name))?.name;
    behavior = {
      ...behavior,
      clockPin: input(/^(CLK|CK|CP|C)$/i) ?? behavior.clockPin,
      clearPin: input(/^(CLR|CLR\/|R|R\/)$/i) ?? behavior.clearPin,
      setPin: input(/^(PRE|PRE\/|S|S\/)$/i) ?? behavior.setPin,
      enablePin: input(/^(EN|G)$/i) ?? behavior.enablePin,
    };
  }
  const def: PartDef = {
    id: `imp_${sym.code.replace(/\s+/g, '_')}`,
    name: sym.name,
    category: 'Импорт LogicCraft',
    prefix: matched?.prefix ?? guessPrefix(sym.name),
    pins,
    body,
    behavior,
    description: matched ? `Импортировано: ${sym.name}` : `Импортированный символ: ${sym.name} (поведение неизвестно)`,
    source: matched?.inner ? 'subcircuit' : 'imported',
    libName: matched?.name,
    // a library part that has a circuit inside keeps it (its pins are named like the circuit's ports)
    ...(matched?.inner ? { inner: matched.inner, libId: matched.libId } : {}),
  };
  return def;
}

function guessPrefix(name: string): string {
  const n = name.toLowerCase();
  if (/switch|кноп|button/.test(n)) return 'SW';
  if (/clock/.test(n)) return 'CLK';
  if (/probe/.test(n)) return 'P';
  if (/led|диод/.test(n)) return 'D';
  if (/display/.test(n)) return 'U';
  return 'U';
}

function mergeSegments(segments: ParsedSegment[]): Point[][] {
  const key = (p: Point) => pointKey(p);
  const edges = segments.map((s) => ({ a: { x: s.x1, y: s.y1 }, b: { x: s.x2, y: s.y2 }, used: false }));
  const adj = new Map<string, number[]>();
  edges.forEach((e, i) => {
    for (const p of [e.a, e.b]) {
      const k = key(p);
      const arr = adj.get(k) ?? [];
      arr.push(i);
      adj.set(k, arr);
    }
  });
  const paths: Point[][] = [];
  const walk = (startEdge: number, startPoint: Point): Point[] => {
    const pts = [startPoint];
    let edgeIndex = startEdge;
    let cur = startPoint;
    for (let guard = 0; guard < 10000; guard++) {
      const e = edges[edgeIndex];
      if (!e || e.used) break;
      e.used = true;
      const next = key(cur) === key(e.a) ? e.b : e.a;
      pts.push(next);
      cur = next;
      const candidates = adj.get(key(cur)) ?? [];
      const nextEdge = candidates.find((i) => !edges[i].used);
      if (nextEdge == null) break;
      // stop branching unless the node is degree 2
      if (candidates.filter((i) => !edges[i].used).length > 1 && candidates.length > 2) break;
      edgeIndex = nextEdge;
    }
    return pts;
  };
  // start at endpoints/odd nodes first
  for (const [k, list] of adj) {
    if (list.length === 2) continue;
    const idx = list.find((i) => !edges[i].used);
    if (idx == null) continue;
    const e = edges[idx];
    const start = key(e.a) === k ? e.a : e.b;
    const p = walk(idx, start);
    if (p.length >= 2) paths.push(p);
  }
  // remaining cycles / chains
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].used) continue;
    const p = walk(i, edges[i].a);
    if (p.length >= 2) paths.push(p);
  }
  return paths;
}

export function importCct(data: ArrayBuffer | Uint8Array | string, fileName = 'Импорт.cct'): CctImportResult {
  const s = typeof data === 'string' ? data : new TextDecoder('latin1').decode(data instanceof Uint8Array ? data : new Uint8Array(data));
  if (!s.startsWith('(F')) throw new Error('Это не файл LogicCraft .cct (нет заголовка F…).');
  const project = createEmptyProject(fileName.replace(/\.cct$/i, '') || 'Импорт');
  const warnings: string[] = [];
  const symbols = parseSymbols(s);
  const instances = parseInstances(s);
  const nets = parseNets(s);
  const allSegments = nets.flatMap((n) => n.segments);
  if (!symbols.length) warnings.push('В файле не найдены встроенные символы.');
  if (!instances.length) warnings.push('В файле не найдены экземпляры компонентов.');

  const symMap = new Map(symbols.map((sym) => [sym.code, sym]));
  const defMap = new Map<string, PartDef>();
  const offsets = new Map<string, { dx: number; dy: number }>();
  const BUILTIN_IDS = new Set(BUILTIN_DEFS.map((d) => d.id));
  const sheet = project.sheets[0];
  sheet.name = /\.cct$/i.test(fileName) ? fileName : `${fileName}.cct`;
  const stats: CctImportStats = { symbols: symbols.length, parts: 0, wires: 0, skippedParts: 0, skippedSegments: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const note = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };

  for (const inst of instances) {
    const sym = symMap.get(inst.code);
    if (!sym) {
      stats.skippedParts++;
      warnings.push(`Пропущен компонент ${inst.id}: не найден символ ${inst.code}.`);
      continue;
    }
    let def = defMap.get(inst.code);
    if (!def) {
      let matched = findDefByName(project, sym.name);
      // strip variant suffixes that the registry does not know
      if (!matched) {
        const cleaned = sym.name.replace(/\s+min\.?$/i, '').replace(/\s+wo\/.*$/i, '').replace(/\s+\(.*\)$/i, '');
        if (cleaned !== sym.name) matched = findDefByName(project, cleaned);
      }
      const fit = builtinFit(sym, matched);
      if (fit) {
        def = fit.def;
        offsets.set(inst.code, { dx: fit.dx, dy: fit.dy });
        if (!project.customDefs.some((d) => d.id === def!.id) && !BUILTIN_IDS.has(def.id)) project.customDefs.push(def);
      } else {
        def = makeDef(sym, project, matched);
        project.customDefs.push(def);
      }
      defMap.set(inst.code, def);
      if (!matched) warnings.push(`Символ «${sym.name}» импортирован без модели поведения — он будет только рисоваться.`);
    }
    const orient = chooseOrientation(inst, sym, allSegments);
    const off = offsets.get(inst.code);
    let px = inst.x;
    let py = inst.y;
    if (off) {
      // instance origin moves so every pin of the built-in symbol lands on the LogicWorks pin
      const w = localToWorld({ x: 0, y: 0, rotation: orient.rotation, mirror: orient.mirror } as PartInstance, { x: off.dx, y: off.dy });
      px += w.x;
      py += w.y;
    }
    const part: PartInstance = {
      id: uid('part'),
      defId: def.id,
      x: px,
      y: py,
      rotation: orient.rotation,
      mirror: orient.mirror,
      ref: inst.name ?? nextRef(sheet, refPrefix(def)),
      props: { ...(def.defaults ?? {}), ...(inst.name ? { showRef: '1' } : {}) },
    };
    if (def.behavior.kind === 'switch' || def.behavior.kind === 'pushbutton') part.props.value = '0';
    if (def.behavior.kind === 'keyboard') part.props.value = '0';
    if (def.behavior.kind === 'sevenseg' || def.behavior.kind === 'led') {
      const c = colorFromName(`${sym.name ?? ''} ${inst.code}`);
      if (c) part.props.color = c;
    }
    if (def.behavior.kind === 'clock') part.props.freq = part.props.freq ?? '10';
    sheet.parts.push(part);
    stats.parts++;
    note(inst.x - 200, inst.y - 200);
    note(inst.x + 700, inst.y + 700);
  }

  let netIndex = 0;
  for (const net of nets) {
    netIndex++;
    const paths = mergeSegments(net.segments);
    const seen = new Set<string>();
    for (const pts of paths) {
      const key = pts.map((p) => pointKey(p)).join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const wire: Wire = { id: uid('wire'), points: pts, netName: net.name || undefined, net: `cct${netIndex}` };
      sheet.wires.push(wire);
      stats.wires++;
      for (const p of pts) note(p.x, p.y);
    }
    stats.skippedSegments += 0;
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 1000;
    maxY = 1000;
  }

  // drop empty import categories? no.
  project.updatedAt = new Date().toISOString();
  if (stats.wires === 0) warnings.push('Провода не найдены — возможно, используется несовместимая версия формата.');
  return {
    project,
    warnings: [...new Set(warnings)].slice(0, 40),
    stats,
    bounds: { x1: minX, y1: minY, x2: maxX, y2: maxY },
  };
}
