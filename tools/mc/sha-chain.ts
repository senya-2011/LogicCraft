// Unrolled chain of R SHA-256 rounds (the output of round t is the input of round t + 1), for the scaling curve of the
// layout: inputs a..h (256 levers), outputs A..H after R rounds; K_t constants; W_t constants (the schedule of a fixed
// message, default) or, with --win, one shared 32-bit input word W for every round. Optimised, checked against
// refRound, written as build/mc-nl/sha-chain-R.opt.json (sha-chain-win-R.opt.json with --win).
//   npx esbuild tools/mc/sha-chain.ts --bundle --platform=node --format=esm --outfile=build/mc-sha-chain.mjs --log-level=error
//   node build/mc-sha-chain.mjs 2 4 8 16 32 64 [--win]
import { mkdirSync, writeFileSync } from 'node:fs';
import { evalNetlist } from '../../src/core/mc/lower';
import { optimizeNetlist } from '../../src/core/mc/optimize';
import { K256, NorBuilder, refRound, refSchedule, roundCore, type Word } from './sha256-netlist';

const OUT = 'build/mc-nl';
const ROUND_IN = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const win = process.argv.includes('--win');
const counts = process.argv.slice(2).filter((a) => !a.startsWith('--')).map(Number);

const M = Array.from({ length: 16 }, (_, i) => (Math.imul(i + 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0);
const WC = [...M];
for (let t = 16; t < 64; t++) WC.push(refSchedule(WC[t - 2], WC[t - 7], WC[t - 15], WC[t - 16]));

function chain(R: number) {
  const b = new NorBuilder();
  let s: Word[] = ROUND_IN.map((n) => b.inputWord(n));
  const w = win ? b.inputWord('W') : undefined;
  for (let t = 0; t < R; t++) {
    const r = roundCore(b, s, w ?? b.constWord(WC[t % 64]), b.constWord(K256[t % 64]), `round${t}`);
    s = [r.a, s[0], s[1], s[2], r.e, s[4], s[5], s[6]];
  }
  s.forEach((x, i) => b.outputWord(ROUND_IN[i].toUpperCase(), x));
  return b.finish();
}

mkdirSync(OUT, { recursive: true });
for (const R of counts) {
  const t0 = Date.now();
  const raw = chain(R);
  const { netlist: nl, stats } = optimizeNetlist(raw);
  const tOpt = Date.now() - t0;

  const st = Array.from({ length: 8 }, (_, i) => (Math.imul(i + 7, 0x85ebca6b) ^ 0xc2b2ae35) >>> 0);
  const wv = 0x0badf00d;
  const vals = new Map<string, 0 | 1>();
  st.forEach((x, i) => {
    for (let j = 0; j < 32; j++) vals.set(`${ROUND_IN[i]}[${j}]`, ((x >>> j) & 1) as 0 | 1);
  });
  if (win) for (let j = 0; j < 32; j++) vals.set(`W[${j}]`, ((wv >>> j) & 1) as 0 | 1);
  let ref = st;
  for (let t = 0; t < R; t++) ref = refRound(ref, win ? wv : WC[t % 64], K256[t % 64]);
  const { v } = evalNetlist(nl, vals);
  const got = ROUND_IN.map((n) => {
    let x = 0;
    for (let j = 0; j < 32; j++) x |= v[nl.outputs.find((o) => o.id === `${n.toUpperCase()}[${j}]`)!.net] << j;
    return x >>> 0;
  });
  const ok = got.every((x, i) => x === ref[i]);

  const name = `sha-chain${win ? '-win' : ''}-${R}.opt`;
  const json = {
    name,
    netCount: nl.netCount,
    inputs: nl.inputs.map(({ id, name, kind, net, initial }) => ({ id, name, kind, net, initial })),
    outputs: nl.outputs.map(({ id, name, net }) => ({ id, name, net })),
    gates: nl.gates.map((g) => ({ id: g.id, inputs: g.inputs, output: g.output, role: g.role, ...(raw.tags.get(g.id) ?? {}) })),
  };
  writeFileSync(`${OUT}/${name}.json`, JSON.stringify(json));
  console.log(JSON.stringify({ name, R, before: stats.before, after: stats.after, perRound: Math.round(stats.after / R), ins: nl.inputs.length, outs: nl.outputs.length, check: ok ? 'ok' : 'FAIL', ms: tOpt }));
}
