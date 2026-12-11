// SHA-256 as a netlist of NOR cells (McNetlist), built directly (without a LogicCraft sheet).
// Bit 0 of every word is the least significant bit; words are lists of nets.
import type { McGate, McInput, McInputKind, McNetlist, McOutput, McRole } from '../../src/core/mc/lower';

export type Word = number[];

export interface GateTag {
  /** block of the circuit ('round.S1', 'reg.W', 'krom', ...) */
  blk: string;
  /** bit of the 32-bit slice the gate belongs to (-1 = none) */
  bit: number;
}

export interface ShaNetlist extends McNetlist {
  /** block and bit of every gate, by gate id */
  tags: Map<string, GateTag>;
  /** bit index of every input net that is a bit of a word */
  netBits: Map<number, number>;
}

export const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
export const IV256 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

const ROUND_IN = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

/**
 * exact: the minimum NOR3 templates of the full adder / XOR3 / half adder (8 / 7 / 5 cells), false: classic 9 / 8 / 6;
 * latch: the latches of the flip-flops (see NorBuilder.dff)
 */
export const cellStyle: { exact: boolean; latch: 'sr' | 'sr8' | 'mux' } = { exact: true, latch: 'sr' };

export interface Clocks {
  clk: number;
  nclk: number;
  clk2: number;
}

export class NorBuilder {
  netCount = 0;
  gates: McGate[] = [];
  inputs: McInput[] = [];
  outputs: McOutput[] = [];
  tags = new Map<string, GateTag>();
  netBits = new Map<number, number>();
  blk = '';
  bit = -1;
  role: McRole = 'nor';
  private zeroNet?: number;
  private oneNet?: number;

  net(): number {
    return this.netCount++;
  }
  /** constant 0: a net nothing drives */
  get zero(): number {
    if (this.zeroNet === undefined) this.zeroNet = this.net();
    return this.zeroNet;
  }
  /** constant 1: a redstone block */
  get one(): number {
    if (this.oneNet === undefined) this.oneNet = this.input('VCC', -1, 'block', 1);
    return this.oneNet;
  }
  isConst(n: number): boolean {
    return n === this.zeroNet || n === this.oneNet;
  }
  input(id: string, bit = -1, kind: McInputKind = 'lever', initial: 0 | 1 = 0): number {
    const net = this.net();
    this.inputs.push({ id, partId: id, name: id, kind, net, initial });
    if (bit >= 0) this.netBits.set(net, bit);
    return net;
  }
  inputWord(name: string, n = 32): Word {
    return Array.from({ length: n }, (_, i) => this.input(`${name}[${i}]`, i));
  }
  output(id: string, net: number): void {
    this.outputs.push({ id, partId: id, name: id, net });
  }
  outputWord(name: string, w: Word, n = w.length): void {
    w.slice(0, n).forEach((n, i) => this.output(`${name}[${i}]`, n));
  }
  constWord(v: number, n = 32): Word {
    return Array.from({ length: n }, (_, i) => ((v >>> i) & 1 ? this.one : this.zero));
  }
  /** run `f` with gates tagged as block `blk` */
  in<T>(blk: string, f: () => T): T {
    const [pb, pbit] = [this.blk, this.bit];
    this.blk = blk;
    try {
      return f();
    } finally {
      this.blk = pb;
      this.bit = pbit;
    }
  }
  private as<T>(role: McRole, f: () => T): T {
    const pr = this.role;
    this.role = role;
    try {
      return f();
    } finally {
      this.role = pr;
    }
  }
  /** bit-sliced word: f(i) builds bit i */
  word<T = number>(f: (i: number) => T, n = 32): T[] {
    const w: T[] = [];
    for (let i = 0; i < n; i++) {
      this.bit = i;
      w.push(f(i));
    }
    this.bit = -1;
    return w;
  }

  nor(ins: number[], out?: number): number {
    if (ins.length < 1 || ins.length > 3) throw new Error('NOR cell takes 1..3 inputs');
    const o = out ?? this.net();
    const id = `g${this.gates.length}`;
    this.gates.push({ id, inputs: [...ins], output: o, role: this.role });
    this.tags.set(id, { blk: this.blk, bit: this.bit });
    return o;
  }
  not(a: number, out?: number): number {
    return this.as('not', () => this.nor([a], out));
  }
  or(xs: number[]): number {
    if (xs.length === 1) return xs[0];
    return this.as('or', () => this.not(this.norMany(xs)));
  }
  /** NOR of any number of nets: a tree of NOR3 / OR3 cells */
  norMany(xs: number[]): number {
    if (xs.length <= 3) return this.nor(xs);
    const k = Math.ceil(xs.length / 3);
    const parts = [xs.slice(0, k), xs.slice(k, 2 * k), xs.slice(2 * k)].filter((p) => p.length);
    return this.nor(parts.map((p) => this.or(p)));
  }
  and(xs: number[]): number {
    return this.as('and', () => this.nor(xs.map((x) => this.not(x))));
  }
  /** XNOR of two nets: 4 cells */
  xnor2(a: number, b: number): number {
    return this.as('xor', () => {
      const n1 = this.nor([a, b]);
      return this.nor([this.nor([a, n1]), this.nor([b, n1])]);
    });
  }
  /** 5 cells */
  xor2(a: number, b: number): number {
    return this.as('xor', () => this.not(this.xnor2(a, b)));
  }
  /** a ^ b ^ c: the sum of the full adder, 7 cells (classic xnor(xnor(a, b), c): 8) */
  xor3(a: number, b: number, c: number): number {
    return cellStyle.exact ? this.fa(a, b, c, false).s : this.xnor2(this.xnor2(a, b), c);
  }
  /** XOR of nets, where structurally-zero nets (shifted-in bits) are dropped */
  xorN(xs: number[]): number {
    const v = xs.filter((x) => x !== this.zeroNet);
    if (v.length === 0) return this.zero;
    if (v.length === 1) return v[0];
    if (v.length === 2) return this.xor2(v[0], v[1]);
    if (v.length === 3) return this.xor3(v[0], v[1], v[2]);
    return this.xorN([this.xor3(v[0], v[1], v[2]), ...v.slice(3)]);
  }
  /** e ? f : g = nor(e & ~f, ~e & ~g): 4 cells (3 when ~e is given) */
  ch(e: number, f: number, g: number, ne?: number): number {
    return this.as('and', () => this.nor([this.nor([ne ?? this.not(e), f]), this.nor([e, g])]));
  }
  /** majority = (a|b)(b|c)(a|c): 4 cells */
  maj(a: number, b: number, c: number): number {
    return this.as('or', () => this.nor([this.nor([a, b]), this.nor([b, c]), this.nor([a, c])]));
  }
  /** the two NOR terms of sel ? x : y (the mux is NOR(terms)) */
  muxTerms(sel: number, nsel: number, x: number, y: number): number[] {
    return this.as('and', () => [this.nor([nsel, x]), this.nor([sel, y])]);
  }
  mux(sel: number, nsel: number, x: number, y: number): number {
    return this.as('or', () => this.nor(this.muxTerms(sel, nsel, x, y)));
  }

  /**
   * Full adder. Exact (minimum found by SAT, tools/mc/nor-exact.py): 8 cells, 7 without carry-out; carry-in -> carry-out
   * is 2 cells: n = ~a~b, p = ~ab~c, q = a~b~c, cout = nor(n, p, q);
   * s = nor(~abc, ~c(a == b), a~bc) with ~abc = nor(a, n, p), ~c(a == b) = nor(c, p, q), a~bc = nor(b, n, q).
   * Classic (xnor of xnor, the minimum for 2-input NOR): 9 cells, 8 without carry-out.
   */
  fa(a: number, b: number, c: number, needCo = true): { s: number; co: number } {
    return this.as('xor', () => {
      if (cellStyle.exact) {
        const n = this.nor([a, b]);
        const p = this.nor([a, c, n]);
        const q = this.nor([b, c, n]);
        const co = needCo ? this.as('or', () => this.nor([n, p, q])) : -1;
        const s = this.nor([this.nor([a, n, p]), this.nor([c, p, q]), this.nor([b, n, q])]);
        return { s, co };
      }
      const n1 = this.nor([a, b]);
      const x = this.nor([this.nor([a, n1]), this.nor([b, n1])]);
      const m1 = this.nor([x, c]);
      const s = this.nor([this.nor([x, m1]), this.nor([c, m1])]);
      const co = needCo ? this.as('and', () => this.nor([n1, m1])) : -1;
      return { s, co };
    });
  }
  /** half adder: 5 cells (exact; nb = ~b, p = ~ab, co = nor(nb, p), s = nor(co, nor(a, p))), classic 6; sum only 5 */
  ha(a: number, b: number, needCo = true): { s: number; co: number } {
    return this.as('xor', () => {
      if (cellStyle.exact) {
        const nb = this.not(b);
        const p = this.nor([a, nb]);
        const co = this.as('and', () => this.nor([nb, p]));
        return { s: this.nor([co, this.nor([a, p])]), co };
      }
      const n1 = this.nor([a, b]);
      const n2 = this.nor([a, n1]);
      const n3 = this.nor([b, n1]);
      const s = this.not(this.nor([n2, n3]));
      const co = needCo ? this.as('and', () => this.nor([n1, n2, n3])) : -1;
      return { s, co };
    });
  }
  /** ripple-carry adder; mod 2^n unless `cout` */
  add(x: Word, y: Word, opts: { cin?: number; cout?: boolean } = {}): { s: Word; co?: number } {
    let c = opts.cin;
    const s: Word = [];
    for (let i = 0; i < x.length; i++) {
      this.bit = i;
      const needCo = i < x.length - 1 || !!opts.cout;
      const r = c === undefined ? this.ha(x[i], y[i], needCo) : this.fa(x[i], y[i], c, needCo);
      s.push(r.s);
      c = needCo ? r.co : undefined;
    }
    this.bit = -1;
    return { s, co: opts.cout ? c : undefined };
  }
  add32(x: Word, y: Word): Word {
    return this.add(x, y).s;
  }

  /** the clock nets of a group of flip-flops clocked by `clk` (clk2 = ~~clk, one cell later: for the mux latch) */
  clocks(clk: number): Clocks {
    const nclk = this.not(clk);
    return { clk, nclk, clk2: cellStyle.latch === 'mux' ? this.not(nclk) : -1 };
  }

  /**
   * Master-slave D flip-flop: Q takes D when the master closes and the slave opens (single clk: rising edge).
   * D is a net or the terms of D = NOR(terms) (<= 2 terms, the output of a mux).
   *  - 'sr' (default): gated SR latches with independent set / reset, S = D & E, R = ~D & E: 9 cells (the mux is merged
   *    into the master's set cell), ~Q for free. Closing the latch only drops S and R, so it is glitch-free for any delays.
   *  - 'sr8': R = ~D & E, S = nor(R, ~E): 8 cells, but S -> R is a race when the latch closes (R pulses if ~E comes
   *    late), so it fails with uneven delays.
   *  - 'mux': Q = E ? D : Q = nor(E & ~D, ~E & ~Q), 3 cells per latch: hazards when it opens and closes; not usable.
   */
  dff(d: number | number[], c: Clocks, q = this.net(), qn?: number): { q: number; qn: number } {
    if (cellStyle.latch === 'mux') {
      const dn = typeof d === 'number' ? d : this.nor(d);
      const qm = this.net();
      this.nor([this.nor([c.clk2, dn]), this.nor([c.nclk, qm])], qm); // E = nclk, ~E = clk2
      this.nor([this.nor([c.nclk, qm]), this.nor([c.clk, q])], q); // E = clk, ~E = nclk
      if (qn !== undefined) this.not(q, qn);
      return { q, qn: qn ?? -1 };
    }
    qn ??= this.net();
    const { clk, nclk } = c; // what the master / slave are gated with: ~E of each
    let s: number;
    let r: number;
    if (cellStyle.latch === 'sr8') {
      if (typeof d === 'number') {
        r = this.nor([d, clk]);
        s = this.nor([r, clk]);
      } else {
        s = this.nor([...d, clk]);
        r = this.nor([s, clk]);
      }
    } else if (typeof d === 'number') {
      s = this.nor([this.not(d), clk]); // D & E
      r = this.nor([d, clk]); // ~D & E
    } else {
      s = this.nor([...d, clk]); // D & E
      r = this.nor([this.nor(d), clk]); // ~D & E
    }
    const qm = this.net();
    const qnm = this.net();
    this.nor([r, qnm], qm);
    this.nor([s, qm], qnm);
    const ss = this.nor([qnm, nclk]); // Qm & E
    const rs = this.nor([qm, nclk]); // ~Qm & E
    this.nor([rs, qn], q);
    this.nor([ss, q], qn);
    return { q, qn };
  }

  finish(): ShaNetlist {
    return {
      netCount: this.netCount,
      macros: [],
      modules: new Map(),
      inputs: this.inputs,
      outputs: this.outputs,
      gates: this.gates,
      warnings: [],
      errors: [],
      tags: this.tags,
      netBits: this.netBits,
    };
  }
}

export const rotr = (x: Word, n: number): Word => x.map((_, i) => x[(i + n) % x.length]);
const shr = (b: NorBuilder, x: Word, n: number): Word => x.map((_, i) => (i + n < x.length ? x[i + n] : b.zero));

export function bigSigma0(b: NorBuilder, x: Word): Word {
  return b.word((i) => b.xorN([rotr(x, 2)[i], rotr(x, 13)[i], rotr(x, 22)[i]]));
}
export function bigSigma1(b: NorBuilder, x: Word): Word {
  return b.word((i) => b.xorN([rotr(x, 6)[i], rotr(x, 11)[i], rotr(x, 25)[i]]));
}
export function smallSigma0(b: NorBuilder, x: Word): Word {
  return b.word((i) => b.xorN([rotr(x, 7)[i], rotr(x, 18)[i], shr(b, x, 3)[i]]));
}
export function smallSigma1(b: NorBuilder, x: Word): Word {
  return b.word((i) => b.xorN([rotr(x, 17)[i], rotr(x, 19)[i], shr(b, x, 10)[i]]));
}

/** one compression round: the new a and e (b..d, f..h are the old a..c, e..g); `notE` = ~e when it is at hand (~Q of a flip-flop) */
export function roundCore(b: NorBuilder, s: Word[], w: Word, k: Word, pre = 'round', notE?: Word): { a: Word; e: Word } {
  const [a, bb, c, d, e, f, g, h] = s;
  const S1 = b.in(`${pre}.S1`, () => bigSigma1(b, e));
  const ch = b.in(`${pre}.ch`, () => {
    const ne = notE ?? b.word((i) => b.not(e[i]));
    return b.word((i) => b.ch(e[i], f[i], g[i], ne[i]));
  });
  const t1 = b.in(`${pre}.t1`, () => b.add32(b.add32(b.add32(b.add32(h, S1), ch), k), w));
  const S0 = b.in(`${pre}.S0`, () => bigSigma0(b, a));
  const mj = b.in(`${pre}.maj`, () => b.word((i) => b.maj(a[i], bb[i], c[i])));
  const t2 = b.in(`${pre}.t2`, () => b.add32(S0, mj));
  const na = b.in(`${pre}.a`, () => b.add32(t1, t2));
  const ne = b.in(`${pre}.e`, () => b.add32(d, t1));
  return { a: na, e: ne };
}

/** W_t = s1(W_{t-2}) + W_{t-7} + s0(W_{t-15}) + W_{t-16} */
export function scheduleCore(b: NorBuilder, w2: Word, w7: Word, w15: Word, w16: Word, pre = 'sched'): Word {
  const s1 = b.in(`${pre}.s1`, () => smallSigma1(b, w2));
  const s0 = b.in(`${pre}.s0`, () => smallSigma0(b, w15));
  return b.in(`${pre}.add`, () => b.add32(b.add32(b.add32(s1, w7), s0), w16));
}

/** n-bit ripple adder with Cin and Cout (the same ports as buildRippleAdder: A0.., B0.., Cin -> S0.., Cout) */
export function rippleAdderNl(n: number): ShaNetlist {
  const b = new NorBuilder();
  const A: Word = [];
  const B: Word = [];
  for (let i = 0; i < n; i++) {
    A.push(b.input(`A${i}`, i));
    B.push(b.input(`B${i}`, i));
  }
  const cin = b.input('Cin', 0);
  const r = b.in('add', () => b.add(A, B, { cin, cout: true }));
  r.s.forEach((s, i) => b.output(`S${i}`, s));
  b.output('Cout', r.co!);
  return b.finish();
}

/** 32-bit adder mod 2^32 (the one used inside SHA-256) */
export function add32Nl(): ShaNetlist {
  const b = new NorBuilder();
  const x = b.inputWord('x');
  const y = b.inputWord('y');
  b.outputWord('s', b.in('add', () => b.add32(x, y)));
  return b.finish();
}

/** one round combinationally: inputs a..h, W, K (inputs, or the constant `k`); outputs A..H (the new a..h) */
export function sha256RoundNl(opts: { k?: number } = {}): ShaNetlist {
  const b = new NorBuilder();
  const s = ROUND_IN.map((n) => b.inputWord(n));
  const w = b.inputWord('W');
  const k = opts.k === undefined ? b.inputWord('K') : b.constWord(opts.k);
  const r = roundCore(b, s, w, k);
  const next = [r.a, s[0], s[1], s[2], r.e, s[4], s[5], s[6]];
  next.forEach((x, i) => b.outputWord(ROUND_IN[i].toUpperCase(), x));
  return b.finish();
}

/** one step of the message schedule: inputs w2, w7, w15, w16 (W_{t-2}, ...); output W */
export function sha256ScheduleStepNl(): ShaNetlist {
  const b = new NorBuilder();
  const [w2, w7, w15, w16] = ['w2', 'w7', 'w15', 'w16'].map((n) => b.inputWord(n));
  b.outputWord('W', scheduleCore(b, w2, w7, w15, w16));
  return b.finish();
}

/** 6->64 decoder from the round counter (Q and ~Q of its flip-flops), then every bit of K_t as OR (or NOR) of minterms */
export function kRom(b: NorBuilder, q: Word, qn: Word): Word {
  return b.in('krom', () => {
    const pre = (j0: number) => Array.from({ length: 8 }, (_, v) => b.nor([0, 1, 2].map((j) => ((v >> j) & 1 ? qn[j0 + j] : q[j0 + j]))));
    const lo = pre(0);
    const hi = pre(3);
    const nlo = lo.map((x) => b.not(x));
    const nhi = hi.map((x) => b.not(x));
    const m = Array.from({ length: 64 }, (_, t) => b.nor([nlo[t & 7], nhi[t >> 3]]));
    return b.word((j) => {
      const ones = m.filter((_, t) => (K256[t] >>> j) & 1);
      const zeros = m.filter((_, t) => !((K256[t] >>> j) & 1));
      return ones.length <= zeros.length ? b.or(ones) : b.norMany(zeros);
    });
  });
}

export interface IterativeOptions {
  /** K_t from a ROM addressed by the round counter (default) or from 32 input levers K[0..31] */
  kRom?: boolean;
  /** bitcoin double hash: input sel2 loads W from the digest (with padding) and the state from IV */
  bitcoin?: boolean;
  /**
   * H += state in 4 clocks with 2 adders (default) instead of 1 clock with 8: H0..H3 and H4..H7 are rings,
   * the state shifts d <- c <- b <- a and h <- g <- f <- e by itself (the round does it), so d and h meet H3..H0, H7..H4.
   */
  serialFinal?: boolean;
  /**
   * two non-overlapping clock phases phi1 (masters open) and phi2 (slaves open) instead of one clk (default true).
   * With one clk a flip-flop is correct only while the clock skew is smaller than the shortest data path (b <- a and the
   * W shift have none), which redstone wires do not guarantee; with phi1 / phi2 any skew is fine.
   */
  twoPhase?: boolean;
  /** also output the round counter (6 bits) as lamps `round[0..5]`: the round being computed, in binary */
  roundLamps?: boolean;
}

/**
 * Iterative SHA-256: one round + one schedule step reused 64 clocks.
 * Registers (master-slave flip-flops, rising edge of clk): state a..h, W shift register W[0..15] (round t uses W[0]),
 * H[0..7], round counter (6 bits, addresses K).
 * Protocol (inputs change while clk = 0, then a clk pulse; two-phase: phi1 pulse, then phi2 pulse):
 *  initH=1 -> H = IV;  load=1 + M0..M15 -> state = H, W = M, counter = 0;  64 plain pulses -> 64 rounds;
 *  fin=1 -> H += state (serialFinal: 4 pulses with fin=1).  Bitcoin: load=1, sel2=1, initH=1 -> W = pad(H), state = IV, H = IV.
 */
export function sha256IterativeNl(opts: IterativeOptions = {}): ShaNetlist {
  const useRom = opts.kRom ?? true;
  const serial = opts.serialFinal ?? true;
  const sr = cellStyle.latch !== 'mux';
  const twoPhase = opts.twoPhase ?? true;
  if (twoPhase && !sr) throw new Error('two-phase clock: SR latches only');
  const b = new NorBuilder();
  const clk = twoPhase ? b.input('phi1') : b.input('clk');
  const phi2 = twoPhase ? b.input('phi2') : -1;
  const load = b.input('load');
  const fin = b.input('fin');
  const initH = b.input('initH');
  const sel2 = opts.bitcoin ? b.input('sel2') : -1;
  const M = Array.from({ length: 16 }, (_, i) => b.inputWord(`M${i}`));
  const Kin = useRom ? undefined : b.inputWord('K');

  type Reg = { q: Word; qn: Word | undefined };
  const regs = (n: number, bits = 32, needQn = false): Reg[] =>
    Array.from({ length: n }, () => ({
      q: Array.from({ length: bits }, () => b.net()),
      qn: sr || needQn ? Array.from({ length: bits }, () => b.net()) : undefined,
    }));
  const st = regs(8).map((r, i) => (i === 4 ? regs(1, 32, true)[0] : r));
  const W = regs(16);
  const R = regs(8);
  const [cnt] = regs(1, 6, true);
  /** register of H_i: in the serial rings R0..R3 hold H3..H0 and R4..R7 hold H7..H4 */
  const L = (i: number) => (!serial ? i : i < 4 ? 3 - i : 11 - i);
  const Hq = (i: number) => R[L(i)].q;

  const ctl = b.in('ctrl', () => {
    // Clocks.clk / .nclk are what the master / slave latches are gated with: ~(master open), ~(slave open)
    const main: Clocks = twoPhase ? { clk: b.not(clk), nclk: b.not(phi2), clk2: -1 } : b.clocks(clk);
    const nload = b.not(load);
    const ninitH = b.not(initH);
    const nsel2 = opts.bitcoin ? b.not(sel2) : -1;
    // H is clocked only on initH / fin
    const nen = b.nor([initH, fin]);
    const hclk: Clocks = twoPhase
      ? { clk: main.clk, nclk: b.not(b.nor([main.nclk, nen])), clk2: -1 } // slaves open on phi2 & (initH | fin)
      : b.clocks(b.nor([main.nclk, nen])); // clk & (initH | fin)
    return { main, nload, ninitH, nsel2, hclk };
  });

  const K = Kin ?? kRom(b, cnt.q, cnt.qn!);
  const r = roundCore(b, st.map((x) => x.q), W[0].q, K, 'round', st[4].qn);
  const w16 = scheduleCore(b, W[14].q, W[9].q, W[1].q, W[0].q);
  const sum = b.in('final', () =>
    serial ? [b.add32(R[0].q, st[3].q), b.add32(R[4].q, st[7].q)] : R.map((h, i) => b.add32(h.q, st[i].q)),
  );

  // state: load ? (bitcoin && sel2 ? IV : H) : next
  const next = [r.a, st[0].q, st[1].q, st[2].q, r.e, st[4].q, st[5].q, st[6].q];
  for (let i = 0; i < 8; i++) {
    const src = opts.bitcoin
      ? b.in('mux.state', () => b.word((j) => b.mux(sel2, ctl.nsel2, b.constWord(IV256[i])[j], Hq(i)[j])))
      : Hq(i);
    const terms = b.in('mux.state', () => b.word((j) => b.muxTerms(load, ctl.nload, src[j], next[i][j])));
    b.in('reg.state', () => b.word((j) => b.dff(terms[j], ctl.main, st[i].q[j], st[i].qn?.[j])));
  }
  // W: load ? (bitcoin && sel2 ? pad(H) : M) : shift
  const pad = (i: number): Word => (i < 8 ? Hq(i) : b.constWord(i === 8 ? 0x80000000 : i === 15 ? 256 : 0));
  for (let i = 0; i < 16; i++) {
    const src = opts.bitcoin ? b.in('mux.W', () => b.word((j) => b.mux(sel2, ctl.nsel2, pad(i)[j], M[i][j]))) : M[i];
    const sh = i < 15 ? W[i + 1].q : w16;
    const terms = b.in('mux.W', () => b.word((j) => b.muxTerms(load, ctl.nload, src[j], sh[j])));
    b.in('reg.W', () => b.word((j) => b.dff(terms[j], ctl.main, W[i].q[j], W[i].qn?.[j])));
  }
  // H: initH ? IV : H + state (serial: the ring shifts, its last register takes head + d / h), clocked on initH / fin
  for (let k = 0; k < 8; k++) {
    const iv = b.constWord(IV256[L(k)]);
    const d = !serial ? sum[k] : k % 4 < 3 ? R[k + 1].q : sum[k >> 2];
    const terms = b.in('mux.H', () => b.word((j) => b.muxTerms(initH, ctl.ninitH, iv[j], d[j])));
    b.in('reg.H', () => b.word((j) => b.dff(terms[j], ctl.hclk, R[k].q[j], R[k].qn?.[j])));
  }
  // round counter: load ? 0 : counter + 1
  b.in('reg.cnt', () => {
    const qn = cnt.qn!;
    let carry = cnt.q[0];
    let ncarry = qn[0];
    for (let j = 0; j < 6; j++) {
      b.bit = j;
      // D = ~load & inc = nor(load, ~inc)
      const ninc = j === 0 ? cnt.q[0] : b.xnor2(cnt.q[j], carry);
      if (j > 0 && j < 5) {
        const c2 = b.nor([qn[j], ncarry]);
        ncarry = b.not(c2);
        carry = c2;
      }
      b.dff([load, ninc], ctl.main, cnt.q[j], qn[j]);
    }
  });
  for (let i = 0; i < 8; i++) b.outputWord(`H${i}`, Hq(i));
  if (opts.roundLamps) b.outputWord('round', cnt.q);
  return b.finish();
}

/** one compression block unrolled: 48 schedule steps, 64 rounds (constant K), H += state */
export function compressUnrolled(b: NorBuilder, H: Word[], M: Word[], pre = ''): Word[] {
  const W = [...M];
  for (let t = 16; t < 64; t++) W.push(scheduleCore(b, W[t - 2], W[t - 7], W[t - 15], W[t - 16], `${pre}sched`));
  let s = H;
  for (let t = 0; t < 64; t++) {
    const r = roundCore(b, s, W[t], b.constWord(K256[t]), `${pre}round`);
    s = [r.a, s[0], s[1], s[2], r.e, s[4], s[5], s[6]];
  }
  return b.in(`${pre}final`, () => H.map((h, i) => b.add32(h, s[i])));
}

/** one block fully unrolled: inputs H0..H7, M0..M15; outputs O0..O7 */
export function sha256UnrolledNl(): ShaNetlist {
  const b = new NorBuilder();
  const H = Array.from({ length: 8 }, (_, i) => b.inputWord(`H${i}`));
  const M = Array.from({ length: 16 }, (_, i) => b.inputWord(`M${i}`));
  compressUnrolled(b, H, M).forEach((w, i) => b.outputWord(`O${i}`, w));
  return b.finish();
}

/** bitcoin double SHA-256 of an 80-byte header (inputs P0..P19, big-endian words), fully unrolled; outputs D0..D7 */
export function bitcoinUnrolledNl(): ShaNetlist {
  const b = new NorBuilder();
  const P = Array.from({ length: 20 }, (_, i) => b.inputWord(`P${i}`));
  const iv = IV256.map((v) => b.constWord(v));
  const h1 = compressUnrolled(b, iv, P.slice(0, 16), 'b1.');
  const blk2 = [...P.slice(16), b.constWord(0x80000000), ...Array.from({ length: 10 }, () => b.constWord(0)), b.constWord(640)];
  const d1 = compressUnrolled(b, h1, blk2, 'b2.');
  const blk3 = [...d1, b.constWord(0x80000000), ...Array.from({ length: 6 }, () => b.constWord(0)), b.constWord(256)];
  compressUnrolled(b, iv, blk3, 'b3.').forEach((w, i) => b.outputWord(`D${i}`, w));
  return b.finish();
}

// ---------- reference (JS) ----------
const rr = (x: number, n: number) => ((x >>> n) | (x << (32 - n))) >>> 0;
export function refRound(s: number[], w: number, k: number): number[] {
  const [a, b, c, d, e, f, g, h] = s;
  const S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
  const ch = (e & f) ^ (~e & g);
  const t1 = (h + S1 + ch + k + w) >>> 0;
  const S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
  const mj = (a & b) ^ (a & c) ^ (b & c);
  const t2 = (S0 + mj) >>> 0;
  return [(t1 + t2) >>> 0, a, b, c, (d + t1) >>> 0, e, f, g];
}
export function refSchedule(w2: number, w7: number, w15: number, w16: number): number {
  const s1 = rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10);
  const s0 = rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3);
  return (s1 + w7 + s0 + w16) >>> 0;
}
export function refCompress(H: number[], M: number[]): number[] {
  const W = [...M];
  for (let t = 16; t < 64; t++) W.push(refSchedule(W[t - 2], W[t - 7], W[t - 15], W[t - 16]));
  let s = [...H];
  for (let t = 0; t < 64; t++) s = refRound(s, W[t], K256[t]);
  return H.map((h, i) => (h + s[i]) >>> 0);
}
