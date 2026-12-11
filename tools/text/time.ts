// compile a .lctext straight to NOR cells and print the size and the time: node build/text-time.mjs file.lctext
import { readFileSync } from 'node:fs';
import { compileCircuit } from '../../src/core/text/lang';
import { optimizeNetlist } from '../../src/core/mc/optimize';
const text = readFileSync(process.argv[2], 'utf8');
let t = Date.now();
const c = compileCircuit(text, { netlistOnly: true });
console.log('compile', Date.now() - t, 'ms', c.errors.length, 'errors', c.netlist?.gates.length, 'NOR cells', c.netlist?.inputs.length, 'inputs');
if (c.netlist) {
  t = Date.now();
  const o = optimizeNetlist(c.netlist);
  console.log('optimize', Date.now() - t, 'ms ->', o.netlist.gates.length, 'NOR cells');
}
