// SHA-256 and the Bitcoin block-header double hash written in the LogicCraft circuit language (src/core/text/lang.ts).
// Bit 0 of every word is the least significant bit; names look like a0..a31.
import { IV256, K256, refCompress } from '../mc/sha256-netlist';

type Bit = string; // a signal name, or '0' / '1'
export type Word = Bit[];

export class TextBuilder {
  lines: string[] = [];
  private n = 0;
  private cache = new Map<string, Bit>();
  header: string[] = [];

  /** `name = expr`; equal expressions are shared */
  gate(expr: string, hint = '_t'): Bit {
    const hit = this.cache.get(expr);
    if (hit) return hit;
    const name = `${hint}${this.n++}`;
    this.lines.push(`${name} = ${expr}`);
    this.cache.set(expr, name);
    return name;
  }
  not(a: Bit): Bit { return a === '0' ? '1' : a === '1' ? '0' : this.gate(`~${a}`, '_n'); }
  and(a: Bit, b: Bit): Bit { return a === '0' || b === '0' ? '0' : a === '1' ? b : b === '1' ? a : this.gate(`${a} & ${b}`, '_g'); }
  or(a: Bit, b: Bit): Bit { return a === '1' || b === '1' ? '1' : a === '0' ? b : b === '0' ? a : this.gate(`${a} | ${b}`, '_g'); }
  xor(a: Bit, b: Bit): Bit {
    if (a === '0') return b;
    if (b === '0') return a;
    if (a === '1') return this.not(b);
    if (b === '1') return this.not(a);
    return this.gate(`${a} ^ ${b}`, '_x');
  }
  xor3(a: Bit, b: Bit, c: Bit): Bit { return this.xor(this.xor(a, b), c); }
  maj(a: Bit, b: Bit, c: Bit): Bit { return this.or(this.or(this.and(a, b), this.and(a, c)), this.and(b, c)); }
  ch(e: Bit, f: Bit, g: Bit): Bit { return this.xor(this.and(e, f), this.and(this.not(e), g)); }
  add(x: Word, y: Word): Word {
    const out: Word = [];
    let c: Bit = '0';
    for (let i = 0; i < 32; i++) {
      const p = this.xor(x[i], y[i]);
      out.push(this.xor(p, c));
      c = this.or(this.and(x[i], y[i]), this.and(c, p));
    }
    return out;
  }
  inputWord(name: string): Word {
    this.header.push(`in ${Array.from({ length: 32 }, (_, i) => `${name}${i}`).join(', ')}`);
    return Array.from({ length: 32 }, (_, i) => `${name}${i}`);
  }
  constWord(v: number): Word { return Array.from({ length: 32 }, (_, i) => String((v >>> i) & 1)); }
  /** `out name0 = signal` for a word */
  outputWord(name: string, w: Word): void {
    w.forEach((b, i) => this.lines.push(`out ${name}${i} = ${b}`));
  }
  text(title: string): string { return `circuit ${title}\n${this.header.join('\n')}\n${this.lines.join('\n')}\n`; }
}

const rotr = (x: Word, n: number): Word => x.map((_, i) => x[(i + n) % 32]);
const shr = (x: Word, n: number): Word => x.map((_, i) => (i + n < 32 ? x[i + n] : '0'));
const sig = (b: TextBuilder, x: Word, r: [Word, Word, Word]): Word => x.map((_, i) => b.xor3(r[0][i], r[1][i], r[2][i]));
const S0 = (b: TextBuilder, x: Word) => sig(b, x, [rotr(x, 2), rotr(x, 13), rotr(x, 22)]);
const S1 = (b: TextBuilder, x: Word) => sig(b, x, [rotr(x, 6), rotr(x, 11), rotr(x, 25)]);
const s0 = (b: TextBuilder, x: Word) => sig(b, x, [rotr(x, 7), rotr(x, 18), shr(x, 3)]);
const s1 = (b: TextBuilder, x: Word) => sig(b, x, [rotr(x, 17), rotr(x, 19), shr(x, 10)]);

/** one round: [a..h] -> new [a..h] */
export function round(b: TextBuilder, s: Word[], w: Word, k: Word): Word[] {
  const [a, bb, c, d, e, f, g, h] = s;
  const ch = e.map((_, i) => b.ch(e[i], f[i], g[i]));
  const t1 = b.add(b.add(b.add(b.add(h, S1(b, e)), ch), k), w);
  const mj = a.map((_, i) => b.maj(a[i], bb[i], c[i]));
  const t2 = b.add(S0(b, a), mj);
  return [b.add(t1, t2), a, bb, c, b.add(d, t1), e, f, g];
}
export const schedule = (b: TextBuilder, w2: Word, w7: Word, w15: Word, w16: Word): Word => b.add(b.add(b.add(s1(b, w2), w7), s0(b, w15)), w16);

/** the compression function: state (8 words) and the 16 message words -> new state (with the feed-forward addition) */
export function compress(b: TextBuilder, H: Word[], M: Word[]): Word[] {
  const W = [...M];
  for (let t = 16; t < 64; t++) W.push(schedule(b, W[t - 2], W[t - 7], W[t - 15], W[t - 16]));
  let s = H;
  for (let t = 0; t < 64; t++) s = round(b, s, W[t], b.constWord(K256[t]));
  return H.map((h, i) => b.add(h, s[i]));
}

/** one round with the state, W and K as inputs; outputs A..H */
export function roundText(): string {
  const b = new TextBuilder();
  const names = 'abcdefgh'.split('');
  const s = names.map((n) => b.inputWord(n));
  const r = round(b, s, b.inputWord('W'), b.inputWord('K'));
  r.forEach((x, i) => b.outputWord(names[i].toUpperCase(), x));
  return b.text('sha256 round');
}

/** one step of the message schedule */
export function scheduleText(): string {
  const b = new TextBuilder();
  const [w2, w7, w15, w16] = ['w2', 'w7', 'w15', 'w16'].map((n) => b.inputWord(n));
  b.outputWord('W', schedule(b, w2, w7, w15, w16));
  return b.text('sha256 schedule step');
}

/** a whole block: initial state = the standard IV (constants), 16 message words as inputs m0..m15; outputs H0..H7 */
export function blockText(): string {
  const b = new TextBuilder();
  const M = Array.from({ length: 16 }, (_, i) => b.inputWord(`m${i}_`));
  compress(b, IV256.map((v) => b.constWord(v)), M).forEach((x, i) => b.outputWord(`H${i}_`, x));
  return b.text('sha256 block');
}

/* ---------------- Bitcoin ---------------- */

/** the 64 first header bytes are hashed in advance (the midstate), the circuit takes the last 16 bytes: the nonce is an input */
export function midstate(header64: number[]): number[] {
  const M: number[] = [];
  for (let i = 0; i < 16; i++) M.push(((header64[4 * i] << 24) | (header64[4 * i + 1] << 16) | (header64[4 * i + 2] << 8) | header64[4 * i + 3]) >>> 0);
  return refCompress(IV256, M);
}

/**
 * Bitcoin proof of work for one nonce: SHA256(SHA256(header)) with the midstate of the first 64 bytes as a constant.
 * Inputs: nonce0..31 (the 32-bit nonce as it is in the header word, i.e. already byte-swapped by the caller).
 * Outputs: D0_0.. (second hash, words), and `hit` = the top `zeroBits` bits of the reversed hash are zero.
 */
export function bitcoinText(header76: number[], zeroBits = 16): string {
  const b = new TextBuilder();
  const mid = midstate(header76.slice(0, 64));
  const word = (o: number) => (((header76[o] << 24) | (header76[o + 1] << 16) | (header76[o + 2] << 8) | header76[o + 3]) >>> 0);
  const nonce = b.inputWord('nonce');
  // block 2 of the first hash: merkle tail, time, bits, nonce, then the padding of an 80-byte message (bit length 640)
  const M1: Word[] = [b.constWord(word(64)), b.constWord(word(68)), b.constWord(word(72)), nonce, b.constWord(0x80000000), ...Array.from({ length: 10 }, () => b.constWord(0)), b.constWord(640)];
  const h1 = compress(b, mid.map((v) => b.constWord(v)), M1);
  // the second hash: a 32-byte message plus padding (bit length 256)
  const M2: Word[] = [...h1, b.constWord(0x80000000), ...Array.from({ length: 6 }, () => b.constWord(0)), b.constWord(256)];
  const h2 = compress(b, IV256.map((v) => b.constWord(v)), M2);
  h2.forEach((w, i) => b.outputWord(`D${i}_`, w));
  // the hash is shown byte-reversed, so its leading zeros are the top bits of the LAST bytes: byte 31 = bits 0..7 of word 7, byte 30 = bits 8..15, ...
  const z: Bit[] = [];
  for (let k = 0; k < zeroBits; k++) z.push(h2[7][8 * Math.floor(k / 8) + (7 - (k % 8))]);
  const any = z.reduce((acc, x) => b.or(acc, x), '0');
  b.lines.push(`out hit = ${b.not(any)}`);
  return b.text('bitcoin double sha256');
}
