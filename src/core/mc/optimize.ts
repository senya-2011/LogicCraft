import type { McGate, McInput, McNetlist, McOutput } from './lower';

/**
 * Optimisation of a flat netlist of NOR cells. Every rewrite keeps the settled value of every output for every input
 * (and the stored values of latches: loops are kept, only equal nets are merged), so it is valid for circuits with
 * feedback too:
 *  - constants: a NOR with a 1 input is 0, 0 inputs are dropped, a NOR without inputs is 1, NOR(x, ~x) = 0;
 *  - double inversion: NOT(NOT x) is x (its receivers and outputs move to x);
 *  - structural hashing: cells with the same set of inputs are one cell;
 *  - OR absorption: m = NOT(NOR(xs)) = OR(xs) feeding only NOR cells that keep <= 3 inputs after taking xs
 *    directly (OR is free in the fan-in of a NOR), so the NOT disappears;
 *  - dead cells: cells that no output depends on.
 * Unconnected nets are 0 and `block` inputs are constants, as in lowerSheet. Macros are not supported (lower with tiles: false).
 */
export interface OptimizeOptions {
  /** OR absorption (default true) */
  absorbOr?: boolean;
}

export interface OptimizeStats {
  before: number;
  after: number;
  passes: number;
  constant: number;
  doubleNot: number;
  merged: number;
  absorbed: number;
  dead: number;
}

interface Cell {
  id: string;
  role: McGate['role'];
  ins: number[];
  out: number;
  alive: boolean;
}

export function optimizeNetlist(nl: McNetlist, opts: OptimizeOptions = {}): { netlist: McNetlist; stats: OptimizeStats } {
  if (nl.macros.length) throw new Error('optimizeNetlist: the netlist has macros (lower it with tiles: false)');
  const absorbOr = opts.absorbOr ?? true;
  const N = nl.netCount;
  const parent = new Int32Array(N);
  for (let i = 0; i < N; i++) parent[i] = i;
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const cst = new Int8Array(N).fill(-1);
  const driven = new Uint8Array(N);
  for (const i of nl.inputs) {
    driven[i.net] = 1;
    if (i.kind === 'block') cst[i.net] = i.initial;
  }
  const cells: Cell[] = nl.gates.map((g) => ({ id: g.id, role: g.role, ins: [...g.inputs], out: g.output, alive: true }));
  const driver = new Int32Array(N).fill(-1);
  cells.forEach((c, i) => {
    driven[c.out] = 1;
    driver[c.out] = i;
  });
  for (const c of cells) for (const n of c.ins) if (!driven[n]) cst[n] = 0;
  const stats: OptimizeStats = { before: cells.length, after: 0, passes: 0, constant: 0, doubleNot: 0, merged: 0, absorbed: 0, dead: 0 };

  const kill = (i: number, value?: 0 | 1) => {
    const c = cells[i];
    c.alive = false;
    driver[c.out] = -1;
    if (value !== undefined) cst[c.out] = value;
  };
  /** cell i is removed, its net becomes the net x */
  const alias = (i: number, x: number) => {
    kill(i);
    parent[cells[i].out] = x;
  };
  const notOf = (x: number): number => {
    const d = driver[x];
    return d >= 0 && cells[d].ins.length === 1 ? find(cells[d].ins[0]) : -1;
  };

  const sweep = (): boolean => {
    let changed = false;
    const strash = new Map<string, number>();
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (!c.alive) continue;
      let ins = [...new Set(c.ins.map(find))];
      if (ins.some((x) => cst[x] === 1)) {
        kill(i, 0);
        stats.constant++;
        changed = true;
        continue;
      }
      ins = ins.filter((x) => cst[x] !== 0);
      if (!ins.length) {
        kill(i, 1);
        stats.constant++;
        changed = true;
        continue;
      }
      if (ins.length > 1 && ins.some((x) => ins.includes(notOf(x)))) {
        kill(i, 0);
        stats.constant++;
        changed = true;
        continue;
      }
      ins.sort((a, b) => a - b);
      if (ins.length !== c.ins.length || ins.some((x, k) => x !== c.ins[k])) {
        c.ins = ins;
        changed = true;
      }
      if (ins.length === 1) {
        const x = notOf(ins[0]);
        if (x >= 0 && x !== c.out && cst[x] === -1) {
          alias(i, x);
          stats.doubleNot++;
          changed = true;
          continue;
        }
      }
      const key = ins.join(',');
      const p = strash.get(key);
      if (p !== undefined && cells[p].alive) {
        alias(i, cells[p].out);
        stats.merged++;
        changed = true;
        continue;
      }
      strash.set(key, i);
    }
    return changed;
  };

  const outputNets = () => {
    const isOut = new Uint8Array(N);
    for (const o of nl.outputs) isOut[find(o.net)] = 1;
    return isOut;
  };

  const absorb = (): boolean => {
    const isOut = outputNets();
    for (const c of cells) if (c.alive) c.ins = [...new Set(c.ins.map(find))].sort((a, b) => a - b);
    const foff = new Int32Array(N + 1);
    for (const c of cells) if (c.alive) for (const n of c.ins) foff[n + 1]++;
    for (let n = 0; n < N; n++) foff[n + 1] += foff[n];
    const fan = new Int32Array(foff[N]);
    const fill = foff.slice();
    cells.forEach((c, i) => c.alive && c.ins.forEach((n) => (fan[fill[n]++] = i)));
    const mod = new Uint8Array(cells.length);
    const read = new Uint8Array(cells.length);
    const stale = new Uint8Array(N);
    let changed = false;
    for (let i = 0; i < cells.length; i++) {
      const not = cells[i];
      if (!not.alive || not.ins.length !== 1 || mod[i] || read[i]) continue;
      const m = not.out;
      if (isOut[m] || stale[m]) continue;
      const d = driver[not.ins[0]];
      if (d < 0 || mod[d]) continue;
      const xs = cells[d].ins;
      if (xs.includes(m)) continue;
      const recv: number[] = [];
      for (let k = foff[m]; k < foff[m + 1]; k++) recv.push(fan[k]);
      if (!recv.length) continue;
      const next: number[][] = [];
      let ok = true;
      for (const r of recv) {
        const rc = cells[r];
        if (!rc.alive || mod[r] || read[r] || r === d) {
          ok = false;
          break;
        }
        const ins = [...new Set([...rc.ins.filter((x) => x !== m), ...xs])].sort((a, b) => a - b);
        if (ins.length > 3 || ins.includes(rc.out)) {
          ok = false;
          break;
        }
        next.push(ins);
      }
      if (!ok) continue;
      recv.forEach((r, k) => {
        cells[r].ins = next[k];
        mod[r] = 1;
      });
      for (const x of xs) stale[x] = 1;
      read[d] = 1;
      mod[i] = 1;
      kill(i);
      stats.absorbed++;
      changed = true;
    }
    return changed;
  };

  const dce = (): boolean => {
    const live = new Uint8Array(cells.length);
    const stack = nl.outputs.map((o) => find(o.net));
    while (stack.length) {
      const d = driver[stack.pop()!];
      if (d < 0 || live[d] || !cells[d].alive) continue;
      live[d] = 1;
      for (const n of cells[d].ins) stack.push(find(n));
    }
    let changed = false;
    cells.forEach((c, i) => {
      if (c.alive && !live[i]) {
        kill(i);
        stats.dead++;
        changed = true;
      }
    });
    return changed;
  };

  for (;;) {
    stats.passes++;
    const a = sweep();
    const b = absorbOr && absorb();
    const c = dce();
    if (!a && !b && !c) break;
  }

  // renumber the nets; constant outputs get an undriven net (0) or a redstone block (1)
  const map = new Map<number, number>();
  let next = 0;
  const id = (n: number) => {
    let k = map.get(n);
    if (k === undefined) {
      k = next++;
      map.set(n, k);
    }
    return k;
  };
  const inputs: McInput[] = nl.inputs.map((i) => ({ ...i, net: id(i.net) }));
  const alive = cells.filter((c) => c.alive);
  for (const c of alive) id(c.out);
  const gates: McGate[] = alive.map((c) => ({ id: c.id, role: c.role, inputs: c.ins.map((n) => id(find(n))), output: id(c.out) }));
  let zero = -1;
  let one = inputs.find((i) => i.kind === 'block' && i.initial === 1)?.net ?? -1;
  const isBlock = new Set(nl.inputs.filter((i) => i.kind === 'block').map((i) => i.net));
  const outputs: McOutput[] = nl.outputs.map((o) => {
    const n = find(o.net);
    if (cst[n] === 0 && !isBlock.has(n)) return { ...o, net: zero < 0 ? (zero = next++) : zero };
    if (cst[n] === 1 && !isBlock.has(n)) {
      if (one < 0) {
        one = next++;
        inputs.push({ id: 'VCC', partId: 'VCC', name: 'VCC', kind: 'block', net: one, initial: 1 });
      }
      return { ...o, net: one };
    }
    return { ...o, net: id(n) };
  });
  stats.after = gates.length;
  return {
    netlist: { netCount: next, macros: [], modules: new Map(), inputs, outputs, gates, warnings: [...nl.warnings], errors: [...nl.errors] },
    stats,
  };
}
