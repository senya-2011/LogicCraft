// old vs PathFinder probe: node build/mc-probe-pf.mjs <old|pf> <bits> [floors] [pitch]
// build: npx esbuild tools/mc/probe-pf.ts --bundle --platform=node --format=esm --outfile=build/mc-probe-pf.mjs
// prints one JSON line (time, size, volume per gate, pitch, attempts; for pf also iterations, reroutes, A* time and the geometry check)
import { lowerSheet } from '../../src/core/mc/lower';
import { layoutNetlist } from '../../src/core/mc/layout';
import { layoutNetlistPF, type PFDebug } from '../../src/core/mc/layout-pf';
import { checkRouting } from '../../src/core/mc/route-check';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { buildRippleAdder } from './demos';

const [, , algo = 'pf', bits = '4', floors = '0', pitch = '0'] = process.argv;
const p = buildRippleAdder(Number(bits));
const defs = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
const nl = lowerSheet(p.sheets[0], defs, { tiles: false });
const opts = { floors: Number(floors), pitch: Number(pitch) || undefined };
const out: Record<string, unknown> = { algo, bits: Number(bits), gates: nl.gates.length };
let tries = 0;
let fails = 0;
const log = console.log;
if (algo === 'old') {
  // the old layout reports its attempts only through MCDEBUG
  (globalThis as { MCDEBUG?: boolean }).MCDEBUG = true;
  console.log = (...a: unknown[]) => {
    if (a[0] === 'try') {
      tries++;
      if (a[5] !== 'ok') fails++;
    }
  };
}
const t = performance.now();
const dbg: PFDebug = { attempts: [] };
const r = algo === 'old' ? layoutNetlist(nl, opts) : layoutNetlistPF(nl, opts, dbg, JSON.parse(process.env.PFOPTS ?? '{}'));
const ms = performance.now() - t;
console.log = log;
out.ms = Math.round(ms);
if ('error' in r) out.error = r.error;
else {
  const { sizeX, sizeY, sizeZ, pitch: pt } = r.stats;
  Object.assign(out, { size: `${sizeX}x${sizeY}x${sizeZ}`, volPerGate: Math.round((sizeX * sizeY * sizeZ) / nl.gates.length), pitch: pt, repeaters: r.stats.repeaters, critical: r.stats.criticalPathTicks });
}
if (algo === 'old') Object.assign(out, { attempts: tries, failed: fails });
else {
  const top = dbg.attempts.filter((a) => !a.module);
  const sum = (f: (a: (typeof top)[number]) => number) => top.reduce((s, a) => s + f(a), 0);
  Object.assign(out, {
    attempts: top.length,
    failed: top.filter((a) => !a.ok).length,
    iterations: dbg.chosen?.iterations,
    overuse: dbg.chosen?.overuse.join(','),
    reroutes: dbg.chosen?.reroutes,
    iterMs: dbg.chosen?.iterMs.join(','),
    iterNets: dbg.chosen?.iterNets.join(','),
    iterKExp: dbg.chosen?.iterExp.map((x) => Math.round(x / 1000)).join(','),
    allIterations: sum((a) => a.iterations),
    allReroutes: sum((a) => a.reroutes),
    astarMs: Math.round(sum((a) => a.astarMs)),
    astarShare: +(sum((a) => a.astarMs) / ms).toFixed(2),
    routeShare: +(sum((a) => a.routeMs) / ms).toFixed(2),
    astarCalls: sum((a) => a.astarCalls),
    fullSearches: sum((a) => a.fullSearches),
    reversed: sum((a) => a.reversed),
    expansions: sum((a) => a.expansions),
    grid: dbg.chosen ? `${dbg.chosen.W}x${dbg.chosen.H}x${dbg.chosen.NL}` : undefined,
    plans: top.map((a) => `${a.plan}/p${a.pitch}/x${a.xgap}:${a.ok ? 'ok' : 'fail'}:${a.iterations}it:${Math.round(a.ms)}ms`).join(' '),
  });
  if (dbg.routing) {
    const errs = checkRouting(dbg.routing);
    out.check = errs.length ? errs.slice(0, 5) : 'ok';
  }
}
console.log(JSON.stringify(out));
