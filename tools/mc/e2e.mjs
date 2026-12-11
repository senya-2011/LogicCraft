// End-to-end check on a real vanilla server: place each exported datapack, toggle every input combination, compare the lamps.
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { DIR, sleep, startServer } from './server.mjs';

const OUT = DIR + 'out/';
const only = process.argv[2];
const names = readdirSync(OUT).filter((f) => f.endsWith('.zip')).map((f) => f.slice(0, -4)).filter((n) => !only || n === only);
const s = await startServer();
const R = s.rcon;
let fails = 0;
try {
  await R.cmd('gamerule doDaylightCycle false');
  await R.cmd('tick freeze');
  await sleep(2000);
  mkdirSync(DIR + 'world/datapacks', { recursive: true });
  for (const n of names) copyFileSync(OUT + n + '.zip', DIR + `world/datapacks/${n}.zip`);
  console.log((await R.cmd('reload')).trim());
  await sleep(1500);
  console.log((await R.cmd('datapack list')).trim());
  const floor = -61; // top of the flat world's stone
  let originZ = 0;
  for (const n of names) {
    const info = JSON.parse(readFileSync(OUT + n + '.json', 'utf8'));
    const [sx, sy, sz] = info.map.size;
    const ox = 2, oz = originZ;
    originZ += sz + 6;
    // load only this circuit's area (the forceload limit is 256 chunks)
    await R.cmd('forceload remove all');
    // /forceload takes at most 256 chunks per command: load big areas in strips
    const x0 = ox - 8, x1 = ox + sx + 8, z0 = oz - 8, z1 = oz + sz + 8;
    const zChunks = Math.ceil((z1 - z0 + 1) / 16) + 1;
    const stripW = Math.max(16, Math.floor(240 / zChunks) * 16);
    for (let x = x0; x <= x1; x += stripW) {
      const r = await R.cmd(`forceload add ${x} ${z0} ${Math.min(x + stripW - 1, x1)} ${z1}`);
      if (/too|Too|cannot/.test(r)) console.log('   forceload:', r.trim());
    }
    await sleep(3000 + Math.ceil(sx * sz / 40));
    const res = await R.cmd(`execute positioned ${ox} ${floor + 1} ${oz} run function ${info.namespace}:place_${info.name}`);
    await R.cmd('tick sprint 60'); await sleep(800);
    const pos = (p) => `${ox + p[0]} ${floor + p[1]} ${oz + p[2]}`;
    const setLever = async (i, on) => {
      await R.cmd(`setblock ${pos(i.pos)} minecraft:lever[${i.mount},powered=${on}]`);
      // a click on a lever updates the neighbours of the block it is attached to; setblock does not: do it by hand
      if (i.mount.includes('face=wall')) { const w = [i.pos[0] + 1, i.pos[1], i.pos[2]]; await R.cmd(`setblock ${pos(w)} minecraft:stone`); await R.cmd(`setblock ${pos(w)} minecraft:dirt`); }
    };
    const lamp = async (o) => (await R.cmd(`execute if block ${pos(o.pos)} minecraft:redstone_lamp[lit=true]`)).includes('passed');
    const steps = info.map.stats.criticalPathTicks * 6 + 100;
    for (const i of info.map.inputs.slice(0, 2)) {
      const r = await R.cmd(`data get block ${pos(i.sign)} front_text.messages[0]`);
      if (!r.includes(i.name)) { fails++; console.log(`  FAIL ${n}: sign of ${i.name}: ${r.trim()}`); }
    }
    // the initial state (all inputs as exported) must already be consistent
    let bad = 0;
    for (const v of info.vectors) {
      for (const i of info.map.inputs) await setLever(i, !!v.in[i.id]);
      await R.cmd(`tick sprint ${steps}`); await sleep(1500);
      const got = {};
      for (const o of info.map.outputs) got[o.id] = (await lamp(o)) ? 1 : 0;
      // the lamp under every lever shows its state
      for (const i of info.map.inputs) {
        if (i.kind !== 'lever') continue;
        const lit = (await R.cmd(`execute if block ${pos(i.lamp)} minecraft:redstone_lamp[lit=true]`)).includes('passed');
        if (lit !== !!v.in[i.id]) { got.__lamp = i.id; }
      }
      const want = v.out;
      const ok = !got.__lamp && info.map.outputs.every((o) => got[o.id] === want[o.id]);
      if (!ok) {
        const wrong = [];
        for (const t of info.torches) {
          const lit = (await R.cmd(`execute if block ${pos([t.x, t.y, t.z])} minecraft:redstone_wall_torch[lit=true]`)).includes('passed');
          if (lit !== !!v.nets[t.net]) wrong.push(`net${t.net}@${t.x},${t.z}`);
        }
        const bad = [];
        for (const d of info.dust) {
          const off = (await R.cmd(`execute if block ${pos([d.x, d.y, d.z])} minecraft:redstone_wire[power=0]`)).includes('passed');
          if (off === !!v.nets[d.net]) bad.push(`net${d.net}@${d.x},${d.y},${d.z}${off ? ' (off, want on)' : ' (on, want off)'}`);
        }
        if (process.env.PEEK) {
          const i = info.map.inputs[0];
          for (const [dx, dy, dz, b] of [[0, 0, 0, 'minecraft:lever'], [1, 0, 0, '#minecraft:wool'], [1, -1, 0, 'minecraft:redstone_lamp'], [2, 0, 0, 'minecraft:redstone_wire'], [1, 1, 0, 'minecraft:air']]) {
            const r = await R.cmd(`execute if block ${pos([i.pos[0] + dx, i.pos[1] + dy, i.pos[2] + dz])} ${b}`);
            console.log('   peek', dx, dy, dz, b, r.includes('passed') ? 'YES' : 'no');
          }
          const lv = await R.cmd(`execute if block ${pos(i.pos)} minecraft:lever[powered=true]`);
          console.log('   lever powered:', lv.includes('passed'));
          for (let pw = 0; pw < 16; pw++) if ((await R.cmd(`execute if block ${pos([i.pos[0] + 2, i.pos[1], i.pos[2]])} minecraft:redstone_wire[power=${pw}]`)).includes('passed')) console.log('   dust power', pw);
          for (const [dx, dy, dz, b] of [[1, -1, 0, 'minecraft:redstone_lamp[lit=true]'], [2, 0, 0, 'minecraft:redstone_wire[power=15]'], [2, 0, 0, 'minecraft:redstone_wire[power=14]'], [1, 0, 0, 'minecraft:green_concrete'], [1, 0, 0, 'minecraft:redstone_lamp'], [0, 1, 0, 'minecraft:oak_wall_sign']]) {
            const r = await R.cmd(`execute if block ${pos([i.pos[0] + dx, i.pos[1] + dy, i.pos[2] + dz])} ${b}`);
            console.log('   peek2', dx, dy, dz, b, r.includes('passed') ? 'YES' : 'no');
          }
        }
        console.log('   dust differing:', bad.slice(0, 60).join(' ') || 'none');
        console.log('   torches differing from the model:', wrong.join(' ') || 'none');
      }
      if (!ok) { bad++; fails++; console.log(`  FAIL ${n}: in ${JSON.stringify(v.in)} got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); }
    }
    {
      const wrong = [];
      for (const d of info.dust) {
        const ok = (await R.cmd(`execute if block ${pos([d.x, d.y, d.z])} minecraft:redstone_wire[${d.conn}]`)).includes('passed');
        if (!ok) wrong.push(`net${d.net}@${d.x},${d.y},${d.z}[${d.conn}]`);
      }
      if (wrong.length) console.log(`  ${n}: ${wrong.length} dust cells connect differently after updates:`, wrong.slice(0, 8).join(' '));
    }
    console.log(`${bad ? 'FAIL' : 'ok  '} ${n}: ${info.vectors.length} vectors, size ${sx}x${sy}x${sz}`);
  }
} finally {
  await s.stop();
}
console.log(fails ? `${fails} mismatches` : 'all circuits behave like the simulator');
process.exitCode = fails ? 1 : 0;
