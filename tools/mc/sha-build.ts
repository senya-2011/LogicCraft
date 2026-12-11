// Exports the iterative SHA-256 machine as a datapack: .mc-test/out/sha256.zip + sha256.json (the map for tools/mc/sha-run.mjs)
// npm run sha:mc  (about half a minute)
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { exportNetlist, type Readout } from '../../src/core/mc';
import { setDeflate } from '../../src/core/mc/nbt';
import { sha256IterativeNl } from './sha256-netlist';

setDeflate((d) => new Uint8Array(deflateRawSync(d, { level: 6 })));
const OUT = process.cwd() + '/.mc-test/out/';
mkdirSync(OUT, { recursive: true });
const nl = sha256IterativeNl({ roundLamps: true });
// the hash: H0..H7, each word most significant bit first
const bits = Array.from({ length: 8 }, (_, i) => Array.from({ length: 32 }, (_, j) => `H${i}[${31 - j}]`)).flat();
const readouts: Readout[] = [{ label: 'ХЕШ', bits }];
const t = Date.now();
const r = exportNetlist(nl, 'sha256', { floors: 24, readouts, skipAir: true });
if ('errors' in r) throw new Error(r.errors.join('\n'));
writeFileSync(OUT + 'sha256.zip', r.zip);
writeFileSync(OUT + 'sha256.json', JSON.stringify({
  namespace: r.namespace,
  name: r.name,
  map: JSON.parse(r.mapJson),
  // for tools/mc/sha-run.mjs --audit: every cell (inputs, output net) and where its torch stands
  gates: r.netlist.gates.map((g) => [g.inputs, g.output]),
  torches: r.layout.torches,
  netInputs: r.netlist.inputs.map((i) => ({ id: i.id, net: i.net, kind: i.kind, initial: i.initial })),
}));
console.log(`sha256: ${r.stats.sizeX}x${r.stats.sizeY}x${r.stats.sizeZ}, ${r.stats.criticalPathTicks} ticks critical, zip ${(r.zip.length / 1e6).toFixed(1)} MB, ${Date.now() - t} ms`);
