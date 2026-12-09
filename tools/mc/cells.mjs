// print the real state of some dust cells of an exported circuit after a lever toggle: node tools/mc/cells.mjs xor2 3,1,2 7,1,2
import { copyFileSync, readFileSync } from 'node:fs';
import { DIR, sleep, startServer } from './server.mjs';
const [, , name, ...cells] = process.argv;
const info = JSON.parse(readFileSync(DIR + `out/${name}.json`, 'utf8'));
const s = await startServer(); const R = s.rcon;
await R.cmd('forceload add -16 -16 100 100'); await R.cmd('tick freeze'); await sleep(1500);
copyFileSync(DIR + `out/${name}.zip`, DIR + `world/datapacks/${name}.zip`); await R.cmd('reload'); await sleep(1500);
await R.cmd(`execute positioned 2 -60 0 run function ${info.namespace}:place_${info.name}`); await R.cmd('tick sprint 60'); await sleep(1500);
const pos = (p) => `${2 + p[0]} ${-61 + p[1]} ${p[2]}`;
for (const i of info.map.inputs) { await R.cmd(`setblock ${pos(i.pos)} minecraft:lever[face=floor,facing=east,powered=true]`); }
await R.cmd('tick sprint 100'); await sleep(2000);
const V = ['none', 'side', 'up'];
for (const c of cells) {
  const [x, y, z] = c.split(',').map(Number);
  let found = '?';
  for (const n of V) for (const e of V) for (const so of V) for (const w of V)
    if ((await R.cmd(`execute if block ${pos([x, y, z])} minecraft:redstone_wire[north=${n},east=${e},south=${so},west=${w}]`)).includes('passed')) found = `N:${n} E:${e} S:${so} W:${w}`;
  const d = info.dust.find((q) => q.x === x && q.y === y && q.z === z);
  console.log(c, 'real', found, 'model', d?.conn);
}
await s.stop();
