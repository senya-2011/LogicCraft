// Run: npx esbuild tools/test-cct-export.ts --bundle --platform=node --format=esm --outfile=/tmp/t.mjs && node /tmp/t.mjs [out.cct]
import { readFileSync, writeFileSync } from 'node:fs';
import { importCct } from '../src/core/io/cct';
import { exportCct } from '../src/core/io/cctExport';
import type { LwSymbolDb } from '../src/core/io/lwSymbols';

const db = JSON.parse(readFileSync('public/lwsymbols.json', 'utf8')) as LwSymbolDb;
const src = new Uint8Array(readFileSync(process.argv[2] ?? 'public/samples/NAND.cct'));
const imp = importCct(src, 'NAND.cct');
const sheet = imp.project.sheets[0];
console.log('import', imp.stats, imp.warnings);
const out = exportCct(imp.project, sheet, db);
console.log('export', out.stats, out.warnings);
writeFileSync(process.argv[3] ?? '/tmp/out.cct', out.bytes);
const re = importCct(out.bytes, 'out.cct');
console.log('reimport', re.stats, re.warnings);
const ok = re.stats.parts === imp.stats.parts && re.stats.wires === imp.stats.wires;
console.log(ok ? 'COUNTS MATCH' : 'COUNTS DIFFER');
