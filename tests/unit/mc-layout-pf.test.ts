import { describe, expect, it } from 'vitest';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import type { Project } from '../../src/core/model';
import { lowerSheet } from '../../src/core/mc/lower';
import { layoutNetlistPF, type PFDebug } from '../../src/core/mc/layout-pf';
import { checkRouting } from '../../src/core/mc/route-check';
import { buildAdder } from '../../tools/demos';
import { buildGateShowcase, buildRippleAdder, buildSrLatch } from '../../tools/mc/demos';

const defsOf = (p: Project) => new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));

function run(p: Project, opts: { floors?: number; tiles?: boolean } = {}) {
  const nl = lowerSheet(p.sheets[0], defsOf(p), { tiles: opts.tiles ?? false });
  expect(nl.errors).toEqual([]);
  const dbg: PFDebug = { attempts: [] };
  const r = layoutNetlistPF(nl, { floors: opts.floors }, dbg);
  return { nl, r, dbg };
}

describe('PathFinder layout', () => {
  const cases: [string, () => Project, { floors?: number; tiles?: boolean }][] = [
    ['full adder', () => buildAdder(0, 0, 0), {}],
    ['full adder on 3 floors', () => buildAdder(), { floors: 3 }],
    ['gate showcase on 4 floors', buildGateShowcase, { floors: 4 }],
    ['SR latch', buildSrLatch, {}],
    ['4-bit ripple adder (flat)', () => buildRippleAdder(4), {}],
    ['2-bit ripple adder (tiles)', () => buildRippleAdder(2), { tiles: true }],
  ];
  for (const [name, make, opts] of cases) {
    it(`routes ${name} legally`, () => {
      const { r, dbg } = run(make(), opts);
      if ('error' in r) throw new Error(r.error);
      expect(dbg.chosen?.ok).toBe(true);
      expect(dbg.routing).toBeDefined();
      expect(checkRouting(dbg.routing!)).toEqual([]);
      // every routed net of the top level has segments, the overuse of the taken attempt ends at zero
      expect(dbg.chosen!.overuse.at(-1)).toBe(0);
    });
  }

  it('converges on the smallest pitch for the 4-bit ripple adder', () => {
    const { r, dbg } = run(buildRippleAdder(4));
    if ('error' in r) throw new Error(r.error);
    expect(r.stats.pitch).toBe(3);
    expect(dbg.attempts.filter((a) => !a.module && !a.ok)).toEqual([]);
  });

  it('is deterministic', () => {
    const a = run(buildRippleAdder(2));
    const b = run(buildRippleAdder(2));
    if ('error' in a.r || 'error' in b.r) throw new Error('layout failed');
    expect(a.r.stats).toEqual(b.r.stats);
    expect(a.r.dustCells).toEqual(b.r.dustCells);
  });

  it('grid placement routes legally and is deterministic', () => {
    const grid = () => {
      const p = buildRippleAdder(8);
      const nl = lowerSheet(p.sheets[0], defsOf(p), { tiles: false });
      const dbg: PFDebug = { attempts: [] };
      const r = layoutNetlistPF(nl, {}, dbg, { place: 'grid' });
      if ('error' in r) throw new Error(r.error);
      return { r, dbg };
    };
    const a = grid();
    expect(a.dbg.chosen?.place).toMatch(/^grid /);
    expect(checkRouting(a.dbg.routing!)).toEqual([]);
    expect(a.dbg.chosen!.overuse.at(-1)).toBe(0);
    const b = grid();
    expect(b.dbg.chosen?.place).toBe(a.dbg.chosen?.place);
    expect(b.r.stats).toEqual(a.r.stats);
    expect(b.r.dustCells).toEqual(a.r.dustCells);
  });

  it('the checker finds shared cells, missing air and broken trees', () => {
    const { r, dbg } = run(buildAdder(0, 0, 0));
    if ('error' in r) throw new Error(r.error);
    const rt = dbg.routing!;
    const [n1, n2] = [...rt.segs.keys()];
    const s1 = rt.segs.get(n1)!;
    const s2 = rt.segs.get(n2)!;
    // another net on the first segment of n1
    const shared = { ...rt, segs: new Map([...rt.segs, [n2, [...s2, s1[0]]]]) };
    expect(checkRouting(shared).some((e) => /belongs to nets|used by nets/.test(e))).toBe(true);
    // a net without its segments is not connected
    const broken = { ...rt, segs: new Map([...rt.segs, [n1, []]]) };
    expect(checkRouting(broken).some((e) => /not connected/.test(e))).toBe(true);
    // a wire of another net over the low end of a ramp
    const ramp = [...rt.segs].flatMap(([net, ss]) => ss.filter((s) => s.ramp).map((s) => ({ net, s })))[0];
    if (ramp) {
      const low = ramp.s.a[0] < ramp.s.b[0] ? ramp.s.a : ramp.s.b;
      const other = rt.nets.find((n) => n.id !== ramp.net)!;
      const up: [number, number, number] = [low[0] + 1, low[1], low[2]];
      const fake = { ...rt, nets: [...rt.nets.filter((n) => n.id !== other.id), { ...other, sinks: [...other.sinks, { lv: up[0], i: up[1], j: up[2] }] }] };
      expect(checkRouting(fake).some((e) => /air above a ramp|closed node/.test(e))).toBe(true);
    }
  });
});
