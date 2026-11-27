import type { BBox, Point } from './model';

export const EPS = 0.01;

export function eq(a: number, b: number): boolean {
  return Math.abs(a - b) < EPS;
}

export function samePoint(a: Point, b: Point): boolean {
  return eq(a.x, b.x) && eq(a.y, b.y);
}

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function snap(v: number, grid: number): number {
  return Math.round(v / grid) * grid;
}

export function snapPoint(p: Point, grid: number, enabled = true): Point {
  if (!enabled) return { x: p.x, y: p.y };
  return { x: snap(p.x, grid), y: snap(p.y, grid) };
}

export function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}

export interface Segment {
  a: Point;
  b: Point;
}

export function segmentsOf(points: Point[]): Segment[] {
  const out: Segment[] = [];
  for (let i = 0; i + 1 < points.length; i++) out.push({ a: points[i], b: points[i + 1] });
  return out;
}

/** true if p lies on segment ab (inclusive), within eps */
export function pointOnSegment(p: Point, a: Point, b: Point, eps = 0.5): boolean {
  const minX = Math.min(a.x, b.x) - eps;
  const maxX = Math.max(a.x, b.x) + eps;
  const minY = Math.min(a.y, b.y) - eps;
  const maxY = Math.max(a.y, b.y) + eps;
  if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) return false;
  const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return Math.abs(cross) / len <= eps;
}

export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(p, a);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = clamp(t, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function bboxOfPoints(points: Point[]): BBox {
  if (!points.length) return { x1: 0, y1: 0, x2: 0, y2: 0 };
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const p of points) {
    x1 = Math.min(x1, p.x);
    y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x);
    y2 = Math.max(y2, p.y);
  }
  return { x1, y1, x2, y2 };
}

export function unionBBox(a: BBox, b: BBox): BBox {
  return {
    x1: Math.min(a.x1, b.x1),
    y1: Math.min(a.y1, b.y1),
    x2: Math.max(a.x2, b.x2),
    y2: Math.max(a.y2, b.y2),
  };
}

export function bboxContains(b: BBox, p: Point, pad = 0): boolean {
  return p.x >= b.x1 - pad && p.x <= b.x2 + pad && p.y >= b.y1 - pad && p.y <= b.y2 + pad;
}

export function bboxIntersects(a: BBox, b: BBox): boolean {
  return a.x1 <= b.x2 && a.x2 >= b.x1 && a.y1 <= b.y2 && a.y2 >= b.y1;
}

/** Removes duplicates and collinear middle points. */
export function simplifyPath(points: Point[]): Point[] {
  const pts: Point[] = [];
  for (const p of points) {
    if (!pts.length || !samePoint(pts[pts.length - 1], p)) pts.push({ x: p.x, y: p.y });
  }
  let changed = true;
  while (changed && pts.length > 2) {
    changed = false;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const c = pts[i + 1];
      const collinear = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) < EPS;
      if (collinear) {
        pts.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return pts;
}

export function pathLength(points: Point[]): number {
  let n = 0;
  for (let i = 0; i + 1 < points.length; i++) n += dist(points[i], points[i + 1]);
  return n;
}

export function midpointOfPath(points: Point[]): Point {
  if (!points.length) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  const total = pathLength(points);
  let acc = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const d = dist(points[i], points[i + 1]);
    if (acc + d >= total / 2) {
      const t = d === 0 ? 0 : (total / 2 - acc) / d;
      return { x: points[i].x + (points[i + 1].x - points[i].x) * t, y: points[i].y + (points[i + 1].y - points[i].y) * t };
    }
    acc += d;
  }
  return points[points.length - 1];
}

export type RouteMode = 'hv' | 'vh' | 'auto';

/** Orthogonal path with one corner. */
export function orthoPath(start: Point, end: Point, mode: RouteMode = 'auto', lastAxis: 'h' | 'v' = 'h'): Point[] {
  if (samePoint(start, end)) return [start];
  if (start.x === end.x || start.y === end.y) return [start, end];
  let m = mode;
  if (m === 'auto') m = lastAxis === 'h' ? 'hv' : 'vh';
  if (m === 'hv') return [start, { x: end.x, y: start.y }, end];
  return [start, { x: start.x, y: end.y }, end];
}

/** Break a path at a point that lies on one of its segments. */
export function splitPathAt(points: Point[], p: Point): { points: Point[]; index: number } | null {
  for (let i = 0; i + 1 < points.length; i++) {
    if (pointOnSegment(p, points[i], points[i + 1])) {
      if (samePoint(p, points[i])) return { points, index: i };
      if (samePoint(p, points[i + 1])) return { points, index: i + 1 };
      const copy = points.slice();
      copy.splice(i + 1, 0, { x: p.x, y: p.y });
      return { points: copy, index: i + 1 };
    }
  }
  return null;
}
