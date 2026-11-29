import { parseHex, parseSexp, type SexpNode } from './cctSexp';

/**
 * Reader for the circuits stored inside parts of the original libraries (7400DEVS.CLF, DemoLib.clf):
 * `(\x8e (\x8f "74_00") (\x8b<len>"(F103 D ... a whole document ...)))`. The document has the outer pins
 * `(9 ...)`, the symbols of the parts used inside `(8 ...)` and one sheet `(E ...)` with the
 * instances `(<id (W x y) (X class idx) ...)` and the nets `(B id (@ id (? ... (> (Y inst pin) ...))))`.
 * Connectivity is taken from the `(Y inst pin)` references, not from geometry.
 */
export interface ClfPin {
  name: string;
  /** 0 = input, 1 = output, others (2 tri-state, 3 bidirectional, 5 open collector) */
  io: number;
}

export interface ClfInnerSymbol {
  cls: string;
  idx: string;
  name: string;
  pins: { name: string; io: number; x: number; y: number }[];
  /** raw bytes of a PLA table `(e(r…))` stored with the symbol (class 26) */
  blob?: string;
}

export interface ClfInstance {
  id: string;
  cls: string;
  idx: string;
  x: number;
  y: number;
  /** "Name" property: the port name for Port instances */
  name?: string;
}

export interface ClfNet {
  id: string;
  /** every pin on the net: instance id and 1-based pin number */
  pins: { inst: string; pin: number }[];
  segments: [number, number, number, number][];
}

export interface ClfDevice {
  name: string;
  pins: ClfPin[];
  symbols: ClfInnerSymbol[];
  instances: ClfInstance[];
  nets: ClfNet[];
  /** pin names of the outer symbol that follows the circuit in the library (the real names, e.g. A, B, C, D) */
  outerPins?: string[];
}

/** tag of the property block `(\x83 (g "Name") ...)` that holds the name of a Port instance */
const NAME_PROP = '\x83';

const num = (a: string): number[] => a.trim().split(/\s+/).map(parseHex);

function collect(n: SexpNode, tag: string, out: SexpNode[] = []): SexpNode[] {
  for (const k of n.kids) {
    if (k.tag === tag) out.push(k);
    collect(k, tag, out);
  }
  return out;
}

function parseSymbol(sym: SexpNode): ClfInnerSymbol | null {
  const u = sym.kids.find((k) => k.tag === 'U');
  if (!u) return null;
  const [cls, idx] = u.atoms.trim().split(/\s+/);
  const name = sym.kids.find((k) => k.tag === 'j')?.raw ?? '';
  const pinsNode = sym.kids.find((k) => k.tag === '9');
  const pins = (pinsNode?.kids ?? [])
    .filter((k) => k.tag === '7')
    .map((p) => {
      const w = p.kids.find((k) => k.tag === 'W');
      const io = p.kids.find((k) => k.tag === '\x88');
      const [x, y] = w ? num(w.atoms) : [0, 0];
      return { name: p.kids.find((k) => k.tag === 'h')?.raw ?? '', io: io ? parseHex(io.atoms) : 0, x, y };
    });
  const e = collect(sym, 'e')[0];
  const blob = e ? (e.kids.find((q) => q.tag === 'r')?.raw ?? e.raw) : undefined;
  return { cls: cls.toUpperCase(), idx: idx ?? '1', name, pins, blob };
}

export function parseClfDevices(text: string): ClfDevice[] {
  const top = parseSexp(text);
  const out: ClfDevice[] = [];
  for (let di = 0; di < top.kids.length; di++) {
    const dev = top.kids[di];
    if (dev.tag !== '\x8e') continue;
    const outerNode = top.kids[di + 1]?.tag === '8' ? top.kids[di + 1] : undefined;
    const outerPins = outerNode?.kids.find((k) => k.tag === '9')?.kids.filter((k) => k.tag === '7').map((p) => p.kids.find((q) => q.tag === 'h')?.raw ?? '');
    const nameNode = dev.kids.find((k) => k.tag === '\x8f');
    const blob = dev.kids.find((k) => k.tag === '\x8b');
    if (!nameNode?.raw || !blob?.raw) continue;
    let doc: SexpNode;
    try {
      doc = parseSexp(blob.raw);
    } catch {
      continue;
    }
    const name = nameNode.raw.trim();
    const pinsNode = doc.kids.find((k) => k.tag === '9');
    const pins: ClfPin[] = (pinsNode?.kids ?? [])
      .filter((k) => k.tag === '7')
      .map((p) => ({ name: p.kids.find((k) => k.tag === 'h')?.raw ?? '', io: parseHex(p.kids.find((k) => k.tag === '\x88')?.atoms ?? '0') }));
    const symbols = doc.kids.filter((k) => k.tag === '8').map(parseSymbol).filter((s): s is ClfInnerSymbol => !!s);
    const sheet = doc.kids.find((k) => k.tag === 'E');
    const instances: ClfInstance[] = [];
    const nets: ClfNet[] = [];
    for (const k of sheet?.kids ?? []) {
      if (k.tag === '<') {
        const w = k.kids.find((q) => q.tag === 'W');
        const x = k.kids.find((q) => q.tag === 'X');
        if (!w || !x) continue;
        const [px, py] = num(w.atoms);
        const [cls, idx] = x.atoms.trim().split(/\s+/);
        const nameProp = k.kids.find((q) => q.tag === NAME_PROP && q.kids.some((g) => g.tag === 'g'));
        instances.push({ id: k.atoms.trim(), cls: cls.toUpperCase(), idx: idx ?? '1', x: px, y: py, name: nameProp?.kids.find((g) => g.tag === 'g')?.raw });
      } else if (k.tag === 'B') {
        const pinsRef: { inst: string; pin: number }[] = [];
        for (const y of collect(k, 'Y')) {
          const [inst, pin] = y.atoms.trim().split(/\s+/);
          pinsRef.push({ inst, pin: parseHex(pin) });
        }
        const segments = collect(k, '=')
          .map((s) => num(s.atoms))
          .filter((a) => a.length >= 4)
          .map((a) => [a[0], a[1], a[2], a[3]] as [number, number, number, number]);
        nets.push({ id: k.atoms.trim(), pins: pinsRef, segments });
      }
    }
    out.push({ name, pins, symbols, instances, nets, outerPins: outerPins && outerPins.length === pins.length && outerPins.every(Boolean) ? outerPins : undefined });
  }
  return out;
}
