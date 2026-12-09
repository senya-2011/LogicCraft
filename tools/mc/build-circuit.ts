// Exports test circuits with the exporter and writes datapacks + expected truth tables to .mc-test/out/
import { mkdirSync, writeFileSync } from 'node:fs';
import { exportMinecraft } from '../../src/core/mc';
import { evalNetlist, lowerSheet } from '../../src/core/mc/lower';
import { BUILTIN_DEFS, BUILTIN_MAP } from '../../src/core/parts/library';
import type { Project } from '../../src/core/model';
import { buildAdder, buildNestedAdderCircuit, Builder } from '../demos';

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
};
const only = process.argv[2];
for (const [name, project] of Object.entries(circuits)) {
  if (only && only !== name) continue;
  const defs = new Map([...BUILTIN_DEFS, ...project.customDefs].map((d) => [d.id, d]));
  const sheet = project.sheets[0];
  const r = exportMinecraft(sheet, defs, { name });
  if ('errors' in r) {
    console.log(name, 'ERROR', r.errors);
    process.exitCode = 1;
    continue;
  }
  const nl = lowerSheet(sheet, defs);
  const vectors: { nets?: number[]; in: Record<string, number>; out: Record<string, number> }[] = [];
  const n = nl.inputs.length;
  for (let m = 0; m < 1 << n; m++) {
    const vals = new Map<string, 0 | 1>();
    nl.inputs.forEach((i, k) => vals.set(i.id, ((m >> k) & 1) as 0 | 1));
    const { v } = evalNetlist(nl, vals);
    vectors.push({ nets: Array.from(v), in: Object.fromEntries(nl.inputs.map((i, k) => [i.id, (m >> k) & 1])), out: Object.fromEntries(nl.outputs.map((o) => [o.id, v[o.net]])) });
  }
  writeFileSync(OUT + `${name}.zip`, r.zip);
  writeFileSync(OUT + `${name}.json`, JSON.stringify({ dust: r.layout.dustCells, torches: r.layout.torches, map: JSON.parse(r.mapJson), vectors, namespace: r.namespace, name: r.name }));
  console.log(name.padEnd(8), `${r.stats.sizeX}x${r.stats.sizeY}x${r.stats.sizeZ}`, `gates ${r.stats.gates} repeaters ${r.stats.repeaters} blocks ${r.stats.blocks} pitch ${r.stats.pitch} critical ${r.stats.criticalPathTicks} ticks`);
}
