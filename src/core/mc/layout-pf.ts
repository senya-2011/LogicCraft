import { countGates, evalNetlist, type McInput, type McNetlist, type McRole } from './lower';
import { AIR, blockString, dustConnections, isSolidName, VoxelGrid } from './voxel';

/**
 * Placement, routing and block emission of the redstone circuit.
 *
 * Geometry (all verified on a real 1.21 server, see tools/mc/lab.mjs):
 *  - routing nodes sit on a grid with a pitch of 2 blocks; the cell between two neighbouring nodes is an "edge" cell,
 *    the cells between four nodes stay empty, so dust of different nets never touches;
 *  - level 0: dust at y=1 on the floor (y=0); level 1: dust at y=3 on a block at y=2. A wire of level 1 may cross
 *    level 0 wires at nodes. A ramp (stair) on one edge changes the level: dust at y=1 -> y=2 -> y=3;
 *  - a NOR cell is a solid block on a node; up to three input wires end in the edge cells next to the block (W,N,S),
 *    a redstone torch on the east face (the edge cell E) is the output, the output net starts at the node behind it;
 *  - devices (lever, button, powered block, lamp) sit on a node and use one edge cell to the net.
 */
const STONE = 'minecraft:stone';
/** colours (concrete) of the gate blocks: the same colours as in the LogicCraft logo */
export const ROLE_COLOR: Record<McRole, string> = { and: 'yellow', or: 'purple', xor: 'orange', not: 'lime', nor: 'light_gray' };
/** colours of the blocks that carry the wires of level 1, 2, ... (level 0 runs on the floor) */
export const LEVEL_COLOR = ['gray', 'light_blue', 'blue', 'magenta', 'pink', 'brown'];
export const FLOOR_COLOR = 'gray';
export const INPUT_COLOR = 'green';
export const OUTPUT_COLOR = 'red';
const FREE = -1;
const BLOCK = -2;

export interface PlacedPort {
  id: string;
  name: string;
  partId: string;
  /** block of the device: the lever / button, or the lamp of an output */
  x: number;
  y: number;
  z: number;
  /** how a lever or button is mounted (on the wall panel: west face; on the floor in tile mode) */
  face?: 'wall' | 'floor';
  facing?: 'west' | 'east';
  /** the lamp that shows the state of a switch */
  lamp?: [number, number, number];
  /** the sign with the name */
  sign?: [number, number, number];
}

export interface LayoutResult {
  grid: VoxelGrid;
  inputs: (PlacedPort & { kind: McInput['kind']; initial: 0 | 1 })[];
  outputs: PlacedPort[];
  stats: { gates: number; repeaters: number; blocks: number; sizeX: number; sizeY: number; sizeZ: number; pitch: number; levels: number; criticalPathTicks: number };
  /** initial value of every net (settled for the initial switch positions) */
  netValues: Uint8Array;
  /** the output torch of every gate (for diagnostics) */
  torches: { x: number; y: number; z: number; net: number }[];
  /** every dust cell with its net (for diagnostics) */
  dustCells: { x: number; y: number; z: number; net: number; conn: string }[];
  /** labels: a sign with the name of every switch and lamp (text is written by the datapack function) */
  signs: { x: number; y: number; z: number; text: string }[];
}

export interface LayoutOptions {
  /** pitch in nodes between gate columns/rows; the exporter tries larger ones when routing fails */
  pitch?: number;
  /** number of wire levels (floors of wires above each other), 2..6; default 4 */
  levels?: number;
  /** colour the blocks by the kind of gate and by wire level (default true) */
  colors?: boolean;
  /** number of floors the gates are spread over (1..12); default: chosen so that the footprint is roughly square */
  floors?: number;
}

interface Item {
  kind: 'in' | 'gate' | 'out' | 'macro';
  idx: number;
  col: number;
  /** node of the block / device (for a macro: its top-left node, the corner of its ring) */
  ni: number;
  nj: number;
  /** wire level of the floor the item stands on (0 = ground) */
  lv: number;
}

interface Net {
  id: number;
  source?: { i: number; j: number; lv: number; kind: 'gate' | 'in' | 'macro' };
  sinks: { i: number; j: number; lv: number }[];
}

const DI = [1, 0, -1, 0];
const DJ = [0, 1, 0, -1];

/** binary min-heap on two parallel typed arrays (no object per entry) */
class Heap {
  private f = new Float64Array(1024);
  private v = new Int32Array(1024);
  size = 0;
  topV = 0;
  clear() {
    this.size = 0;
  }
  push(f: number, v: number) {
    if (this.size === this.f.length) {
      const nf = new Float64Array(this.size * 2);
      nf.set(this.f);
      this.f = nf;
      const nv = new Int32Array(this.size * 2);
      nv.set(this.v);
      this.v = nv;
    }
    const F = this.f;
    const V = this.v;
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p] <= f) break;
      F[i] = F[p];
      V[i] = V[p];
      i = p;
    }
    F[i] = f;
    V[i] = v;
  }
  /** removes the smallest entry; its value is in topV */
  pop() {
    const F = this.f;
    const V = this.v;
    this.topV = V[0];
    const n = --this.size;
    if (n > 0) {
      const f = F[n];
      const v = V[n];
      let i = 0;
      for (;;) {
        let m = 2 * i + 1;
        if (m >= n) break;
        if (m + 1 < n && F[m + 1] < F[m]) m++;
        if (F[m] >= f) break;
        F[i] = F[m];
        V[i] = V[m];
        i = m;
      }
      F[i] = f;
      V[i] = v;
    }
  }
}

/** a routed connection of one net: either a plain edge on one level or a ramp between the levels */
interface Seg {
  /** node a and node b (a = parent side after orientation) with their levels */
  a: [number, number, number];
  b: [number, number, number];
  ramp: boolean;
  repeater?: boolean;
}

class Router {
  readonly W: number;
  readonly H: number;
  /** owner of node (level, i, j): FREE, BLOCK or a net id */
  nodeUse: Int32Array[];
  /** owner of the edge (horizontal then vertical) */
  edgeUse: Int32Array[];
  segs = new Map<number, Seg[]>();
  /** set when a ramp would have to share its low node with a level 1 wire of the same net */
  bad = false;
  readonly NL: number;
  // search state shared by all route() calls (a stamp tells which entries belong to the current search)
  private gArr!: Int32Array;
  private stamp!: Int32Array;
  private prevArr!: Int32Array;
  private prevRamp!: Uint8Array;
  private cur = 0;
  private heap = new Heap();
  constructor(W: number, H: number, NL: number) {
    this.W = W;
    this.H = H;
    this.NL = NL;
    this.nodeUse = Array.from({ length: NL }, () => new Int32Array(W * H).fill(FREE));
    this.edgeUse = Array.from({ length: NL }, () => new Int32Array(2 * W * H).fill(FREE));
  }
  node(i: number, j: number): number {
    return j * this.W + i;
  }
  /** edge id between (i,j) and its neighbour in direction d (0 E, 1 S, 2 W, 3 N) */
  edge(i: number, j: number, d: number): number {
    if (d === 0) return this.node(i, j);
    if (d === 1) return this.W * this.H + this.node(i, j);
    if (d === 2) return this.node(i - 1, j);
    return this.W * this.H + this.node(i, j - 1);
  }
  /** the node above a ramp's low end must stay empty (it may be reserved for the net itself) */
  private upFree(L: number, i: number, j: number, n: number): boolean {
    const u = this.nodeUse[L][this.node(i, j)];
    return u === FREE || u === -(n + 3); // -(n+3): kept free above a terminal of net n for its own ramp
  }
  inb(i: number, j: number): boolean {
    return i >= 0 && j >= 0 && i < this.W && j < this.H;
  }
  /** connect `sink` (a node on level tl) to the already routed part of net n; false when impossible */
  route(n: number, tree: Set<number>, tl: number, ti: number, tj: number): boolean {
    const { W, H } = this;
    const S = W * H;
    const NLS = this.NL * S;
    // a state is (ramps in a row, level, node): a climb needs a flat cell (with a repeater) after two ramps, the signal would die
    const goalNode = tl * S + tj * W + ti;
    if (tree.has(goalNode)) return true;
    if (!this.gArr) {
      const n = 3 * NLS;
      this.gArr = new Int32Array(n);
      this.stamp = new Int32Array(n);
      this.prevArr = new Int32Array(n);
      this.prevRamp = new Uint8Array(n);
    }
    const { gArr, stamp, prevArr, prevRamp, heap } = this;
    const cur = ++this.cur;
    heap.clear();
    const h = (i: number, j: number) => Math.abs(i - ti) + Math.abs(j - tj);
    for (const s0 of tree) {
      gArr[s0] = 0;
      stamp[s0] = cur;
      prevArr[s0] = -1;
      const L = Math.floor(s0 / S);
      const r = s0 - L * S;
      heap.push(h(r % W, Math.floor(r / W)), s0);
    }
    const nodeUse = this.nodeUse;
    const edgeUse = this.edgeUse;
    const NL = this.NL;
    const relax = (from: number, to: number, cost: number, ramp: number, hh: number) => {
      if (stamp[to] === cur && gArr[to] <= cost) return;
      stamp[to] = cur;
      gArr[to] = cost;
      prevArr[to] = from;
      prevRamp[to] = ramp;
      heap.push(cost + hh, to);
    };
    while (heap.size) {
      heap.pop();
      const v = heap.topV;
      const c = Math.floor(v / NLS);
      const vn = v - c * NLS;
      if (vn === goalNode) {
        // walk back to the tree and commit every step
        let at = v;
        for (;;) {
          const pf = prevArr[at];
          if (pf < 0) break;
          this.commit(n, pf % NLS, at % NLS, prevRamp[at] === 1);
          tree.add(at % NLS);
          at = pf;
        }
        tree.add(goalNode);
        return !this.bad;
      }
      const L = Math.floor(vn / S);
      const r = vn - L * S;
      const j = Math.floor(r / W);
      const i = r - j * W;
      const gv = gArr[v];
      const from = prevArr[v];
      const fromR = from < 0 ? -1 : (from % NLS) % S;
      const nuL = nodeUse[L];
      const euL = edgeUse[L];
      for (let d = 0; d < 4; d++) {
        const ni = i + DI[d];
        const nj = j + DJ[d];
        if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const nn = nj * W + ni;
        if (nn === fromR) continue; // never go back over the edge we just used (on another level)
        const e = d === 0 ? r : d === 1 ? S + r : d === 2 ? r - 1 : S + r - W;
        if (euL[e] !== FREE) continue;
        const hh = h(ni, nj);
        // a plain edge cell on level L, a ramp cell uses the two levels it joins
        const o = nuL[nn];
        if (o === FREE || o === n) relax(v, L * S + nn, gv + 1, 0, hh);
        if (c >= 2) continue;
        // ramps to the neighbouring levels: the level above the low end must stay free (air above the dust)
        if (L + 1 < NL && edgeUse[L + 1][e] === FREE && this.upFree(L + 1, i, j, n)) {
          const o2 = nodeUse[L + 1][nn];
          if (o2 === FREE || o2 === n) relax(v, (c + 1) * NLS + (L + 1) * S + nn, gv + 4, 1, hh);
        }
        if (L > 0 && edgeUse[L - 1][e] === FREE && this.upFree(L, ni, nj, n)) {
          const o2 = nodeUse[L - 1][nn];
          if (o2 === FREE || o2 === n) relax(v, (c + 1) * NLS + (L - 1) * S + nn, gv + 4, 1, hh);
        }
      }
    }
    return false;
  }
  commit(n: number, from: number, to: number, ramp: boolean) {
    const S = this.W * this.H;
    const dec = (s: number) => {
      const L = Math.floor(s / S);
      const r = s - L * S;
      return [L, r % this.W, Math.floor(r / this.W)] as [number, number, number];
    };
    const a = dec(from);
    const b = dec(to);
    let d = 0;
    for (; d < 4; d++) if (a[1] + DI[d] === b[1] && a[2] + DJ[d] === b[2]) break;
    const e = this.edge(a[1], a[2], d);
    for (const L of ramp ? [a[0], b[0]] : [a[0]]) {
      if (this.edgeUse[L][e] !== FREE) this.bad = true; // the same cell used twice in one path
      this.edgeUse[L][e] = n;
    }
    this.nodeUse[a[0]][this.node(a[1], a[2])] = n;
    this.nodeUse[b[0]][this.node(b[1], b[2])] = n;
    if (ramp) {
      // the low end needs air above its dust: nobody may use the next level there
      const low = a[0] < b[0] ? a : b;
      const up = this.nodeUse[low[0] + 1][this.node(low[1], low[2])];
      if (up !== FREE && up !== -(n + 3)) this.bad = true;
      if (up === FREE) this.nodeUse[low[0] + 1][this.node(low[1], low[2])] = BLOCK;
    }
    const list = this.segs.get(n) ?? [];
    list.push({ a, b, ramp });
    this.segs.set(n, list);
  }
}

/** tuning of the negotiated-congestion router */
export interface PFOptions {
  /** iterations before the attempt is given up (then the next pitch is tried) */
  maxIter: number;
  /** present-congestion factor of the first iteration and its growth per iteration */
  pf0: number;
  pfMul: number;
  /** history factor: h[r] += hf * overuse after every iteration */
  hf: number;
  /** the A* search window: bbox(tree + sink) +- margin nodes (a full search when the window fails) */
  margin: number;
  /** weight of the A* heuristic (> 1: faster, slightly longer wires; VPR uses 1.2..1.5) */
  astarFac: number;
  /** give up when the best overuse did not improve for this many iterations */
  stall: number;
  /** order of the nets: 'far' routes the longest nets first (on an empty grid), 'near' as the old router */
  order: 'near' | 'far';
  /** search from the sink to the tree: for every sink ('all'), the first one ('first'), the first one when the sink lies in a more crowded spot ('auto') */
  reverse: 'never' | 'auto' | 'first' | 'all';
  /** the present-congestion factor stops growing here (history keeps its weight against it) */
  pfMax: number;
  /** keep the A* search within the floors of the net's terminals +-1 floor (a full search when that fails) */
  levelWindow: boolean;
  /** placement: gate columns by logic depth (the old way) or a grid of slots improved by annealing */
  place: 'columns' | 'grid';
  /** grid: share of the gate slots that hold a gate (the empty ones carry wires) */
  gridUtil: number;
  /** grid: slot pitch in nodes (>= 3: the terminals of neighbours must not collide) */
  gridSlot: number;
  /** grid: number of floors (0: chosen for a roughly cubic bbox, at most 16) and the factor of that choice */
  gridFloors: number;
  gridAspect: number;
  /** grid: annealing moves per placed item, PRNG seed, cost of one floor in nodes, weight of a sink west of its source */
  gridMoves: number;
  gridSeed: number;
  gridFloorCost: number;
  gridBackCost: number;
  /** grid: nets with more pins are left out of the annealing cost */
  gridFanoutCap: number;
  /** grid: start temperature of the annealing in standard deviations of the cost change of a random move (0: greedy local moves only) */
  gridT0: number;
  /** grid: how many of the (util, slot) attempts may be tried */
  gridTries: number;
  /** grid: give up an attempt early (as for >= 500 gates) also on small circuits */
  gridEarlyStop: boolean;
  /** grid: slot pitch along z (0: the same as along x) */
  gridSlotZ: number;
  /** ramps in a row an A* path may take (0: no limit, the search state has no ramp counter; needs repDP) */
  maxRamps: number;
  /** the ramp counter is a label of the node (one search state per node, the count of its best path) instead of a part of the state */
  rampLabel: boolean;
  /** repeaters from the power each node of the routed tree needs (sinks 2, +2 per edge, ramps take none) instead of at power <= 7 */
  repDP: boolean;
  /** count the dust cells that stay unpowered when every source is on (PFDebug.unpowered) */
  checkPower: boolean;
  /** nets with more sinks are routed first and frozen (hard for the others) after the first iteration; 0: off */
  freezeFanout: number;
}

export const PF_DEFAULTS: PFOptions = {
  maxIter: 50,
  pf0: 0.5,
  pfMul: 1.6,
  hf: 0.4,
  margin: 8,
  astarFac: 1.1,
  stall: 15,
  order: 'far',
  reverse: 'first',
  pfMax: 1e4,
  levelWindow: true,
  place: 'columns',
  gridUtil: 0.7,
  gridSlot: 0,
  gridFloors: 0,
  gridAspect: 0.7,
  gridMoves: 1000,
  gridSeed: 1,
  gridFloorCost: 6,
  gridBackCost: 0.5,
  gridFanoutCap: 64,
  gridT0: 3,
  gridTries: 4,
  gridEarlyStop: false,
  gridSlotZ: 0,
  maxRamps: 2,
  rampLabel: false,
  repDP: false,
  checkPower: false,
  freezeFanout: 0,
};

/** counters of one layoutNetlistPF call */
export interface PFAttempt {
  plan: string;
  pitch: number;
  xgap: number;
  module: boolean;
  ok: boolean;
  error?: string;
  ms: number;
  /** placement (grid annealing), block emission and assemble times (the routing is routeMs) */
  placeMs?: number;
  blocksMs?: number;
  assembleMs?: number;
  place?: string;
  routeMs: number;
  astarMs: number;
  astarCalls: number;
  expansions: number;
  fullSearches: number;
  /** first sinks searched from the sink to the source */
  reversed: number;
  iterations: number;
  reroutes: number;
  /** overused resources after every iteration */
  overuse: number[];
  /** time, routed nets and A* expansions of every iteration */
  iterMs: number[];
  iterNets: number[];
  iterExp: number[];
  /** a failed attempt: overused resources (counted per net that uses them) on the nets with > 64 sinks / on all nets */
  bigOver?: number;
  allOver?: number;
  W: number;
  H: number;
  NL: number;
}

/** the routed nets of the top level, for an independent check of the geometry (see route-check.ts) */
export interface PFRouting {
  W: number;
  H: number;
  NL: number;
  /** owner of every node / edge before routing: FREE, BLOCK, a net (terminal) or -(n+3) (kept free above a terminal of n) */
  staticNode: Int32Array;
  staticEdge: Int32Array;
  nets: { id: number; source: { i: number; j: number; lv: number }; sinks: { i: number; j: number; lv: number }[] }[];
  segs: Map<number, { a: [number, number, number]; b: [number, number, number]; ramp: boolean }[]>;
  /** ramps in a row the router allowed (default 2; 0: no limit, the repeaters come from the power each node needs) */
  maxRamps?: number;
}

export interface PFDebug {
  attempts: PFAttempt[];
  totalMs?: number;
  routing?: PFRouting;
  /** the attempt that was taken */
  chosen?: PFAttempt;
  /** checkPower: dust cells left without power when every source is on (0: every sink gets its signal) */
  unpowered?: number;
  /** repDP: the longest run of ramps in a row of the emitted nets */
  maxRampRun?: number;
}

/** costs of the base resources: a plain step = edge + node = 1, a ramp = 2 edges + air + node = 4 (as in Router.route) */
const B_PLAIN = 0.5;
const B_RAMP = 1;

/**
 * Negotiated-congestion router (PathFinder). The resources are the nodes and edges of every level; a ramp also takes the
 * node above its low end (air above the dust). Static owners (BLOCK, terminals, the reserve above a terminal) stay hard,
 * everything else may be shared for a price that grows with the present use and with the history of overuse.
 */
class PFRouter {
  readonly W: number;
  readonly H: number;
  readonly NL: number;
  readonly S: number;
  readonly sNode: Int32Array;
  readonly sEdge: Int32Array;
  /** nets that use a node as a wire / as the air above a ramp, nets on an edge */
  readonly wOcc: Uint16Array;
  readonly aOcc: Uint16Array;
  readonly eOcc: Uint16Array;
  readonly hN: Float32Array;
  readonly hE: Float32Array;
  /** marks of the net being routed (a fresh mark per routed net) */
  private ownW: Int32Array;
  private ownA: Int32Array;
  private ownE: Int32Array;
  /** ramps in a row at which a tree node of the net being routed was reached (a branch continues that count) */
  private cOf: Uint8Array;
  /** cells a net must not use any more: its own path crossed itself there (A* cannot see a conflict inside one path) */
  private ban = new Map<number, { nodes: Set<number>; edges: Set<number> }>();
  private banN: Int32Array;
  private banE: Int32Array;
  private mark = 0;
  pfac: number;
  readonly opt: PFOptions;
  /** the route of every net: tree nodes, used edges and airs, and the steps (from -> to) in commit order */
  routes = new Map<number, { nodes: number[]; edges: number[]; airs: number[]; from: number[]; to: number[]; ramp: number[] }>();
  private gArr: Float64Array;
  private stamp: Int32Array;
  private prevArr: Int32Array;
  private prevRamp: Uint8Array;
  private cLab?: Uint8Array;
  private cur = 0;
  private heap = new Heap();
  stats = { astarMs: 0, astarCalls: 0, expansions: 0, fullSearches: 0, reversed: 0 };
  lastFail?: { i: number; j: number; lv: number };
  constructor(R: Router, opt: PFOptions) {
    const { W, H, NL } = R;
    this.W = W;
    this.H = H;
    this.NL = NL;
    const S = W * H;
    this.S = S;
    this.opt = opt;
    this.pfac = opt.pf0;
    this.sNode = new Int32Array(NL * S);
    this.sEdge = new Int32Array(NL * 2 * S);
    for (let L = 0; L < NL; L++) {
      this.sNode.set(R.nodeUse[L], L * S);
      this.sEdge.set(R.edgeUse[L], L * 2 * S);
    }
    this.wOcc = new Uint16Array(NL * S);
    this.aOcc = new Uint16Array(NL * S);
    this.eOcc = new Uint16Array(NL * 2 * S);
    this.hN = new Float32Array(NL * S);
    this.hE = new Float32Array(NL * 2 * S);
    this.ownW = new Int32Array(NL * S);
    this.ownA = new Int32Array(NL * S);
    this.ownE = new Int32Array(NL * 2 * S);
    this.cOf = new Uint8Array(NL * S);
    this.banN = new Int32Array(NL * S);
    this.banE = new Int32Array(NL * 2 * S);
    const n = (opt.maxRamps > 0 && !opt.rampLabel ? opt.maxRamps + 1 : 1) * NL * S;
    if (opt.rampLabel) this.cLab = new Uint8Array(n);
    this.gArr = new Float64Array(n);
    this.stamp = new Int32Array(n);
    this.prevArr = new Int32Array(n);
    this.prevRamp = new Uint8Array(n);
  }
  ripUp(n: number) {
    const r = this.routes.get(n);
    if (!r) return;
    for (const x of r.nodes) this.wOcc[x]--;
    for (const x of r.airs) this.aOcc[x]--;
    for (const x of r.edges) this.eOcc[x]--;
    this.routes.delete(n);
  }
  /** flat edge index (without the level) between two neighbouring nodes r1, r2 of one level */
  private edgeOf(r1: number, r2: number): number {
    const d = r2 - r1;
    if (d === 1) return r1;
    if (d === -1) return r2;
    if (d === this.W) return this.S + r1;
    return this.S + r2;
  }
  /** route the whole tree of a net from its source to all sinks; false when a sink cannot be reached at all */
  routeNet(net: Net): boolean {
    const { W, S } = this;
    const n = net.id;
    const mark = ++this.mark;
    const rt = { nodes: [] as number[], edges: [] as number[], airs: [] as number[], from: [] as number[], to: [] as number[], ramp: [] as number[] };
    this.routes.set(n, rt);
    const src = net.source!;
    const s0 = src.lv * S + src.j * W + src.i;
    const tree = [s0];
    const bn = this.ban.get(n);
    if (bn) {
      for (const x of bn.nodes) this.banN[x] = mark;
      for (const x of bn.edges) this.banE[x] = mark;
    }
    this.ownW[s0] = mark;
    this.cOf[s0] = 0;
    this.wOcc[s0]++;
    rt.nodes.push(s0);
    let i0 = src.i;
    let i1 = src.i;
    let j0 = src.j;
    let j1 = src.j;
    let l0 = src.lv;
    let l1 = src.lv;
    const sinks = [...net.sinks].sort((a, b) => Math.abs(a.i - src.i) + Math.abs(a.j - src.j) - (Math.abs(b.i - src.i) + Math.abs(b.j - src.j)));
    const m = this.opt.margin;
    // levels: the floors of the terminals +- one floor (K = 3 levels per floor)
    let tl0 = src.lv;
    let tl1 = src.lv;
    for (const t of sinks) {
      tl0 = Math.min(tl0, t.lv);
      tl1 = Math.max(tl1, t.lv);
    }
    const NL = this.NL;
    const wl0 = this.opt.levelWindow ? Math.max(0, tl0 - (tl0 % 3) - 3) : 0;
    const wl1 = this.opt.levelWindow ? Math.min(NL - 1, tl1 - (tl1 % 3) + 5) : NL - 1;
    let seen = 0;
    for (const t of sinks) {
      const goal = t.lv * S + t.j * W + t.i;
      if (this.ownW[goal] === mark) continue;
      const wi0 = Math.max(0, Math.min(i0, t.i) - m);
      const wi1 = Math.min(W - 1, Math.max(i1, t.i) + m);
      const wj0 = Math.max(0, Math.min(j0, t.j) - m);
      const wj1 = Math.min(this.H - 1, Math.max(j1, t.j) + m);
      // a single source: the search may start at the sink (cheaper when the sink is in a crowded spot, e.g. at the panel)
      const mode = this.opt.reverse;
      const rev = mode === 'all' || (tree.length === 1 && (mode === 'first' || (mode === 'auto' && this.crowd(goal) > this.crowd(s0))));
      if (rev) this.stats.reversed++;
      // the target of the heuristic: the sink, or the bbox of the tree when the search starts at the sink
      const tb = rev ? [i0, i1, j0, j1, l0, l1] : [t.i, t.i, t.j, t.j, t.lv, t.lv];
      let ok = false;
      if (!rev && tree.length > 64) {
        // a big tree: a window around the sink that reaches the nearest tree node (only those tree nodes start the search)
        let d = 1e9;
        for (const x of tree) {
          const r = x % S;
          const xi = r % W;
          const dd = Math.abs(xi - t.i) + Math.abs((r - xi) / W - t.j);
          if (dd < d) d = dd;
        }
        const R = d + m;
        ok = this.search(n, mark, tree, goal, rev, tb, Math.max(0, t.i - R), Math.min(W - 1, t.i + R), Math.max(0, t.j - R), Math.min(this.H - 1, t.j + R), wl0, wl1, rt);
      }
      if (!ok) ok = this.search(n, mark, tree, goal, rev, tb, wi0, wi1, wj0, wj1, wl0, wl1, rt);
      if (!ok && (wi0 > 0 || wj0 > 0 || wi1 < W - 1 || wj1 < this.H - 1 || wl0 > 0 || wl1 < NL - 1)) {
        this.stats.fullSearches++;
        ok = this.search(n, mark, tree, goal, rev, tb, 0, W - 1, 0, this.H - 1, 0, NL - 1, rt);
      }
      if (!ok) {
        this.lastFail = t;
        // the banned cells (own crossings of earlier routes) may cut the sink off: forget them and try once more
        if (bn) {
          this.ban.delete(n);
          this.ripUp(n);
          return this.routeNet(net);
        }
        return false;
      }
      i0 = Math.min(i0, t.i);
      i1 = Math.max(i1, t.i);
      j0 = Math.min(j0, t.j);
      j1 = Math.max(j1, t.j);
      // the path may leave the bbox of the terminals: widen it by the new tree nodes
      for (let k = tree.length - 1; k >= seen; k--) {
        const xl = (tree[k] / S) | 0;
        const x = tree[k] - xl * S;
        const xi = x % W;
        const xj = (x - xi) / W;
        if (xl < l0) l0 = xl;
        if (xl > l1) l1 = xl;
        if (xi < i0) i0 = xi;
        if (xi > i1) i1 = xi;
        if (xj < j0) j0 = xj;
        if (xj > j1) j1 = xj;
      }
      seen = tree.length;
    }
    this.banSelfConflicts(n, rt);
    return true;
  }
  /** a path that uses its own air as a wire, or an edge cell twice: ban those cells for the next routes of the net */
  private banSelfConflicts(n: number, rt: { nodes: number[]; edges: number[]; airs: number[] }) {
    const { wOcc, aOcc, eOcc } = this;
    let bn = this.ban.get(n);
    for (let k = 0; k < rt.nodes.length; k++) {
      const x = rt.nodes[k];
      if (wOcc[x] < 2 || rt.nodes.indexOf(x) === k) continue;
      if (!bn) this.ban.set(n, (bn = { nodes: new Set(), edges: new Set() }));
      bn.nodes.add(x);
    }
    for (const x of rt.airs) {
      if (wOcc[x] + aOcc[x] < 2 || !(rt.nodes.includes(x) || rt.airs.indexOf(x) !== rt.airs.lastIndexOf(x))) continue;
      if (!bn) this.ban.set(n, (bn = { nodes: new Set(), edges: new Set() }));
      bn.nodes.add(x);
    }
    for (let k = 0; k < rt.edges.length; k++) {
      const x = rt.edges[k];
      if (eOcc[x] < 2 || rt.edges.indexOf(x) === k) continue;
      if (!bn) this.ban.set(n, (bn = { nodes: new Set(), edges: new Set() }));
      bn.edges.add(x);
    }
  }
  /** how crowded the neighbourhood of a node is (closed nodes, present use and history on its level) */
  private crowd(x: number): number {
    const { W, H, S } = this;
    const L = (x / S) | 0;
    const r = x - L * S;
    const i = r % W;
    const j = (r - i) / W;
    let sum = 0;
    for (let jj = Math.max(0, j - 3); jj <= Math.min(H - 1, j + 3); jj++)
      for (let ii = Math.max(0, i - 3); ii <= Math.min(W - 1, i + 3); ii++) {
        const y = L * S + jj * W + ii;
        sum += (this.sNode[y] !== FREE ? 0.5 : 0) + this.hN[y] + this.pfac * (this.wOcc[y] + this.aOcc[y]);
      }
    return sum;
  }
  /** A* from the tree to the sink `goalSink` (rev: from the sink to any node of the tree); takes the resources of the path */
  private search(n: number, mark: number, tree: number[], goalSink: number, rev: boolean, tb: number[], wi0: number, wi1: number, wj0: number, wj1: number, wl0: number, wl1: number, rt: { nodes: number[]; edges: number[]; airs: number[]; from: number[]; to: number[]; ramp: number[] }): boolean {
    const t0 = performance.now();
    this.stats.astarCalls++;
    const { W, S, NL } = this;
    const NLS = NL * S;
    const S2 = 2 * S;
    const { gArr, stamp, prevArr, prevRamp, heap, sNode, sEdge, wOcc, aOcc, eOcc, hN, hE, ownW, ownA, ownE, cOf, banN, banE } = this;
    const pf = this.pfac;
    const af = this.opt.astarFac;
    const C = this.opt.maxRamps;
    const lab = this.cLab;
    const cur = ++this.cur;
    heap.clear();
    const [ti0, ti1, tj0, tj1, tl0, tl1] = tb;
    // lower bound of the cost to the target box: a ramp costs 4 and moves one node, a plain step 1
    const hOf = (i: number, j: number, L: number) => {
      const mh = (i < ti0 ? ti0 - i : i > ti1 ? i - ti1 : 0) + (j < tj0 ? tj0 - j : j > tj1 ? j - tj1 : 0);
      const dl = L < tl0 ? tl0 - L : L > tl1 ? L - tl1 : 0;
      return af * ((mh > dl ? mh : dl) + 3 * dl);
    };
    for (const s0 of rev ? [goalSink] : tree) {
      const L0 = (s0 / S) | 0;
      const r = s0 - L0 * S;
      const si = r % W;
      const sj = (r - si) / W;
      if (!rev && (si < wi0 || si > wi1 || sj < wj0 || sj > wj1 || L0 < wl0 || L0 > wl1)) continue;
      const c0 = rev || C === 0 ? 0 : cOf[s0];
      const st = lab ? s0 : c0 * NLS + s0;
      if (lab) lab[st] = c0;
      gArr[st] = 0;
      stamp[st] = cur;
      prevArr[st] = -1;
      heap.push(hOf(si, sj, L0), st);
    }
    const reserve = -(n + 3);
    let expansions = 0;
    let found = -1;
    while (heap.size) {
      heap.pop();
      const v = heap.topV;
      const c = lab ? lab[v] : v >= NLS ? (v / NLS) | 0 : 0;
      const vn = lab ? v : v - c * NLS;
      if (rev ? ownW[vn] === mark : vn === goalSink) {
        // joining the tree from below: the ramps in a row before and after the joint add up
        if (!rev || C === 0 || cOf[vn] + c <= C) {
          found = v;
          break;
        }
        continue;
      }
      expansions++;
      const L = (vn / S) | 0;
      const r = vn - L * S;
      const j = (r / W) | 0;
      const i = r - j * W;
      const gv = gArr[v];
      const from = prevArr[v];
      const fromR = from < 0 ? -1 : (from % NLS) % S;
      for (let d = 0; d < 4; d++) {
        const ni = i + DI[d];
        const nj = j + DJ[d];
        if (ni < wi0 || nj < wj0 || ni > wi1 || nj > wj1) continue;
        const nn = nj * W + ni;
        if (nn === fromR) continue; // never go back over the edge we just used (on another level)
        const e = d === 0 ? r : d === 1 ? S + r : d === 2 ? r - 1 : S + r - W;
        const eL = L * S2 + e;
        if (sEdge[eL] !== FREE || ownE[eL] === mark || banE[eL] === mark) continue;
        const ceL = eOcc[eL];
        // plain step on level L
        {
          const tn = L * S + nn;
          const st = sNode[tn];
          // forward: the tree nodes are the sources, passing through one would close a loop the assembly may orient the other way
          if ((st === FREE || st === n) && ownA[tn] !== mark && banN[tn] !== mark && (rev || ownW[tn] !== mark)) {
            const cn = ownW[tn] === mark ? 0 : (B_PLAIN + hN[tn]) * (1 + pf * (wOcc[tn] + aOcc[tn]));
            const g = gv + (B_PLAIN + hE[eL]) * (1 + pf * ceL) + cn;
            if (stamp[tn] !== cur || gArr[tn] > g) {
              stamp[tn] = cur;
              gArr[tn] = g;
              prevArr[tn] = v;
              prevRamp[tn] = 0;
              if (lab) lab[tn] = 0;
              heap.push(g + hOf(ni, nj, L), tn);
            }
          }
        }
        if (C > 0 && c >= C) continue;
        // ramps: both levels of the edge cell, the node above the low end must be air
        for (let up = 0; up < 2; up++) {
          const L2 = up ? L + 1 : L - 1;
          if (L2 < wl0 || L2 > wl1) continue;
          const e2 = L2 * S2 + e;
          if (sEdge[e2] !== FREE || ownE[e2] === mark || banE[e2] === mark) continue;
          const air = up ? (L + 1) * S + r : L * S + nn;
          const sa = sNode[air];
          if ((sa !== FREE && sa !== reserve) || ownW[air] === mark || ownA[air] === mark || banN[air] === mark) continue;
          const tn = L2 * S + nn;
          const st = sNode[tn];
          if ((st !== FREE && st !== n) || ownA[tn] === mark || banN[tn] === mark || (!rev && ownW[tn] === mark)) continue;
          const cn = ownW[tn] === mark ? 0 : (B_RAMP + hN[tn]) * (1 + pf * (wOcc[tn] + aOcc[tn]));
          const g =
            gv + (B_RAMP + hE[eL]) * (1 + pf * ceL) + (B_RAMP + hE[e2]) * (1 + pf * eOcc[e2]) + (B_RAMP + hN[air]) * (1 + pf * (wOcc[air] + aOcc[air])) + cn;
          const to = lab || C === 0 ? tn : (c + 1) * NLS + tn;
          if (stamp[to] !== cur || gArr[to] > g) {
            stamp[to] = cur;
            gArr[to] = g;
            if (lab) lab[to] = c + 1;
            prevArr[to] = v;
            prevRamp[to] = 1;
            heap.push(g + hOf(ni, nj, L2), to);
          }
        }
      }
    }
    this.stats.expansions += expansions;
    if (found >= 0) {
      // the states of the path in the direction of the signal (tree -> sink), then every resource of every step
      const seq: number[] = [];
      for (let at = found; at >= 0; at = prevArr[at]) seq.push(at);
      if (!rev) seq.reverse();
      let c = cOf[seq[0] % NLS];
      for (let k = 1; k < seq.length; k++) {
        const a = seq[k - 1] % NLS;
        const b = seq[k] % NLS;
        const ramp = (rev ? prevRamp[seq[k - 1]] : prevRamp[seq[k]]) === 1;
        c = ramp ? c + 1 : 0;
        const La = (a / S) | 0;
        const Lb = (b / S) | 0;
        const ra = a - La * S;
        const rb = b - Lb * S;
        const e = this.edgeOf(ra, rb);
        for (const L of ramp ? [La, Lb] : [La]) {
          const x = L * S2 + e;
          ownE[x] = mark;
          eOcc[x]++;
          rt.edges.push(x);
        }
        if (ramp) {
          const air = La < Lb ? Lb * S + ra : La * S + rb;
          ownA[air] = mark;
          aOcc[air]++;
          rt.airs.push(air);
        }
        if (ownW[b] !== mark) {
          ownW[b] = mark;
          cOf[b] = c;
          wOcc[b]++;
          rt.nodes.push(b);
          tree.push(b);
        } else {
          // the path comes back to one of its nodes (to restart the count of ramps): a loop, counted as overuse and banned
          wOcc[b]++;
          rt.nodes.push(b);
        }
        rt.from.push(a);
        rt.to.push(b);
        rt.ramp.push(ramp ? 1 : 0);
      }
    }
    this.stats.astarMs += performance.now() - t0;
    return found >= 0;
  }
  /** the route of net n becomes static: no other net may use its nodes, edges and airs any more */
  freeze(n: number) {
    const r = this.routes.get(n);
    if (!r) return;
    for (const x of r.nodes) this.sNode[x] = n;
    for (const x of r.airs) this.sNode[x] = BLOCK;
    for (const x of r.edges) this.sEdge[x] = n;
  }
  /** overused resources the net takes part in */
  overOf(n: number): number {
    const r = this.routes.get(n);
    if (!r) return 0;
    const { wOcc, aOcc, eOcc } = this;
    let k = 0;
    for (const x of r.nodes) if (wOcc[x] + aOcc[x] > 1) k++;
    for (const x of r.airs) if (wOcc[x] + aOcc[x] > 1) k++;
    for (const x of r.edges) if (eOcc[x] > 1) k++;
    return k;
  }
  /** does the net use an overused resource (or a resource twice, e.g. its own air as a wire)? */
  congested(n: number): boolean {
    const r = this.routes.get(n);
    if (!r) return true;
    const { wOcc, aOcc, eOcc } = this;
    for (const x of r.nodes) if (wOcc[x] + aOcc[x] > 1) return true;
    for (const x of r.airs) if (wOcc[x] + aOcc[x] > 1) return true;
    for (const x of r.edges) if (eOcc[x] > 1) return true;
    return false;
  }
  /** count the overused resources and raise their history cost */
  updateHistory(): number {
    const { wOcc, aOcc, eOcc, hN, hE } = this;
    const hf = this.opt.hf;
    let over = 0;
    for (let x = 0; x < wOcc.length; x++) {
      const o = wOcc[x] + aOcc[x];
      if (o > 1) {
        over++;
        hN[x] += hf * (o - 1);
      }
    }
    for (let x = 0; x < eOcc.length; x++) {
      const o = eOcc[x];
      if (o > 1) {
        over++;
        hE[x] += hf * (o - 1);
      }
    }
    return over;
  }
  /** print the overused resources and their nets (MCDEBUG) */
  dumpOveruse(order: Net[]) {
    const { W, S, wOcc, aOcc, eOcc } = this;
    const who = (pred: (r: { nodes: number[]; edges: number[]; airs: number[] }) => boolean) => order.filter((n) => { const r = this.routes.get(n.id); return r && pred(r); }).map((n) => n.id);
    for (let x = 0; x < wOcc.length; x++) if (wOcc[x] + aOcc[x] > 1) {
      const L = (x / S) | 0, r = x % S;
      console.log(`  node L${L} ${r % W},${(r / W) | 0} wire ${wOcc[x]} air ${aOcc[x]} nets`, who((q) => q.nodes.includes(x) || q.airs.includes(x)).join(','), 'hist', this.hN[x].toFixed(1));
    }
    for (let x = 0; x < eOcc.length; x++) if (eOcc[x] > 1) {
      const L = (x / (2 * S)) | 0, e = x % (2 * S), r = e % S;
      console.log(`  edge L${L} ${e < S ? 'E' : 'S'} of ${r % W},${(r / W) | 0} x${eOcc[x]} nets`, who((q) => q.edges.includes(x)).join(','), 'hist', this.hE[x].toFixed(1));
    }
  }
  /** write the legal routing into the hard router, step by step as Router.route does (nodeUse, edgeUse, BLOCK above the ramps, segs, bad) */
  commitAll(R: Router, order: Net[]) {
    for (const net of order) {
      const r = this.routes.get(net.id);
      if (!r) continue;
      for (let k = 0; k < r.from.length; k++) R.commit(net.id, r.from[k], r.to[k], r.ramp[k] === 1);
    }
  }
}

/** logic depth of every gate (index 0..G-1) and macro (index G..G+M-1) */
function depthsOf(nl: McNetlist): number[] {
  const G = nl.gates.length;
  const total = G + nl.macros.length;
  const driver = new Map<number, number>();
  nl.gates.forEach((g, i) => driver.set(g.output, i));
  nl.macros.forEach((m, k) => m.outputs.forEach((o) => driver.set(o, G + k)));
  const level: number[] = new Array(total).fill(-1);
  const visiting = new Set<number>();
  const insOf = (n: number) => (n < G ? nl.gates[n].inputs : nl.macros[n - G].inputs);
  const calc = (n: number): number => {
    if (level[n] >= 0) return level[n];
    if (visiting.has(n)) return 0;
    visiting.add(n);
    let m = 0;
    for (const net of insOf(n)) {
      const d = driver.get(net);
      if (d !== undefined) m = Math.max(m, calc(d));
    }
    visiting.delete(n);
    return (level[n] = m + 1);
  };
  for (let i = 0; i < total; i++) calc(i);
  return level;
}

/** The blocks of one circuit (or module) before the signal states are known. Modules are built once and stamped. */
interface Geo {
  W: number;
  H: number;
  grid: VoxelGrid;
  dust: { x: number; y: number; z: number; net: number }[];
  torches: { x: number; y: number; z: number; net: number }[];
  /** dust cells that a torch or a device powers directly */
  sources: { x: number; y: number; z: number; net: number }[];
  macros: { geo: Geo; module: McNetlist; ox: number; oz: number; inNets: number[]; outNets: number[] }[];
  inPorts: { j: number }[];
  outPorts: { j: number }[];
  repeaters: number;
  critical: number;
  inputs: LayoutResult['inputs'];
  outputs: PlacedPort[];
  signs: LayoutResult['signs'];
}

interface Params {
  pitch: number;
  order: 'near' | 'far';
  NL: number;
  colors: boolean;
  /** floors: the circuit is cut into fx groups of columns on top of each other, and every column into fy stacks */
  fx: number;
  fy: number;
  /** extra nodes between the columns of a folded circuit (room for wires that change floors) */
  xgap: number;
  modules: Map<string, Geo>;
  pf: PFOptions;
  dbg: PFDebug;
  /** the routing of the last top-level attempt (for the geometry check) */
  routing?: PFRouting;
  /** grid placement of this attempt (util / slot pitch); undefined: columns */
  grid?: { util: number; slot: number };
  placeInfo?: GridPlace;
}

type Plan = { fx: number; fy: number };

/** how to stack the circuit so that the footprint is roughly square: a long circuit is cut in its length (groups of columns on top of each other), a tall one in its height, usually both */
function foldPlans(nl: McNetlist, pitch: number, forced?: number): Plan[] {
  if (nl.macros.length) return [{ fx: 1, fy: 1 }];
  const level = depthsOf(nl);
  const maxLevel = level.reduce((m, x) => Math.max(m, x), 0);
  const count = new Array(maxLevel + 2).fill(0);
  count[0] = nl.inputs.length;
  level.forEach((l) => count[l]++);
  count[maxLevel + 1] = nl.outputs.length;
  const width = count.length * pitch;
  const height = Math.max(...count) * pitch;
  const target = Math.max(Math.round(height / width), Math.round(width / height), Math.round(Math.sqrt(nl.gates.length / 12)));
  const main = Math.max(1, Math.min(12, forced ?? target));
  const ns = forced ? [main] : [main, Math.ceil((main * 2) / 3), Math.ceil(main / 2), Math.ceil(main / 4)];
  const plans: Plan[] = [];
  for (const k of ns) {
    if (k <= 1) continue;
    const fx = Math.max(1, Math.min(k, Math.round(Math.sqrt((k * width) / height))));
    plans.push({ fx, fy: Math.ceil(k / fx) }, { fx: k, fy: 1 }, { fx: 1, fy: k });
  }
  if (!forced || main === 1) plans.push({ fx: 1, fy: 1 });
  const seen = new Set<string>();
  return plans.filter((p) => !seen.has(`${p.fx}x${p.fy}`) && !!seen.add(`${p.fx}x${p.fy}`));
}

/** the same interface as layout.ts (so that a bundler can swap the module) */
export function layoutNetlist(nl: McNetlist, opts: LayoutOptions = {}): LayoutResult | { error: string } {
  // MCPLACE=grid (a global, e.g. an esbuild banner) switches the exporter to the grid placement
  const g = globalThis as { MCPLACE?: 'columns' | 'grid'; MCPFOPTS?: Partial<PFOptions>; MCDEBUG?: boolean };
  const dbg: PFDebug = { attempts: [] };
  const r = layoutNetlistPF(nl, opts, dbg, { ...(g.MCPLACE ? { place: g.MCPLACE } : {}), ...g.MCPFOPTS });
  if (g.MCDEBUG) console.log('layout', dbg.chosen?.place ?? dbg.chosen?.plan, 'max ramps in a row', dbg.maxRampRun, 'unpowered', dbg.unpowered);
  return r;
}

/**
 * layoutNetlist with the negotiated-congestion router: every plan starts with the smallest pitch; a wider pitch (or xgap)
 * is tried only when PathFinder did not converge there. `debug` receives the counters of every attempt and the routing.
 */
export function layoutNetlistPF(nl: McNetlist, opts: LayoutOptions = {}, debug?: PFDebug, pfOpts: Partial<PFOptions> = {}): LayoutResult | { error: string } {
  const T0 = performance.now();
  const dbg: PFDebug = debug ?? { attempts: [] };
  const pf: PFOptions = { ...PF_DEFAULTS, ...pfOpts };
  const routingOf = new Map<LayoutResult, { routing?: PFRouting; att?: PFAttempt }>();
  const pitches = opts.pitch ? [opts.pitch] : [3, 4, 5, 6, 8, 11];
  const levels = Math.max(2, Math.min(6, opts.levels ?? 4));
  const colors = opts.colors ?? true;
  let last = 'routing failed';
  if (pf.place === 'grid' && nl.macros.length === 0) {
    // grid placement: a few (util, slot) attempts, denser first; the first one that routes is taken
    // a 3x3 slot leaves one free node row between the gates: enough for a few hundred gates, the longer nets of bigger circuits need 4x4 / 5x5
    const s0 = pf.gridSlot || (nl.gates.length < 500 ? 3 : nl.gates.length < 8000 ? 4 : 5);
    const tries: [number, number][] = [
      [pf.gridUtil, s0],
      [pf.gridUtil * 0.75, s0],
      [pf.gridUtil, s0 + 1],
      [pf.gridUtil * 0.6, s0 + 1],
    ];
    for (const [util, slot] of tries.slice(0, pf.gridTries)) {
      const prm: Params = { pitch: slot, order: 'far', NL: levels, colors, fx: 1, fy: 1, xgap: 0, modules: new Map(), pf, dbg, grid: { util, slot } };
      const t0 = performance.now();
      const n0 = dbg.attempts.length;
      const g = buildGeo(nl, prm, false);
      const att = dbg.attempts.length > n0 ? dbg.attempts.at(-1) : undefined;
      if ((globalThis as { MCDEBUG?: boolean }).MCDEBUG) console.log('grid try', util, slot, 'error' in g ? g.error.slice(0, 80) : 'ok', Math.round(performance.now() - t0), 'ms');
      if ('error' in g) {
        if (att) Object.assign(att, { ms: performance.now() - t0, ok: false, error: g.error });
        last = g.error;
        continue;
      }
      const tA = performance.now();
      const r = assemble(nl, g, prm);
      if (att) Object.assign(att, { ms: performance.now() - t0, assembleMs: performance.now() - tA });
      if ('error' in r) {
        if (att) Object.assign(att, { ok: false, error: r.error });
        last = r.error;
        continue;
      }
      dbg.totalMs = performance.now() - T0;
      dbg.routing = prm.routing;
      dbg.chosen = att;
      return r;
    }
    dbg.totalMs = performance.now() - T0;
    return { error: last };
  }
  // as many floors as fit (fewer chunks, shorter wires); fewer floors or a wider pitch when the wires do not fit
  const plans = foldPlans(nl, pitches[0], opts.floors || undefined);
  if ((globalThis as { MCDEBUG?: boolean }).MCDEBUG) console.log('plans', JSON.stringify(plans));
  // every plan gets its first layout that routes; the one with the smallest footprint wins (a few plans are tried, not all)
  let best: LayoutResult | undefined;
  let tried = 0;
  // a failed attempt costs as much as a whole routing: big circuits try fewer plans (the first plans are the most likely ones to fit)
  const maxTried = nl.gates.length > 400 ? 1 : nl.gates.length > 200 ? 2 : 4;
  const area = (r: LayoutResult) => Math.sqrt(r.stats.sizeX * r.stats.sizeZ) * 0.6 + Math.max(r.stats.sizeX, r.stats.sizeZ) * 0.4;
  // pass 1 tries the 'near' order only (a failed attempt costs as much as a whole routing); the 'far' order is a last resort when nothing routed at all
  for (const orders of [['near'], ['far']] as const) {
    if (best) break;
    for (const plan of plans) {
      if (tried >= maxTried) break;
      let found: LayoutResult | undefined;
      search: for (const pitch of pitches) {
        for (const xgap of plan.fy > 1 ? [0, 2, 4] : [0]) {
          for (const order of orders) {
            const prm: Params = { pitch, order, NL: levels, colors, fx: plan.fx, fy: plan.fy, xgap, modules: new Map(), pf, dbg };
            const t0 = performance.now();
            const n0 = dbg.attempts.length;
            const g = buildGeo(nl, prm, false);
            const att = dbg.attempts.length > n0 ? dbg.attempts.at(-1) : undefined;
            if ((globalThis as { MCDEBUG?: boolean }).MCDEBUG) console.log('try', JSON.stringify(plan), pitch, xgap, order, 'error' in g ? g.error.slice(0, 60) : 'ok', Math.round(performance.now() - t0), 'ms');
            if ('error' in g) {
              if (att) {
                att.ms = performance.now() - t0;
                att.ok = false;
                att.error = g.error;
              }
              last = g.error;
              continue;
            }
            const tA = performance.now();
            const r = assemble(nl, g, prm);
            if (att) {
              att.ms = performance.now() - t0;
              att.assembleMs = performance.now() - tA;
            }
            if ('error' in r) {
              if (att) {
                att.ok = false;
                att.error = r.error;
              }
              last = r.error;
              continue;
            }
            routingOf.set(r, { routing: prm.routing, att });
            found = r;
            break search;
          }
        }
      }
      if (!found) continue;
      tried++;
      if (!best || area(found) < area(best)) best = found;
    }
  }
  dbg.totalMs = performance.now() - T0;
  if (best) {
    const x = routingOf.get(best);
    dbg.routing = x?.routing;
    dbg.chosen = x?.att;
  }
  return best ?? { error: last };
}

/** result of the grid placement */
export interface GridPlace {
  W: number;
  H: number;
  F: number;
  nx: number;
  nz: number;
  /** annealing cost before / after, moves tried / accepted, time */
  cost0: number;
  cost: number;
  moves: number;
  accepted: number;
  ms: number;
}

/** small deterministic PRNG (mulberry32) */
function prng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Grid placement: gates sit in slots of sx x sz nodes on F floors (a share `util` of the slots is taken, the empty ones are
 * room for wires); switches stand on the west face, lamps on the east face, spread over the floors. Start: logic depth along
 * x (a serpentine over floors and rows), then simulated annealing of the 3D half-perimeter wire length of every net
 * (terminal offsets included, a floor costs `floorCost` nodes, a sink west of its source costs extra). Sets ni / nj / lv.
 */
function placeGrid(nl: McNetlist, gItems: Item[], iItems: Item[], oItems: Item[], level: number[], opt: PFOptions, util: number, slot: number, K: number): GridPlace {
  const t0 = performance.now();
  const G = nl.gates.length;
  const nIn = nl.inputs.length;
  const nOut = nl.outputs.length;
  const N = G + nIn + nOut;
  const sx = Math.max(3, slot);
  const sz = Math.max(3, opt.gridSlotZ || slot);
  const slotsWanted = Math.max(1, Math.ceil(G / util));
  const F = opt.gridFloors > 0 ? Math.min(64, opt.gridFloors) : Math.max(1, Math.min(16, Math.round(opt.gridAspect * Math.cbrt(slotsWanted))));
  const perF = Math.ceil(slotsWanted / F);
  const nx = Math.max(1, Math.ceil(Math.sqrt(perF)));
  const nz = Math.max(1, Math.ceil(perF / nx));
  const IO = 2; // node rows between two switches (or lamps) of one face
  const gi0 = 5; // first gate column: the switch (1), its terminal (2), two free columns
  const gj0 = 2;
  const rowsNeed = Math.max(1, Math.ceil(nIn / F), Math.ceil(nOut / F));
  const H = Math.max(gj0 + sz * (nz - 1) + 3, IO * rowsNeed + 3);
  const W = gi0 + sx * (nx - 1) + 6;
  const rows = Math.floor((H - 2) / IO); // switch / lamp rows per floor: node j = 1 + IO * row
  const per = nx * nz;
  const nSlots = F * per;
  const nIo = F * rows;
  // positions of every item (gates 0..G-1, switches G.., lamps G+nIn..)
  const PI = new Int32Array(N);
  const PJ = new Int32Array(N);
  const PF = new Int32Array(N);
  const slotOf = new Int32Array(N); // gate: gate slot, switch / lamp: slot on its face
  const gSlot = new Int32Array(nSlots).fill(-1);
  const inSlot = new Int32Array(nIo).fill(-1);
  const outSlot = new Int32Array(nIo).fill(-1);
  const put = (it: number, s: number) => {
    slotOf[it] = s;
    if (it < G) {
      const f = (s / per) | 0;
      const r = s - f * per;
      const cz = (r / nx) | 0;
      PI[it] = gi0 + sx * (r - cz * nx);
      PJ[it] = gj0 + sz * cz;
      PF[it] = f;
      gSlot[s] = it;
    } else {
      const f = (s / rows) | 0;
      PJ[it] = 1 + IO * (s - f * rows);
      PF[it] = f;
      if (it < G + nIn) {
        PI[it] = 1;
        inSlot[s] = it;
      } else {
        PI[it] = W - 2;
        outSlot[s] = it;
      }
    }
  };
  // pins of every net (source first), without the nets of a huge fan-out
  const pinsOf: { it: number; di: number; dj: number }[][] = Array.from({ length: nl.netCount }, () => []);
  const srcOf = new Int32Array(nl.netCount).fill(-1);
  nl.inputs.forEach((p, k) => {
    srcOf[p.net] = pinsOf[p.net].length;
    pinsOf[p.net].push({ it: G + k, di: 1, dj: 0 });
  });
  nl.gates.forEach((g, k) => {
    srcOf[g.output] = pinsOf[g.output].length;
    pinsOf[g.output].push({ it: k, di: 1, dj: 0 });
    const dirs = [2, 3, 1];
    g.inputs.forEach((net, q) => pinsOf[net].push({ it: k, di: DI[dirs[q]], dj: DJ[dirs[q]] }));
  });
  nl.outputs.forEach((p, k) => pinsOf[p.net].push({ it: G + nIn + k, di: -1, dj: 0 }));
  const netIds: number[] = [];
  for (let n = 0; n < nl.netCount; n++) if (pinsOf[n].length >= 2 && pinsOf[n].length <= opt.gridFanoutCap) netIds.push(n);
  const M = netIds.length;
  const nStart = new Int32Array(M + 1);
  for (let q = 0; q < M; q++) nStart[q + 1] = nStart[q] + pinsOf[netIds[q]].length;
  const pIt = new Int32Array(nStart[M]);
  const pDi = new Int8Array(nStart[M]);
  const pDj = new Int8Array(nStart[M]);
  const nSrc = new Int32Array(M).fill(-1);
  const itemNetsL: number[][] = Array.from({ length: N }, () => []);
  for (let q = 0; q < M; q++) {
    const n = netIds[q];
    pinsOf[n].forEach((p, k) => {
      pIt[nStart[q] + k] = p.it;
      pDi[nStart[q] + k] = p.di;
      pDj[nStart[q] + k] = p.dj;
      const l = itemNetsL[p.it];
      if (l[l.length - 1] !== q) l.push(q);
    });
    if (srcOf[n] >= 0) nSrc[q] = nStart[q] + srcOf[n];
  }
  const iStart = new Int32Array(N + 1);
  for (let it = 0; it < N; it++) iStart[it + 1] = iStart[it] + itemNetsL[it].length;
  const iNets = new Int32Array(iStart[N]);
  for (let it = 0; it < N; it++) iNets.set(itemNetsL[it], iStart[it]);
  const cf = opt.gridFloorCost;
  const wb = opt.gridBackCost;
  const netCost = (q: number): number => {
    let i0 = 1e9, i1 = -1e9, j0 = 1e9, j1 = -1e9, f0 = 1e9, f1 = -1e9;
    for (let p = nStart[q]; p < nStart[q + 1]; p++) {
      const it = pIt[p];
      const x = PI[it] + pDi[p];
      const y = PJ[it] + pDj[p];
      const f = PF[it];
      if (x < i0) i0 = x;
      if (x > i1) i1 = x;
      if (y < j0) j0 = y;
      if (y > j1) j1 = y;
      if (f < f0) f0 = f;
      if (f > f1) f1 = f;
    }
    let c = i1 - i0 + (j1 - j0) + cf * (f1 - f0);
    const sp = nSrc[q];
    if (wb > 0 && sp >= 0) {
      const sxp = PI[pIt[sp]] + pDi[sp];
      for (let p = nStart[q]; p < nStart[q + 1]; p++) {
        const x = PI[pIt[p]] + pDi[p];
        if (x < sxp) c += wb * (sxp - x);
      }
    }
    return c;
  };

  // ---- start: gates by logic depth along a serpentine (x outer, then floors, then rows), empty slots spread evenly ----
  const order = [...Array(G).keys()].sort((a, b) => level[a] - level[b] || a - b);
  const lin = (L: number) => {
    const cx = (L / (F * nz)) | 0;
    const rem = L - cx * F * nz;
    const f0 = (rem / nz) | 0;
    let cz = rem - f0 * nz;
    const f = cx % 2 ? F - 1 - f0 : f0;
    if (f0 % 2) cz = nz - 1 - cz;
    return f * per + cz * nx + cx;
  };
  order.forEach((g, r) => put(g, lin(Math.floor((r * nSlots) / G))));
  // switches and lamps: in the order of the (floor, row) of the gates they feed / that drive them
  const want = (it: number) => {
    let s = 0;
    let c = 0;
    for (let k = iStart[it]; k < iStart[it + 1]; k++) {
      const q = iNets[k];
      for (let p = nStart[q]; p < nStart[q + 1]; p++) {
        const o = pIt[p];
        if (o === it || o >= G) continue;
        s += PF[o] * H + PJ[o];
        c++;
      }
    }
    return c ? s / c : 0;
  };
  for (const [base, cnt] of [
    [G, nIn],
    [G + nIn, nOut],
  ]) {
    const its = Array.from({ length: cnt }, (_, k) => base + k);
    const w = its.map(want);
    its.sort((a, b) => w[a - base] - w[b - base] || a - b);
    its.forEach((it, r) => put(it, Math.floor((r * nIo) / Math.max(1, cnt))));
  }
  const cost = new Float64Array(M);
  let total = 0;
  for (let q = 0; q < M; q++) total += cost[q] = netCost(q);
  const cost0 = total;

  // ---- annealing ----
  const rnd = prng(opt.gridSeed);
  const rint = (a: number) => Math.floor(rnd() * (2 * a + 1)) - a; // -a..a
  const stamp = new Int32Array(M);
  let st = 0;
  const touched: number[] = [];
  const newCost: number[] = [];
  const budget = Math.round(opt.gridMoves * N);
  const rmax = Math.max(nx, nz, rows, F);
  let rlim = rmax;
  // a move: an item goes to another slot of its kind (a swap when the slot is taken)
  const propose = (): [number, number] => {
    const it = Math.floor(rnd() * N);
    const r = Math.max(1, Math.round(rlim));
    if (it < G) {
      const s = slotOf[it];
      const f = (s / per) | 0;
      const rr = s - f * per;
      const cz = (rr / nx) | 0;
      const cx = rr - cz * nx;
      const nf = Math.min(F - 1, Math.max(0, f + (rnd() < 0.25 ? rint(Math.min(r, F - 1)) : 0)));
      const ncx = Math.min(nx - 1, Math.max(0, cx + rint(r)));
      const ncz = Math.min(nz - 1, Math.max(0, cz + rint(r)));
      return [it, nf * per + ncz * nx + ncx];
    }
    const s = slotOf[it];
    const f = (s / rows) | 0;
    const nf = Math.min(F - 1, Math.max(0, f + (rnd() < 0.25 ? rint(1) : 0)));
    const nr = Math.min(rows - 1, Math.max(0, s - f * rows + rint(r)));
    return [it, nf * rows + nr];
  };
  const occupant = (it: number, s: number) => (it < G ? gSlot[s] : it < G + nIn ? inSlot[s] : outSlot[s]);
  const clear = (it: number, s: number) => {
    if (it < G) gSlot[s] = -1;
    else if (it < G + nIn) inSlot[s] = -1;
    else outSlot[s] = -1;
  };
  let lastD = 0;
  /** 1 accepted, 0 rejected, -1 no move; probe: always undone (lastD = the change it would make) */
  const tryMove = (T: number, probe = false): number => {
    const [a, t] = propose();
    const s = slotOf[a];
    if (s === t) return -1;
    const b = occupant(a, t);
    st++;
    touched.length = 0;
    for (const x of b >= 0 ? [a, b] : [a])
      for (let k = iStart[x]; k < iStart[x + 1]; k++) {
        const q = iNets[k];
        if (stamp[q] !== st) {
          stamp[q] = st;
          touched.push(q);
        }
      }
    let old = 0;
    for (const q of touched) old += cost[q];
    clear(a, s);
    if (b >= 0) clear(b, t);
    put(a, t);
    if (b >= 0) put(b, s);
    let now = 0;
    newCost.length = 0;
    for (const q of touched) {
      const c = netCost(q);
      newCost.push(c);
      now += c;
    }
    const d = now - old;
    lastD = d;
    if (!probe && (d <= 0 || (T > 0 && rnd() < Math.exp(-d / T)))) {
      for (let k = 0; k < touched.length; k++) cost[touched[k]] = newCost[k];
      total += d;
      return 1;
    }
    clear(a, t);
    if (b >= 0) clear(b, s);
    put(a, s);
    if (b >= 0) put(b, t);
    return 0;
  };
  // start temperature: a few times the spread of the cost changes of random moves (the start is not random, so less than VPR's 20x)
  let T = 0;
  {
    const ds: number[] = [];
    for (let k = 0; k < Math.min(1000, N * 2); k++) if (tryMove(0, true) === 0) ds.push(lastD);
    const mean = ds.reduce((a, b) => a + b, 0) / Math.max(1, ds.length);
    const sd = Math.sqrt(ds.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, ds.length));
    T = opt.gridT0 * sd;
  }
  let moves = 0;
  let accepted = 0;
  const perT = Math.max(200, Math.round(budget / 120));
  while (moves < budget) {
    let acc = 0;
    let tried = 0;
    const greedy = moves > budget * 0.9 || T < (0.002 * total) / Math.max(1, M);
    for (let k = 0; k < perT && moves < budget; k++) {
      const r = tryMove(greedy ? 0 : T);
      if (r < 0) continue;
      tried++;
      moves++;
      acc += r;
    }
    accepted += acc;
    const alpha = tried ? acc / tried : 0;
    T *= alpha > 0.96 ? 0.5 : alpha > 0.8 ? 0.9 : alpha > 0.15 ? 0.95 : 0.8;
    rlim = Math.min(rmax, Math.max(1, rlim * (1 - 0.44 + alpha)));
  }
  // recompute (no drift of the running total)
  total = 0;
  for (let q = 0; q < M; q++) total += netCost(q);

  for (let g = 0; g < G; g++) {
    gItems[g].ni = PI[g];
    gItems[g].nj = PJ[g];
    gItems[g].lv = PF[g] * K;
  }
  for (let k = 0; k < nIn; k++) {
    iItems[k].ni = PI[G + k];
    iItems[k].nj = PJ[G + k];
    iItems[k].lv = PF[G + k] * K;
  }
  for (let k = 0; k < nOut; k++) {
    oItems[k].ni = PI[G + nIn + k];
    oItems[k].nj = PJ[G + nIn + k];
    oItems[k].lv = PF[G + nIn + k] * K;
  }
  return { W, H, F, nx, nz, cost0, cost: total, moves, accepted, ms: performance.now() - t0 };
}

function buildGeo(nl: McNetlist, prm: Params, isModule: boolean): Geo | { error: string } {
  const { pitch, colors } = prm;
  const K = 3; // wire levels per floor
  const PX = pitch;
  const PY = pitch;
  const G = nl.gates.length;
  const level = depthsOf(nl);
  const maxLevel = level.reduce((m, x) => Math.max(m, x), 0);

  // child geometry of every macro (built once per module)
  const childGeo: Geo[] = [];
  for (const m of nl.macros) {
    let g = prm.modules.get(m.module);
    if (!g) {
      const r = buildGeo(nl.modules.get(m.module)!, prm, true);
      if ('error' in r) return r;
      g = r;
      prm.modules.set(m.module, g);
    }
    childGeo.push(g);
  }

  // ---- placement: columns by logic depth, rows by barycentre of the nets that feed an item ----
  const cols: Item[][] = Array.from({ length: maxLevel + 2 }, () => []);
  nl.inputs.forEach((_, idx) => cols[0].push({ kind: 'in', idx, col: 0, ni: 0, nj: 0, lv: 0 }));
  nl.gates.forEach((_, idx) => cols[level[idx]].push({ kind: 'gate', idx, col: level[idx], ni: 0, nj: 0, lv: 0 }));
  nl.macros.forEach((_, idx) => cols[level[G + idx]].push({ kind: 'macro', idx, col: level[G + idx], ni: 0, nj: 0, lv: 0 }));
  // the lamps stand in the first column below the switches: inputs and outputs are in one place (tiles keep the lamps at the end)
  const gridMode = !!prm.grid && !isModule && nl.macros.length === 0;
  const lampsFirst = !isModule && nl.macros.length === 0 && !(globalThis as { NOPANEL?: boolean }).NOPANEL && !gridMode;
  const outCol = lampsFirst ? 0 : maxLevel + 1;
  nl.outputs.forEach((_, idx) => cols[outCol].push({ kind: 'out', idx, col: outCol, ni: 0, nj: 0, lv: 0 }));
  // which output does each item (mostly) serve? Items of one output stay together: inputs are ordered by it
  const keyOf = new Map<string, number>();
  {
    const drv = new Map<number, string>();
    nl.gates.forEach((g, i) => drv.set(g.output, `g${i}`));
    nl.macros.forEach((m, k) => m.outputs.forEach((o) => drv.set(o, `m${k}`)));
    const inOf = new Map<number, number>();
    nl.inputs.forEach((i, idx) => inOf.set(i.net, idx));
    nl.outputs.forEach((o, k) => {
      const stack = [o.net];
      const seenNets = new Set<number>();
      while (stack.length) {
        const net = stack.pop()!;
        if (seenNets.has(net)) continue;
        seenNets.add(net);
        const idn = inOf.get(net);
        if (idn !== undefined && !keyOf.has(`i${idn}`)) keyOf.set(`i${idn}`, k);
        const d = drv.get(net);
        if (!d || keyOf.has(d)) continue;
        keyOf.set(d, k);
        stack.push(...(d[0] === 'g' ? nl.gates[+d.slice(1)].inputs : nl.macros[+d.slice(1)].inputs));
      }
    });
  }
  const keyFor = (it: Item): number => keyOf.get(`${it.kind === 'in' ? 'i' : it.kind === 'gate' ? 'g' : 'm'}${it.idx}`) ?? 1e6 + it.idx;
  const hasMacro = nl.macros.length > 0;
  // grid mode: slots + annealing instead of the columns (sets ni / nj / lv of every item)
  let gp: GridPlace | undefined;
  if (gridMode) {
    const all = cols.flat();
    const byKind = (k: Item['kind'], n: number) => {
      const a: Item[] = new Array(n);
      for (const it of all) if (it.kind === k) a[it.idx] = it;
      return a;
    };
    gp = placeGrid(nl, byKind('gate', G), byKind('in', nl.inputs.length), byKind('out', nl.outputs.length), level, prm.pf, prm.grid!.util, prm.grid!.slot, K);
    prm.placeInfo = gp;
  }
  // floors: columns without tiles are cut into F stacks standing on top of each other (levels 0, K, 2K, ...)
  const foldable = (c: number) => !isModule && !cols[c].some((it) => it.kind === 'macro');
  let F = 1;
  if (!isModule) {
    F = Math.max(1, Math.min(12, prm.fx * prm.fy));
  }
  if (gp) F = gp.F;
  // control panel: a vertical wall west of the circuit, switches in rows on top, lamps below (4 blocks between rows)
  const panel = lampsFirst;
  const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  const nPanel = nl.inputs.length + nl.outputs.length;
  const perRow = Math.max(12, Math.ceil(Math.sqrt(nPanel) * 2.5));
  const outRows = Math.ceil(nl.outputs.length / perRow);
  const inRows = Math.ceil(nl.inputs.length / perRow);
  const panelTop = panel ? 2 * Math.max(0, outRows + inRows - 1) + 3 : 0;
  const NL = isModule ? prm.NL : Math.max(prm.NL, F > 1 ? F * K : 0, panelTop);
  let startX = 0; // first node column of the gates
  const CH = Math.max(PX, 5); // free channels around tiles: wires of other nets run there
  const yOf = new Map<number, number>(); // net -> node row of its driver
  const colX: number[] = [0];
  let maxCursor = 0;
  let maxRight = 0;
  const FX = isModule ? 1 : prm.fx;
  const FY = isModule ? 1 : prm.fy;
  const cols_mode = FX > 1 && !hasMacro;
  const groupOf = (c: number) => (cols_mode ? Math.min(FX - 1, Math.floor((c * FX) / cols.length)) : 0);
  for (let c = 0; c < (gp ? 0 : cols.length); c++) {
    const items = cols[c];
    const inputYs = (it: Item): number[] => {
      const nets = it.kind === 'gate' ? nl.gates[it.idx].inputs : it.kind === 'macro' ? nl.macros[it.idx].inputs : it.kind === 'out' ? [nl.outputs[it.idx].net] : [];
      return nets.map((n) => yOf.get(n)).filter((y): y is number => y !== undefined);
    };
    const desired = (it: Item): number | undefined => {
      const ys = inputYs(it);
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : undefined;
    };
    const bary = (it: Item): number => (lampsFirst && it.kind === 'out' ? 1e9 + it.idx : (desired(it) ?? keyFor(it) * 1000 + it.idx));
    const keyed = items.map((it) => ({ it, b: bary(it) }));
    keyed.sort((x, y) => x.b - y.b || keyFor(x.it) - keyFor(y.it) || x.it.idx - y.it.idx);
    cols[c] = keyed.map((k) => k.it);
    if (panel && c === 0) {
      const ins = cols[0].filter((it) => it.kind === 'in').sort((a, b) => natural(nl.inputs[a.idx].name, nl.inputs[b.idx].name));
      const outs = cols[0].filter((it) => it.kind === 'out').sort((a, b) => natural(nl.outputs[a.idx].name, nl.outputs[b.idx].name));
      let endRow = 0;
      const put = (list: Item[], firstRow: number) =>
        list.forEach((it, k) => {
          const row = firstRow + Math.floor(k / perRow);
          it.ni = 1;
          it.nj = 1 + (k % perRow) * PY;
          it.lv = 2 * row;
          endRow = Math.max(endRow, it.nj + PY);
          if (it.kind === 'in') yOf.set(nl.inputs[it.idx].net, it.nj);
        });
      put(outs, 0);
      put(ins, outRows);
      cols[0] = [...outs, ...ins];
      maxCursor = Math.max(maxCursor, endRow);
      const w0 = PX + 3 + Number((globalThis as { PGAP?: number }).PGAP ?? 0) * Math.ceil(nPanel / 4); // the wall stands a little apart from the circuit; the wires of all its switches and lamps need room to fan out
      maxRight = Math.max(maxRight, w0);
      colX.push(w0);
      startX = w0;
      continue;
    }
    if (cols_mode && c > 0 && groupOf(c) !== groupOf(c - 1)) colX[c] = startX; // the next group of columns starts a new floor above the first one
    let colW = PX + (FY > 1 && foldable(c) ? prm.xgap : 0);
    for (const it of cols[c]) if (it.kind === 'macro') colW = Math.max(colW, childGeo[it.idx].W + CH);
    // the first column (switches and lamps) stays on the ground floor unless it is much taller than the others
    const tallOther = cols.reduce((m, col, k) => (k === 0 ? m : Math.max(m, col.length)), 1);
    const nF = foldable(c) && (c > 0 || !lampsFirst || cols[0].length > 1.5 * tallOther) ? FY : 1;
    const start = isModule ? 1 : hasMacro ? CH : 0; // a module keeps its top ring row free
    const curs: number[] = new Array(nF).fill(start);
    const total = cols[c].length;
    let cursor = start;
    cols[c].forEach((it, k) => {
      const fl = Math.min(nF - 1, Math.floor((k * nF) / total));
      it.lv = (groupOf(c) * FY + fl) * K;
      cursor = curs[fl];
      it.ni = colX[c] + 1;
      if (it.kind === 'macro') {
        const g = childGeo[it.idx];
        it.ni = colX[c];
        const want = desired(it);
        it.nj = Math.max(cursor, want === undefined ? 0 : Math.round(want - g.H / 2));
        cursor = it.nj;
        nl.macros[it.idx].outputs.forEach((o, k) => yOf.set(o, cursor + g.outPorts[k].j));
        cursor += g.H + CH;
      } else {
        const want = desired(it);
        it.nj = Math.max(cursor + 1, want === undefined ? 0 : Math.round(want));
        const out = it.kind === 'gate' ? nl.gates[it.idx].output : it.kind === 'in' ? nl.inputs[it.idx].net : -1;
        if (out >= 0) yOf.set(out, it.nj);
        cursor = it.nj - 1 + PY;
      }
      curs[fl] = cursor;
    });
    maxCursor = Math.max(maxCursor, ...curs);
    maxRight = Math.max(maxRight, colX[c] + colW);
    colX.push(colX[c] + colW);
  }
  const lastCol = cols.length - 1;
  const W = gp ? gp.W : isModule ? colX[lastCol] + 3 : maxRight + 2;
  const H = gp ? gp.H : isModule ? maxCursor + 1 : maxCursor + 2;

  const R = new Router(W, H, NL);
  const nets: Net[] = Array.from({ length: nl.netCount }, (_, id) => ({ id, sinks: [] }));
  const gateSlots = new Map<number, { dir: number; net: number }[]>(); // gate -> input slots (dir: 2 W, 3 N, 1 S)
  /** close the cell between node (i,j) and its neighbour on levels lo..hi (default: all) */
  const blockEdge = (i: number, j: number, d: number, lo = 0, hi = NL - 1) => {
    for (let L = lo; L <= Math.min(hi, NL - 1); L++) R.edgeUse[L][R.edge(i, j, d)] = BLOCK;
  };
  const blockNode = (i: number, j: number, lv = 0) => {
    // without floors the whole column is closed; with floors only the span of the floor (wires of other floors pass elsewhere)
    const lo = F > 1 ? lv : 0;
    const hi = F > 1 ? Math.min(NL - 1, lv + K - 1) : NL - 1;
    for (let L = lo; L <= hi; L++) R.nodeUse[L][R.node(i, j)] = BLOCK;
  };
  if (isModule) {
    // the ring of nodes around a module belongs to whoever places it: no wire of the module may use it
    for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
      if (i !== 0 && j !== 0 && i !== W - 1 && j !== H - 1) continue;
      blockNode(i, j);
      for (let d = 0; d < 4; d++) if (R.inb(i + DI[d], j + DJ[d])) blockEdge(i, j, d);
    }
  }
  for (const col of cols) {
    for (const it of col) {
      const { ni, nj } = it;
      if (it.kind === 'macro') {
        const g = childGeo[it.idx];
        const m = nl.macros[it.idx];
        // the inside of the tile is closed for the parent; only the ring around it can be used
        for (let i = ni + 1; i <= ni + g.W - 2; i++) for (let j = nj + 1; j <= nj + g.H - 2; j++) {
          blockNode(i, j);
          for (let d = 0; d < 4; d++) blockEdge(i, j, d);
        }
        m.inputs.forEach((net, k) => nets[net].sinks.push({ i: ni, j: nj + g.inPorts[k].j, lv: 0 }));
        m.outputs.forEach((net, k) => {
          nets[net].source = { i: ni + g.W - 1, j: nj + g.outPorts[k].j, lv: 0, kind: 'macro' };
        });
        continue;
      }
      if (panel && (it.kind === 'in' || it.kind === 'out')) {
        blockEdge(ni, nj, 0, it.lv, it.lv);
        if (it.kind === 'in') nets[nl.inputs[it.idx].net].source = { i: ni + 1, j: nj, lv: it.lv, kind: 'in' };
        else nets[nl.outputs[it.idx].net].sinks.push({ i: ni + 1, j: nj, lv: it.lv });
        continue;
      }
      blockNode(ni, nj, it.lv);
      if (it.kind === 'gate') {
        const g = nl.gates[it.idx];
        const dirs = [2, 3, 1];
        const sl = g.inputs.map((net, k) => ({ dir: dirs[k], net }));
        gateSlots.set(it.idx, sl);
        for (const s of sl) {
          blockEdge(ni, nj, s.dir, it.lv, it.lv);
          nets[s.net].sinks.push({ i: ni + DI[s.dir], j: nj + DJ[s.dir], lv: it.lv });
        }
        blockEdge(ni, nj, 0, it.lv, it.lv + 1);
        nets[g.output].source = { i: ni + 1, j: nj, lv: it.lv, kind: 'gate' };
      } else if (it.kind === 'in') {
        blockEdge(ni, nj, 0, it.lv, it.lv);
        if (!isModule) blockEdge(ni, nj, 2, it.lv, it.lv);
        nets[nl.inputs[it.idx].net].source = { i: ni + 1, j: nj, lv: it.lv, kind: 'in' };
      } else {
        blockEdge(ni, nj, 2, it.lv, it.lv);
        nets[nl.outputs[it.idx].net].sinks.push({ i: ni - 1, j: nj, lv: it.lv });
      }
    }
  }
  if (panel) {
    // the wall: no wire may cross the two node columns of the panel
    for (let i = 0; i < 2; i++) for (let j = 0; j < H; j++) for (let L = 0; L < NL; L++) R.nodeUse[L][R.node(i, j)] = BLOCK;
  }
  // terminal nodes belong to their net (or stay blocked when the net is not routed)
  const routed = (n: Net) => !!n.source && n.sinks.length > 0;
  for (const n of nets) {
    const terms = [...(n.source ? [n.source] : []), ...n.sinks];
    for (const t of terms) {
      const idx = R.node(t.i, t.j);
      const cur = R.nodeUse[t.lv][idx];
      if (cur !== FREE && cur !== n.id) return { error: `two terminals collide at node ${t.i},${t.j} (owner ${cur}, net ${n.id}, ${isModule ? 'module' : 'top'})` };
      R.nodeUse[t.lv][idx] = routed(n) ? n.id : BLOCK;
      // nobody may cross over a terminal on the next level: its own wire needs a way up
      if (routed(n) && t.lv + 1 < NL && R.nodeUse[t.lv + 1][idx] === FREE) R.nodeUse[t.lv + 1][idx] = -(n.id + 3);
    }
  }

  // ---- routing: negotiated congestion (PathFinder), then the legal result is committed into R ----
  const todo = nets.filter(routed);
  const dist = (n: Net) => Math.max(...n.sinks.map((s) => Math.abs(s.i - n.source!.i) + Math.abs(s.j - n.source!.j)));
  const order = prm.order === 'far' ? 'far' : prm.pf.order;
  todo.sort((a, b) => (order === 'near' ? dist(a) - dist(b) : dist(b) - dist(a)));
  const fz = prm.pf.freezeFanout;
  const frozen = new Set(fz > 0 ? todo.filter((n) => n.sinks.length > fz).map((n) => n.id) : []);
  if (frozen.size) todo.sort((a, b) => Number(frozen.has(b.id)) - Number(frozen.has(a.id)));
  const tR = performance.now();
  const P = new PFRouter(R, prm.pf);
  const att: PFAttempt = {
    plan: `${prm.fx}x${prm.fy}`,
    pitch,
    xgap: prm.xgap,
    module: isModule,
    ok: false,
    ms: 0,
    routeMs: 0,
    astarMs: 0,
    astarCalls: 0,
    expansions: 0,
    fullSearches: 0,
    reversed: 0,
    iterations: 0,
    reroutes: 0,
    overuse: [],
    iterMs: [],
    iterNets: [],
    iterExp: [],
    W,
    H,
    NL,
  };
  prm.dbg.attempts.push(att);
  if (gp) att.place = `grid u${prm.grid!.util} s${prm.grid!.slot} F${gp.F} ${gp.nx}x${gp.nz} hpwl ${Math.round(gp.cost0)}->${Math.round(gp.cost)}`;
  const finish = (error?: string) => {
    Object.assign(att, P.stats);
    att.routeMs = performance.now() - tR;
    att.ok = !error;
    if (error) att.error = error;
  };
  let list = todo;
  let sNode0 = P.sNode;
  let sEdge0 = P.sEdge;
  let converged = false;
  let bestOver = Infinity;
  let bestIter = 0;
  const bigGrid = !!prm.grid && (nl.gates.length >= 500 || prm.pf.gridEarlyStop);
  for (let iter = 0; iter < prm.pf.maxIter; iter++) {
    att.iterations++;
    const tI = performance.now();
    const e0 = P.stats.expansions;
    const netStat = (globalThis as { PFNETSTAT?: unknown[] }).PFNETSTAT;
    for (const n of list) {
      const x0 = P.stats.expansions;
      P.ripUp(n.id);
      att.reroutes++;
      if (!P.routeNet(n)) {
        const lf = P.lastFail;
        const err = `could not route net ${n.id} from ${n.source!.kind} ${n.source!.lv}/${n.source!.i},${n.source!.j} to ${lf ? `${lf.lv}/${lf.i},${lf.j}` : '?'}${isModule ? ' in a module' : ''}`;
        if ((globalThis as { MCDEBUG?: boolean }).MCDEBUG && lf) {
          for (let dj = -2; dj <= 2; dj++) {
            const row: string[] = [];
            for (let di = -2; di <= 2; di++) row.push([...Array(NL).keys()].slice(Math.max(0, lf.lv - 1), lf.lv + 3).map((L) => (R.inb(lf.i + di, lf.j + dj) ? P.sNode[L * W * H + (lf.j + dj) * W + lf.i + di] : 'x')).join('/'));
            console.log('   ', row.join('  '));
          }
        }
        finish(err);
        return { error: err };
      }
      if (netStat && !isModule) netStat.push({ iter, net: n.id, exp: P.stats.expansions - x0, kind: n.source!.kind, src: [n.source!.lv, n.source!.i, n.source!.j], sinks: n.sinks.map((t) => [t.lv, t.i, t.j]) });
    }
    const over = P.updateHistory();
    att.overuse.push(over);
    att.iterMs.push(Math.round(performance.now() - tI));
    att.iterNets.push(list.length);
    att.iterExp.push(P.stats.expansions - e0);
    if ((globalThis as { MCDEBUG?: boolean }).MCDEBUG) console.log(' pf iter', iter, 'nets', list.length, 'overused', over, 'pfac', P.pfac.toFixed(2));
    if (over === 0) {
      converged = true;
      break;
    }
    if (over < bestOver) {
      bestOver = over;
      bestIter = iter;
    } else if (iter - bestIter >= (bigGrid ? 8 : prm.pf.stall)) break;
    // grid placement has cheaper fallbacks (a wider slot): give up early when the overuse is not on its way to zero
    if (bigGrid && ((iter >= 10 && over > 0.05 * att.overuse[0]) || (iter >= 20 && over > 0.002 * att.overuse[0]))) break;
    if (iter === 0 && frozen.size) {
      sNode0 = P.sNode.slice();
      sEdge0 = P.sEdge.slice();
      for (const id of frozen) P.freeze(id);
    }
    list = todo.filter((n) => !frozen.has(n.id) && P.congested(n.id));
    P.pfac = Math.min(prm.pf.pfMax, P.pfac * prm.pf.pfMul);
  }
  if (!converged) {
    if ((globalThis as { MCDEBUG?: boolean }).MCDEBUG) P.dumpOveruse(todo);
    // how much of the remaining overuse lies on the nets of a big fan-out (> 64 sinks)
    att.bigOver = todo.filter((n) => n.sinks.length > 64).reduce((s, n) => s + P.overOf(n.id), 0);
    att.allOver = todo.reduce((s, n) => s + P.overOf(n.id), 0);
    const err = `pathfinder did not converge in ${att.iterations} iterations (${att.overuse[att.overuse.length - 1]} overused)${isModule ? ' in a module' : ''}`;
    finish(err);
    return { error: err };
  }
  P.commitAll(R, todo);
  if (R.bad) {
    finish('conflict in the committed routing');
    return { error: 'conflict in the committed routing' };
  }
  finish();
  const tB = performance.now();
  if (gp) {
    att.placeMs = gp.ms;
    att.place = `grid u${prm.grid!.util} s${prm.grid!.slot} F${gp.F} ${gp.nx}x${gp.nz} hpwl ${Math.round(gp.cost0)}->${Math.round(gp.cost)}`;
  }
  if (!isModule) {
    prm.routing = {
      W,
      H,
      NL,
      staticNode: sNode0,
      staticEdge: sEdge0,
      nets: todo.map((n) => ({ id: n.id, source: { i: n.source!.i, j: n.source!.j, lv: n.source!.lv }, sinks: n.sinks.map((s) => ({ ...s })) })),
      segs: R.segs,
      maxRamps: prm.pf.maxRamps,
    };
  }

  // ---- blocks ----
  const sx = 2 * W - 1;
  const sz = 2 * H - 1;
  const conc = (c: string) => `minecraft:${c}_concrete`;
  const floorBlock = colors ? conc(FLOOR_COLOR) : STONE;
  const supportBlock = (lv: number) => (colors ? conc(LEVEL_COLOR[Math.min(lv, LEVEL_COLOR.length - 1)]) : STONE);
  const gateBlock = (role: McRole) => (colors ? conc(ROLE_COLOR[role]) : STONE);
  const grid = new VoxelGrid(sx, 2 * NL + 1, sz);
  for (let x = 0; x < sx; x++) for (let z = 0; z < sz; z++) grid.set(x, 0, z, floorBlock);
  const cell = (i: number, j: number, d: number): [number, number] => [2 * i + (d === 0 ? 1 : d === 2 ? -1 : 0), 2 * j + (d === 1 ? 1 : d === 3 ? -1 : 0)];
  const geo: Geo = { W, H, grid, dust: [], torches: [], sources: [], macros: [], inPorts: [], outPorts: [], repeaters: 0, critical: 0, inputs: [], outputs: [], signs: [] };
  geo.inPorts = nl.inputs.map(() => ({ j: 0 }));
  geo.outPorts = nl.outputs.map(() => ({ j: 0 }));
  const putDust = (x: number, y: number, z: number, net: number) => {
    grid.set(x, y, z, 'minecraft:redstone_wire');
    geo.dust.push({ x, y, z, net });
  };
  const portRepeater = blockString('minecraft:repeater', { facing: 'west', delay: 1, locked: false, powered: false });

  for (const col of cols) {
    for (const it of col) {
      if (it.kind === 'macro') {
        const g = childGeo[it.idx];
        const m = nl.macros[it.idx];
        geo.macros.push({ geo: g, module: nl.modules.get(m.module)!, ox: 2 * it.ni, oz: 2 * it.nj, inNets: m.inputs, outNets: m.outputs });
        // the cells between the ring and the port repeaters of the tile carry the parent's wires
        m.inputs.forEach((net, k) => {
          if (nets[net].source) putDust(2 * it.ni + 1, 1, 2 * (it.nj + g.inPorts[k].j), net);
        });
        m.outputs.forEach((net, k) => {
          if (nets[net].sinks.length) putDust(2 * (it.ni + g.W - 2) + 1, 1, 2 * (it.nj + g.outPorts[k].j), net);
        });
        continue;
      }
      const x = 2 * it.ni;
      const z = 2 * it.nj;
      const y = 2 * it.lv + 1;
      // on an upper floor everything stands on a support block of that floor's colour
      const under = (ux: number, uz: number) => {
        if (it.lv > 0) grid.set(ux, y - 1, uz, supportBlock(it.lv));
      };
      if (it.kind === 'gate') {
        const g = nl.gates[it.idx];
        under(x, z);
        grid.set(x, y, z, gateBlock(g.role));
        geo.torches.push({ x: x + 1, y, z, net: g.output });
        grid.set(x + 1, y, z, blockString('minecraft:redstone_wall_torch', { facing: 'east', lit: false }));
        if (nets[g.output].sinks.length) geo.sources.push({ x: x + 2, y, z, net: g.output });
        for (const s of gateSlots.get(it.idx)!) {
          const [cx, cz] = cell(it.ni, it.nj, s.dir);
          if (nets[s.net].source) {
            under(cx, cz);
            putDust(cx, y, cz, s.net);
          }
        }
      } else if (panel && it.kind === 'in') {
        const inp = nl.inputs[it.idx];
        const back = colors ? conc(INPUT_COLOR) : STONE;
        // wall panel: the lever is on the west face of a solid block (it powers the block and the dust beside it), the indicator lamp is right below, the sign on the block above
        grid.set(x, y, z, inp.kind === 'block' ? 'minecraft:redstone_block' : back);
        if (inp.kind !== 'block') grid.set(x, y - 1, z, blockString('minecraft:redstone_lamp', { lit: false }));
        grid.set(x, y + 1, z, back);
        const dev = inp.kind === 'lever' ? blockString('minecraft:lever', { face: 'wall', facing: 'west', powered: false }) : inp.kind === 'button' ? blockString('minecraft:stone_button', { face: 'wall', facing: 'west', powered: false }) : '';
        if (dev) grid.set(x - 1, y, z, dev);
        grid.set(x - 1, y + 1, z, blockString('minecraft:oak_wall_sign', { facing: 'west', waterlogged: false }));
        geo.signs.push({ x: x - 1, y: y + 1, z, text: inp.name });
        geo.inputs.push({ id: inp.id, name: inp.name, partId: inp.partId, kind: inp.kind, initial: inp.initial, x: x - 1, y, z, face: 'wall', facing: 'west', lamp: inp.kind === 'block' ? undefined : [x, y - 1, z], sign: [x - 1, y + 1, z] });
        if (nets[inp.net].sinks.length) {
          under(x + 1, z);
          putDust(x + 1, y, z, inp.net);
          geo.sources.push({ x: x + 1, y, z, net: inp.net });
        }
      } else if (panel && it.kind === 'out') {
        const o = nl.outputs[it.idx];
        const back = colors ? conc(OUTPUT_COLOR) : STONE;
        grid.set(x, y, z, blockString('minecraft:redstone_lamp', { lit: false }));
        grid.set(x, y + 1, z, back);
        grid.set(x - 1, y + 1, z, blockString('minecraft:oak_wall_sign', { facing: 'west', waterlogged: false }));
        geo.signs.push({ x: x - 1, y: y + 1, z, text: o.name });
        geo.outputs.push({ id: o.id, name: o.name, partId: o.partId, x, y, z, sign: [x - 1, y + 1, z] });
        if (nets[o.net].source) {
          under(x + 1, z);
          putDust(x + 1, y, z, o.net);
        }
      } else if (it.kind === 'in') {
        const inp = nl.inputs[it.idx];
        geo.inPorts[it.idx].j = it.nj;
        if (isModule) {
          grid.set(x, y, z, portRepeater);
        } else {
          const block = inp.kind === 'lever' ? blockString('minecraft:lever', { face: 'floor', facing: 'east', powered: false }) : inp.kind === 'button' ? blockString('minecraft:stone_button', { face: 'floor', facing: 'east', powered: false }) : 'minecraft:redstone_block';
          grid.set(x, y, z, block);
          // the lever stands on a lamp: it lights up while the switch is on
          grid.set(x, y - 1, z, inp.kind === 'block' ? (colors ? conc(INPUT_COLOR) : STONE) : blockString('minecraft:redstone_lamp', { lit: false }));
          // a sign with the name stands west of it
          under(x - 1, z);
          grid.set(x - 1, y, z, blockString('minecraft:oak_sign', { rotation: 4, waterlogged: false }));
          geo.signs.push({ x: x - 1, y, z, text: inp.name });
          geo.inputs.push({ id: inp.id, name: inp.name, partId: inp.partId, kind: inp.kind, initial: inp.initial, x, y, z, face: 'floor', facing: 'east', lamp: [x, y - 1, z], sign: [x - 1, y, z] });
        }
        if (nets[inp.net].sinks.length) {
          under(x + 1, z);
          putDust(x + 1, y, z, inp.net);
          if (!isModule) geo.sources.push({ x: x + 1, y, z, net: inp.net });
        }
      } else {
        const o = nl.outputs[it.idx];
        geo.outPorts[it.idx].j = it.nj;
        if (isModule) grid.set(x, y, z, portRepeater);
        else {
          grid.set(x, y, z, blockString('minecraft:redstone_lamp', { lit: false }));
          grid.set(x, y - 1, z, colors ? conc(OUTPUT_COLOR) : STONE);
          grid.set(x, y + 1, z, blockString('minecraft:oak_sign', { rotation: 4, waterlogged: false }));
          geo.signs.push({ x, y: y + 1, z, text: o.name });
          geo.outputs.push({ id: o.id, name: o.name, partId: o.partId, x, y, z });
        }
        if (nets[o.net].source) {
          under(x - 1, z);
          putDust(x - 1, y, z, o.net);
        }
      }
    }
  }

  // routed wires: the nodes first
  const putNode = (L: number, i: number, j: number, net: number) => {
    const x = 2 * i;
    const z = 2 * j;
    const y = 2 * L + 1;
    if (grid.name(x, y, z) === AIR) {
      if (L > 0) grid.set(x, y - 1, z, supportBlock(L));
      putDust(x, y, z, net);
    }
  };
  for (const n of nets) {
    if (!n.source || !n.sinks.length) continue;
    putNode(n.source.lv, n.source.i, n.source.j, n.id);
    for (const s of n.sinks) putNode(s.lv, s.i, s.j, n.id);
  }
  for (const [net, segs] of R.segs) {
    for (const s of segs) {
      putNode(s.a[0], s.a[1], s.a[2], net);
      putNode(s.b[0], s.b[1], s.b[2], net);
    }
  }

  // edge cells: orient every net as a tree from its source; plain edges become dust, or a repeater when the signal gets weak
  const repDelay = new Map<number, number>();
  const dirBetween = (a: [number, number, number], b: [number, number, number]) => {
    for (let d = 0; d < 4; d++) if (a[1] + DI[d] === b[1] && a[2] + DJ[d] === b[2]) return d;
    return -1;
  };
  const key = (s: [number, number, number]) => `${s[0]},${s[1]},${s[2]}`;
  for (const [net, segs] of R.segs) {
    const n = nets[net];
    const adj = new Map<string, { to: [number, number, number]; seg: Seg }[]>();
    const link = (a: [number, number, number], b: [number, number, number], seg: Seg) => {
      const l = adj.get(key(a)) ?? [];
      l.push({ to: b, seg });
      adj.set(key(a), l);
    };
    for (const seg of segs) {
      link(seg.a, seg.b, seg);
      link(seg.b, seg.a, seg);
    }
    const root: [number, number, number] = [n.source!.lv, n.source!.i, n.source!.j];
    const p0 = n.source!.kind === 'gate' ? 15 : 14;
    if (prm.pf.repDP) {
      // the tree in DFS order, the power every node needs (bottom-up), the power its parent can promise (top-down):
      // a sink needs 2 (its input cell 1), a dust edge or a ramp adds 2, a repeater (plain edges only) needs 1 and gives 15
      const tn: [number, number, number][] = [root];
      const par = [-1];
      const isRamp = [false];
      const idx = new Map([[key(root), 0]]);
      for (let k = 0; k < tn.length; k++)
        for (const { to, seg } of adj.get(key(tn[k])) ?? []) {
          if (idx.has(key(to))) continue;
          idx.set(key(to), tn.length);
          tn.push(to);
          par.push(k);
          isRamp.push(seg.ramp);
        }
      const N = tn.length;
      const limit = new Int8Array(N);
      limit[0] = p0;
      for (let k = 1; k < N; k++) limit[k] = isRamp[k] ? limit[par[k]] - 2 : 15;
      const need = new Int8Array(N).fill(1);
      for (const s of n.sinks) {
        const k = idx.get(key([s.lv, s.i, s.j]));
        if (k !== undefined) need[k] = 2;
      }
      const rep = new Uint8Array(N);
      for (let k = N - 1; k > 0; k--) {
        if (need[k] > limit[k]) return { error: `a ramp chain is too long for the signal (net ${net})` };
        let req = need[k] + 2;
        if (!isRamp[k] && req > limit[par[k]]) {
          rep[k] = 1;
          req = 1;
        }
        if (req > need[par[k]]) need[par[k]] = req;
      }
      if (need[0] > limit[0]) return { error: `a ramp chain is too long for the signal (net ${net})` };
      const reps = new Int32Array(N);
      const run = new Int32Array(N);
      let maxReps = 0;
      for (let k = 1; k < N; k++) {
        const a = tn[par[k]];
        const to = tn[k];
        const d = dirBetween(a, to);
        const [cx, cz] = cell(a[1], a[2], d);
        reps[k] = reps[par[k]] + rep[k];
        if (reps[k] > maxReps) maxReps = reps[k];
        run[k] = isRamp[k] ? run[par[k]] + 1 : 0;
        if (!isModule && run[k] > (prm.dbg.maxRampRun ?? 0)) prm.dbg.maxRampRun = run[k];
        if (isRamp[k]) {
          const lowL = Math.min(a[0], to[0]);
          grid.set(cx, 2 * lowL + 1, cz, supportBlock(lowL + 1));
          putDust(cx, 2 * lowL + 2, cz, net);
          continue;
        }
        const y = 2 * a[0] + 1;
        if (a[0] > 0) grid.set(cx, y - 1, cz, supportBlock(a[0]));
        if (rep[k]) {
          grid.set(cx, y, cz, blockString('minecraft:repeater', { facing: ['west', 'north', 'east', 'south'][d], delay: 1, locked: false, powered: false }));
          geo.repeaters++;
        } else putDust(cx, y, cz, net);
      }
      repDelay.set(net, maxReps);
      continue;
    }
    const stack = [{ s: root, p: p0, reps: 0 }];
    const seen = new Set([key(root)]);
    let maxReps = 0;
    while (stack.length) {
      const cur = stack.pop()!;
      for (const { to, seg } of adj.get(key(cur.s)) ?? []) {
        if (seen.has(key(to))) continue;
        seen.add(key(to));
        const d = dirBetween(cur.s, to);
        const [cx, cz] = cell(cur.s[1], cur.s[2], d);
        let p = cur.p;
        let reps = cur.reps;
        if (seg.ramp) {
          const lowL = Math.min(cur.s[0], to[0]);
          grid.set(cx, 2 * lowL + 1, cz, supportBlock(lowL + 1));
          putDust(cx, 2 * lowL + 2, cz, net);
          if (p < 4) return { error: 'a ramp was routed on a weak signal' };
          p -= 2;
        } else {
          const y = 2 * cur.s[0] + 1;
          if (cur.s[0] > 0) grid.set(cx, y - 1, cz, supportBlock(cur.s[0]));
          if (p <= 7) {
            // facing = the side the signal comes from
            grid.set(cx, y, cz, blockString('minecraft:repeater', { facing: ['west', 'north', 'east', 'south'][d], delay: 1, locked: false, powered: false }));
            p = 15;
            reps++;
            geo.repeaters++;
          } else {
            putDust(cx, y, cz, net);
            p -= 2;
          }
        }
        maxReps = Math.max(maxReps, reps);
        stack.push({ s: to, p, reps });
      }
    }
    repDelay.set(net, maxReps);
  }

  // critical path in redstone ticks: gates + repeaters (+ the two port repeaters and the inside of a tile), longest chain
  const driver = new Map<number, { gate?: number; macro?: number }>();
  nl.gates.forEach((g, i) => driver.set(g.output, { gate: i }));
  nl.macros.forEach((m, k) => m.outputs.forEach((o) => driver.set(o, { macro: k })));
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  const arrival = (net: number): number => {
    const d = driver.get(net);
    if (!d) return 0;
    const id = d.gate !== undefined ? `g${d.gate}` : `m${d.macro}`;
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const ins = d.gate !== undefined ? nl.gates[d.gate].inputs : nl.macros[d.macro!].inputs;
    let m = 0;
    for (const i of ins) m = Math.max(m, arrival(i) + (repDelay.get(i) ?? 0));
    visiting.delete(id);
    const v = m + (d.gate !== undefined ? 1 : 2 + childGeo[d.macro!].critical);
    memo.set(id, v);
    return v;
  };
  for (const o of nl.outputs) geo.critical = Math.max(geo.critical, arrival(o.net) + (repDelay.get(o.net) ?? 0));
  att.blocksMs = performance.now() - tB;
  return geo;
}

/** Fill in the states of a built circuit: tiles are stamped, torches/lamps/levers get their values, dust gets its connections and power. */
function assemble(nl: McNetlist, top: Geo, prm: Params): LayoutResult | { error: string } {
  const { colors } = prm;
  const grid = top.grid;
  const init = new Map<string, 0 | 1>(nl.inputs.map((i) => [i.id, i.initial]));
  const ev = evalNetlist(nl, init);
  const val = ev.stable ? ev.v : new Uint8Array(nl.netCount);
  const on = (net: number) => !!val[net];

  const dust: [number, number, number][] = [];
  const dustNet: number[] = [];
  const sources: [number, number, number][] = [];
  const at = (x: number, y: number, z: number) => (y * grid.sz + z) * grid.sx + x;
  let nextNet = nl.netCount;
  let repeaters = 0;
  const TINT = ['white', 'cyan', 'pink', 'brown', 'black', 'light_blue'];
  const tintOf = new Map<Geo, string>();

  // own cells of the top level, then every tile instance (recursively)
  const place = (geo: Geo, bx: number, bz: number, v: Uint8Array, base: number, isTop: boolean, tint?: string): void => {
    if (!isTop) {
      const g = geo.grid;
      for (let y = 0; y < g.sy; y++)
        for (let z = 0; z < g.sz; z++)
          for (let x = 0; x < g.sx; x++) {
            const b = g.get(x, y, z);
            if (b === AIR) continue;
            grid.set(bx + x, y, bz + z, y === 0 && tint ? `minecraft:${tint}_concrete` : b);
          }
    }
    for (const t of geo.torches) grid.set(bx + t.x, t.y, bz + t.z, blockString('minecraft:redstone_wall_torch', { facing: 'east', lit: !!v[t.net] }));
    for (const d of geo.dust) {
      dust.push([bx + d.x, d.y, bz + d.z]);
      dustNet.push(base + d.net);
    }
    for (const s of geo.sources) if (v[s.net]) sources.push([bx + s.x, s.y, bz + s.z]);
    repeaters += geo.repeaters;
    for (const m of geo.macros) {
      const mv = evalNetlist(m.module, new Map(m.module.inputs.map((p, k) => [p.id, v[m.inNets[k]] as 0 | 1]))).v;
      let t = tintOf.get(m.geo);
      if (!t) {
        t = TINT[tintOf.size % TINT.length];
        tintOf.set(m.geo, t);
      }
      const b2 = nextNet;
      nextNet += m.module.netCount;
      place(m.geo, bx + m.ox, bz + m.oz, mv, b2, false, colors ? t : undefined);
    }
  };
  // lamps and levers of the top level reflect the initial state
  for (const o of top.outputs) {
    const net = nl.outputs.find((x) => x.id === o.id)!.net;
    grid.set(o.x, o.y, o.z, blockString('minecraft:redstone_lamp', { lit: on(net) }));
  }
  for (const i of top.inputs) {
    const inp = nl.inputs.find((x) => x.id === i.id)!;
    if (inp.kind === 'lever') grid.set(i.x, i.y, i.z, blockString('minecraft:lever', { face: i.face ?? 'floor', facing: i.facing ?? 'east', powered: on(inp.net) }));
    if (inp.kind !== 'block' && i.lamp) grid.set(i.lamp[0], i.lamp[1], i.lamp[2], blockString('minecraft:redstone_lamp', { lit: inp.kind === 'lever' && on(inp.net) }));
  }
  place(top, 0, 0, val, 0, true);

  // dust power: every source gives 15, dust loses 1 per step, a repeater restores 15 (a worklist of the cells whose power rose)
  const names = ['east', 'south', 'west', 'north'];
  const WIRE = 'minecraft:redstone_wire';
  const isSolid = (x: number, y: number, z: number) => isSolidName(grid.name(x, y, z));
  const cells = grid.sx * grid.sy * grid.sz;
  const dustAt = new Int32Array(cells).fill(-1);
  dust.forEach(([x, y, z], k) => (dustAt[at(x, y, z)] = k));
  const conn = dust.map(([x, y, z]) => dustConnections(grid, x, y, z));
  // the dust graph as CSR over the dust indices
  const adjStart = new Int32Array(dust.length + 1);
  const adjList: number[] = [];
  for (let k = 0; k < dust.length; k++) {
    const [x, y, z] = dust[k];
    const c = conn[k];
    for (let d = 0; d < 4; d++) {
      if (c[names[d]] === 'none') continue;
      const nx = x + DI[d];
      const nz = z + DJ[d];
      let to = -1;
      if (grid.name(nx, y, nz) === WIRE) to = at(nx, y, nz);
      else if (c[names[d]] === 'up' && grid.name(nx, y + 1, nz) === WIRE) to = at(nx, y + 1, nz);
      else if (!isSolid(nx, y, nz) && grid.name(nx, y - 1, nz) === WIRE) to = at(nx, y - 1, nz);
      if (to >= 0 && dustAt[to] >= 0) adjList.push(dustAt[to]);
    }
    adjStart[k + 1] = adjList.length;
  }
  // sanity: dust of different nets must never be connected
  for (let k = 0; k < dust.length; k++)
    for (let e = adjStart[k]; e < adjStart[k + 1]; e++) {
      const o = adjList[e];
      if (dustNet[k] !== dustNet[o]) return { error: `nets ${dustNet[k]} and ${dustNet[o]} touch at ${dust[k].join(',')}` };
    }
  const power = new Uint8Array(cells);
  const work: number[] = [];
  const raise = (c: number, p: number) => {
    if (power[c] >= p) return;
    power[c] = p;
    work.push(c);
  };
  // repeaters by the cell they read from: the output cell gets 15 once the input has any power
  const repOut = new Map<number, number[]>();
  const repeaterCells: { x: number; y: number; z: number; face: number }[] = [];
  const repId = grid.palette.map((b) => b.startsWith('minecraft:repeater'));
  for (let y = 1; y < grid.sy; y++)
    for (let z = 0; z < grid.sz; z++)
      for (let x = 0; x < grid.sx; x++) {
        if (!repId[grid.data[at(x, y, z)]]) continue;
        const face = names.indexOf(parseFacing(grid.get(x, y, z)));
        repeaterCells.push({ x, y, z, face });
        const inp = at(x + DI[face], y, z + DJ[face]);
        const l = repOut.get(inp) ?? [];
        l.push(at(x - DI[face], y, z - DJ[face]));
        repOut.set(inp, l);
      }
  const spread = () => {
    while (work.length) {
      const c = work.pop()!;
      const p = power[c];
      const outs = repOut.get(c);
      if (outs && p > 0) for (const o of outs) raise(o, 15);
      const k = dustAt[c];
      if (k < 0 || p <= 1) continue;
      for (let e = adjStart[k]; e < adjStart[k + 1]; e++) {
        const [x, y, z] = dust[adjList[e]];
        raise(at(x, y, z), p - 1);
      }
    }
  };
  if (prm.pf.checkPower) {
    for (const s of top.sources) raise(at(s.x, s.y, s.z), 15);
    spread();
    let weak = 0;
    for (const [x, y, z] of dust) if (power[at(x, y, z)] === 0) weak++;
    prm.dbg.unpowered = weak;
    power.fill(0);
  }
  for (const [x, y, z] of sources) raise(at(x, y, z), 15);
  spread();
  for (const r of repeaterCells) {
    const inp = power[at(r.x + DI[r.face], r.y, r.z + DJ[r.face])];
    grid.set(r.x, r.y, r.z, blockString('minecraft:repeater', { facing: names[r.face], delay: 1, locked: false, powered: inp > 0 }));
  }
  dust.forEach(([x, y, z], k) => grid.set(x, y, z, blockString(WIRE, { ...conn[k], power: power[at(x, y, z)] })));

  return {
    grid,
    inputs: top.inputs,
    outputs: top.outputs,
    stats: { gates: countGates(nl), repeaters, blocks: grid.count(), sizeX: grid.sx, sizeY: grid.sy, sizeZ: grid.sz, pitch: prm.pitch, levels: (grid.sy - 1) / 2, criticalPathTicks: top.critical },
    netValues: val,
    torches: top.torches,
    signs: top.signs,
    dustCells: top.dust.map((d) => {
      const b = grid.get(d.x, d.y, d.z);
      return { ...d, conn: b.slice(b.indexOf('[') + 1, -1).split(',').filter((p) => !p.startsWith('power')).join(',') };
    }),
  };
}

function parseFacing(block: string): string {
  const m = /facing=(\w+)/.exec(block);
  return m ? m[1] : 'east';
}
