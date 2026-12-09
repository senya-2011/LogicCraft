declare const process: any;
import { lowerSheet } from '../../src/core/mc/lower';
import { layoutNetlist } from '../../src/core/mc/layout';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { buildGateShowcase, buildRippleAdder } from './demos';
(globalThis as { MCDEBUG?: boolean }).MCDEBUG = true;
const which = process.argv[2];
const p = which === 'ripple' ? buildRippleAdder(4) : buildGateShowcase();
const defs = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
const nl = lowerSheet(p.sheets[0], defs);
console.log('inputs', nl.inputs.length, 'outputs', nl.outputs.length, 'gates', nl.gates.length, 'macros', nl.macros.length, 'errors', nl.errors, 'warn', nl.warnings.slice(0, 3));
for (const pitch of [3, 4, 6, 11]) for (const levels of [2, 4]) {
  const r = layoutNetlist(nl, { pitch, levels });
  console.log(pitch, levels, 'error' in r ? r.error : `${r.stats.sizeX}x${r.stats.sizeZ}`);
}
