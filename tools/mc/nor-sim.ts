// Event-driven simulator of a flat netlist of NOR cells (McNetlist without macros); keeps its state between settles,
// so latches and flip-flops work (inputs change, then settle()).
import type { McNetlist } from '../../src/core/mc/lower';

export class NorSim {
  readonly v: Uint8Array;
  private readonly gin: Int32Array;
  private readonly goff: Int32Array;
  private readonly gout: Int32Array;
  private readonly foff: Int32Array;
  private readonly fan: Int32Array;
  private readonly forced: Uint8Array;
  private readonly queue: Int32Array;
  private readonly inQ: Uint8Array;
  private qHead = 0;
  private qLen = 0;
  readonly inputNet = new Map<string, number>();
  readonly outputNet = new Map<string, number>();

  /** inputs and outputs are addressed by `key` (id or name) */
  constructor(nl: McNetlist, key: 'id' | 'name' = 'id') {
    if (nl.macros.length) throw new Error('NorSim: flatten macros first');
    const G = nl.gates.length;
    this.v = new Uint8Array(nl.netCount);
    this.goff = new Int32Array(G + 1);
    nl.gates.forEach((g, i) => (this.goff[i + 1] = this.goff[i] + g.inputs.length));
    this.gin = new Int32Array(this.goff[G]);
    this.gout = new Int32Array(G);
    const fcount = new Int32Array(nl.netCount + 1);
    nl.gates.forEach((g, i) => {
      this.gout[i] = g.output;
      g.inputs.forEach((n, k) => {
        this.gin[this.goff[i] + k] = n;
        fcount[n + 1]++;
      });
    });
    for (let n = 0; n < nl.netCount; n++) fcount[n + 1] += fcount[n];
    this.foff = fcount.slice();
    this.fan = new Int32Array(this.goff[G]);
    const fill = this.foff.slice();
    nl.gates.forEach((g, i) => g.inputs.forEach((n) => (this.fan[fill[n]++] = i)));
    this.forced = new Uint8Array(nl.netCount);
    for (const i of nl.inputs) {
      this.forced[i.net] = 1;
      this.v[i.net] = i.initial;
      this.inputNet.set(i[key], i.net);
    }
    for (const o of nl.outputs) this.outputNet.set(o[key], o.net);
    this.queue = new Int32Array(G + 1);
    this.inQ = new Uint8Array(G);
    for (let i = 0; i < G; i++) this.push(i);
    // without loops every settle is one pass in topological order
    const driver = new Int32Array(nl.netCount).fill(-1);
    nl.gates.forEach((g, i) => (driver[g.output] = i));
    const indeg = new Int32Array(G);
    nl.gates.forEach((g, i) => g.inputs.forEach((n) => driver[n] >= 0 && !this.forced[n] && indeg[i]++));
    const order: number[] = [];
    for (let i = 0; i < G; i++) if (!indeg[i]) order.push(i);
    for (let k = 0; k < order.length; k++) {
      const out = this.gout[order[k]];
      if (this.forced[out]) continue;
      for (let f = this.foff[out]; f < this.foff[out + 1]; f++) if (--indeg[this.fan[f]] === 0) order.push(this.fan[f]);
    }
    if (order.length === G) this.topo = Int32Array.from(order);
  }
  private topo?: Int32Array;

  private push(g: number): void {
    if (this.inQ[g]) return;
    this.inQ[g] = 1;
    this.queue[(this.qHead + this.qLen) % this.queue.length] = g;
    this.qLen++;
  }
  private touch(net: number): void {
    for (let k = this.foff[net]; k < this.foff[net + 1]; k++) this.push(this.fan[k]);
  }

  set(id: string, value: 0 | 1 | number): void {
    const net = this.inputNet.get(id);
    if (net === undefined) throw new Error(`no input ${id}`);
    const b = value ? 1 : 0;
    if (this.v[net] !== b) {
      this.v[net] = b;
      this.touch(net);
    }
  }
  /** set the 32 inputs `${name}[i]` to the bits of x */
  setWord(name: string, x: number, n = 32): void {
    for (let i = 0; i < n; i++) this.set(`${name}[${i}]`, (x >>> i) & 1);
  }
  get(id: string): number {
    const net = this.outputNet.get(id) ?? this.inputNet.get(id);
    if (net === undefined) throw new Error(`no output ${id}`);
    return this.v[net];
  }
  getWord(name: string, n = 32): number {
    let x = 0;
    for (let i = 0; i < n; i++) x |= this.get(`${name}[${i}]`) << i;
    return x >>> 0;
  }

  /** evaluate until nothing changes; false when it did not settle within `limit` gate evaluations per gate */
  settle(limit = 200): boolean {
    if (this.topo && this.qLen > 0) {
      const { v, gin, goff, gout, forced } = this;
      for (const g of this.topo) {
        let any = 0;
        for (let k = goff[g]; k < goff[g + 1]; k++) any |= v[gin[k]];
        if (!forced[gout[g]]) v[gout[g]] = any ? 0 : 1;
        this.inQ[g] = 0;
      }
      this.qLen = 0;
      return true;
    }
    let budget = limit * this.gout.length + 1000;
    const { v, gin, goff, gout, forced, queue } = this;
    while (this.qLen > 0) {
      if (budget-- <= 0) return false;
      const g = queue[this.qHead];
      this.qHead = (this.qHead + 1) % queue.length;
      this.qLen--;
      this.inQ[g] = 0;
      let any = 0;
      for (let k = goff[g]; k < goff[g + 1]; k++) any |= v[gin[k]];
      const o = any ? 0 : 1;
      const out = gout[g];
      if (!forced[out] && v[out] !== o) {
        v[out] = o;
        this.touch(out);
      }
    }
    return true;
  }
}

/**
 * Timing simulation: every input of every cell sees its net with its own delay (1..maxDelay ticks, random per edge),
 * which models the cell delay and the skew of wires/repeaters; a cell switches as soon as the inputs it sees change
 * (transport delay: glitches propagate). Starts from the settled state of NorSim.
 */
export class TimedSim {
  readonly v: Uint8Array;
  private readonly edgeNet: Int32Array;
  private readonly edgeGate: Int32Array;
  private readonly edgeDelay: Int32Array;
  private readonly seen: Uint8Array;
  private readonly goff: Int32Array;
  private readonly gout: Int32Array;
  private readonly foff: Int32Array;
  private readonly fan: Int32Array;
  private readonly forced: Uint8Array;
  private readonly wheel: number[][];
  private pending = 0;
  private now = 0;
  readonly inputNet = new Map<string, number>();
  readonly outputNet = new Map<string, number>();
  ticks = 0;

  constructor(nl: McNetlist, maxDelay: number, seed = 1) {
    const base = new NorSim(nl);
    if (!base.settle()) throw new Error('TimedSim: no settled start');
    this.v = Uint8Array.from(base.v);
    const G = nl.gates.length;
    this.goff = new Int32Array(G + 1);
    nl.gates.forEach((g, i) => (this.goff[i + 1] = this.goff[i] + g.inputs.length));
    const E = this.goff[G];
    this.edgeNet = new Int32Array(E);
    this.edgeGate = new Int32Array(E);
    this.edgeDelay = new Int32Array(E);
    this.seen = new Uint8Array(E);
    this.gout = new Int32Array(G);
    const r = rng(seed);
    const fcount = new Int32Array(nl.netCount + 1);
    nl.gates.forEach((g, i) => {
      this.gout[i] = g.output;
      g.inputs.forEach((n, k) => {
        const e = this.goff[i] + k;
        this.edgeNet[e] = n;
        this.edgeGate[e] = i;
        this.edgeDelay[e] = 1 + (r() % maxDelay);
        this.seen[e] = this.v[n];
        fcount[n + 1]++;
      });
    });
    for (let n = 0; n < nl.netCount; n++) fcount[n + 1] += fcount[n];
    this.foff = fcount.slice();
    this.fan = new Int32Array(E);
    const fill = this.foff.slice();
    for (let e = 0; e < E; e++) this.fan[fill[this.edgeNet[e]]++] = e;
    this.forced = new Uint8Array(nl.netCount);
    for (const i of nl.inputs) {
      this.forced[i.net] = 1;
      this.inputNet.set(i.id, i.net);
    }
    for (const o of nl.outputs) this.outputNet.set(o.id, o.net);
    this.wheel = Array.from({ length: maxDelay + 1 }, () => []);
  }

  private changed(net: number): void {
    const val = this.v[net];
    for (let k = this.foff[net]; k < this.foff[net + 1]; k++) {
      const e = this.fan[k];
      this.wheel[(this.now + this.edgeDelay[e]) % this.wheel.length].push(e, val);
      this.pending++;
    }
  }
  set(id: string, value: number): void {
    const net = this.inputNet.get(id)!;
    const b = value ? 1 : 0;
    if (this.v[net] !== b) {
      this.v[net] = b;
      this.changed(net);
    }
  }
  setWord(name: string, x: number, n = 32): void {
    for (let i = 0; i < n; i++) this.set(`${name}[${i}]`, (x >>> i) & 1);
  }
  getWord(name: string, n = 32): number {
    let x = 0;
    for (let i = 0; i < n; i++) x |= this.v[this.outputNet.get(`${name}[${i}]`)!] << i;
    return x >>> 0;
  }
  /** run until no signal is in flight; false after `maxTicks` (oscillation) */
  settle(maxTicks = 100000): boolean {
    const dirty: number[] = [];
    const mark = new Uint8Array(this.gout.length);
    for (let t = 0; this.pending > 0; t++) {
      if (t >= maxTicks) return false;
      this.now++;
      this.ticks++;
      const bucket = this.wheel[this.now % this.wheel.length];
      for (let k = 0; k < bucket.length; k += 2) {
        const e = bucket[k];
        this.seen[e] = bucket[k + 1];
        const g = this.edgeGate[e];
        if (!mark[g]) {
          mark[g] = 1;
          dirty.push(g);
        }
      }
      this.pending -= bucket.length / 2;
      bucket.length = 0;
      for (const g of dirty) {
        mark[g] = 0;
        let any = 0;
        for (let e = this.goff[g]; e < this.goff[g + 1]; e++) any |= this.seen[e];
        const o = any ? 0 : 1;
        const out = this.gout[g];
        if (!this.forced[out] && this.v[out] !== o) {
          this.v[out] = o;
          this.changed(out);
        }
      }
      dirty.length = 0;
    }
    return true;
  }
}

/** deterministic PRNG (xorshift32) */
export function rng(seed = 1): () => number {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x;
  };
}

/** random input vectors: the outputs of `b` must equal those of `a` (inputs and outputs matched by `key`); null = equivalent */
export function checkCombinational(a: McNetlist, b: McNetlist, vectors = 200, seed = 7, key: 'id' | 'name' = 'id'): string | null {
  const sa = new NorSim(a, key);
  const sb = new NorSim(b, key);
  const ins = a.inputs.filter((i) => i.kind !== 'block').map((i) => i[key]);
  const rnd = rng(seed);
  for (let v = 0; v < vectors; v++) {
    for (const id of ins) {
      const x = rnd() & 1;
      sa.set(id, x);
      if (sb.inputNet.has(id)) sb.set(id, x);
    }
    if (!sa.settle() || !sb.settle()) return `vector ${v}: did not settle`;
    for (const o of a.outputs) if (sa.get(o[key]) !== sb.get(o[key])) return `vector ${v}: output ${o[key]} differs`;
  }
  return null;
}

/** the same input sequence on both netlists (state kept between steps); outputs compared after step `from` */
export function checkSequential(a: McNetlist, b: McNetlist, steps: Iterable<Record<string, number>>, from = 0): string | null {
  const sa = new NorSim(a);
  const sb = new NorSim(b);
  sa.settle();
  sb.settle();
  let k = 0;
  for (const st of steps) {
    for (const [id, x] of Object.entries(st)) {
      sa.set(id, x);
      sb.set(id, x);
    }
    if (!sa.settle() || !sb.settle()) return `step ${k}: did not settle`;
    if (k >= from) for (const o of a.outputs) if (sa.get(o.id) !== sb.get(o.id)) return `step ${k}: output ${o.id} differs`;
    k++;
  }
  return null;
}
