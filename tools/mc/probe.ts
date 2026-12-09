import { lowerSheet } from '../../src/core/mc/lower';
import { layoutNetlist } from '../../src/core/mc/layout';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { buildAdder } from '../demos';
import { buildGateShowcase, buildRippleAdder } from './demos';
(globalThis as { MCDEBUG?: boolean }).MCDEBUG = true;
const which = process.argv[2];
const floors = Number(process.argv[3] ?? 0);
const p = which === 'ripple' ? buildRippleAdder(4) : which === 'adder' ? buildAdder() : buildGateShowcase();
const defs = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
const nl = lowerSheet(p.sheets[0], defs);
for (const pitch of [3, 4, 6]) {
  const r = layoutNetlist(nl, { pitch, floors });
  console.log(pitch, 'error' in r ? r.error : `${r.stats.sizeX}x${r.stats.sizeY}x${r.stats.sizeZ}`);
}
