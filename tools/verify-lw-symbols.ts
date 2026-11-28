// Run: npx esbuild tools/verify-lw-symbols.ts --bundle --platform=node --format=esm --outfile=/tmp/x.mjs && node /tmp/x.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { parseSexp, kidsOf, firstKid } from '../src/core/io/cctSexp';
import { parseClf } from '../src/core/io/lwSymbols';

const dir = 'src-tauri/resources/LIBS/';
const all = new Map<string, ReturnType<typeof parseClf>[number]>();
for (const f of readdirSync(dir).sort((a, b) => Number(/^Simulation/.test(b)) - Number(/^Simulation/.test(a)))) {
  const syms = parseClf(readFileSync(dir + f, 'latin1'), f);
  console.log(f, syms.length);
  for (const s of syms) if (!all.has(s.name)) all.set(s.name, s);
}
const cct = readFileSync('public/samples/NAND.cct', 'latin1');
const top = parseSexp(cct, 0);
let ok = 0, bad = 0;
for (const n of kidsOf(top, '8')) {
  const name = firstKid(n, 'j')!.raw!;
  const real = cct.slice(n.start, n.end).replace(/\r|\n/g, '~');
  const u = firstKid(n, 'U')!.atoms.trim().split(' ');
  const mine = all.get(name);
  if (!mine) { console.log('MISSING in CLF', name); bad++; continue; }
  const conv = mine.block.replace('@@IDX@@', u[1]).replace(/\r|\n/g, '~');
  if (conv === real) { ok++; continue; }
  bad++;
  let i = 0; while (conv[i] === real[i]) i++;
  const sh = (s: string) => JSON.stringify(s.slice(Math.max(0, i - 40), i + 80));
  console.log('DIFF', name, 'lib', mine.lib, 'at', i, '\n real', sh(real), '\n mine', sh(conv));
}
console.log({ ok, bad });
