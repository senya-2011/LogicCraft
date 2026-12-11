// Exports test circuits with the exporter and writes datapacks + expected truth tables to .mc-test/out/
import { mkdirSync, writeFileSync } from 'node:fs';
import { exportMinecraft } from '../../src/core/mc';
import { evalNetlist, lowerSheet } from '../../src/core/mc/lower';
import { BUILTIN_DEFS, BUILTIN_MAP } from '../../src/core/parts/library';
import type { Project } from '../../src/core/model';
import { buildAdder, buildNestedAdderCircuit, Builder } from '../demos';
import { buildGateShowcase, buildRippleAdder, buildSrLatch } from './demos';

const OUT = process.cwd() + '/.mc-test/out/'; // run from the repository root
mkdirSync(OUT, { recursive: true });

function single(defId: string): Project {
  const def = BUILTIN_MAP.get(defId)!;
  const d = new Builder(defId);
  const g = d.part(defId, 0, 0, 'U1', {}, 'g');
  def.pins.filter((p) => p.dir === 'in').forEach((pin, i) => {
    const s = d.part('Binary Switch', -1200, i * 300, `S${i}`, { value: '0' }, `s${i}`);
    d.wire([d.pin(s, 'OUT'), d.pin(g, pin.name)]);
  });
  const p = d.part('Binary Probe', 1400, 0, 'P', {}, 'p');
  d.wire([d.pin(g, 'OUT'), d.pin(p, 'IN')]);
  return d.project;
}

const circuits: Record<string, Project> = {
  not: single('NOT'),
  nor3: single('NOR-3'),
  and2: single('AND-2'),
  xor2: single('XOR-2'),
  nand4: single('NAND-4'),
  adder: buildAdder(0, 0, 0),
  nested: buildNestedAdderCircuit(),
  showcase: buildGateShowcase(),
  ripple2: buildRippleAdder(2),
  srlatch: buildSrLatch(),
  // the same circuits spread over floors
  adderF3: buildAdder(),
  showcaseF4: buildGateShowcase(),
  latchF2: buildSrLatch(),
  ripple2flat: buildRippleAdder(2),
  ripple4: buildRippleAdder(4),
  ripple4flat: buildRippleAdder(4),
};
const FLOORS: Record<string, number> = { adderF3: 3, showcaseF4: 4, latchF2: 2 };
const only = process.argv[2];
for (const [name, project] of Object.entries(circuits)) {
  if (only && only !== name) continue;
  const defs = new Map([...BUILTIN_DEFS, ...project.customDefs].map((d) => [d.id, d]));
  const sheet = project.sheets[0];
  const r = exportMinecraft(sheet, defs, { name, floors: FLOORS[name], tiles: ['nested', 'ripple2', 'ripple4'].includes(name) });
  if ('errors' in r) {
    console.log(name, 'ERROR', r.errors);
    process.exitCode = 1;
    continue;
  }
  const nl = lowerSheet(sheet, defs);
  const vectors: { nets?: number[]; in: Record<string, number>; out: Record<string, number> }[] = [];
  const n = nl.inputs.length;
  const row = (vals: Map<string, 0 | 1>, prev?: Uint8Array) => {
    const { v } = evalNetlist(nl, vals, prev);
    vectors.push({ nets: Array.from(v), in: Object.fromEntries(nl.inputs.map((i) => [i.id, vals.get(i.id) ?? 0])), out: Object.fromEntries(nl.outputs.map((o) => [o.id, v[o.net]])) });
    return v;
  };
  if (name === 'srlatch' || name === 'latchF2') {
    // a latch remembers: apply the steps in order, every step starts from the previous state
    let prev: Uint8Array | undefined;
    for (const [sv, rv] of [[1, 0], [0, 0], [0, 1], [0, 0], [1, 0], [0, 0], [0, 1], [0, 0]]) prev = row(new Map<string, 0 | 1>([['sS', sv as 0 | 1], ['sR', rv as 0 | 1]]), prev);
  } else {
    // every combination, or a fixed pseudo-random sample when there are many inputs
    const total = 1 << Math.min(n, 20);
    const picks = n <= 8 ? Array.from({ length: total }, (_, m) => m) : Array.from({ length: 48 }, (_, k) => (k === 0 ? 0 : (k * 2654435761) % total));
    for (const m of picks) row(new Map(nl.inputs.map((i, k) => [i.id, ((m >> k) & 1) as 0 | 1])));
  }
  writeFileSync(OUT + `${name}.zip`, r.zip);
  writeFileSync(OUT + `${name}.json`, JSON.stringify({ dust: r.layout.dustCells, torches: r.layout.torches, map: JSON.parse(r.mapJson), vectors, namespace: r.namespace, name: r.name }));
  console.log(name.padEnd(8), `${r.stats.sizeX}x${r.stats.sizeY}x${r.stats.sizeZ}`, `gates ${r.stats.gates} repeaters ${r.stats.repeaters} blocks ${r.stats.blocks} pitch ${r.stats.pitch} critical ${r.stats.criticalPathTicks} ticks`);
}
