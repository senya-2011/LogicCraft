// old vs PathFinder table: node tools/mc/bench-pf.mjs [bits...]   (env LIMIT=seconds per run, default 300; ALGOS=old,pf)
// needs build/mc-probe-pf.mjs (see tools/mc/probe-pf.ts)
import { spawnSync } from 'node:child_process';

const bits = process.argv.slice(2).map(Number);
const limit = Number(process.env.LIMIT ?? 300);
const algos = (process.env.ALGOS ?? 'old,pf').split(',');
const rows = [];
for (const n of bits.length ? bits : [4, 8, 16, 32]) {
  for (const algo of algos) {
    const t = Date.now();
    const r = spawnSync('node', ['--max-old-space-size=8192', 'build/mc-probe-pf.mjs', algo, String(n)], { encoding: 'utf8', timeout: limit * 1000 });
    const line = r.stdout.trim().split('\n').pop();
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      row = { algo, bits: n, error: r.error?.code === 'ETIMEDOUT' ? `timeout > ${limit} s` : (r.stderr || 'no output').slice(-200), ms: Date.now() - t };
    }
    rows.push(row);
    console.log(JSON.stringify(row));
  }
}
console.log('\n| bits | algo | gates | time, s | size XxYxZ | bbox/gate | pitch | attempts (failed) | PF iters | reroutes | A* share | check |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  console.log(
    `| ${r.bits} | ${r.algo} | ${r.gates ?? ''} | ${(r.ms / 1000).toFixed(1)} | ${r.size ?? r.error} | ${r.volPerGate ?? ''} | ${r.pitch ?? ''} | ${r.attempts ?? ''}${r.failed !== undefined ? ` (${r.failed})` : ''} | ${r.iterations ?? ''} | ${r.reroutes ?? ''} | ${r.astarShare ?? ''} | ${r.check === undefined ? '' : r.check === 'ok' ? 'ok' : 'FAIL'} |`,
  );
}
