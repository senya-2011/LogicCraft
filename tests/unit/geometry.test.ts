import { describe, expect, it } from 'vitest';
import {
  bboxContains,
  bboxIntersects,
  bboxOfPoints,
  distToSegment,
  midpointOfPath,
  orthoPath,
  pathLength,
  pointOnSegment,
  segmentsOf,
  simplifyPath,
  snapPoint,
  splitPathAt,
  unionBBox,
} from '../../src/core/geometry';

const p = (x: number, y: number) => ({ x, y });

describe('geometry', () => {
  it('snaps points to the grid only when enabled', () => {
    expect(snapPoint(p(14, -16), 10)).toEqual(p(10, -20));
    expect(snapPoint(p(14, -16), 10, false)).toEqual(p(14, -16));
  });

  it('tests points on segments with a tolerance', () => {
    expect(pointOnSegment(p(5, 0), p(0, 0), p(10, 0))).toBe(true);
    expect(pointOnSegment(p(5, 0.4), p(0, 0), p(10, 0))).toBe(true);
    expect(pointOnSegment(p(5, 1), p(0, 0), p(10, 0))).toBe(false);
    expect(pointOnSegment(p(11, 0), p(0, 0), p(10, 0))).toBe(false);
    expect(distToSegment(p(5, 3), p(0, 0), p(10, 0))).toBeCloseTo(3);
    expect(distToSegment(p(-2, 0), p(0, 0), p(10, 0))).toBeCloseTo(2);
  });

  it('simplifies duplicate and collinear points', () => {
    expect(simplifyPath([p(0, 0), p(0, 0), p(10, 0), p(20, 0), p(20, 10)])).toEqual([p(0, 0), p(20, 0), p(20, 10)]);
    expect(simplifyPath([p(0, 0), p(5, 5), p(10, 10)])).toEqual([p(0, 0), p(10, 10)]);
  });

  it('builds an orthogonal path with one corner', () => {
    expect(orthoPath(p(0, 0), p(10, 10), 'hv')).toEqual([p(0, 0), p(10, 0), p(10, 10)]);
    expect(orthoPath(p(0, 0), p(10, 10), 'vh')).toEqual([p(0, 0), p(0, 10), p(10, 10)]);
    expect(orthoPath(p(0, 0), p(0, 10))).toEqual([p(0, 0), p(0, 10)]);
  });

  it('splits a path at a point on a segment', () => {
    expect(splitPathAt([p(0, 0), p(10, 0), p(10, 10)], p(4, 0))).toEqual({
      points: [p(0, 0), p(4, 0), p(10, 0), p(10, 10)],
      index: 1,
    });
    expect(splitPathAt([p(0, 0), p(10, 0)], p(0, 0))).toEqual({ points: [p(0, 0), p(10, 0)], index: 0 });
    expect(splitPathAt([p(0, 0), p(10, 0)], p(5, 5))).toBeNull();
  });

  it('measures paths and finds their midpoint', () => {
    const path = [p(0, 0), p(10, 0), p(10, 10)];
    expect(pathLength(path)).toBe(20);
    expect(midpointOfPath(path)).toEqual(p(10, 0));
    expect(segmentsOf(path)).toEqual([
      { a: p(0, 0), b: p(10, 0) },
      { a: p(10, 0), b: p(10, 10) },
    ]);
  });

  it('works with bounding boxes', () => {
    const box = bboxOfPoints([p(2, 3), p(-1, 8), p(4, -2)]);
    expect(box).toEqual({ x1: -1, y1: -2, x2: 4, y2: 8 });
    expect(bboxContains(box, p(0, 0))).toBe(true);
    expect(bboxContains(box, p(10, 0))).toBe(false);
    expect(bboxContains(box, p(5, 0), 1)).toBe(true);
    expect(unionBBox({ x1: 0, y1: 0, x2: 1, y2: 1 }, { x1: -1, y1: 0, x2: 0, y2: 2 })).toEqual({ x1: -1, y1: 0, x2: 1, y2: 2 });
    expect(bboxIntersects({ x1: 0, y1: 0, x2: 10, y2: 10 }, { x1: 5, y1: 5, x2: 15, y2: 15 })).toBe(true);
    expect(bboxIntersects({ x1: 0, y1: 0, x2: 1, y2: 1 }, { x1: 2, y1: 2, x2: 3, y2: 3 })).toBe(false);
  });
});
