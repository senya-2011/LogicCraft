/**
 * Minimal structural parser for the LogicWorks .cct / .clf container.
 *
 * The file is a tree of `(<tag><atoms> (child)...)` nodes.  Three kinds of
 * leaves carry length-prefixed raw bytes that may contain parentheses:
 *   (g<hexlen> "<bytes>)   (j..)  (h..)   strings
 *   (r<hexlen> <bytes>)                   binary blobs
 *   (\x8f<hexlen> "<bytes padded to 32>)  (library files only)
 *   (\x8b<hexlen>"<nested document>)       (7400DEVS: a whole circuit inside a part)
 * Text is handled as a latin1 string (one char == one byte).
 */
export interface SexpNode {
  tag: string;
  /** offset of the opening paren */
  start: number;
  /** offset just after the closing paren */
  end: number;
  /** concatenated bare text between children (numbers, flags) */
  atoms: string;
  kids: SexpNode[];
  /** payload of a length-prefixed leaf */
  raw?: string;
}

const HEXLEN = / ?([0-9A-F]+) ("?)/y;
/** (\x8b<hexlen>"…) has no space before the quote */
const HEXLEN_NOSPACE = /([0-9A-F]+)(")/y;

export function parseSexp(s: string, at = 0): SexpNode {
  if (s.charCodeAt(at) !== 0x28) throw new Error(`cct: '(' expected at ${at}`);
  let i = at + 1;
  const tag = s[i++];
  const node: SexpNode = { tag, start: at, end: at, atoms: '', kids: [] };
  if (tag === 'g' || tag === 'j' || tag === 'h' || tag === 'r' || tag === '\x8f' || tag === '\x8b') {
    const re = tag === '\x8b' ? HEXLEN_NOSPACE : HEXLEN;
    re.lastIndex = i;
    const m = re.exec(s);
    if (m && (tag === 'r' || m[2] === '"')) {
      const len = parseInt(m[1], 16);
      const st = i + m[0].length;
      const size = tag === '\x8f' ? Math.max(32, len) : len;
      node.raw = s.slice(st, st + size);
      i = st + size;
      if (s.charCodeAt(i) !== 0x29) throw new Error(`cct: ')' expected after ${tag} leaf at ${i}`);
      node.end = i + 1;
      return node;
    }
  }
  let cur = '';
  for (;;) {
    if (i >= s.length) throw new Error('cct: unexpected end of data');
    const c = s.charCodeAt(i);
    if (c === 0x28) {
      node.atoms += cur;
      cur = '';
      const k = parseSexp(s, i);
      node.kids.push(k);
      i = k.end;
    } else if (c === 0x29) {
      node.atoms += cur;
      node.end = i + 1;
      return node;
    } else {
      cur += s[i];
      i++;
    }
  }
}

export function kidsOf(n: SexpNode, tag: string): SexpNode[] {
  return n.kids.filter((k) => k.tag === tag);
}

export function firstKid(n: SexpNode, tag: string): SexpNode | undefined {
  return n.kids.find((k) => k.tag === tag);
}

/** signed hex as written in the file: `-1F2C` */
export function parseHex(v: string): number {
  const t = v.trim();
  return t.startsWith('-') ? -parseInt(t.slice(1), 16) : parseInt(t, 16);
}

export function toHex(n: number): string {
  const v = Math.round(n);
  return v < 0 ? `-${(-v).toString(16).toUpperCase()}` : v.toString(16).toUpperCase();
}
