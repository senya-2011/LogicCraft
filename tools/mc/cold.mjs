// cold start: the single place_<name> command in never-loaded chunks must load them, wait and build: node tools/mc/cold.mjs ripple4
import { copyFileSync, readFileSync } from 'node:fs';
import { DIR, sleep, startServer } from './server.mjs';
const name = process.argv[2];
const info = JSON.parse(readFileSync(DIR + `out/${name}.json`, 'utf8'));
const s = await startServer(); const R = s.rcon;
await R.cmd('forceload remove all');
copyFileSync(DIR + `out/${name}.zip`, DIR + `world/datapacks/${name}.zip`); await R.cmd('reload'); await sleep(1500);
const X = 3000, Z = 3000;
console.log((await R.cmd(`execute positioned ${X} -60 ${Z} run function ${info.namespace}:place_${info.name}`)).trim());
let built = false;
for (let i = 0; i < 60 && !built; i++) {
  await sleep(1000);
  const o = info.map.outputs[0];
  built = (await R.cmd(`execute if block ${X + o.pos[0]} ${-61 + o.pos[1]} ${Z + o.pos[2]} minecraft:redstone_lamp`)).includes('passed');
  if (built) console.log('built after ~', i + 1, 's');
}
const left = (await R.cmd('execute if entity @e[type=minecraft:marker]')).trim();
console.log(built ? 'OK cold start' : 'FAIL not built', '| marker left:', left);
await s.stop();
