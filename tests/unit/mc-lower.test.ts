import { describe, expect, it } from 'vitest';
import { BUILTIN_DEFS, BUILTIN_MAP } from '../../src/core/parts/library';
import { Simulator } from '../../src/core/sim/engine';
import type { Project } from '../../src/core/model';
import { evalNetlist, lowerSheet, countGates } from '../../src/core/mc/lower';
import { buildAdder, buildNestedAdderCircuit, Builder } from '../../tools/demos';

const defsOf = (p: Project) => new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));

/** a single part driven by switches, observed by one probe per output */
function single(defId: string): Project {
  const def = BUILTIN_MAP.get(defId)!;
  const d = new Builder(defId);
  const g = d.part(defId, 0, 0, 'U1', {}, 'g');
  const ins = def.pins.filter((p) => p.dir === 'in');
  ins.forEach((pin, i) => {
    const s = d.part('Binary Switch', -1200, i * 300, `S${i}`, { value: '0' }, `s${i}`);
    d.wire([d.pin(s, 'OUT'), d.pin(g, pin.name)]);
  });
  const p = d.part('Binary Probe', 1400, 0, 'P', {}, 'p');
  d.wire([d.pin(g, 'OUT'), d.pin(p, 'IN')]);
  return d.project;
}

function compareAll(project: Project, switchIds: string[], probeIds: string[]) {
  const defs = defsOf(project);
  const sheet = project.sheets[0];
  const nl = lowerSheet(sheet, defs);
  expect(nl.errors).toEqual([]);
  const sim = new Simulator(sheet, defs, {});
  const n = switchIds.length;
  for (let m = 0; m < 1 << n; m++) {
    const vals = new Map<string, 0 | 1>();
    switchIds.forEach((id, i) => {
      const bit = ((m >> i) & 1) as 0 | 1;
      vals.set(id, bit);
      sim.setSwitch(id, bit === 1);
    });
    sim.settle();
    const { v, stable } = evalNetlist(nl, vals);
    expect(stable).toBe(true);
    for (const pid of probeIds) {
      const out = nl.outputs.find((o) => o.partId === pid)!;
      const want = sim.getPinValue(pid, 'IN');
      expect(v[out.net], `${project.name} input ${m.toString(2)} probe ${pid}`).toBe(want === 1 ? 1 : 0);
    }
  }
  return nl;
}

describe('minecraft lowering', () => {
  const gateIds = [...BUILTIN_MAP.keys()].filter((id) => /^(AND|NAND|OR|NOR|XOR|XNOR)-\d+( \(\d-Inv\))?$/.test(id) || id === 'NOT' || id === 'Buffer-1');
  it('knows the gate parts it checks', () => {
    expect(gateIds.length).toBeGreaterThan(20);
  });
  for (const id of gateIds) {
    const def = BUILTIN_MAP.get(id)!;
    if (def.pins.filter((p) => p.dir === 'in').length > 8) continue;
    it(`${id} lowers to NOR cells with the same truth table`, () => {
      const nl = compareAll(single(id), def.pins.filter((p) => p.dir === 'in').map((_, i) => `s${i}`), ['p']);
      for (const g of nl.gates) expect(g.inputs.length).toBeLessThanOrEqual(3);
    });
  }

  it('lowers a full adder (3 inputs, 2 outputs) exactly', () => {
    const nl = compareAll(buildAdder(0, 0, 0), ['swA', 'swB', 'swC'], ['pSum', 'pCout']);
    expect(nl.inputs).toHaveLength(3);
    expect(nl.outputs).toHaveLength(2);
  });

  it('expands sub-circuits before lowering', () => {
    const p = buildNestedAdderCircuit();
    const nl = lowerSheet(p.sheets[0], defsOf(p));
    expect(nl.errors).toEqual([]);
    expect(countGates(nl)).toBeGreaterThan(10);
    // the half adder is used twice: it becomes a tile (module) shared by both instances
    expect(nl.macros.length).toBe(2);
    expect(new Set(nl.macros.map((m) => m.module)).size).toBe(1);
    const flatNl = lowerSheet(p.sheets[0], defsOf(p), { tiles: false });
    expect(flatNl.macros.length).toBe(0);
    expect(countGates(flatNl)).toBe(countGates(nl));
  });

  it('refuses parts that have no redstone form instead of silently skipping them', () => {
    const d = new Builder('ic');
    d.part('Counter-4', 0, 0, 'C', {}, 'c');
    const nl = lowerSheet(d.project.sheets[0], defsOf(d.project));
    expect(nl.errors.join(' ')).toMatch(/cannot be built from redstone/);
  });

  it('settles a latch built from two NOR gates', () => {
    const d = new Builder('sr');
    const s = d.part('Binary Switch', -1200, 0, 'S', { value: '0' }, 'sS');
    const r = d.part('Binary Switch', -1200, 700, 'R', { value: '0' }, 'sR');
    const n1 = d.part('NOR-2', 0, 0, 'N1', {}, 'n1');
    const n2 = d.part('NOR-2', 0, 700, 'N2', {}, 'n2');
    const q = d.part('Binary Probe', 1300, 0, 'Q', {}, 'pQ');
    d.wire([d.pin(r, 'OUT'), d.pin(n1, 'INA')]);
    d.wire([d.pin(s, 'OUT'), d.pin(n2, 'INB')]);
    d.wire([d.pin(n1, 'OUT'), d.pin(q, 'IN')], 'Q');
    d.wire([d.pin(n1, 'OUT'), d.pin(n2, 'INA')], 'Q');
    d.wire([d.pin(n2, 'OUT'), d.pin(n1, 'INB')], 'QN');
    const defs = defsOf(d.project);
    const nl = lowerSheet(d.project.sheets[0], defs);
    expect(nl.errors).toEqual([]);
    let v = evalNetlist(nl, new Map([['sS', 1], ['sR', 0]])).v;
    const q1 = nl.outputs[0].net;
    expect(v[q1]).toBe(1); // set
    v = evalNetlist(nl, new Map([['sS', 0], ['sR', 0]]), v).v;
    expect(v[q1]).toBe(1); // holds after S is released
    v = evalNetlist(nl, new Map([['sS', 0], ['sR', 1]]), v).v;
    expect(v[q1]).toBe(0); // reset
    v = evalNetlist(nl, new Map([['sS', 0], ['sR', 0]]), v).v;
    expect(v[q1]).toBe(0); // holds 0
  });
});
