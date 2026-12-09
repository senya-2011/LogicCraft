import { lowerSheet } from '../../src/core/mc/lower';
import { layoutNetlist } from '../../src/core/mc/layout';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { buildRippleAdder } from './demos';
const n = Number(process.argv[2] ?? 4);
const p = buildRippleAdder(n);
const defs = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
const nl = lowerSheet(p.sheet ?? p.sheets[0], defs, { tiles: false });
console.log('gates', nl.gates.length, 'inputs', nl.inputs.length);
for (const floors of [1, 0, 4, 6]) {
  const t = Date.now();
  const r = layoutNetlist(nl, { floors });
  console.log('floors', floors, 'error' in r ? r.error : `${r.stats.sizeX}x${r.stats.sizeY}x${r.stats.sizeZ} pitch ${r.stats.pitch}`, Date.now() - t, 'ms');
}
