import { lowerSheet } from '../../src/core/mc/lower';
import { layoutNetlist } from '../../src/core/mc/layout';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { buildRippleAdder } from './demos';
const p = buildRippleAdder(8);
const defs = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
const nl = lowerSheet(p.sheets[0], defs, { tiles: false });
for (const [floors, pitch] of [[3, 3], [3, 4], [2, 3], [4, 4]]) {
  const r = layoutNetlist(nl, { floors, pitch });
  console.log(floors, pitch, 'error' in r ? r.error : `${r.stats.sizeX}x${r.stats.sizeY}x${r.stats.sizeZ}`);
}
