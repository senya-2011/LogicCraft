// Runs the iterative SHA-256 machine on a real Minecraft server: sets the message, drives the clock, prints the hash.
//   npm run sha:mc                         (once: builds .mc-test/out/sha256.zip)
//   node tools/mc/sha-run.mjs "abc"        message as text      (--hex 616263 for bytes)
//   options: --settle N  ticks the clock stays high per round (default critical path + 30%)
//            --rounds N  stop after N rounds (a partial check against the JS model)
//            --audit     after the run check every cell against its inputs (finds torches that burnt out or wires that are wrong)
//            --trace     replay the clock on an ideal model and report where the real circuit first differs from it
//            --probe     only place the machine and measure the tick speed
// The chat gets progress lines and, at the end, "ХЕШ: ..."; this console gets the comparison with node:crypto.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { DIR, sleep, startServer } from './server.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--hex', '--settle', '--rounds', '--extra', '--watch', '--gap'].includes(args[i - 1])));
const msg = flag('--hex') ? Buffer.from(opt('--hex', ''), 'hex') : Buffer.from(positional[0] ?? 'abc', 'utf8');

const OUT = DIR + 'out/';
const info = JSON.parse(readFileSync(OUT + 'sha256.json', 'utf8'));
const map = info.map;
const [sx, , sz] = map.size;
const settle = Number(opt('--settle', Math.ceil(map.stats.criticalPathTicks * (flag('--blind') ? 2 : 0.8))));
const ROUNDS = Number(opt('--rounds', 64));
// the clock wires are long: after one phase goes low the other must wait longer than the difference of the arrival times, or a latch pair is open at once
// and the loop through the round runs as a ring oscillator (the server then crawls at a few ticks per second)
const GAP = Number(opt('--gap', 1500));

// the padded message: blocks of 16 words
const padded = Buffer.concat([msg, Buffer.from([0x80]), Buffer.alloc((119 - msg.length % 64) % 64), Buffer.alloc(8)]);
padded.writeBigUInt64BE(BigInt(msg.length) * 8n, padded.length - 8);
const blocks = Array.from({ length: padded.length / 64 }, (_, b) => Array.from({ length: 16 }, (_, i) => padded.readUInt32BE(b * 64 + 4 * i)));

// reference model: the state after N rounds of the first block, H = IV + state (what the machine holds after N rounds and the final addition)
const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
const IV = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
const rr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;
function refAfter(M, rounds) {
  const W = [...M];
  for (let t = 16; t < 64; t++) W.push((((rr(W[t-2],17)^rr(W[t-2],19)^(W[t-2]>>>10)) + W[t-7] + (rr(W[t-15],7)^rr(W[t-15],18)^(W[t-15]>>>3)) + W[t-16]) >>> 0));
  let [a,b,c,d,e,f,g,h] = IV;
  for (let t = 0; t < rounds; t++) {
    const t1 = (h + (rr(e,6)^rr(e,11)^rr(e,25)) + ((e&f)^(~e&g)) + K[t] + W[t]) >>> 0;
    const t2 = ((rr(a,2)^rr(a,13)^rr(a,22)) + ((a&b)^(a&c)^(b&c))) >>> 0;
    [a,b,c,d,e,f,g,h] = [(t1+t2)>>>0, a, b, c, (d+t1)>>>0, e, f, g];
  }
  return [a,b,c,d,e,f,g,h].map((x, i) => (x + IV[i]) >>> 0);
}
const t0 = Date.now();
const stamp = () => `[${((Date.now() - t0) / 1000).toFixed(0)}s]`;
const log = (...a) => console.log(stamp(), ...a);

const s = await startServer({ xmx: process.env.MC_XMX || '6G', noWatchdog: true });
const R = s.rcon;
try {
  await R.cmd('gamerule doDaylightCycle false');
  await R.cmd('tick freeze');
  await sleep(1500);
  mkdirSync(DIR + 'world/datapacks', { recursive: true });
  copyFileSync(OUT + 'sha256.zip', DIR + 'world/datapacks/sha256.zip');
  await R.cmd('reload');
  await sleep(2000);
  const ox = 2, oy = -60, oz = 0; // the circuit's corner column; the flat world's stone top is y=-61
  const ns = info.namespace, name = info.name;

  const sprint = async (n) => {
    const t = Date.now();
    await R.cmd(`tick sprint ${n}`);
    for (;;) { await sleep(30); if (!/sprinting/i.test(await R.cmd('tick query'))) break; }
    const sec = (Date.now() - t) / 1000;
    if (n >= 1000 && sec > 60) log(`slow: ${n} ticks took ${sec.toFixed(0)} s (${Math.round(n / sec)} ticks per second)`);
  };

  // load the chunks and build
  await R.cmd('forceload remove all');
  const x0 = ox - 8, x1 = ox + sx + 8, z0 = oz - 8, z1 = oz + sz + 8;
  const zChunks = Math.ceil((z1 - z0 + 1) / 16) + 1;
  const stripW = Math.max(16, Math.floor(240 / zChunks) * 16);
  for (let x = x0; x <= x1; x += stripW) await R.cmd(`forceload add ${x} ${z0} ${Math.min(x + stripW - 1, x1)} ${z1}`);
  log('loading chunks...');
  await sleep(8000);
  await sprint(400);
  const pos = (p) => `${ox + p[0]} ${oy - 1 + p[1]} ${oz + p[2]}`;
  const lever = map.inputs[0];
  await R.cmd(`execute positioned ${ox} ${oy} ${oz} run function ${ns}:place_${name}`);
  for (let i = 0; i < 600; i++) {
    await sprint(20);
    if ((await R.cmd(`execute if block ${pos(lever.pos)} minecraft:lever`)).includes('passed')) break;
    await sleep(200);
  }
  await sprint(100);
  log(`built ${sx}x${map.size[1]}x${sz}`);

  const leverOn = new Map();
  const setLever = async (id, on) => {
    const i = byId.get(id);
    leverOn.set(id, on ? 1 : 0);
    await R.cmd(`setblock ${pos(i.pos)} minecraft:lever[${i.mount},powered=${on}]`);
    // setblock does not update the block the lever hangs on; a real click does
    const w = [i.pos[0] + 1, i.pos[1], i.pos[2]];
    await R.cmd(`setblock ${pos(w)} minecraft:stone`);
    await R.cmd(`setblock ${pos(w)} minecraft:dirt`);
  };
  const byId = new Map(map.inputs.map((i) => [i.id, i]));
  const lamp = async (o) => (await R.cmd(`execute if block ${pos(o.pos)} minecraft:redstone_lamp[lit=true]`)).includes('passed');

  /** ideal model of the same netlist, driven by the same lever changes */
  const model = new Map();
  const modelSettle = () => {
    for (const i of info.netInputs) model.set(i.net, i.kind === 'block' ? 1 : (leverOn.get(i.id) ?? 0));
    for (let pass = 0; pass < 600; pass++) {
      let changed = false;
      for (const [ins, out] of info.gates) {
        const v = ins.some((n) => model.get(n) === 1) ? 0 : 1;
        if (model.get(out) !== v) { model.set(out, v); changed = true; }
      }
      if (!changed) return pass;
    }
    return -1;
  };
  let traced = 0;
  const trace = async (label, compare) => {
    const passes = modelSettle();
    if (!compare) return;
    const mc = new Map();
    for (const t of info.torches) mc.set(t.net, (await R.cmd(`execute if block ${pos([t.x, t.y, t.z])} minecraft:redstone_wall_torch[lit=true]`)).includes('passed') ? 1 : 0);
    const roots = [];
    let diff = 0;
    const g = new Map(info.gates.map(([ins, out]) => [out, ins]));
    for (const t of info.torches) {
      if ((mc.get(t.net) ?? 0) === (model.get(t.net) ?? 0)) continue;
      diff++;
      const ins = g.get(t.net) ?? [];
      // a root: every input that is a torch agrees with the model, so this cell alone is wrong
      if (ins.every((n) => !mc.has(n) || mc.get(n) === model.get(n))) roots.push(t);
    }
    log(`trace ${label}: ${diff} torches differ from the model (${roots.length} roots)${passes < 0 ? ' [model did not settle]' : ''}`);
    for (const r of roots.slice(0, 6)) console.log(`    root net ${r.net} at ${r.x},${r.y},${r.z}: real ${mc.get(r.net)} model ${model.get(r.net)}`);
  };

  const audit = async (quiet = false) => {
    if (!quiet) log('audit: reading every torch...');
    const val = new Map();
    for (const i of info.netInputs) {
      if (i.kind === 'block') { val.set(i.net, 1); continue; }
      const m = byId.get(i.id);
      val.set(i.net, (await R.cmd(`execute if block ${pos(m.pos)} minecraft:lever[powered=true]`)).includes('passed') ? 1 : 0);
    }
    const torchOf = new Map();
    for (const t of info.torches) {
      const lit = (await R.cmd(`execute if block ${pos([t.x, t.y, t.z])} minecraft:redstone_wall_torch[lit=true]`)).includes('passed');
      val.set(t.net, lit ? 1 : 0);
      torchOf.set(t.net, t);
    }
    const bad = [];
    for (const [ins, out] of info.gates) {
      const want = ins.some((n) => val.get(n) === 1) ? 0 : 1; // a NOR cell; an undriven net reads 0
      if (val.get(out) !== want) bad.push({ out, want, got: val.get(out), ins: ins.map((n) => val.get(n) ?? 0), at: torchOf.get(out) });
    }
    if (!quiet) log(`audit: ${bad.length} of ${info.gates.length} cells disagree with their inputs`);
    if (!quiet) for (const b of bad.slice(0, 25)) console.log('  cell net', b.out, 'at', b.at ? `${b.at.x},${b.at.y},${b.at.z}` : '?', 'inputs', b.ins.join(''), 'torch', b.got, 'should be', b.want);
    return bad.length;
  };

  if (flag('--probe')) {
    const t = Date.now();
    await setLever('phi1', true);
    await sprint(settle);
    log(`${settle} ticks in ${((Date.now() - t) / 1000).toFixed(1)} s`);
    process.exitCode = 0;
  } else {
    const chat = (text, color = 'green') => R.cmd(`tellraw @a ${JSON.stringify({ text: `[LogicCraft] ${text}`, color })}`);
    const T = (v) => (v ? 'true' : 'false');
    /** one clock cycle: phi1 (the masters take the new inputs, high for `settle` ticks), then phi2 (the slaves copy) */
    const pulse = async (what = '') => {
      const tr = flag('--trace');
      await setLever('phi1', true); await sprint(settle);
      // wait until every cell agrees with its inputs (the circuit has settled), at most 12 more steps
      for (let k = 0; k < 12 && !flag('--blind'); k++) { if ((await audit(true)) === 0) break; await sprint(2000); }
      if (tr) await trace(`${what} phi1 high`, true); else modelSettle();
      await setLever('phi1', false); await sprint(GAP);
      await setLever('phi2', true); await sprint(GAP); await setLever('phi2', false); await sprint(GAP);
      for (let k = 0; k < 12 && !flag('--blind'); k++) { if ((await audit(true)) === 0) break; await sprint(2000); }
      if (tr) await trace(`${what} phi2 done`, true); else modelSettle();
    };
    await chat(`SHA-256 «${msg.length > 20 ? msg.toString().slice(0, 20) + '...' : msg.toString()}»: ${blocks.length} блок(ов), ставлю сообщение...`);
    log('all levers off');
    for (const i of map.inputs) await R.cmd(`setblock ${pos(i.pos)} minecraft:lever[${i.mount},powered=false]`);
    await sprint(200);
    // H = IV
    await setLever('initH', true); await pulse('initH'); await setLever('initH', false);
    log('H = IV');
    for (let b = 0; b < blocks.length; b++) {
      for (let w = 0; w < 16; w++) for (let k = 0; k < 32; k++) {
        const id = `M${w}[${k}]`;
        if (((blocks[b][w] >>> k) & 1) !== 0) await setLever(id, true);
      }
      await setLever('load', true); await pulse('load'); await setLever('load', false);
      for (let w = 0; w < 16; w++) for (let k = 0; k < 32; k++) if (((blocks[b][w] >>> k) & 1) !== 0) await setLever(`M${w}[${k}]`, false);
      log(`block ${b + 1}: message loaded`);
      const tr = Date.now();
      for (let r = 1; r <= ROUNDS; r++) {
        await pulse(`round ${r}`);
        if (r === 1 || r % 4 === 0 || r === ROUNDS) {
          await chat(`блок ${b + 1}: раунд ${r} из 64`, 'yellow');
          const per = (Date.now() - tr) / r / 1000;
          log(`round ${r}/64  (${per.toFixed(1)} s per round, about ${Math.round(per * (64 - r) / 60)} min left)`);
        }
      }
      await setLever('fin', true);
      for (let k = 0; k < 4; k++) await pulse(`fin ${k + 1}`);
      await setLever('fin', false);
      log(`block ${b + 1}: H += state`);
    }
    // read the lamps: this console shows the comparison, the chat only the hash
    let hex = '';
    for (let i = 0; i < 8; i++) {
      let word = 0;
      for (let j = 31; j >= 0; j--) word = (word * 2 + ((await lamp(map.outputs.find((o) => o.id === `H${i}[${j}]`))) ? 1 : 0));
      hex += word.toString(16).padStart(8, '0');
    }
    await R.cmd(`function ${ns}:read_${name}`);
    if (flag('--audit')) {
      const n0 = await audit();
      const watch = Number(opt('--watch', 0));
      let waited = 0;
      for (let k = 0; watch && k < 25 && n0; k++) { await sprint(watch); waited += watch; const n = await audit(); log(`after ${waited} more ticks: ${n} cells disagree`); if (!n) break; }
      const extra = Number(opt('--extra', 0));
      if (extra && n0) { log(`waiting ${extra} more ticks...`); await sprint(extra); await audit(); }
    }
    if (ROUNDS !== 64) {
      const w = refAfter(blocks[0], ROUNDS).map((x) => x.toString(16).padStart(8, '0')).join('');
      console.log(`\nafter ${ROUNDS} rounds (H = IV + state)\nMinecraft: ${hex}\nmodel:     ${w}`);
      for (let i = 0; i < 8; i++) if (hex.slice(i * 8, i * 8 + 8) !== w.slice(i * 8, i * 8 + 8)) console.log(`  word ${i}: ${hex.slice(i * 8, i * 8 + 8)} want ${w.slice(i * 8, i * 8 + 8)}`);
      process.exitCode = hex === w ? 0 : 1;
      console.log(hex === w ? 'СОВПАЛО ✔' : 'НЕ СОВПАЛО ✘');
    } else {
    const want = createHash('sha256').update(msg).digest('hex');
    console.log('\nMinecraft: ' + hex);
    console.log('Python/Node: ' + want);
    console.log(hex === want ? 'СОВПАЛО ✔' : 'НЕ СОВПАЛО ✘');
    process.exitCode = hex === want ? 0 : 1;
    }
  }
} finally {
  await s.stop();
}
