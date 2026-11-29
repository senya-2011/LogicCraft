import { pinWorld, type PartDef, type Point, type Sheet, type Wire } from './model';
import { distToSegment, pointOnSegment, samePoint, simplifyPath } from './geometry';

const clone = (p: Point): Point => ({ x: p.x, y: p.y });

function isH(a: Point, b: Point): boolean {
  return Math.abs(a.y - b.y) < 0.01;
}
function isV(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 0.01;
}

/**
 * Move segment `i` (points[i] -> points[i+1]) of an orthogonal wire sideways by (dx, dy).
 * Only the perpendicular component is applied. When the segment touches a wire end the
 * end point stays where it was (so the wire stays attached to its pin) and a bend is added.
 */
export function moveSegment(points: Point[], i: number, dx: number, dy: number): Point[] {
  const a = points[i];
  const b = points[i + 1];
  if (!a || !b) return points;
  let mx = dx;
  let my = dy;
  if (isH(a, b)) mx = 0;
  else if (isV(a, b)) my = 0;
  if (!mx && !my) return points;
  const out = points.map(clone);
  out[i] = { x: a.x + mx, y: a.y + my };
  out[i + 1] = { x: b.x + mx, y: b.y + my };
  // keep the free ends anchored: re-insert the original end point
  if (i === 0) out.unshift(clone(a));
  if (i + 1 === points.length - 1) out.push(clone(b));
  return simplifyPath(out);
}

/**
 * Create a small jog on segment `i` at position `at` (a point on the segment) and shift it
 * sideways by the perpendicular part of (dx, dy). `half` is the half width of the jog.
 */
export function jogSegment(points: Point[], i: number, at: Point, dx: number, dy: number, half = 60): Point[] {
  const a = points[i];
  const b = points[i + 1];
  if (!a || !b) return points;
  const horizontal = isH(a, b);
  const vertical = isV(a, b);
  if (!horizontal && !vertical) return points;
  const len = horizontal ? Math.abs(b.x - a.x) : Math.abs(b.y - a.y);
  const h = Math.min(half, len / 2 - 1);
  if (h <= 1) return moveSegment(points, i, dx, dy);
  const dir = horizontal ? Math.sign(b.x - a.x) : Math.sign(b.y - a.y);
  // clamp the centre so the jog stays inside the segment
  const c = horizontal
    ? Math.min(Math.max(at.x, Math.min(a.x, b.x) + h), Math.max(a.x, b.x) - h)
    : Math.min(Math.max(at.y, Math.min(a.y, b.y) + h), Math.max(a.y, b.y) - h);
  const p1 = horizontal ? { x: c - dir * h, y: a.y } : { x: a.x, y: c - dir * h };
  const p2 = horizontal ? { x: c + dir * h, y: a.y } : { x: a.x, y: c + dir * h };
  const out = [...points.slice(0, i + 1).map(clone), p1, p2, ...points.slice(i + 1).map(clone)];
  // p1,p2 are segment i+1 of the new polyline
  return moveSegment(out, i + 1, dx, dy);
}

/** Move one vertex; neighbours that are not wire ends follow so segments stay orthogonal. */
export function moveVertex(points: Point[], i: number, dx: number, dy: number): Point[] {
  const out = points.map(clone);
  const v = out[i];
  if (!v) return points;
  const last = out.length - 1;
  const old = { x: v.x, y: v.y };
  v.x += dx;
  v.y += dy;
  const follow = (j: number) => {
    if (j < 0 || j > last) return;
    if (j === 0 || j === last) return; // ends stay anchored
    const n = out[j];
    if (isH(old, points[j])) n.y += dy; // was horizontal to the vertex: keep it horizontal
    else if (isV(old, points[j])) n.x += dx;
  };
  follow(i - 1);
  follow(i + 1);
  // anything still diagonal (e.g. next to an anchored end) is routed with an L-shape
  const res: Point[] = [out[0]];
  for (let k = 1; k < out.length; k++) {
    const p = res[res.length - 1];
    const q = out[k];
    if (!isH(p, q) && !isV(p, q)) res.push({ x: q.x, y: p.y });
    res.push(q);
  }
  return simplifyPath(res);
}

/** Insert a vertex into segment `i` at `at` (no geometry change). */
export function insertVertex(points: Point[], i: number, at: Point): Point[] {
  const out = points.map(clone);
  out.splice(i + 1, 0, clone(at));
  return out;
}

/** Points where a wire connects to something else: pins and any point of another wire lying on it. */
function junctionPoints(sheet: Sheet, defs: Map<string, PartDef>, wire: Wire): Point[] {
  const pts: Point[] = [];
  for (const part of sheet.parts) {
    const def = defs.get(part.defId);
    if (!def) continue;
    for (const pin of def.pins) pts.push(pinWorld(part, pin));
  }
  for (const other of sheet.wires) {
    if (other.id === wire.id) continue;
    for (const p of other.points) pts.push(p);
  }
  return pts;
}

/** Index of the vertex that is a junction/end, after splitting wire at every junction on it. */
function withBreakpoints(sheet: Sheet, defs: Map<string, PartDef>, wire: Wire): { points: Point[]; keep: boolean[] } {
  const junctions = junctionPoints(sheet, defs, wire);
  const pts: Point[] = [];
  const keep: boolean[] = [];
  for (let i = 0; i < wire.points.length; i++) {
    pts.push(clone(wire.points[i]));
    keep.push(i === 0 || i === wire.points.length - 1 || junctions.some((j) => samePoint(j, wire.points[i])));
    if (i + 1 < wire.points.length) {
      const a = wire.points[i];
      const b = wire.points[i + 1];
      const inside = junctions
        .filter((j) => !samePoint(j, a) && !samePoint(j, b) && pointOnSegment(j, a, b))
        .sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y));
      const uniq: Point[] = [];
      for (const j of inside) if (!uniq.some((u) => samePoint(u, j))) uniq.push(j);
      for (const j of uniq) {
        pts.push(clone(j));
        keep.push(true);
      }
    }
  }
  return { points: pts, keep };
}

/**
 * Delete only the branch of a wire nearest to `at`: the stretch between the
 * nearest junctions (or free ends). The rest of the wire stays, split in two if needed.
 */
export function deleteBranch(sheet: Sheet, defs: Map<string, PartDef>, wireId: string, at: Point, newId: () => string): void {
  const wire = sheet.wires.find((w) => w.id === wireId);
  if (!wire) return;
  const { points, keep } = withBreakpoints(sheet, defs, wire);
  let seg = 0;
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const d = distToSegment(at, points[i], points[i + 1]);
    if (d < best) { best = d; seg = i; }
  }
  let lo = seg;
  while (lo > 0 && !keep[lo]) lo--;
  let hi = seg + 1;
  while (hi < points.length - 1 && !keep[hi]) hi++;
  const left = points.slice(0, lo + 1);
  const right = points.slice(hi);
  const idx = sheet.wires.indexOf(wire);
  const repl: Wire[] = [];
  if (left.length >= 2) repl.push({ ...wire, points: left });
  if (right.length >= 2) repl.push({ ...wire, id: repl.length ? newId() : wire.id, points: right, netName: repl.length ? undefined : wire.netName });
  sheet.wires.splice(idx, 1, ...repl);
}

export function setWireColor(sheet: Sheet, ids: Set<string>, color: string | undefined): void {
  for (const w of sheet.wires) {
    if (!ids.has(w.id)) continue;
    if (color) w.color = color;
    else delete w.color;
  }
}


function trimEnd(pts: Point[], segs: [Point, Point][], keep: Point[]): Point[] {
  let out = pts;
  for (let guard = 0; guard < 8 && out.length >= 2; guard++) {
    const p = out[out.length - 2];
    const q = out[out.length - 1];
    if (keep.some((k) => samePoint(k, q))) break;
    const horiz = Math.abs(p.y - q.y) < 0.01;
    const vert = Math.abs(p.x - q.x) < 0.01;
    if (!horiz && !vert) break;
    let entry: Point | null = null;
    let entryT = Infinity;
    for (const [a, b] of segs) {
      const same = horiz ? Math.abs(a.y - p.y) < 0.01 && Math.abs(b.y - p.y) < 0.01 : Math.abs(a.x - p.x) < 0.01 && Math.abs(b.x - p.x) < 0.01;
      if (!same) continue;
      const pos = (pt: Point) => (horiz ? pt.x : pt.y);
      const lo = Math.max(Math.min(pos(p), pos(q)), Math.min(pos(a), pos(b)));
      const hi = Math.min(Math.max(pos(p), pos(q)), Math.max(pos(a), pos(b)));
      if (lo > hi + 0.01) continue; // no overlap
      const fromP = pos(q) >= pos(p) ? lo : hi; // overlap end closest to p
      const t = Math.abs(fromP - pos(p));
      if (t < entryT) {
        entryT = t;
        entry = horiz ? { x: fromP, y: p.y } : { x: p.x, y: fromP };
      }
    }
    if (!entry || samePoint(entry, q)) break;
    out = samePoint(entry, p) ? out.slice(0, -1) : [...out.slice(0, -1), entry];
  }
  return out;
}

/**
 * A wire that ends on a junction must stop there: drop the part of the path that just runs
 * along an existing wire (the same net drawn twice). `keep` are pin positions, which stay put.
 */
export function trimOverlap(points: Point[], others: Wire[], keep: Point[]): Point[] {
  const segs: [Point, Point][] = [];
  for (const w of others) for (let i = 0; i + 1 < w.points.length; i++) segs.push([w.points[i], w.points[i + 1]]);
  const a = trimEnd(points, segs, keep);
  const b = trimEnd([...a].reverse(), segs, keep).reverse();
  return b.length >= 2 ? b : points;
}
