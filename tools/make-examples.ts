// Записывает демонстрационные схемы в examples/*.lcraft (npm run examples).
import { mkdirSync, writeFileSync } from 'node:fs';
import { serializeProject } from '../src/core/io/project';
import { buildAdder, buildCounter, buildDemoLibraries } from './demos';
import { serializeLib } from '../src/core/libraries';
import { Builder } from './demos';
import { buildGateShowcase, buildRippleAdder, buildSrLatch } from './mc/demos';

mkdirSync('examples', { recursive: true });
writeFileSync('examples/full-adder.lcraft', serializeProject(buildAdder()));
writeFileSync('examples/counter.lcraft', serializeProject(buildCounter()));
const { basic, arithmetic } = buildDemoLibraries();
writeFileSync('examples/arithmetic.lclib', serializeLib(arithmetic, [basic, arithmetic]));
// a project that uses the full-adder part from the library (parts are embedded in the file)
const fa = arithmetic.parts.find((p) => p.name === 'FullAdder')!;
const d = new Builder('Adder from a library part');
d.project.customDefs.push(fa);
const P = (x: number, y: number) => ({ x, y });
const swA = d.part('Binary Switch', -1400, -200, 'A', { value: '1' }, 'swA');
const swB = d.part('Binary Switch', -1400, 0, 'B', { value: '1' }, 'swB');
const swC = d.part('Binary Switch', -1400, 200, 'Cin', { value: '0' }, 'swC');
const u = d.part(fa.id, 0, -100, 'FA1', {}, 'fa1');
const pS = d.part('Binary Probe', 1100, -200, 'Sum', {}, 'pSum');
const pC = d.part('Binary Probe', 1100, 100, 'Cout', {}, 'pCout');
d.wire([d.pin(swA, 'OUT'), d.pin(u, 'A')], 'A');
d.wire([d.pin(swB, 'OUT'), P(-600, d.pin(swB, 'OUT').y), P(-600, d.pin(u, 'B').y), d.pin(u, 'B')], 'B');
d.wire([d.pin(swC, 'OUT'), P(-500, d.pin(swC, 'OUT').y), P(-500, d.pin(u, 'Cin').y), d.pin(u, 'Cin')], 'Cin');
d.wire([d.pin(u, 'S'), P(800, d.pin(u, 'S').y), P(800, d.pin(pS, 'IN').y), d.pin(pS, 'IN')], 'Sum');
d.wire([d.pin(u, 'Cout'), P(900, d.pin(u, 'Cout').y), P(900, d.pin(pC, 'IN').y), d.pin(pC, 'IN')], 'Cout');
writeFileSync('examples/adder-from-library.lcraft', serializeProject(d.project));
// circuits for File > Export to Minecraft
mkdirSync('examples/minecraft', { recursive: true });
writeFileSync('examples/minecraft/gates-showcase.lcraft', serializeProject(buildGateShowcase()));
writeFileSync('examples/minecraft/ripple-adder-4bit.lcraft', serializeProject(buildRippleAdder(4)));
writeFileSync('examples/minecraft/sr-latch.lcraft', serializeProject(buildSrLatch()));
console.log('examples/*.lcraft, examples/arithmetic.lclib, examples/minecraft/*.lcraft');
