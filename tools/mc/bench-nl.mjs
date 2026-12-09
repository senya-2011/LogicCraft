// columns vs grid on build/mc-nl/*.json: node tools/mc/bench-nl.mjs <name...>   (env MODES=cols,grid  LIMIT=seconds per run, default 1200)
// needs build/mc-probe-nl.mjs (see tools/mc/probe-nl.ts); prints one JSON line per run, then a markdown table
import { spawnSync } from 'node:child_process';

const names = process.argv.slice(2);
const limit = Number(process.env.LIMIT ?? 1200);
const modes = (process.env.MODES ?? 'cols,grid').split(',');
const rows = [];
for (const name of names) {
  for (const mode of modes) {
    const env = { ...process.env, ...(mode === 'cols' ? { NOPANEL: '1' } : { PLACE: 'grid' }) };
    const t = Date.now();
    const r = spawnSync('node', ['--max-old-space-size=16000', 'build/mc-probe-nl.mjs', `build/mc-nl/${name}.json`], { encoding: 'utf8', timeout: limit * 1000, env, maxBuffer: 1 << 26 });
    let row;
    try {
      row = JSON.parse(r.stdout.trim().split('\n').pop());
    } catch {
      row = { file: name, error: r.error?.code === 'ETIMEDOUT' ? `timeout > ${limit} s` : (r.stderr || 'no output').slice(-300), ms: Date.now() - t };
    }
    row.mode = mode;
    rows.push(row);
    console.log(JSON.stringify(row));
  }
}
const s = (ms) => (ms === undefined ? '' : (ms / 1000).toFixed(1));
console.log('\n| netlist | mode | gates | time, s (place / PF / blocks / assemble) | size XxYxZ | bbox/gate | chunks | PF iters | critical, ticks | check |');
console.log('|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  console.log(
    `| ${r.file.replace('.json', '')} | ${r.mode} | ${r.gates ?? ''} | ${s(r.ms)} (${s(r.placeMs)} / ${s(r.routeMs)} / ${s(r.blocksMs)} / ${s(r.assembleMs)}) | ${r.size ?? r.error} | ${r.volPerGate ?? ''} | ${r.chunks ?? ''} | ${r.iterations ?? ''} | ${r.critical ?? ''} | ${r.check === undefined ? '' : r.check === 'ok' ? 'ok' : 'FAIL'} |`,
  );
}
