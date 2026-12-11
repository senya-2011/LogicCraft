import { describe, expect, it } from 'vitest';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import type { Project } from '../../src/core/model';
import { lowerSheet, type McGate, type McNetlist } from '../../src/core/mc/lower';
import { optimizeNetlist } from '../../src/core/mc/optimize';
import { buildRippleAdder, buildSrLatch } from '../../tools/mc/demos';
import { checkCombinational, checkSequential } from '../../tools/mc/nor-sim';
import { sha256RoundNl } from '../../tools/mc/sha256-netlist';

const defsOf = (p: Project) => new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));

function net(ins: string[], gates: [number[], number][], outs: [string, number][], netCount: number): McNetlist {
  return {
    netCount,
    macros: [],
    modules: new Map(),
    inputs: ins.map((id, net) => ({ id, partId: id, name: id, kind: 'lever', net, initial: 0 })),
    outputs: outs.map(([id, net]) => ({ id, partId: id, name: id, net })),
    gates: gates.map(([inputs, output], i): McGate => ({ id: `g${i}`, inputs, output, role: 'nor' })),
    warnings: [],
    errors: [],
  };
}

describe('optimizeNetlist', () => {
  it('removes a double inversion and moves the output to the source', () => {
    // y = NOT(NOT(a)) | b  -> nor(a, b) feeding a NOT
    const nl = net(['a', 'b'], [[[0], 2], [[2], 3], [[3, 1], 4], [[4], 5]], [['y', 5]], 6);
    const { netlist, stats } = optimizeNetlist(nl);
    expect(stats.doubleNot).toBeGreaterThan(0);
    expect(netlist.gates.length).toBe(2);
    expect(checkCombinational(nl, netlist, 16)).toBeNull();
  });

  it('merges equal cells and absorbs OR into the NOR it feeds', () => {
    // o1 = nor(a, b), o2 = nor(b, a) (the same), y = nor(NOT(nor(a, b)), c) = nor(a, b, c)
    const nl = net(['a', 'b', 'c'], [[[0, 1], 3], [[1, 0], 4], [[4], 5], [[5, 2], 6]], [['o1', 3], ['o2', 4], ['y', 6]], 7);
    const { netlist, stats } = optimizeNetlist(nl);
    expect(stats.merged).toBe(1);
    expect(stats.absorbed).toBe(1);
    expect(netlist.gates.map((g) => g.inputs.length).sort()).toEqual([2, 3]);
    expect(checkCombinational(nl, netlist, 16)).toBeNull();
  });

  it('folds constants: nor(x, ~x) = 0, an unconnected net is 0', () => {
    const nl = net(['a'], [[[0], 1], [[0, 1], 2], [[2, 5], 3]], [['z', 2], ['y', 3]], 6);
    const { netlist } = optimizeNetlist(nl);
    expect(netlist.gates.length).toBe(0);
    expect(checkCombinational(nl, netlist, 4)).toBeNull();
    expect(netlist.inputs.some((i) => i.kind === 'block')).toBe(true); // y = 1 needs a redstone block
  });

  it('keeps the ripple adder equivalent and makes it 3x smaller', () => {
    const p = buildRippleAdder(4);
    const nl = lowerSheet(p.sheets[0], defsOf(p), { tiles: false });
    const { netlist } = optimizeNetlist(nl);
    expect(netlist.gates.length).toBeLessThan(nl.gates.length / 3);
    expect(checkCombinational(nl, netlist, 200)).toBeNull();
  });

  it('keeps the SR latch', () => {
    const p = buildSrLatch();
    const nl = lowerSheet(p.sheets[0], defsOf(p), { tiles: false });
    const { netlist } = optimizeNetlist(nl);
    const [s, r] = ['sS', 'sR'];
    const steps = [{ [s]: 1 }, { [s]: 0 }, { [r]: 1 }, { [r]: 0 }, { [s]: 1 }, { [s]: 0 }, { [r]: 1 }, { [r]: 0 }];
    expect(checkSequential(nl, netlist, steps)).toBeNull();
  });

  it('keeps a SHA-256 round equivalent', () => {
    const nl = sha256RoundNl();
    const { netlist } = optimizeNetlist(nl);
    expect(checkCombinational(nl, netlist, 30)).toBeNull();
  });
});
