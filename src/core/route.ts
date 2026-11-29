import { simplifyPath } from './geometry';
import type { Point, Sheet } from './model';

const CELL = 10;
const H = 1; // a horizontal wire passes through the cell
const V = 2; // a vertical wire passes through the cell
const X = 4; // a pin or a wire end/bend: nothing may touch it

/**
 * Orthogonal route from `a` to `b` that does not touch any other wire or pin: it may cross wires at a
 * right angle but never runs along one, never bends on one and never ends on a foreign pin (a crossing
 * or a bend on a wire would join two nets). Returns null when no such route exists.
 */
export function routeAvoiding(a: Point, b: Point, sheet: Sheet, pins: Point[], limit = 600_000): Point[] | null {
  const cx = (x: number) => Math.round(x / CELL);
  const cy = (y: number) => Math.round(y / CELL);
  const occ = new Map<number, number>();
  const key = (x: number, y: number) => x * 100_003 + y;
  const mark = (x: number, y: number, f: number) => occ.set(key(x, y), (occ.get(key(x, y)) ?? 0) | f);

  let minX = Math.min(cx(a.x), cx(b.x));
  let maxX = Math.max(cx(a.x), cx(b.x));
  let minY = Math.min(cy(a.y), cy(b.y));
  let maxY = Math.max(cy(a.y), cy(b.y));
  const grow = (x: number, y: number) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
  for (const w of sheet.wires) {
    for (let i = 0; i < w.points.length; i++) {
      const p = w.points[i];
      mark(cx(p.x), cy(p.y), X);
      grow(cx(p.x), cy(p.y));
      if (i + 1 >= w.points.length) continue;
      const q = w.points[i + 1];
      if (Math.abs(p.y - q.y) < 0.5) {
        for (let x = Math.min(cx(p.x), cx(q.x)); x <= Math.max(cx(p.x), cx(q.x)); x++) mark(x, cy(p.y), H);
      } else if (Math.abs(p.x - q.x) < 0.5) {
        for (let y = Math.min(cy(p.y), cy(q.y)); y <= Math.max(cy(p.y), cy(q.y)); y++) mark(cx(p.x), y, V);
      } else {
        // a diagonal wire (rare): treat its cells as blocked
        const n = Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y)) / CELL;
        for (let k = 0; k <= n; k++) mark(cx(p.x + ((q.x - p.x) * k) / n), cy(p.y + ((q.y - p.y) * k) / n), X);
      }
    }
  }
  for (const p of pins) {
    mark(cx(p.x), cy(p.y), X);
    grow(cx(p.x), cy(p.y));
  }
  const MARGIN = 40;
  minX -= MARGIN;
  maxX += MARGIN;
  minY -= MARGIN;
  maxY += MARGIN;

  const sx = cx(a.x);
  const sy = cy(a.y);
  const gx = cx(b.x);
  const gy = cy(b.y);
  // the endpoints themselves may be marked X (they are pins / wire ends): that is allowed
  const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  type Node = { x: number; y: number; d: number; g: number; f: number; prev: Node | null };
  const open: Node[] = [];
  const push = (n: Node) => {
    open.push(n);
    let i = open.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (open[p].f <= open[i].f) break;
      [open[p], open[i]] = [open[i], open[p]];
      i = p;
    }
  };
  const pop = (): Node => {
    const top = open[0];
    const last = open.pop()!;
    if (open.length) {
      open[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < open.length && open[l].f < open[m].f) m = l;
        if (r < open.length && open[r].f < open[m].f) m = r;
        if (m === i) break;
        [open[m], open[i]] = [open[i], open[m]];
        i = m;
      }
    }
    return top;
  };
  const best = new Map<number, number>(); // (cell, dir) -> best g
  const sk = (x: number, y: number, d: number) => key(x, y) * 5 + d;
  const heur = (x: number, y: number) => Math.abs(x - gx) + Math.abs(y - gy);
  push({ x: sx, y: sy, d: 4, g: 0, f: heur(sx, sy), prev: null });
  best.set(sk(sx, sy, 4), 0);
  let steps = 0;
  while (open.length && steps++ < limit) {
    const cur = pop();
    if (cur.x === gx && cur.y === gy) {
      const cells: Point[] = [];
      for (let n: Node | null = cur; n; n = n.prev) cells.push({ x: n.x * CELL, y: n.y * CELL });
      cells.reverse();
      const pts = simplifyPath([a, ...cells.slice(1, -1), b]);
      return pts.length >= 2 ? fixOrtho(pts) : null;
    }
    const here = occ.get(key(cur.x, cur.y)) ?? 0;
    for (let d = 0; d < 4; d++) {
      if (cur.d !== 4 && (DIRS[d][0] === -DIRS[cur.d][0] && DIRS[d][1] === -DIRS[cur.d][1])) continue; // no U-turns
      // standing on a wire (we crossed it): keep going straight, no bend there
      if (cur.d !== 4 && (here & (H | V)) && !(cur.x === sx && cur.y === sy) && d !== cur.d) continue;
      const nx = cur.x + DIRS[d][0];
      const ny = cur.y + DIRS[d][1];
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      const isGoal = nx === gx && ny === gy;
      const o = occ.get(key(nx, ny)) ?? 0;
      if (!isGoal) {
        if (o & X) continue;
        if (d < 2 && o & H) continue; // would run along a horizontal wire
        if (d >= 2 && o & V) continue;
      } else if (d < 2 ? o & H && !(o & X) : o & V && !(o & X)) {
        continue;
      }
      const g = cur.g + 1 + (cur.d !== 4 && cur.d !== d ? 6 : 0);
      const k = sk(nx, ny, d);
      if ((best.get(k) ?? Infinity) <= g) continue;
      best.set(k, g);
      push({ x: nx, y: ny, d, g, f: g + heur(nx, ny), prev: cur });
    }
  }
  return null;
}

/** make sure every segment is horizontal or vertical (the end points of ports may be off the 10-unit grid) */
function fixOrtho(pts: Point[]): Point[] {
  const out: Point[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const p = out[out.length - 1];
    const q = pts[i];
    if (Math.abs(p.x - q.x) > 0.5 && Math.abs(p.y - q.y) > 0.5) out.push({ x: q.x, y: p.y });
    out.push(q);
  }
  return simplifyPath(out);
}
