import { describe, expect, it } from 'vitest';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { Simulator } from '../../src/core/sim/engine';
import type { Project } from '../../src/core/model';
import { L0, L1, LX } from '../../src/core/values';
import { Builder } from '../../tools/demos';

function simulatorOf(project: Project) {
  const defs = new Map([...BUILTIN_DEFS, ...project.customDefs].map((d) => [d.id, d]));
  return new Simulator(project.sheets[0], defs, {});
}

describe('simulator', () => {
  it('evaluates an AND gate for every input combination', () => {
    const d = new Builder('and');
    const a = d.part('Binary Switch', -1000, 0, 'A', { value: '0' }, 'a');
    const b = d.part('Binary Switch', -1000, 400, 'B', { value: '0' }, 'b');
    const g = d.part('AND-2', 0, 0, 'U1', {}, 'g');
    const p = d.part('Binary Probe', 1000, 0, 'P', {}, 'p');
    d.wire([d.pin(a, 'OUT'), d.pin(g, 'INA')]);
    d.wire([d.pin(b, 'OUT'), d.pin(g, 'INB')]);
    d.wire([d.pin(g, 'OUT'), d.pin(p, 'IN')]);

    const sim = simulatorOf(d.project);
    for (const [av, bv, expected] of [
      [false, false, L0],
      [true, false, L0],
      [false, true, L0],
      [true, true, L1],
    ] as const) {
      sim.setSwitch('a', av);
      sim.setSwitch('b', bv);
      sim.settle();
      expect(sim.getPinValue('p', 'IN')).toBe(expected);
    }
  });

  it('reports a conflict as X when two drivers disagree', () => {
    const d = new Builder('conflict');
    const a = d.part('Binary Switch', -1000, 0, 'A', { value: '1' }, 'a');
    const b = d.part('Binary Switch', -1000, 200, 'B', { value: '0' }, 'b');
    const p = d.part('Binary Probe', 1000, 100, 'P', {}, 'p');
    d.wire([d.pin(a, 'OUT'), d.pin(p, 'IN')]);
    d.wire([d.pin(b, 'OUT'), d.pin(p, 'IN')]);

    const sim = simulatorOf(d.project);
    sim.settle();
    expect(sim.getPinValue('p', 'IN')).toBe(LX);
  });

  it('clocks a D flip-flop on a rising edge and clears unknown state', () => {
    const d = new Builder('dff');
    const dd = d.part('Binary Switch', -1000, 0, 'D', { value: '0' }, 'd');
    const clk = d.part('Binary Switch', -1000, 200, 'CLK', { value: '0' }, 'clk');
    const set = d.part('Binary Switch', -1000, 400, 'S', { value: '1' }, 's');
    const reset = d.part('Binary Switch', -1000, 600, 'R', { value: '1' }, 'r');
    const ff = d.part('D Flip Flop', 0, 0, 'U1', {}, 'ff');
    const q = d.part('Binary Probe', 1200, 0, 'Q', {}, 'q');
    d.wire([d.pin(dd, 'OUT'), d.pin(ff, 'D')]);
    d.wire([d.pin(clk, 'OUT'), d.pin(ff, 'CLK')]);
    d.wire([d.pin(set, 'OUT'), d.pin(ff, 'S/')]);
    d.wire([d.pin(reset, 'OUT'), d.pin(ff, 'R/')]);
    d.wire([d.pin(ff, 'Q'), d.pin(q, 'IN')]);

    const sim = simulatorOf(d.project);
    expect(sim.getPinValue('q', 'IN')).toBe(LX);

    sim.clearUnknowns();
    expect(sim.getPinValue('q', 'IN')).toBe(L0);

    sim.setSwitch('d', true);
    sim.setSwitch('clk', true); // rising edge
    sim.settle();
    expect(sim.getPinValue('q', 'IN')).toBe(L1);

    sim.setSwitch('d', false);
    sim.settle();
    sim.setSwitch('clk', false);
    sim.settle();
    sim.setSwitch('clk', true); // next rising edge
    sim.settle();
    expect(sim.getPinValue('q', 'IN')).toBe(L0);
  });

  it('pulls an undriven net high', () => {
    const d = new Builder('pullup');
    d.project.customDefs.push({
      id: 'Pull-up',
      name: 'Pull-up',
      category: 'Power',
      prefix: 'R',
      pins: [{ name: 'P', x: 0, y: 0, dir: 'passive' }],
      body: { kind: 'rect', width: 100, height: 100 },
      behavior: { kind: 'pullup' },
      source: 'builtin',
    });
    const pull = d.part('Pull-up', 0, 0, 'R1', {}, 'r');
    const p = d.part('Binary Probe', 1000, 0, 'P', {}, 'p');
    d.wire([d.pin(pull, 'P'), d.pin(p, 'IN')]);

    const sim = simulatorOf(d.project);
    sim.settle();
    expect(sim.getPinValue('p', 'IN')).toBe(L1);
  });

  it('counts a counter on clock edges', () => {
    const d = new Builder('counter');
    const clk = d.part('Binary Switch', -1000, 0, 'CLK', { value: '0' }, 'clk');
    const en = d.part('Binary Switch', -1000, 200, 'EN', { value: '1' }, 'en');
    const up = d.part('Binary Switch', -1000, 400, 'UP', { value: '1' }, 'up');
    const ld = d.part('Binary Switch', -1000, 600, 'LD', { value: '1' }, 'ld');
    const clr = d.part('Binary Switch', -1000, 800, 'CLR', { value: '1' }, 'clr');
    const cnt = d.part('Counter-4', 0, 0, 'CNT', {}, 'cnt');
    const q = d.part('Binary Probe', 1200, 100, 'Q0', {}, 'q');
    d.wire([d.pin(clk, 'OUT'), d.pin(cnt, 'CLK')]);
    d.wire([d.pin(en, 'OUT'), d.pin(cnt, 'EN')]);
    d.wire([d.pin(up, 'OUT'), d.pin(cnt, 'UP')]);
    d.wire([d.pin(ld, 'OUT'), d.pin(cnt, 'LD/')]);
    d.wire([d.pin(clr, 'OUT'), d.pin(cnt, 'CLR')]);
    d.wire([d.pin(cnt, 'Q0'), d.pin(q, 'IN')]);

    const sim = simulatorOf(d.project);
    sim.settle();
    expect(sim.getPinValue('q', 'IN')).toBe(L0);

    for (let i = 1; i <= 3; i++) {
      sim.setSwitch('clk', true);
      sim.settle();
      sim.setSwitch('clk', false);
      sim.settle();
      expect(sim.getPinValue('q', 'IN')).toBe(i === 1 ? L1 : i === 2 ? L0 : L1);
    }
  });
});
