// size/failure probe: node build/mc-probe.mjs <bits> <floors> [pitch]
import { lowerSheet } from '../../src/core/mc/lower';
import { layoutNetlist } from '../../src/core/mc/layout';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { buildRippleAdder } from './demos';
(globalThis as { PGAP?: number }).PGAP = Number(process.env.PGAP ?? 0);
const [, , bits = '4', floors = '0', pitch = '0'] = process.argv;
const p = buildRippleAdder(Number(bits));
const defs = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
const nl = lowerSheet(p.sheets[0], defs, { tiles: false });
const t = Date.now();
const r = layoutNetlist(nl, { floors: Number(floors), pitch: Number(pitch) || undefined });
console.log('gates', nl.gates.length, 'error' in r ? r.error : `${r.stats.sizeX}x${r.stats.sizeY}x${r.stats.sizeZ} pitch ${r.stats.pitch}`, Date.now() - t, 'ms');
