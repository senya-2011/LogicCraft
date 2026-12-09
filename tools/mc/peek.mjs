// is block X at relative position? node tools/mc/peek.mjs not 1,1,2:minecraft:lever 2,1,2:minecraft:lime_concrete
import { copyFileSync, readFileSync } from 'node:fs';
import { DIR, sleep, startServer } from './server.mjs';
const [, , name, ...checks] = process.argv;
const info = JSON.parse(readFileSync(DIR + `out/${name}.json`, 'utf8'));
const s = await startServer(); const R = s.rcon;
await R.cmd('forceload add -16 -16 200 200'); await R.cmd("tick freeze"); await sleep(6000);
copyFileSync(DIR + `out/${name}.zip`, DIR + `world/datapacks/${name}.zip`); await R.cmd('reload'); await sleep(1500);
console.log((await R.cmd(`execute positioned 2 -60 0 run function ${info.namespace}:place_${info.name}`)).trim()); await R.cmd('tick sprint 100'); await sleep(5000);
for (const c of checks) {
  const [pos, block] = c.split(':'); const [x, y, z] = pos.split(',').map(Number);
  const r = await R.cmd(`execute if block ${2 + x} ${-61 + y} ${z} ${block}`);
  console.log(c, r.includes('passed') ? 'YES' : 'no');
}
await s.stop();
