import { describe, expect, it } from 'vitest';
import { clone, type DrawPrim } from '../../src/core/model';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import {
  arcPath,
  autoSymbol,
  flattenPath,
  hitDistance,
  normalizeShapeDef,
  pickPrim,
  primBox,
  renamePin,
  snap,
  symbolBounds,
  toShapeDef,
  uniquePinName,
  validatePins,
} from '../../src/core/parts/symbolEdit';

const dff = () => clone(BUILTIN_DEFS.find((d) => d.id === 'D Flip Flop')!);
const and = () => clone(BUILTIN_DEFS.find((d) => d.id === 'AND-2')!);

describe('symbol editor geometry', () => {
  it('snaps to the symbol grid', () => {
    expect(snap(14)).toBe(10);
    expect(snap(16)).toBe(20);
    expect(snap(-14)).toBe(-10);
  });

  it('draws an arc with the correct large-arc flag', () => {
    const large = arcPath({ t: 'arc', cx: 0, cy: 0, r: 10, a1: 0, a2: 200 });
    const small = arcPath({ t: 'arc', cx: 0, cy: 0, r: 10, a1: 0, a2: 90 });
    expect(large).toContain('A 10 10 0 1 1');
    expect(small).toContain('A 10 10 0 0 1');
  });

  it('computes primitive boxes', () => {
    expect(primBox({ t: 'line', x1: 10, y1: 20, x2: 0, y2: 5 })).toEqual({ x1: 0, y1: 5, x2: 10, y2: 20 });
    expect(primBox({ t: 'rect', x: 5, y: 6, w: 10, h: 20 })).toEqual({ x1: 5, y1: 6, x2: 15, y2: 26 });
    expect(primBox({ t: 'circle', cx: 0, cy: 0, r: 5 })).toEqual({ x1: -5, y1: -5, x2: 5, y2: 5 });
    expect(primBox({ t: 'text', x: 50, y: 100, text: 'abc', size: 10, anchor: 'middle' }).x1).toBeLessThan(50);
  });

  it('measures the distance to outlines and picks the topmost primitive', () => {
    const line: DrawPrim = { t: 'line', x1: 0, y1: 0, x2: 10, y2: 0 };
    expect(hitDistance(line, 5, 3)).toBeCloseTo(3);
    expect(hitDistance({ t: 'rect', x: 0, y: 0, w: 10, h: 10, fill: '#fff' }, 5, 5)).toBe(0);
    expect(hitDistance({ t: 'rect', x: 0, y: 0, w: 10, h: 10, fill: 'none' }, 5, 5)).toBeGreaterThan(0);
    const prims: DrawPrim[] = [line, { t: 'rect', x: 0, y: 0, w: 10, h: 10, fill: '#fff' }];
    expect(pickPrim(prims, 5, 5)).toBe(1);
    expect(pickPrim(prims, 50, 50)).toBe(-1);
  });

  it('computes bounds including pins', () => {
    const b = symbolBounds([{ t: 'rect', x: 0, y: 0, w: 10, h: 10 }], [{ name: 'P', x: 30, y: -5, dir: 'in' }]);
    expect(b).toEqual({ x1: 0, y1: -5, x2: 30, y2: 10 });
    expect(symbolBounds([], [])).toEqual({ x1: 0, y1: 0, x2: 100, y2: 100 });
  });

  it('flattens an SVG path into editable points', () => {
    expect(flattenPath('M 0 0 L 10 0 L 10 10 Z')).toEqual([
      [0, 0],
      [10, 0],
      [10, 10],
    ]);
  });
});

describe('symbol definitions', () => {
  it('converts a gate body into a shape without losing pins or behaviour', () => {
    const def = and();
    const shape = toShapeDef(def);
    expect(shape.body.kind).toBe('shape');
    expect(shape.pins).toEqual(def.pins);
    expect(shape.behavior).toEqual(def.behavior);
    expect((shape.body as { prims: DrawPrim[] }).prims.length).toBeGreaterThan(0);
  });

  it('builds an automatic box symbol: inputs left, outputs right', () => {
    const def = autoSymbol(dff());
    expect(def.body.kind).toBe('rect');
    expect(def.pins.filter((p) => p.dir === 'in').every((p) => p.x < 0)).toBe(true);
    expect(def.pins.filter((p) => p.dir !== 'in').every((p) => p.x > 0)).toBe(true);
  });

  it('grows a shape to cover a pin that was moved out', () => {
    const def = toShapeDef(and());
    const moved = { ...def, pins: [...def.pins, { name: 'FAR', x: 900, y: 700, dir: 'out' as const }] };
    const normalized = normalizeShapeDef(moved);
    expect(normalized.body.kind).toBe('shape');
    if (normalized.body.kind === 'shape') {
      expect(normalized.body.width).toBeGreaterThanOrEqual(900);
      expect(normalized.body.height).toBeGreaterThanOrEqual(700);
    }
  });

  it('renames a pin and every behaviour reference to it', () => {
    const original = dff();
    const renamed = renamePin(original, 'CLK', 'CK');
    const behavior = renamed.behavior as { clockPin?: string };
    expect(renamed.pins.some((p) => p.name === 'CK')).toBe(true);
    expect(behavior.clockPin).toBe('CK');
    expect(original.pins.some((p) => p.name === 'CLK')).toBe(true);
  });

  it('validates pin names and produces unique defaults', () => {
    expect(validatePins([])).toBeNull();
    expect(validatePins([{ name: 'A', x: 0, y: 0, dir: 'in' }])).toBeNull();
    expect(validatePins([{ name: ' ', x: 0, y: 0, dir: 'in' }])).toMatch(/no name/i);
    expect(validatePins([
      { name: 'A', x: 0, y: 0, dir: 'in' },
      { name: 'A', x: 10, y: 0, dir: 'out' },
    ])).toMatch(/twice/i);
    expect(uniquePinName([])).toBe('P');
    expect(uniquePinName([{ name: 'P', x: 0, y: 0, dir: 'in' }])).toBe('P2');
    expect(uniquePinName([{ name: 'P', x: 0, y: 0, dir: 'in' }, { name: 'P2', x: 0, y: 0, dir: 'in' }])).toBe('P3');
  });
});
