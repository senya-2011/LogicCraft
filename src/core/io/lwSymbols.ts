/**
 * LogicWorks symbol library (.clf, "F1" dialect) -> symbol blocks embedded in a
 * LogicWorks 4 .cct file ("F4" dialect).  The conversion is purely structural and
 * is verified byte-for-byte against symbols found in files saved by LogicWorks.
 */
import { firstKid, kidsOf, parseSexp, type SexpNode } from './cctSexp';

export interface LwPin {
  name: string;
  x: number;
  y: number;
  /** 0 input, 1 output, 3 tri-state / bidirectional output (as stored) */
  io: number;
}

export interface LwSymbol {
  name: string;
  lib: string;
  cls: string;
  /** complete `(8 ... )` block of a .cct; `@@IDX@@` is replaced by the per-file symbol index */
  block: string;
  pins: LwPin[];
}

export interface LwSymbolDb {
  version: 1;
  libs: Record<string, { path: string; date: string }>;
  symbols: LwSymbol[];
}

export const LIB_PATH = 'd:\\utm\\logicworks 4.0\\program\\../Libs\\';
/** `LibDate` values seen in real files; unknown libraries fall back to the first one */
export const LIB_DATES: Record<string, string> = {
  'Simulation Gates.clf': '928326084',
  'Simulation IO.clf': '938964190',
  'Simulation Logic.clf': '951573750',
};
export const DEFAULT_LIB_DATE = '928326084';

const hex = (n: number) => n.toString(16).toUpperCase();
const strProp = (key: string, value: string) =>
  `(\x83(\x85(g${hex(key.length)} "${key}))(G8000)(g${hex(value.length)} "${value}))`;

function signed(v: string): number {
  const t = v.trim();
  return t.startsWith('-') ? -parseInt(t.slice(1), 16) : parseInt(t, 16);
}

export function convertClfBlock(src: string, node: SexpNode, lib: string): LwSymbol | null {
  const nameNode = firstKid(node, '\x8f');
  const idNode = firstKid(node, 'l');
  const clsNode = firstKid(node, 'w');
  const gfx = firstKid(node, 'c');
  const bbox = firstKid(node, '\x9b');
  const pinsNode = firstKid(node, '9');
  if (!nameNode || !idNode || !clsNode || !gfx || !bbox || !pinsNode) return null;
  const len = parseInt(/^ ?([0-9A-F]+)/.exec(src.slice(nameNode.start + 2, nameNode.start + 12))?.[1] ?? '0', 16);
  const name = (nameNode.raw ?? '').slice(0, len);
  const cls = clsNode.atoms.trim();
  const mNode = firstKid(node, 'm');
  const bb = bbox.atoms.trim().split(/\s+/);
  if (bb.length !== 4) return null;
  let out = `(8(l${idNode.atoms.trim()})`;
  if (mNode) out += `(m${mNode.atoms.trim()})`;
  out += `(j${hex(name.length)} "${name})(U${cls} @@IDX@@)`;
  out += src.slice(gfx.start, gfx.end);
  out += `(\x9b${bb[1]} ${bb[0]} ${bb[3]} ${bb[2]})`;
  for (const k of node.kids) if (k.tag === '\x83') out += src.slice(k.start, k.end);
  const date = LIB_DATES[lib] ?? DEFAULT_LIB_DATE;
  out += strProp('LibType', name);
  out += strProp('LibName', lib);
  out += strProp('LibPath', LIB_PATH);
  out += strProp('LibDate', date);
  out += strProp('LibOS', 'Windows');
  out += `(9${pinsNode.atoms.trim()}`;
  const pins: LwPin[] = [];
  for (const p of kidsOf(pinsNode, '\x88')) {
    const a = p.atoms.trim().split(/\s+/);
    const [x, y, io, side] = [signed(a[0]), signed(a[1]), parseInt(a[2], 16), parseInt(a[3], 16)];
    const h = firstKid(p, 'h');
    if (!h) return null;
    const len95 = firstKid(p, '\x95')?.atoms.trim() ?? '8C';
    let rec = `(7(W${a[0]} ${a[1]})(\x88${a[2]})`;
    if (side !== 3) rec += `(I${a[3]})`;
    rec += `(\x95${len95})` + src.slice(h.start, h.end);
    for (const k of p.kids) if (k.tag === '\x83') rec += src.slice(k.start, k.end);
    rec += ')';
    out += rec;
    pins.push({ name: h.raw ?? '', x, y, io });
  }
  out += '))';
  return { name, lib, cls, block: out, pins };
}

/** Parse one .clf file (latin1 text) into converted symbols. */
export function parseClf(text: string, lib: string): LwSymbol[] {
  const top = parseSexp(text, 0);
  const out: LwSymbol[] = [];
  for (const k of top.kids) {
    if (k.tag !== '8') continue;
    const sym = convertClfBlock(text, k, lib);
    if (sym) out.push(sym);
  }
  return out;
}
