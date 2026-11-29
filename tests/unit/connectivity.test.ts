import { describe, expect, it } from 'vitest';
import { buildNetlist } from '../../src/core/connectivity';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import type { Project } from '../../src/core/model';
import { Builder } from '../../tools/demos';

function netlistOf(project: Project) {
  const defs = new Map([...BUILTIN_DEFS, ...project.customDefs].map((d) => [d.id, d]));
  return buildNetlist(project.sheets[0], defs);
}

describe('netlist', () => {
  it('joins pins connected by a wire and keeps separate nets apart', () => {
    const d = new Builder('nets');
    const sw = d.part('Binary Switch', 0, 0, 'SW1', {}, 'sw');
    const gate = d.part('AND-2', 1000, 0, 'U1', {}, 'g');
    const probe = d.part('Binary Probe', 2000, 0, 'P1', {}, 'pr');
    d.wire([d.pin(sw, 'OUT'), d.pin(gate, 'INA')]);
    d.wire([d.pin(gate, 'OUT'), d.pin(probe, 'IN')]);

    const nl = netlistOf(d.project);
    expect(nl.pinToNet.get('sw.OUT')).toBe(nl.pinToNet.get('g.INA'));
    expect(nl.pinToNet.get('g.OUT')).toBe(nl.pinToNet.get('pr.IN'));
    expect(nl.pinToNet.get('sw.OUT')).not.toBe(nl.pinToNet.get('g.OUT'));
    expect(nl.nets.length).toBe(3); // two wires plus the unconnected gate input
  });

  it('connects a T-junction and names a net from a label', () => {
    const d = new Builder('tee');
    const p = (x: number, y: number) => ({ x, y });
    d.wire([p(0, 0), p(100, 0)]);
    d.wire([p(50, 0), p(50, 50)]);
    d.project.sheets[0].labels.push({ id: 'l1', x: 25, y: 0, text: 'CLK', kind: 'net' });

    const nl = netlistOf(d.project);
    expect(nl.nets.length).toBe(1);
    expect(nl.nets[0].wires.length).toBe(2);
    expect(nl.nets[0].name).toBe('CLK');
    expect(nl.nets[0].named).toBe(true);
  });

  it('does not join wires that belonged to different imported nets', () => {
    const d = new Builder('imported');
    const p = (x: number, y: number) => ({ x, y });
    const a = d.wire([p(0, 0), p(100, 0)]);
    a.net = 'n1';
    const b = d.wire([p(50, 0), p(50, 50)]);
    b.net = 'n2';

    const nl = netlistOf(d.project);
    expect(nl.nets.length).toBe(2);
    expect(nl.nets.every((n) => n.wires.length === 1)).toBe(true);
  });

  it('honours explicit pin links (expanded sub-circuits)', () => {
    const d = new Builder('links');
    d.part('Binary Switch', 0, 0, 'A', {}, 'a');
    d.part('Binary Probe', 1000, 0, 'P', {}, 'p');
    d.project.sheets[0].links = [{ a: { part: 'a', pin: 'OUT' }, b: { part: 'p', pin: 'IN' } }];

    const nl = netlistOf(d.project);
    expect(nl.pinToNet.get('a.OUT')).toBe(nl.pinToNet.get('p.IN'));
    expect(d.pin).toBeTypeOf('function');
  });
});
