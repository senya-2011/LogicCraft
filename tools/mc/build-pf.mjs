// Builds tools/mc/build-circuit.ts with the PathFinder layout swapped in (src/core/mc/index.ts imports './layout' -> './layout-pf').
// node tools/mc/build-pf.mjs && node build/mc-build-pf.mjs <circuit>   (writes .mc-test/out/<circuit>.zip/.json, then: node tools/mc/e2e.mjs <circuit>)
// PLACE=grid node tools/mc/build-pf.mjs: the bundle uses the grid placement; PFOPTS='{...}' tunes PathFinder; OUT=<file> another bundle
import { build } from 'esbuild';
import { resolve } from 'node:path';

const outfile = process.env.OUT ?? 'build/mc-build-pf.mjs';
const banner = [
  process.env.PLACE ? `globalThis.MCPLACE = ${JSON.stringify(process.env.PLACE)};` : '',
  process.env.PFOPTS ? `globalThis.MCPFOPTS = ${JSON.stringify(JSON.parse(process.env.PFOPTS))};` : '',
].join('');
await build({
  entryPoints: ['tools/mc/build-circuit.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  logLevel: 'error',
  banner: banner ? { js: banner } : undefined,
  plugins: [
    {
      name: 'layout-pf',
      setup(b) {
        b.onResolve({ filter: /^\.\/layout$/ }, (args) => (args.importer.endsWith('/src/core/mc/index.ts') ? { path: resolve('src/core/mc/layout-pf.ts') } : undefined));
      },
    },
  ],
});
console.log(outfile);
