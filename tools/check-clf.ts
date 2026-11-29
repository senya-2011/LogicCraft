// Converts the circuits stored in 7400DEVS.CLF / DemoLib.clf to parts and compares them with our built-in
// models of the same chips (random input sequences). The circuit from the original library is the truth.
//   npm run check:clf
import { readFileSync } from 'node:fs';
import { parseClfDevices } from '../src/core/io/clfLogic';
import { buildDeviceDef } from '../src/core/io/clfBuild';
import { BUILTIN_DEFS } from '../src/core/parts/library';
import { createEmptyProject, pinWorld, uid, type PartDef, type PartInstance } from '../src/core/model';
import { flattenSheet } from '../src/core/sim/flatten';
import { Simulator } from '../src/core/sim/engine';
import type { Bit } from '../src/core/values';

const text = readFileSync('src-tauri/resources/LIBS/7400DEVS.CLF').toString('latin1');
const devs = parseClfDevices(text);
const builtin = new Map(BUILTIN_DEFS.map((d) => [d.id, d]));
const sw = builtin.get('Binary Switch')!;
const pr = builtin.get('Binary Probe')!;

function rig(def: PartDef) {
  const sheet = createEmptyProject('x').sheets[0];
  const part: PartInstance = { id: 'D', defId: def.id, x: 1000, y: 0, rotation: 0, mirror: false, ref: 'U1', props: {} };
  sheet.parts.push(part);
  def.pins.forEach((p, i) => {
    if (p.dir === 'in') {
      const s: PartInstance = { id: `S_${p.name}`, defId: 'Binary Switch', x: -3000, y: i * 400, rotation: 0, mirror: false, ref: 'S', props: { value: '0' } };
      sheet.parts.push(s);
      sheet.wires.push({ id: uid('w'), points: [pinWorld(s, sw.pins[0]), pinWorld(part, p)] });
    } else {
      const q: PartInstance = { id: `P_${p.name}`, defId: 'Binary Probe', x: 4000, y: i * 400, rotation: 0, mirror: false, ref: 'P', props: {} };
      sheet.parts.push(q);
      sheet.wires.push({ id: uid('w'), points: [pinWorld(part, p), pinWorld(q, pr.pins[0])] });
    }
  });
  const defs = new Map<string, PartDef>([...builtin, [def.id, def]]);
  const flat = flattenSheet(sheet, defs);
  const sim = new Simulator(flat.sheet, flat.defs, {});
  sim.settle();
  return {
    sim,
    set: (name: string, v: number) => sim.setInput(`S_${name}`, v),
    get: (name: string): Bit => sim.getPinValue(`P_${name}`, 'IN') as Bit,
  };
}

let same = 0;
let diff = 0;
let skipped = 0;
let converted = 0;
for (const d of devs) {
  const r = buildDeviceDef(d, 'lib', '7400DEVS');
  if (!r.def) {
    console.log(`--    ${d.name.padEnd(9)} not converted: ${r.unsupported.join('; ')}`);
    continue;
  }
  converted++;
  const ref = builtin.get(d.name);
  if (!ref) {
    console.log(`conv  ${d.name.padEnd(9)} converted (no built-in model to compare)`);
    skipped++;
    continue;
  }
  const outs = r.def.pins.filter((p) => p.dir !== 'in').map((p) => p.name);
  const ins = r.def.pins.filter((p) => p.dir === 'in').map((p) => p.name);
  const a = rig(r.def);
  const b = rig(ref);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let mismatches = 0;
  let steps = 0;
  const examples: string[] = [];
  for (let t = 0; t < 600; t++) {
    const k = 1 + Math.floor(rnd() * 2);
    for (let j = 0; j < k; j++) {
      const name = ins[Math.floor(rnd() * ins.length)];
      const v = rnd() < 0.5 ? 0 : 1;
      a.set(name, v);
      b.set(name, v);
    }
    a.sim.settle();
    b.sim.settle();
    steps++;
    for (const o of outs) {
      const x = a.get(o);
      const y = b.get(o);
      if ((x === 0 || x === 1) && (y === 0 || y === 1) && x !== y) {
        mismatches++;
        if (examples.length < 2) examples.push(`${o}: original ${x}, ours ${y} at step ${t}`);
      }
    }
  }
  if (mismatches) {
    diff++;
    console.log(`DIFF  ${d.name.padEnd(9)} ${mismatches} mismatches in ${steps} steps, e.g. ${examples.join(' | ')}`);
  } else {
    same++;
    console.log(`same  ${d.name.padEnd(9)} circuit from the library agrees with our model`);
  }
}
console.log(`\n${converted} of ${devs.length} circuits converted; compared with built-in models: ${same} agree, ${diff} differ, ${skipped} without a model`);
