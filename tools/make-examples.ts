// Записывает демонстрационные схемы в examples/*.lcraft (npm run examples).
import { mkdirSync, writeFileSync } from 'node:fs';
import { serializeProject } from '../src/core/io/project';
import { buildAdder, buildCounter } from './demos';

mkdirSync('examples', { recursive: true });
writeFileSync('examples/full-adder.lcraft', serializeProject(buildAdder()));
writeFileSync('examples/counter.lcraft', serializeProject(buildCounter()));
console.log('examples/full-adder.lcraft, examples/counter.lcraft');
