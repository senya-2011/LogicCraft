import { describe, expect, it } from 'vitest';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { autoSymbolPins, listPorts, makeSubcircuitDef } from '../../src/core/parts/subcircuit';
import { flattenSheet } from '../../src/core/sim/flatten';
import { Simulator } from '../../src/core/sim/engine';
import { buildNestedAdderCircuit, buildXorPart } from '../../tools/demos';
import { L0, L1 } from '../../src/core/values';
import { createEmptyProject } from '../../src/core/model';

const defs = new Map(BUILTIN_DEFS.map((d) => [d.id, d]));

describe('sub-circuits', () => {
  it('lists ports top to bottom and explains missing ports', () => {
    const xor = buildXorPart();
    const sheet = xor.inner!.sheet;
    const ports = listPorts(sheet, defs);
    expect(ports.map((p) => p.name).sort()).toEqual(['A', 'B', 'S']);
    expect(listPorts(createEmptyProject('empty').sheets[0], defs)).toEqual([]);
    expect(makeSubcircuitDef(createEmptyProject('empty').sheets[0], defs, { name: 'X' })).toMatch(/портов/i);
  });

  it('generates a box symbol for the ports', () => {
    const xor = buildXorPart();
    const ports = listPorts(xor.inner!.sheet, defs);
    const { pins, height } = autoSymbolPins(ports, 300);
    expect(pins.filter((p) => p.dir === 'in').every((p) => p.x < 0)).toBe(true);
    expect(pins.filter((p) => p.dir === 'out').every((p) => p.x > 300)).toBe(true);
    expect(height).toBeGreaterThanOrEqual(160);
  });

  it('refuses duplicate and empty port names', () => {
    const project = createEmptyProject('ports');
    const sheet = project.sheets[0];
    sheet.parts.push(
      { id: 'a', defId: 'Port In', x: 0, y: 0, rotation: 0, mirror: false, ref: 'A', props: { name: 'A' } },
      { id: 'b', defId: 'Port In', x: 0, y: 100, rotation: 0, mirror: false, ref: 'B', props: { name: 'A' } },
    );
    expect(makeSubcircuitDef(sheet, defs, { name: 'X' })).toMatch(/повторяется/i);
    sheet.parts[1].props.name = '';
    expect(makeSubcircuitDef(sheet, defs, { name: 'X' })).toMatch(/нет имени/i);
  });

  it('flattens nested parts and simulates the full adder built from NAND gates', () => {
    const project = buildNestedAdderCircuit();
    const projectDefs = new Map([...BUILTIN_DEFS, ...project.customDefs].map((d) => [d.id, d]));
    const flat = flattenSheet(project.sheets[0], projectDefs);
    expect(flat.expanded).toBe(true);
    expect(flat.warnings).toEqual([]);

    const sim = new Simulator(flat.sheet, flat.defs, {});
    for (const a of [0, 1]) {
      for (const b of [0, 1]) {
        for (const cin of [0, 1]) {
          sim.setSwitch('swA', a === 1);
          sim.setSwitch('swB', b === 1);
          sim.setSwitch('swC', cin === 1);
          sim.settle();
          const sum = (a ^ b ^ cin) as 0 | 1;
          const cout = (a & b) | (a & cin) | (b & cin);
          expect(sim.getPinValue('pSum', 'IN')).toBe(sum ? L1 : L0);
          expect(sim.getPinValue('pCout', 'IN')).toBe(cout ? L1 : L0);
        }
      }
    }
  });
});
