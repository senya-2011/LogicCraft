// PathFinder layout of a netlist from build/mc-nl/*.json: node build/mc-probe-nl.mjs <file.json> [floors] [pitch]
// build: npx esbuild tools/mc/probe-nl.ts --bundle --platform=node --format=esm --outfile=build/mc-probe-nl.mjs
// NOPANEL=1 puts the switches in the first column and the lamps in the last one (no wall); PFOPTS='{...}' tunes the router
// PLACE=grid: grid of slots + annealing instead of the depth columns
import { readFileSync } from 'node:fs';
import type { McNetlist } from '../../src/core/mc/lower';
import { layoutNetlistPF, type PFDebug } from '../../src/core/mc/layout-pf';
import { checkRouting } from '../../src/core/mc/route-check';

const [, , file, floors = '0', pitch = '0'] = process.argv;
(globalThis as { NOPANEL?: boolean }).NOPANEL = !!process.env.NOPANEL;
const j = JSON.parse(readFileSync(file, 'utf8'));
const nl: McNetlist = { netCount: j.netCount, macros: [], modules: new Map(), inputs: j.inputs, outputs: j.outputs, gates: j.gates, warnings: [], errors: [] };
const t = performance.now();
const dbg: PFDebug = { attempts: [] };
const pfo = { ...(process.env.PLACE ? { place: process.env.PLACE } : {}), ...JSON.parse(process.env.PFOPTS ?? '{}') };
const r = layoutNetlistPF(nl, { floors: Number(floors), pitch: Number(pitch) || undefined }, dbg, pfo);
const ms = performance.now() - t;
const out: Record<string, unknown> = { file: file.split('/').pop(), gates: nl.gates.length, ins: nl.inputs.length, outs: nl.outputs.length, ms: Math.round(ms) };
if ('error' in r) {
  out.error = r.error;
  out.failed = dbg.attempts.filter((a) => !a.module && !a.ok).map((a) => ({ it: a.iterations, exp: a.expansions, over: a.overuse.slice(-3).join(','), big: a.bigOver, all: a.allOver, err: a.error?.slice(0, 50) }));
}
else {
  const { sizeX, sizeY, sizeZ } = r.stats;
  const top = dbg.attempts.filter((a) => !a.module);
  Object.assign(out, {
    size: `${sizeX}x${sizeY}x${sizeZ}`,
    chunks: Math.ceil(sizeX / 16) * Math.ceil(sizeZ / 16),
    placeMs: Math.round(dbg.chosen?.placeMs ?? 0),
    routeMs: Math.round(dbg.chosen?.routeMs ?? 0),
    blocksMs: Math.round(dbg.chosen?.blocksMs ?? 0),
    assembleMs: Math.round(dbg.chosen?.assembleMs ?? 0),
    place: dbg.chosen?.place,
    overuse: dbg.chosen?.overuse.join(','),
    volPerGate: Math.round((sizeX * sizeY * sizeZ) / nl.gates.length),
    pitch: r.stats.pitch,
    repeaters: r.stats.repeaters,
    critical: r.stats.criticalPathTicks,
    attempts: top.map((a) => `${a.place ? a.place.split(' F')[0] : `${a.plan}/p${a.pitch}/x${a.xgap}`}:${a.ok ? 'ok' : `fail(${(a.error ?? '').slice(0, 40)})`}:${a.iterations}it:${Math.round(a.ms)}ms`).join(' '),
    iterations: dbg.chosen?.iterations,
    expansions: dbg.chosen?.expansions,
    reroutes: dbg.chosen?.reroutes,
    unpowered: dbg.unpowered,
    maxRssMB: Math.round(process.resourceUsage().maxRSS / 1024),
    dust: r.dustCells.length,
    maxRampRun: dbg.maxRampRun,
    failed: top.filter((a) => !a.ok).map((a) => ({ it: a.iterations, exp: a.expansions, over: a.overuse.slice(-3).join(','), big: a.bigOver, all: a.allOver })),
    astarShare: +(top.reduce((s, a) => s + a.astarMs, 0) / ms).toFixed(2),
    grid: dbg.chosen ? `${dbg.chosen.W}x${dbg.chosen.H}x${dbg.chosen.NL}` : undefined,
  });
  if (dbg.routing) {
    const errs = checkRouting(dbg.routing);
    if (process.env.DUMPNET) {
      const id = Number(process.env.DUMPNET);
      console.error(JSON.stringify(dbg.routing.nets.find((n) => n.id === id)));
      for (const g of dbg.routing.segs.get(id) ?? []) console.error(g.a.join(','), g.ramp ? '=>' : '->', g.b.join(','));
    }
    out.check = errs.length ? errs.slice(0, 3) : 'ok';
  }
}
console.log(JSON.stringify(out));
