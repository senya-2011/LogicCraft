// ASCII dump of a region of an exported circuit: npx esbuild ... ; node build/mc-dump.mjs adder x0 x1 z0 z1
import { exportMinecraft } from '../../src/core/mc';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { buildAdder } from '../demos';
import { buildSrLatch } from './demos';
const [, , , x0s, x1s, z0s, z1s] = process.argv;
const which = process.argv[2];
const p = which === 'latch' ? buildSrLatch() : buildAdder(0, 0, 0);
const floors = Number(process.env.FLOORS ?? 0);
const defs = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
const r = exportMinecraft(p.sheets[0], defs, { name: 'adder', floors });
if ('errors' in r) throw new Error(r.errors.join());
const g = r.layout.grid;
const ch = (b: string) => {
  if (b === 'minecraft:air') return '.';
  if (b.startsWith('minecraft:redstone_wire')) return /power=0/.test(b) ? 'o' : 'O';
  if (b.startsWith('minecraft:repeater')) return { east: '>', west: '<', south: 'v', north: '^' }[/facing=(\w+)/.exec(b)![1] as 'east'] ?? 'R';
  if (b.includes('wall_torch')) return 'T';
  if (b.includes('lever')) return 'L';
  if (b.includes('lamp')) return 'M';
  if (b.endsWith('_concrete') || b.endsWith(':stone')) return '#';
  return '?';
};
for (let y = 0; y < g.sy; y++) {
  console.log('y=' + y);
  for (let z = +z0s; z <= +z1s; z++) {
    let line = String(z).padStart(3) + ' ';
    for (let x = +x0s; x <= +x1s; x++) line += ch(g.get(x, y, z));
    console.log(line);
  }
}
if (process.env.NET) {
  const n = +process.env.NET;
  console.log('net', n, r.layout.dustCells.filter((d) => d.net === n).map((d) => `${d.x},${d.y},${d.z}`).join(' '));
  console.log('torch', r.layout.torches.filter((t) => t.net === n), 'sinks/rep cells');
  for (let y = 1; y < g.sy; y++) for (let z = 0; z < g.sz; z++) for (let x = 0; x < g.sx; x++) if (g.get(x, y, z).startsWith('minecraft:repeater') && Math.abs(x - 34) < 8 && Math.abs(z - 4) < 6) console.log('rep', x, y, z, g.get(x, y, z));
}
