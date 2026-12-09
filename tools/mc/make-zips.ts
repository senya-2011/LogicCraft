// Writes ready datapacks for the example circuits to examples/minecraft/*.zip (npm run examples:mc)
import { writeFileSync } from 'node:fs';
import { exportMinecraft } from '../../src/core/mc';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { buildAdder, buildNestedAdderCircuit } from '../demos';
import { buildGateShowcase, buildRippleAdder, buildSrLatch } from './demos';

const list: [string, ReturnType<typeof buildAdder>, { floors?: number; tiles?: boolean }?][] = [
  ['full-adder', buildAdder()],
  ['nested-adder', buildNestedAdderCircuit()],
  ['gates-showcase', buildGateShowcase()],
  ['sr-latch', buildSrLatch()],
  ['ripple-adder-4bit', buildRippleAdder(4)],
  ['ripple-adder-4bit-floors', buildRippleAdder(4), { tiles: false }],
  ['adder-3-floors', buildAdder(), { floors: 3 }],
];
for (const [name, p, extra] of list) {
  const defs = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
  const r = exportMinecraft(p.sheets[0], defs, { name: name.replace(/-/g, '_'), ...extra });
  if ('errors' in r) throw new Error(`${name}: ${r.errors.join()}`);
  writeFileSync(`examples/minecraft/${name}.zip`, r.zip);
  console.log(name, `${r.layout.stats.sizeX}x${r.layout.stats.sizeY}x${r.layout.stats.sizeZ}`);
}
