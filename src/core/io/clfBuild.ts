import { buildNetlist } from '../connectivity';
import { pinWorld, type PartDef, type PartInstance, type PinDef, type PinLink, type Sheet, type Wire } from '../model';
import { BUILTIN_MAP, gate } from '../parts/library';
import type { ClfDevice, ClfInnerSymbol } from './clfLogic';

/**
 * Turn a circuit read from a library (clfLogic.ts) into a user-made-part definition with an inner circuit
 * that our simulator runs. Every instance is mapped to one of our primitives by its class code.
 */
export interface BuildResult {
  def: PartDef | null;
  /** classes (or other reasons) that stopped the conversion */
  unsupported: string[];
  /** the drawn wires were dropped because their geometry did not reproduce the stored connections */
  wiresDropped?: boolean;
}

interface Resolved {
  def: PartDef;
  /** our pin name for each LogicWorks pin (index 0 = pin 1) */
  names: string[];
}

const LETTERS = 'ABCDEFGHIJKLMNOP';

function gateBase(cls: string): { op: 'and' | 'or' | 'xor'; inv: boolean; base: string } | null {
  switch (cls) {
    case '1': return { op: 'and', inv: false, base: 'AND' };
    case '2': return { op: 'and', inv: true, base: 'NAND' };
    case '3': return { op: 'or', inv: false, base: 'OR' };
    case '4': return { op: 'or', inv: true, base: 'NOR' };
    case '5': return { op: 'xor', inv: false, base: 'XOR' };
    case '38': return { op: 'xor', inv: true, base: 'XNOR' };
    default: return null;
  }
}

function withPin(def: PartDef, id: string, name: string, pin: PinDef, behavior: Partial<PartDef['behavior']> = {}): PartDef {
  const h = def.body.kind === 'rect' ? def.body.height : 0;
  void h;
  return { ...def, id, name, pins: [...def.pins, pin], behavior: { ...def.behavior, ...behavior } };
}

function hashStr(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

const numbered = (prefix: string, n: number, from = 0) => Array.from({ length: n }, (_, i) => `${prefix}${i + from}`);

/** map a LogicWorks class (with its pin count) to one of our primitives */
/** read the product terms of a PLA block: table of (offset, count) per output, then (mask, value) pairs */
export function decodePla(blob: string, nIn: number): { mask: number; val: number }[][] | null {
  const u32 = (o: number) => ((blob.charCodeAt(o) << 24) | (blob.charCodeAt(o + 1) << 16) | (blob.charCodeAt(o + 2) << 8) | blob.charCodeAt(o + 3)) >>> 0;
  if (blob.length < 16) return null;
  const first = u32(8);
  if (first < 16 || first > blob.length || (first - 8) % 8) return null;
  const nOut = (first - 8) / 8;
  const w = nIn > 8 ? 2 : 1; // bytes per mask / value
  const outs: { mask: number; val: number }[][] = [];
  for (let i = 0; i < nOut; i++) {
    const off = u32(8 + i * 8);
    const cnt = u32(12 + i * 8);
    const terms: { mask: number; val: number }[] = [];
    for (let k = 0; k < cnt; k++) {
      const at = off + k * 2 * w;
      if (at + 2 * w > blob.length) return null;
      let mask = 0;
      let val = 0;
      for (let q = 0; q < w; q++) {
        mask = (mask << 8) | blob.charCodeAt(at + q);
        val = (val << 8) | blob.charCodeAt(at + w + q);
      }
      const keep = (1 << nIn) - 1; // the bits above the inputs are padding
      terms.push({ mask: mask & keep, val: val & keep });
    }
    outs.push(terms);
  }
  return outs;
}

export function resolveClass(cls: string, sym: ClfInnerSymbol, extra: Map<string, PartDef>): Resolved | null {
  const n = sym.pins.length;
  if (cls === '26' && sym.blob) {
    const nIn = sym.pins.filter((p) => p.io === 0).length;
    const outs = decodePla(sym.blob, nIn);
    if (!outs || outs.length !== n - nIn) return null;
    const id = `PLA ${sym.name} ${nIn}x${outs.length} #${hashStr(sym.blob)}`;
    let def = extra.get(id);
    if (!def) {
      const pins: PinDef[] = [
        ...Array.from({ length: nIn }, (_, i) => ({ name: `I${i}`, x: -70, y: 60 + i * 70, dir: 'in' as const })),
        ...outs.map((_, i) => ({ name: `O${i}`, x: 290, y: 60 + i * 70, dir: 'out' as const })),
      ];
      def = {
        id, name: sym.name || 'PLA', category: 'PLA', prefix: 'U', pins,
        body: { kind: 'rect', width: 220, height: Math.max(nIn, outs.length) * 70 + 80, label: sym.name || 'PLA', rounded: false },
        behavior: { kind: 'pla', pla: { nIn, outs } }, source: 'builtin',
      };
      extra.set(id, def);
    }
    return { def, names: [...Array.from({ length: nIn }, (_, i) => `I${i}`), ...outs.map((_, i) => `O${i}`)] };
  }
  const g = gateBase(cls);
  if (g) {
    const ins = n - 1;
    const id = `${g.base}-${ins}`;
    let def = BUILTIN_MAP.get(id) ?? extra.get(id);
    if (!def) {
      def = gate(id, id, g.op, ins, { invertedOutput: g.inv });
      extra.set(id, def);
    }
    return { def, names: [...Array.from({ length: ins }, (_, i) => `IN${LETTERS[i]}`), 'OUT'] };
  }
  switch (cls) {
    case '0': return { def: BUILTIN_MAP.get('NOT')!, names: ['IN', 'OUT'] };
    case '6': return n === 6 ? { def: BUILTIN_MAP.get('D Flip Flop')!, names: ['S/', 'D', 'CLK', 'R/', 'Q', 'Q/'] } : null;
    case '7': return n === 7 ? { def: BUILTIN_MAP.get('JK Flip Flop')!, names: ['S/', 'J', 'CLK', 'K', 'R/', 'Q', 'Q/'] } : null;
    case '20': return n === 18 ? { def: BUILTIN_MAP.get('Reg-8')!, names: [...numbered('D', 8), ...numbered('Q', 8), 'CLK', 'CLR'] } : null;
    case '21': return n === 14 ? { def: BUILTIN_MAP.get('Adder-4')!, names: [...numbered('A', 4), ...numbered('B', 4), ...numbered('S', 4), 'CI', 'CO'] } : null;
    case '1B': {
      if (n !== 13) return null;
      let def = extra.get('Mux-8 EN');
      if (!def) {
        def = withPin(BUILTIN_MAP.get('Mux-8')!, 'Mux-8 EN', 'Mux-8 EN', { name: 'EN', x: -70, y: 740, dir: 'in' });
        extra.set(def.id, def);
      }
      return { def, names: [...numbered('D', 8), 'S0', 'S1', 'S2', 'EN', 'Y'] };
    }
    case '1C': {
      if (n !== 12) return null;
      let def = extra.get('Decoder-8 EN');
      if (!def) {
        def = withPin(BUILTIN_MAP.get('Decoder-8')!, 'Decoder-8 EN', 'Decoder-8 EN', { name: 'EN/', x: -70, y: 740, dir: 'in', inverted: true });
        extra.set(def.id, def);
      }
      return { def, names: [...numbered('Q', 8), 'S0', 'S1', 'S2', 'EN/'] };
    }
    case 'E': {
      if (n === 3) return { def: BUILTIN_MAP.get('Buffer-1 T.S.')!, names: ['EN/', 'D', 'Q'] };
      if (n === 9) {
        let def = extra.get('Buffer-4 T.S.');
        if (!def) {
          const pins: PinDef[] = [
            ...numbered('D', 4).map((nm, i) => ({ name: nm, x: -70, y: 60 + i * 80, dir: 'in' as const })),
            ...numbered('Q', 4).map((nm, i) => ({ name: nm, x: 290, y: 60 + i * 80, dir: 'out' as const })),
            { name: 'OE/', x: 110, y: 450, dir: 'in' as const, inverted: true },
          ];
          def = {
            id: 'Buffer-4 T.S.', name: 'Buffer-4 T.S.', category: 'Логические элементы', prefix: 'U', pins,
            body: { kind: 'rect', width: 220, height: 380, label: 'Buffer-4 T.S.', rounded: false },
            behavior: { kind: 'tristate', bits: 4, enablePin: 'OE/' }, source: 'builtin',
          };
          extra.set(def.id, def);
        }
        return { def, names: [...numbered('D', 4), ...numbered('Q', 4), 'OE/'] };
      }
      return null;
    }
    case '48': {
      // "NAND-2 Up" / "NAND-2 Down": a NAND gate drawn rotated; the inputs come first, then the output
      if (!/^NAND-2/.test(sym.name) || n !== 3) return null;
      const order = [...sym.pins.keys()].sort((a, b) => sym.pins[a].io - sym.pins[b].io);
      const names = new Array<string>(3);
      order.forEach((pinIdx, k) => (names[pinIdx] = k < 2 ? `IN${LETTERS[k]}` : 'OUT'));
      return { def: BUILTIN_MAP.get('NAND-2')!, names };
    }
    case '17': {
      if (n !== 1) return null;
      let def = extra.get('Pull-up');
      if (!def) {
        def = {
          id: 'Pull-up', name: 'Pull-up', category: 'Питание', prefix: 'R',
          pins: [{ name: 'P', x: 0, y: 0, dir: 'passive' }],
          body: { kind: 'shape', width: 120, height: 120, prims: [{ t: 'line', x1: 0, y1: 0, x2: 0, y2: 30 }, { t: 'rect', x: -14, y: 30, w: 28, h: 60, fill: '#fffdf7' }, { t: 'line', x1: -30, y1: 100, x2: 30, y2: 100 }] },
          behavior: { kind: 'pullup' }, source: 'builtin',
        };
        extra.set(def.id, def);
      }
      return { def, names: ['P'] };
    }
    case '35': return n === 2 ? { def: BUILTIN_MAP.get('Buffer-1 O.C.')!, names: ['D', 'Q'] } : null;
    default: return null;
  }
}

const portDefId = (name: string) => (/in$/i.test(name) ? 'Port In' : /out$/i.test(name) ? 'Port Out' : 'Port InOut');

/** build the part for one device; `outer` gives the symbol's pin layout when known */
export function buildDeviceDef(dev: ClfDevice, libId: string, libName: string): BuildResult {
  // the real pin names come from the outer symbol; the circuit's ports use the placeholder names
  const rename = new Map<string, string>();
  if (dev.outerPins) dev.pins.forEach((p, i) => rename.set(p.name, dev.outerPins![i]));
  const nameOf = (n: string) => rename.get(n) ?? n;
  const symOf = new Map(dev.symbols.map((s) => [`${s.cls} ${s.idx}`, s]));
  const extra = new Map<string, PartDef>();
  const unsupported = new Set<string>();
  const parts: PartInstance[] = [];
  const idOf = new Map<string, string>();
  const resolved = new Map<string, Resolved | 'port'>();
  const lwPin = new Map<string, { x: number; y: number }>();

  for (const inst of dev.instances) {
    const sym = symOf.get(`${inst.cls} ${inst.idx}`);
    if (!sym) {
      unsupported.add(`${inst.cls}: no symbol`);
      continue;
    }
    if (inst.cls === '3E') {
      const defId = portDefId(sym.name);
      const pid = `i${inst.id}`;
      idOf.set(inst.id, pid);
      resolved.set(inst.id, 'port');
      const pin = sym.pins[0] ?? { x: 0, y: 0 };
      const at = { x: inst.x + pin.x, y: inst.y + pin.y };
      lwPin.set(`${inst.id}.1`, at);
      // our port pin sits at (280, 50) for Port In / Port InOut and at (0, 50) for Port Out
      parts.push({ id: pid, defId, x: defId === 'Port Out' ? at.x : at.x - 280, y: at.y - 50, rotation: 0, mirror: false, ref: nameOf(inst.name ?? pid), props: { name: nameOf(inst.name ?? '') } });
      continue;
    }
    const r = resolveClass(inst.cls, sym, extra);
    if (!r) {
      unsupported.add(`${inst.cls}${sym.name ? ` ${sym.name}` : ''} (${sym.pins.length} pins)`);
      continue;
    }
    resolved.set(inst.id, r);
    const pid = `i${inst.id}`;
    idOf.set(inst.id, pid);
    // align our symbol with the LogicWorks one on its first pin
    const p0 = r.def.pins.find((p) => p.name === r.names[0]);
    const s0 = sym.pins[0];
    const dx = p0 && s0 ? s0.x - p0.x : 0;
    const dy = p0 && s0 ? s0.y - p0.y : 0;
    parts.push({ id: pid, defId: r.def.id, x: inst.x + dx, y: inst.y + dy, rotation: 0, mirror: false, ref: `${r.def.name}`, props: { ...(r.def.defaults ?? {}) } });
    sym.pins.forEach((sp, i) => lwPin.set(`${inst.id}.${i + 1}`, { x: inst.x + sp.x, y: inst.y + sp.y }));
  }
  if (unsupported.size) return { def: null, unsupported: [...unsupported] };

  const links: PinLink[] = [];
  const wires: Wire[] = [];
  const pinNameOf = (instId: string, pin: number): string | null => {
    const r = resolved.get(instId);
    if (!r) return null;
    return r === 'port' ? 'P' : r.names[pin - 1] ?? null;
  };
  for (const net of dev.nets) {
    const refs = net.pins
      .map((p) => ({ part: idOf.get(p.inst), pin: pinNameOf(p.inst, p.pin) }))
      .filter((r): r is { part: string; pin: string } => !!r.part && !!r.pin);
    for (let i = 1; i < refs.length; i++) links.push({ a: refs[0], b: refs[i] });
    for (const sg of net.segments) wires.push({ id: `w${net.id}_${wires.length}`, net: `n${net.id}`, points: [{ x: sg[0], y: sg[1] }, { x: sg[2], y: sg[3] }] });
  }

  const defs = new Map<string, PartDef>([...BUILTIN_MAP, ...extra]);
  const sheet: Sheet = { id: `sheet_${hashStr(dev.name)}`, name: dev.name, parts, wires, labels: [], links };
  // the drawn wires are only kept when they reproduce exactly the stored connections
  const geo = buildNetlist({ ...sheet, links: [] }, defs);
  const byLink = buildNetlist({ ...sheet, wires: [] }, defs);
  const key = (nl: ReturnType<typeof buildNetlist>) => {
    const groups = new Map<number, string[]>();
    for (const [k, id] of nl.pinToNet) groups.set(id, [...(groups.get(id) ?? []), k]);
    return [...groups.values()].filter((g) => g.length > 1).map((g) => g.sort().join('|')).sort().join('#');
  };
  const wiresOk = key(geo) === key(byLink);
  if (!wiresOk) sheet.wires = [];

  // outer symbol: inputs on the left, outputs on the right, in the order of the library
  const inputs = dev.pins.filter((p) => p.io === 0);
  const outputs = dev.pins.filter((p) => p.io !== 0);
  const width = Math.max(220, 60 + dev.name.length * 30);
  const pins: PinDef[] = [
    ...inputs.map((p, i) => ({ name: nameOf(p.name), x: -70, y: 70 + i * 80, dir: 'in' as const, inverted: /\/$/.test(p.name) })),
    ...outputs.map((p, i) => ({ name: nameOf(p.name), x: width + 70, y: 70 + i * 80, dir: 'out' as const, inverted: /\/$/.test(p.name) })),
  ];
  const height = Math.max(160, Math.max(inputs.length, outputs.length) * 80 + 60);
  const def: PartDef = {
    id: `${libId}#${dev.name}`,
    name: dev.name,
    category: libName,
    prefix: 'U',
    pins,
    body: { kind: 'rect', width, height, label: dev.name, rounded: false },
    behavior: { kind: 'subcircuit' },
    description: `${dev.name} — ${libName} (схема из библиотеки оригинала)`,
    source: 'subcircuit',
    libId,
    inner: { sheet, defs: [...extra.values()] },
  };
  void pinWorld;
  return { def, unsupported: [], wiresDropped: !wiresOk };
}
