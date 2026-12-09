import type { PFRouting } from './layout-pf';

const FREE = -1;

/**
 * Independent check of a routing (written without the router's code): every net is a connected tree from its source to all
 * sinks, no node / edge cell (on any level) belongs to two nets, wires stay off blocked cells, the node above the low end
 * of every ramp is air (no wire of any net, not even its own), at most rt.maxRamps (default two) ramps in a row. Returns the problems found.
 */
export function checkRouting(rt: PFRouting): string[] {
  const { W, H, NL } = rt;
  const S = W * H;
  const errs: string[] = [];
  const maxRamps = rt.maxRamps ?? 2;
  const nodeOwner = new Int32Array(NL * S).fill(FREE);
  const edgeOwner = new Int32Array(NL * 2 * S).fill(FREE);
  const airs: { x: number; net: number }[] = [];
  const nodeIdx = (L: number, i: number, j: number) => L * S + j * W + i;
  const edgeIdx = (L: number, i1: number, j1: number, i2: number, j2: number) => {
    const [ia, ja] = i1 + j1 <= i2 + j2 ? [i1, j1] : [i2, j2];
    return L * 2 * S + (j1 === j2 ? 0 : S) + ja * W + ia;
  };
  const takeNode = (net: number, L: number, i: number, j: number) => {
    if (L < 0 || L >= NL || i < 0 || j < 0 || i >= W || j >= H) return void errs.push(`net ${net}: node ${L}/${i},${j} out of the grid`);
    const x = nodeIdx(L, i, j);
    const st = rt.staticNode[x];
    if (st !== FREE && st !== net) errs.push(`net ${net}: wire on a closed node ${L}/${i},${j} (static ${st})`);
    if (nodeOwner[x] !== FREE && nodeOwner[x] !== net) errs.push(`node ${L}/${i},${j} belongs to nets ${nodeOwner[x]} and ${net}`);
    nodeOwner[x] = net;
  };
  const takeEdge = (net: number, L: number, a: number[], b: number[]) => {
    const x = edgeIdx(L, a[1], a[2], b[1], b[2]);
    if (rt.staticEdge[x] !== FREE) errs.push(`net ${net}: wire on a closed edge ${L}/${a[1]},${a[2]}-${b[1]},${b[2]}`);
    if (edgeOwner[x] !== FREE) errs.push(`edge ${L}/${a[1]},${a[2]}-${b[1]},${b[2]} used by nets ${edgeOwner[x]} and ${net}`);
    edgeOwner[x] = net;
  };
  for (const n of rt.nets) {
    const segs = rt.segs.get(n.id) ?? [];
    const key = (s: number[]) => `${s[0]},${s[1]},${s[2]}`;
    const adj = new Map<string, { to: [number, number, number]; ramp: boolean }[]>();
    const nodes = new Set<string>();
    const touch = (s: [number, number, number]) => {
      if (!nodes.has(key(s))) {
        nodes.add(key(s));
        takeNode(n.id, s[0], s[1], s[2]);
      }
    };
    touch([n.source.lv, n.source.i, n.source.j]);
    for (const s of n.sinks) touch([s.lv, s.i, s.j]);
    for (const s of segs) {
      const { a, b } = s;
      if (Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) !== 1) errs.push(`net ${n.id}: segment ${key(a)}-${key(b)} is not a step`);
      if (Math.abs(a[0] - b[0]) !== (s.ramp ? 1 : 0)) errs.push(`net ${n.id}: segment ${key(a)}-${key(b)} has wrong levels`);
      touch(a);
      touch(b);
      takeEdge(n.id, a[0], a, b);
      if (s.ramp) {
        takeEdge(n.id, b[0], a, b);
        const low = a[0] < b[0] ? a : b;
        const x = nodeIdx(low[0] + 1, low[1], low[2]);
        const st = rt.staticNode[x];
        if (st !== FREE && st !== -(n.id + 3)) errs.push(`net ${n.id}: no air above the ramp at ${key(low)} (static ${st})`);
        airs.push({ x, net: n.id });
      }
      for (const [p, q] of [
        [a, b],
        [b, a],
      ]) {
        const l = adj.get(key(p)) ?? [];
        l.push({ to: q, ramp: s.ramp });
        adj.set(key(p), l);
      }
    }
    // connectivity and ramps in a row, along a depth-first tree from the source (as the block emission walks it)
    const root: [number, number, number] = [n.source.lv, n.source.i, n.source.j];
    const seen = new Set([key(root)]);
    const stack = [{ s: root, ramps: 0 }];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const { to, ramp } of adj.get(key(cur.s)) ?? []) {
        if (seen.has(key(to))) continue;
        seen.add(key(to));
        const ramps = ramp ? cur.ramps + 1 : 0;
        if (maxRamps > 0 && ramps > maxRamps) errs.push(`net ${n.id}: ${ramps} ramps in a row at ${key(to)}`);
        stack.push({ s: to, ramps });
      }
    }
    for (const s of n.sinks) if (!seen.has(key([s.lv, s.i, s.j]))) errs.push(`net ${n.id}: sink ${s.lv}/${s.i},${s.j} is not connected to the source`);
    if (seen.size !== nodes.size) errs.push(`net ${n.id}: ${nodes.size - seen.size} wire nodes are not connected to the source`);
  }
  const airNet = new Map<number, number>();
  for (const { x, net } of airs) {
    if (nodeOwner[x] !== FREE) errs.push(`air above a ramp of net ${net} holds a wire of net ${nodeOwner[x]} (node ${x})`);
    const o = airNet.get(x);
    if (o !== undefined && o !== net) errs.push(`air node ${x} shared by the ramps of nets ${o} and ${net}`);
    airNet.set(x, net);
  }
  return errs;
}
