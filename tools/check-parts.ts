// Quick sanity checks for part definitions. Run:
// npx esbuild tools/check-parts.ts --bundle --platform=node --format=esm --outfile=/tmp/cp.mjs && node /tmp/cp.mjs
import { createEmptyProject } from '../src/core/model';
import { findDefByName } from '../src/core/parts/library';

const project = createEmptyProject('t');
for (const n of ['AND-2', 'AND-2 (1-Inv)', 'AND-2 (2-Inv)', 'NAND-3 (2-Inv)', 'NAND-16', 'OR-4 (4-Inv)']) {
  const d = findDefByName(project, n);
  console.log(n, '->', d ? `${d.name} body=${d.body.kind} pins=${d.pins.map((p) => p.name + (p.inverted ? '*' : '')).join(',')}` : 'NOT FOUND');
}

// ---- gate truth tables through the real simulator ----
import { pinWorld, uid, type PartInstance, type Wire } from '../src/core/model';
import { patchPart, normalizeForExport } from '../src/core/edit';
import { trimOverlap } from '../src/core/wireEdit';
import { gateBounds } from '../src/core/parts/render';
import { buildAdder, buildCounter, buildNestedAdderCircuit } from './demos';
import { newLibrary, serializeLib, parseLibFile, importLibFile, contentHash } from '../src/core/libraries';
import { buildXorPart, buildHalfAdderPart } from './demos';
import { autoConnectPart } from '../src/core/edit';
import { colorFromName } from '../src/core/parts/colors';
import { Builder } from './demos';
import { convertIOToPorts, makeSubcircuitDef, expandAll, expandPart, updateSubcircuitDef } from '../src/core/parts/subcircuit';
import { parseProject, resolveLibRefs, serializeProject } from '../src/core/io/project';
import { flattenSheet } from '../src/core/sim/flatten';
import { buildNetlist } from '../src/core/connectivity';
import { importCct } from '../src/core/io/cct';
import { exportCct } from '../src/core/io/cctExport';
import type { LwSymbolDb } from '../src/core/io/lwSymbols';
import { readFileSync } from 'node:fs';
import { Simulator } from '../src/core/sim/engine';
import { BUILTIN_DEFS } from '../src/core/parts/library';

const defsMap = new Map(BUILTIN_DEFS.map((d) => [d.id, d]));
let failed = 0;
function P2(x: number, y: number) {
  return { x, y };
}
function checkGate(id: string) {
  const def = defsMap.get(id)!;
  const n = def.behavior.inputs ?? def.pins.filter((p) => p.dir === 'in').length;
  const sheet = createEmptyProject('x').sheets[0];
  const gatePart: PartInstance = { id: 'G', defId: id, x: 1000, y: 0, rotation: 0, mirror: false, ref: 'U1', props: {} };
  sheet.parts.push(gatePart);
  const ins = def.pins.filter((p) => p.dir === 'in');
  const sw = defsMap.get('Binary Switch')!;
  ins.forEach((p, i) => {
    const s: PartInstance = { id: `S${i}`, defId: 'Binary Switch', x: -2000, y: i * 400, rotation: 0, mirror: false, ref: `SW${i}`, props: { value: '0' } };
    sheet.parts.push(s);
    const w: Wire = { id: uid('w'), points: [pinWorld(s, sw.pins[0]), pinWorld(gatePart, p)] };
    sheet.wires.push(w);
  });
  const probe = defsMap.get('Binary Probe')!;
  const pr: PartInstance = { id: 'P', defId: 'Binary Probe', x: 3000, y: 0, rotation: 0, mirror: false, ref: 'P1', props: {} };
  sheet.parts.push(pr);
  const out = def.pins.find((p) => p.dir === 'out')!;
  sheet.wires.push({ id: uid('w'), points: [pinWorld(gatePart, out), pinWorld(pr, probe.pins[0])] });
  const sim = new Simulator(sheet, defsMap, {});
  const beh = def.behavior;
  for (let m = 0; m < 1 << ins.length; m++) {
    const bits = ins.map((_, i) => (m >> i) & 1);
    bits.forEach((b, i) => sim.setInput(`S${i}`, b));
    sim.settle();
    const eff = bits.map((b, i) => (beh.invertedInputs?.includes(i) ? 1 - b : b));
    let exp: number;
    if (beh.kind === 'not') exp = 1 - eff[0];
    else if (beh.kind === 'buffer') exp = eff[0];
    else if (beh.op === 'and') exp = eff.every((b) => b) ? 1 : 0;
    else if (beh.op === 'or') exp = eff.some((b) => b) ? 1 : 0;
    else exp = eff.reduce((a, b) => a ^ b, 0);
    if (beh.invertedOutput && beh.kind === 'gate') exp = 1 - exp;
    const got = sim.getPinValue('P', 'IN');
    if (got !== exp) {
      failed++;
      console.log('FAIL', id, 'inputs', bits.join(''), 'expected', exp, 'got', got);
      return;
    }
  }
}
const gateIds = BUILTIN_DEFS.filter((d) => (d.behavior.kind === 'gate' || d.behavior.kind === 'not' || d.behavior.kind === 'buffer') && (d.behavior.inputs ?? 2) <= 5).map((d) => d.id);
gateIds.forEach(checkGate);
console.log(`checked ${gateIds.length} gates, ${failed} failures`);

// ---- sequential / combinational parts through the real simulator ----
function rig(id: string) {
  const def = defsMap.get(id)!;
  const sheet = createEmptyProject('x').sheets[0];
  const part: PartInstance = { id: 'D', defId: id, x: 1000, y: 0, rotation: 0, mirror: false, ref: 'U1', props: {} };
  sheet.parts.push(part);
  const sw = defsMap.get('Binary Switch')!;
  const pr = defsMap.get('Binary Probe')!;
  def.pins.forEach((p, i) => {
    if (p.dir === 'in') {
      const s: PartInstance = { id: `S_${p.name}`, defId: 'Binary Switch', x: -3000, y: i * 400, rotation: 0, mirror: false, ref: 'S', props: { value: '0' } };
      sheet.parts.push(s);
      sheet.wires.push({ id: uid('w'), points: [pinWorld(s, sw.pins[0]), pinWorld(part, p)] });
    } else if (p.dir === 'out') {
      const q: PartInstance = { id: `P_${p.name}`, defId: 'Binary Probe', x: 4000, y: i * 400, rotation: 0, mirror: false, ref: 'P', props: {} };
      sheet.parts.push(q);
      sheet.wires.push({ id: uid('w'), points: [pinWorld(part, p), pinWorld(q, pr.pins[0])] });
    }
  });
  const sim = new Simulator(sheet, defsMap, {});
  sim.settle();
  return {
    set(name: string, v: number) { sim.setInput(`S_${name}`, v); sim.settle(); },
    setMany(vals: Record<string, number>) { for (const [k, v] of Object.entries(vals)) sim.setInput(`S_${k}`, v); sim.settle(); },
    get(name: string) { return sim.getPinValue(`P_${name}`, 'IN'); },
    pulse(clk: string) { this.set(clk, 1); this.set(clk, 0); },
    word(prefix: string, n: number) { let v = 0; for (let i = 0; i < n; i++) { const b = sim.getPinValue(`P_${prefix}${i}`, 'IN'); if (b !== 0 && b !== 1) return NaN; v |= b << i; } return v; },
  };
}
let tests = 0;
function expect(label: string, got: unknown, exp: unknown) {
  tests++;
  if (got !== exp && !(typeof got === 'number' && Number.isNaN(got) && Number.isNaN(exp as number))) { failed++; console.log('FAIL', label, 'expected', exp, 'got', got); }
}

{ // D flip-flop
  const r = rig('D Flip Flop');
  r.setMany({ 'S/': 1, 'R/': 1, D: 1 });
  expect('dff unknown before first clock', r.get('Q'), 2);
  r.pulse('CLK');
  expect('dff load 1', r.get('Q'), 1); expect('dff Q/ inverted', r.get('Q/'), 0);
  r.set('D', 0); expect('dff holds without clock', r.get('Q'), 1);
  r.pulse('CLK'); expect('dff load 0', r.get('Q'), 0);
  r.set('S/', 0); expect('dff async set', r.get('Q'), 1);
  r.set('S/', 1); r.set('R/', 0); expect('dff async reset', r.get('Q'), 0);
}
{ // JK
  const r = rig('JK Flip Flop');
  r.setMany({ 'S/': 1, 'R/': 1, J: 1, K: 0 }); r.pulse('CLK'); expect('jk set', r.get('Q'), 1);
  r.setMany({ J: 0, K: 1 }); r.pulse('CLK'); expect('jk reset', r.get('Q'), 0);
  r.setMany({ J: 1, K: 1 }); r.pulse('CLK'); expect('jk toggle 1', r.get('Q'), 1); r.pulse('CLK'); expect('jk toggle 0', r.get('Q'), 0);
}
{ // T
  const r = rig('T Flip Flop');
  r.set('R/', 0); r.set('R/', 1); // unknown at start, like LogicWorks: reset first
  r.set('T', 1); r.pulse('CLK'); expect('t toggle 1', r.get('Q'), 1); r.pulse('CLK'); expect('t toggle 0', r.get('Q'), 0);
  r.set('T', 0); r.pulse('CLK'); expect('t hold', r.get('Q'), 0);
}
{ // latch
  const r = rig('D Latch');
  r.setMany({ EN: 1, D: 1 }); expect('latch transparent', r.get('Q'), 1);
  r.set('EN', 0); r.set('D', 0); expect('latch holds', r.get('Q'), 1);
  r.set('EN', 1); expect('latch follows', r.get('Q'), 0);
}
{ // register
  const r = rig('Reg-4');
  r.setMany({ CLR: 1, D0: 0, D1: 1, D2: 0, D3: 1 }); r.pulse('CLK'); expect('reg load', r.word('Q', 4), 10);
  r.set('D0', 1); expect('reg holds', r.word('Q', 4), 10);
  r.set('CLR', 0); expect('reg clear', r.word('Q', 4), 0);
}
{ // counter
  const r = rig('Counter-4');
  r.set('CLR', 0); r.set('CLR', 1);
  r.setMany({ CLR: 1, EN: 1, UP: 1, 'LD/': 1, D0: 0, D1: 0, D2: 0, D3: 0 });
  for (let i = 1; i <= 5; i++) { r.pulse('CLK'); expect(`counter up ${i}`, r.word('Q', 4), i); }
  r.set('UP', 0); r.pulse('CLK'); expect('counter down', r.word('Q', 4), 4);
  r.setMany({ D0: 1, D1: 1, D2: 0, D3: 1, 'LD/': 0 }); r.pulse('CLK'); expect('counter load', r.word('Q', 4), 11);
  r.setMany({ 'LD/': 1, UP: 1 });
  for (let i = 0; i < 5; i++) r.pulse('CLK'); expect('counter wraps', r.word('Q', 4), 0);
  r.set('EN', 0); r.pulse('CLK'); expect('counter disabled', r.word('Q', 4), 0);
  r.set('EN', 1); r.pulse('CLK'); r.set('CLR', 0); expect('counter clear', r.word('Q', 4), 0);
}
{ // mux
  const r = rig('Mux-4');
  r.setMany({ D0: 0, D1: 1, D2: 1, D3: 0 });
  for (let s = 0; s < 4; s++) { r.setMany({ S0: s & 1, S1: s >> 1 }); expect(`mux-4 sel ${s}`, r.get('Y'), [0, 1, 1, 0][s]); }
}
{ // decoder (active-low outputs)
  const r = rig('Decoder-4');
  for (let s = 0; s < 4; s++) { r.setMany({ S0: s & 1, S1: s >> 1 }); for (let q = 0; q < 4; q++) expect(`decoder sel ${s} out ${q}`, r.get(`Q${q}`), q === s ? 0 : 1); }
}
{ // adder
  const r = rig('Adder-4');
  const cases: [number, number, number][] = [[3, 4, 0], [9, 8, 0], [15, 1, 1], [7, 7, 1], [0, 0, 0]];
  for (const [a, b, ci] of cases) {
    r.setMany({ A0: a & 1, A1: (a >> 1) & 1, A2: (a >> 2) & 1, A3: (a >> 3) & 1, B0: b & 1, B1: (b >> 1) & 1, B2: (b >> 2) & 1, B3: (b >> 3) & 1, CI: ci });
    const sum = a + b + ci;
    expect(`adder ${a}+${b}+${ci}`, r.word('S', 4) + 16 * (r.get('CO') as number), sum);
  }
}
{ // comparator
  const r = rig('Comparator-4');
  for (const [a, b] of [[3, 3], [5, 2], [1, 9]] as const) {
    r.setMany({ A0: a & 1, A1: (a >> 1) & 1, A2: (a >> 2) & 1, A3: (a >> 3) & 1, B0: b & 1, B1: (b >> 1) & 1, B2: (b >> 2) & 1, B3: (b >> 3) & 1 });
    expect(`cmp ${a},${b} EQ`, r.get('EQ'), a === b ? 1 : 0); expect(`cmp ${a},${b} GT`, r.get('GT'), a > b ? 1 : 0); expect(`cmp ${a},${b} LT`, r.get('LT'), a < b ? 1 : 0);
  }
}
{ // tri-state
  const r = rig('Buffer-1 T.S.');
  r.setMany({ D: 1, 'EN/': 0 }); expect('tristate enabled', r.get('Q'), 1);
  r.set('EN/', 1); expect('tristate Z', r.get('Q'), 3);
}
console.log(`sequential/combinational checks: ${tests} run, ${failed} failures total`);

// ---- 74xx ICs ----
function quad(id: string, groups: [string[], string][], fn: (b: number[]) => number) {
  const r = rig(id);
  for (const [ins, out] of groups) {
    for (let m = 0; m < 1 << ins.length; m++) {
      const bits = ins.map((_, i) => (m >> i) & 1);
      const vals: Record<string, number> = {};
      ins.forEach((n, i) => (vals[n] = bits[i]));
      r.setMany(vals);
      expect(`${id} ${out} inputs ${bits.join('')}`, r.get(out), fn(bits));
    }
  }
}
const q4 = (a: string, b: string, x: string): [string[], string][] => [1, 2, 3, 4].map((i) => [[`${a}${i}`, `${b}${i}`], `${x}${i}`]);
quad('74_00', q4('A', 'B', 'X'), (b) => 1 - (b[0] & b[1]));
quad('74_02', q4('A', 'B', 'X'), (b) => 1 - (b[0] | b[1]));
quad('74_08', q4('A', 'B', 'X'), (b) => b[0] & b[1]);
quad('74_32', q4('A', 'B', 'X'), (b) => b[0] | b[1]);
quad('74_86', q4('A', 'B', 'X'), (b) => b[0] ^ b[1]);
quad('74_04', [1, 2, 3, 4, 5, 6].map((i) => [[`A${i}`], `X${i}`] as [string[], string]), (b) => 1 - b[0]);
quad('74_10', [1, 2, 3].map((i) => [[`A${i}`, `B${i}`, `C${i}`], `X${i}`] as [string[], string]), (b) => 1 - (b[0] & b[1] & b[2]));
quad('74_20', [1, 2].map((i) => [[`A${i}`, `B${i}`, `C${i}`, `D${i}`], `X${i}`] as [string[], string]), (b) => 1 - (b[0] & b[1] & b[2] & b[3]));
quad('74_30', [[['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], 'Y']], (b) => 1 - b.reduce((a, c) => a & c, 1));
{ // 74_74 (active-low PRE / CLR)
  const r = rig('74_74');
  r.setMany({ CLR1: 1, PRE1: 1, D1: 1 }); r.pulse('CK1'); expect('74_74 load 1', r.get('Q1'), 1); expect('74_74 Q/', r.get('Q1/'), 0);
  r.set('CLR1', 0); expect('74_74 async clear (active low)', r.get('Q1'), 0);
  r.set('CLR1', 1); r.set('PRE1', 0); expect('74_74 async preset (active low)', r.get('Q1'), 1);
}
{ // 74_138 decoder
  const r = rig('74_138');
  r.setMany({ G1: 1, 'G2A/': 0, 'G2B/': 0 });
  for (let s = 0; s < 8; s++) { r.setMany({ A: s & 1, B: (s >> 1) & 1, C: (s >> 2) & 1 }); for (let q = 0; q < 8; q++) expect(`74_138 sel ${s} Y${q}`, r.get(`Y${q}/`), q === s ? 0 : 1); }
  r.set('G1', 0); expect('74_138 disabled', r.get('Y0/'), 1);
}
{ // 74_151 mux
  const r = rig('74_151');
  const data = [1, 0, 0, 1, 1, 0, 1, 0];
  r.setMany({ 'E/': 0, ...Object.fromEntries(data.map((v, i) => [`D${i}`, v])) });
  for (let s = 0; s < 8; s++) { r.setMany({ S0: s & 1, S1: (s >> 1) & 1, S2: (s >> 2) & 1 }); expect(`74_151 sel ${s}`, r.get('Y'), data[s]); expect(`74_151 Y/ ${s}`, r.get('Y/'), 1 - data[s]); }
}
{ // 74_161 sync counter
  const r = rig('74_161');
  r.setMany({ 'CLR/': 1, 'LD/': 1, ENP: 1, ENT: 1, A: 0, B: 0, C: 0, D: 0 });
  const w = () => (r.get('QA') as number) | ((r.get('QB') as number) << 1) | ((r.get('QC') as number) << 2) | ((r.get('QD') as number) << 3);
  for (let i = 1; i <= 17; i++) { r.pulse('CLK'); expect(`74_161 count ${i}`, w(), i & 15); }
  r.setMany({ A: 1, B: 0, C: 1, D: 0, 'LD/': 0 }); r.pulse('CLK'); expect('74_161 load 5', w(), 5);
  r.setMany({ 'LD/': 1, 'CLR/': 0 }); r.pulse('CLK'); expect('74_161 clear', w(), 0);
}
{ // 74_283 adder
  const r = rig('74_283');
  for (const [a, b, ci] of [[3, 4, 0], [15, 15, 1], [8, 8, 0], [0, 0, 1]] as const) {
    r.setMany({ A0: a & 1, A1: (a >> 1) & 1, A2: (a >> 2) & 1, A3: (a >> 3) & 1, B0: b & 1, B1: (b >> 1) & 1, B2: (b >> 2) & 1, B3: (b >> 3) & 1, CI: ci });
    expect(`74_283 ${a}+${b}+${ci}`, r.word('S', 4) + 16 * (r.get('CO') as number), a + b + ci);
  }
}
{ // shift register
  const r = rig('Shift Reg-4');
  r.set('CLR', 0); r.set('CLR', 1);
  r.setMany({ CLR: 1, 'SH/LD': 1, SI: 1 });
  r.pulse('CLK'); expect('shift 1', r.word('Q', 4), 1);
  r.set('SI', 0); r.pulse('CLK'); expect('shift 2', r.word('Q', 4), 2);
  r.pulse('CLK'); expect('shift 3', r.word('Q', 4), 4);
}
{ // size/colour: scaled parts keep their wires, export drops appearance and restores default pin positions
  const sheet = createEmptyProject('x').sheets[0];
  const notDef = defsMap.get('NOT')!;
  const part: PartInstance = { id: 'N', defId: 'NOT', x: 500, y: 300, rotation: 0, mirror: false, ref: 'NOT1', props: {} };
  sheet.parts.push(part);
  const pa = pinWorld(part, notDef.pins[0]);
  sheet.wires.push({ id: 'w1', points: [{ x: pa.x - 300, y: pa.y }, pa] });
  patchPart(sheet, defsMap, 'N', { props: { scale: '2', fill: '#ff0000' } });
  const scaledPin = pinWorld(sheet.parts[0], notDef.pins[0]);
  const w = sheet.wires[0].points;
  expect('scaled wire end follows pin', Math.abs(w[w.length - 1].x - scaledPin.x) + Math.abs(w[w.length - 1].y - scaledPin.y), 0);
  const norm = normalizeForExport(sheet, defsMap);
  const plainPin = pinWorld({ ...part, props: {} }, notDef.pins[0]);
  const e = norm.wires[0].points;
  expect('export wire ends on default pin', Math.abs(e[e.length - 1].x - plainPin.x) + Math.abs(e[e.length - 1].y - plainPin.y), 0);
  expect('export drops appearance props', Object.keys(norm.parts[0].props).length, 0);
}
{ // a wire that ends on a junction stops there instead of running along the existing wire
  const other = { id: 'o', points: [{ x: 100, y: 0 }, { x: 100, y: 300 }] };
  const r = trimOverlap([{ x: 300, y: 60 }, { x: 100, y: 60 }, { x: 100, y: 165 }], [other], []);
  expect('overlap trimmed', JSON.stringify(r), JSON.stringify([{ x: 300, y: 60 }, { x: 100, y: 60 }]));
  const keepPin = trimOverlap([{ x: 300, y: 60 }, { x: 100, y: 60 }, { x: 100, y: 165 }], [other], [{ x: 100, y: 165 }]);
  expect('pin end kept', keepPin.length, 3);
  const free = trimOverlap([{ x: 300, y: 60 }, { x: 100, y: 60 }], [other], []);
  expect('plain junction untouched', free.length, 2);
}
{ // imported inverter symbols are wider than their pin span: the triangle must sit between the pins
  const pins = [{ name: 'IN', x: 0, y: 140, dir: 'in' as const }, { name: 'OUT', x: 240, y: 140, dir: 'out' as const }];
  const g = gateBounds({ kind: 'gate', shape: 'not', width: 560, height: 280 }, pins);
  expect('inverter between pins', g.left > 0 && g.right < 240 ? 1 : 0, 1);
  expect('inverter equilateral', Math.round((g.bottom - g.top) * 0.866 - (g.right - g.left)), 0);
}
{ // demo circuits (README / examples): full adder for all inputs, counter really counts
  const sim = new Simulator(buildAdder().sheets[0], defsMap, {});
  for (let v = 0; v < 8; v++) {
    const a = v & 1, b = (v >> 1) & 1, c = (v >> 2) & 1;
    sim.setInput('swA', a); sim.setInput('swB', b); sim.setInput('swC', c); sim.settle();
    expect(`adder ${a}+${b}+${c} sum`, sim.getPinValue('pSum', 'IN'), (a + b + c) & 1);
    expect(`adder ${a}+${b}+${c} carry`, sim.getPinValue('pCout', 'IN'), (a + b + c) >> 1);
  }
  const cp = buildCounter('100');
  const cs = new Simulator(cp.sheets[0], defsMap, {});
  cs.settle();
  cs.runFor(400e6); // 0.4 s at 100 Hz = 40 clock periods
  const q = [0, 1, 2, 3].map((i) => cs.getPinValue('cnt', `Q${i}`) ?? 0);
  expect('counter counts 40 clock edges (40 mod 16 = 8)', q[0]! + 2 * q[1]! + 4 * q[2]! + 8 * q[3]!, 8);
}
{ // 24-D.cct from LogicWorks: instance names are imported, "n.i." flip-flops have active-HIGH set/reset
  const r = importCct(new Uint8Array(readFileSync('tools/fixtures/24-D.cct')), '24-D.cct');
  const d24 = new Map([...BUILTIN_DEFS, ...r.project.customDefs].map((d) => [d.id, d]));
  const sh = r.project.sheets[0];
  const refs = sh.parts.map((p) => p.ref);
  expect('names imported (S, CLK, R)', ['S', 'CLK', 'R'].every((n) => refs.includes(n)) ? 1 : 0, 1);
  const sim = new Simulator(sh, d24, {});
  const find = (ref: string, kind?: string) => sh.parts.find((p) => p.ref === ref && (!kind || d24.get(p.defId)!.behavior.kind === kind))!.id;
  const probes = ['Q3', 'Q2', 'Q1', 'Q0'].map((n) => find(n, 'probe'));
  const word = () => probes.reduce((acc, p, i) => acc + (sim.getPinValue(p, 'IN') === 1 ? 8 >> i : 0), 0);
  const kb = find('SW1');
  sim.settle();
  sim.setInput(find('R'), 1); sim.settle(); sim.setInput(find('R'), 0); sim.settle();
  expect('reset gives 0000', word(), 0);
  for (const k of [5, 6, 9]) {
    sim.setInput(kb, 0); sim.settle(); // Set and Reset together would be undefined (the symbol's own test vectors say so)
    sim.setInput(find('R'), 1); sim.settle(); sim.setInput(find('R'), 0); sim.settle();
    sim.setInput(kb, k); sim.settle();
    expect(`keyboard ${k} sets Q3..Q0 to ${k}`, word(), k);
  }
  // export to .cct and back: instance names survive
  const db = JSON.parse(readFileSync('public/lwsymbols.json', 'utf8')) as LwSymbolDb;
  const out = exportCct(r.project, sh, db);
  const back = importCct(out.bytes, 'rt.cct').project.sheets[0].parts.map((p) => p.ref).sort().join(',');
  expect('instance names survive export/import', back, refs.slice().sort().join(','));
}
{ // user-made parts: XOR from NANDs -> half adder -> full adder, nested; the simulator expands them
  const proj = buildNestedAdderCircuit();
  const dm = new Map([...BUILTIN_DEFS, ...proj.customDefs].map((d) => [d.id, d]));
  const flat = flattenSheet(proj.sheets[0], dm);
  expect('nested parts expanded without warnings', flat.warnings.length, 0);
  expect('expanded circuit has more parts than the drawing', flat.sheet.parts.length > proj.sheets[0].parts.length ? 1 : 0, 1);
  const sim = new Simulator(flat.sheet, flat.defs, {});
  for (let v = 0; v < 8; v++) {
    const a = v & 1, b = (v >> 1) & 1, c = (v >> 2) & 1;
    sim.setInput('swA', a); sim.setInput('swB', b); sim.setInput('swC', c); sim.settle();
    expect(`nested adder ${a}+${b}+${c} sum`, sim.getPinValue('pSum', 'IN'), (a + b + c) & 1);
    expect(`nested adder ${a}+${b}+${c} carry`, sim.getPinValue('pCout', 'IN'), (a + b + c) >> 1);
  }
  // outer nets keep their ids after expanding (the canvas colours wires by these ids)
  const outer = buildNetlist(proj.sheets[0], dm);
  const inner = buildNetlist(flat.sheet, flat.defs);
  const same = outer.nets.every((n, i) => inner.nets[i] && inner.nets[i].name === n.name);
  expect('net ids of the drawn circuit are preserved', same ? 1 : 0, 1);
}
{ // .lclib: dependencies travel with the file, identical libraries are not imported twice
  const xor = buildXorPart();
  const libA = newLibrary('Basic');
  libA.parts.push({ ...xor, libId: libA.id });
  const ha = buildHalfAdderPart({ ...xor, libId: libA.id });
  const libB = newLibrary('Arithmetic');
  libB.parts.push({ ...ha, libId: libB.id });
  const registry = [libA, libB];
  const text = serializeLib(libB, registry);
  const file = parseLibFile(text);
  expect('exported library carries its dependency', (file.deps ?? []).map((d) => d.name).join(','), 'Basic');
  // a friend already has Basic with the same content: only Arithmetic is added
  const r1 = importLibFile(file, [libA]);
  expect('same dependency is not imported again', r1.report.skipped.join(',') + '|' + r1.report.added.join(','), 'Basic|Arithmetic');
  // a friend has an edited Basic: it is added as a separate version, nothing is overwritten
  const edited = { ...libA, parts: libA.parts.map((p) => ({ ...p, description: 'changed' })) };
  const r2 = importLibFile(file, [edited]);
  expect('different dependency becomes a separate version', r2.report.versioned.join(','), 'Basic');
  expect('nothing is overwritten', r2.registry.find((l) => l.id === libA.id)!.parts[0].description, 'changed');
  // empty registry: both arrive
  const r3 = importLibFile(file, []);
  expect('fresh registry gets both libraries', r3.registry.length, 2);
  expect('hash ignores the name', contentHash({ parts: libA.parts }) === contentHash({ parts: JSON.parse(JSON.stringify(libA.parts)) }) ? 1 : 0, 1);
}
{ // Expand: the part is replaced by the circuit inside it and the circuit still adds correctly
  const proj = buildNestedAdderCircuit();
  const dm = new Map([...BUILTIN_DEFS, ...proj.customDefs].map((d) => [d.id, d]));
  const sh = proj.sheets[0];
  const faId = sh.parts.find((p) => p.id === 'fa1')!.id;
  const res = expandPart(proj, sh, dm, faId);
  expect('expand returns the new items', Array.isArray(res) && res.length > 5 ? 1 : 0, 1);
  expect('the part is gone', sh.parts.some((p) => p.id === 'fa1') ? 1 : 0, 0);
  expect('no ports are left on the sheet', sh.parts.some((p) => p.defId.startsWith('Port')) ? 1 : 0, 0);
  const dm2 = new Map([...BUILTIN_DEFS, ...proj.customDefs].map((d) => [d.id, d]));
  const flat = flattenSheet(sh, dm2);
  const sim = new Simulator(flat.sheet, flat.defs, {});
  for (let v = 0; v < 8; v++) {
    const a = v & 1, b = (v >> 1) & 1, c = (v >> 2) & 1;
    sim.setInput('swA', a); sim.setInput('swB', b); sim.setInput('swC', c); sim.settle();
    expect(`expanded adder ${a}+${b}+${c} sum`, sim.getPinValue('pSum', 'IN'), (a + b + c) & 1);
    expect(`expanded adder ${a}+${b}+${c} carry`, sim.getPinValue('pCout', 'IN'), (a + b + c) >> 1);
  }
  // updating a definition keeps its symbol when the ports are unchanged
  const faDef = buildNestedAdderCircuit().customDefs[0];
  const dmap = new Map([...BUILTIN_DEFS, ...faDef.inner!.defs, faDef].map((d) => [d.id, d]));
  const upd = updateSubcircuitDef(faDef, faDef.inner!.sheet, dmap);
  expect('unchanged ports keep the symbol', typeof upd === 'string' ? 'err' : JSON.stringify((upd as typeof faDef).pins), JSON.stringify(faDef.pins));
}
{ // saving without embedded libraries: small file with references, circuits come back from the library
  const proj = buildNestedAdderCircuit();
  const lib = newLibrary('Arith');
  const fa = { ...proj.customDefs[0], libId: lib.id };
  lib.parts.push(fa);
  proj.customDefs = [fa];
  const full = serializeProject(proj, [lib]);
  proj.settings.embedLibs = false;
  const small = serializeProject(proj, [lib]);
  expect('file without libraries is smaller', small.length < full.length / 3 ? 1 : 0, 1);
  const back = parseProject(small);
  expect('stub has no circuit', back.customDefs[0].stub && !back.customDefs[0].inner ? 1 : 0, 1);
  const ok = resolveLibRefs(back, [lib]);
  expect('library installed: circuit restored', ok.missing.length === 0 && !!ok.project.customDefs[0].inner ? 1 : 0, 1);
  const miss = resolveLibRefs(back, []);
  expect('library missing is reported by name', miss.missing.map((m) => m.name).join(','), 'Arith');
  expect('embedded file opens anywhere', parseProject(full).customDefs[0].inner ? 1 : 0, 1);
}
{ // .cct export writes user-made parts as the circuits inside them
  const proj = buildNestedAdderCircuit();
  const work = JSON.parse(JSON.stringify(proj)) as typeof proj;
  const sh = work.sheets[0];
  const w = expandAll(work, sh);
  expect('expandAll finished without warnings', w.length, 0);
  {
    const dmx = new Map([...BUILTIN_DEFS, ...work.customDefs].map((d) => [d.id, d]));
    const simx = new Simulator(sh, dmx, {});
    let bad = 0;
    for (let v = 0; v < 8; v++) {
      const a = v & 1, b = (v >> 1) & 1, c = (v >> 2) & 1;
      simx.setInput('swA', a); simx.setInput('swB', b); simx.setInput('swC', c); simx.settle();
      if (simx.getPinValue('pSum', 'IN') !== ((a + b + c) & 1) || simx.getPinValue('pCout', 'IN') !== ((a + b + c) >> 1)) bad++;
    }
    expect('fully expanded adder still adds correctly', bad, 0);
  }
  expect('only primitives are left', sh.parts.some((p) => work.customDefs.some((d) => d.id === p.defId && d.inner)) ? 1 : 0, 0);
  const db = JSON.parse(readFileSync('public/lwsymbols.json', 'utf8')) as LwSymbolDb;
  const out = exportCct(work, sh, db);
  expect('nothing skipped on export', out.stats.skippedParts, 0);
  const back = importCct(out.bytes, 'n.cct');
  expect('exported circuit re-imports with the same number of parts', back.stats.parts, sh.parts.length - sh.parts.filter((p) => p.defId === 'Port In').length);
}
{ // a circuit drawn with switches and probes becomes a part without drawing ports by hand
  const proj = buildAdder(1, 0, 1);
  const dm = new Map([...BUILTIN_DEFS, ...proj.customDefs].map((d) => [d.id, d]));
  const sh = proj.sheets[0];
  const n = convertIOToPorts(sh, dm);
  expect('3 switches + 2 probes became ports', n, 5);
  const made = makeSubcircuitDef(sh, dm, { name: 'FA' });
  expect('part can be made from the converted circuit', typeof made === 'string' ? made : 'ok', 'ok');
  if (typeof made !== 'string') {
    expect('pins are named after the wires', made.pins.map((p) => p.name).sort().join(','), 'A,B,Cin,Cout,Sum');
    // use it: switches and probes around the new part
    const d = new Builder('t');
    d.project.customDefs.push(made);
    const sw = ['A', 'B', 'Cin'].map((nm, i) => d.part('Binary Switch', -1400, i * 300, nm, { value: '0' }, `s${nm}`));
    const u = d.part(made.id, 0, 0, 'U', {}, 'u');
    const ps = d.part('Binary Probe', 1200, 0, 'S', {}, 'pS');
    const pc = d.part('Binary Probe', 1200, 300, 'C', {}, 'pC');
    sw.forEach((s2, i) => d.wire([d.pin(s2, 'OUT'), P2(-600 + i * 60, d.pin(s2, 'OUT').y), P2(-600 + i * 60, d.pin(u, ['A', 'B', 'Cin'][i]).y), d.pin(u, ['A', 'B', 'Cin'][i])]));
    d.wire([d.pin(u, 'Sum'), d.pin(ps, 'IN')]);
    d.wire([d.pin(u, 'Cout'), d.pin(pc, 'IN')]);
    const dm2 = new Map([...BUILTIN_DEFS, ...d.project.customDefs].map((x) => [x.id, x]));
    const flat = flattenSheet(d.project.sheets[0], dm2);
    const sim = new Simulator(flat.sheet, flat.defs, {});
    let bad = 0;
    for (let v = 0; v < 8; v++) {
      const a = v & 1, b = (v >> 1) & 1, c = (v >> 2) & 1;
      sim.setInput('sA', a); sim.setInput('sB', b); sim.setInput('sCin', c); sim.settle();
      if (sim.getPinValue('pS', 'IN') !== ((a + b + c) & 1) || sim.getPinValue('pC', 'IN') !== ((a + b + c) >> 1)) bad++;
    }
    expect('part made from switches/probes adds correctly', bad, 0);
  }
  expect('LED colour from the library name', colorFromName('LED - Green'), '#22c55e');
  expect('7-seg colour from the library name', colorFromName('7-Seg Disp Inv - Red'), '#ef4444');
}
{ // a part placed next to others is wired to their free pins
  const d = new Builder('ac');
  const sw = d.part('Binary Switch', 0, 0, 'S', { value: '1' }, 'sw');
  const g = d.part('NOT', 350, 100, 'N', {}, 'not'); // its input is a little to the right of / below the switch output
  const dm = new Map(BUILTIN_DEFS.map((x) => [x.id, x]));
  const sh = d.project.sheets[0];
  const n1 = autoConnectPart(sh, dm, 'not');
  const pr = d.part('Binary Probe', 1100, 100, 'P', {}, 'pr');
  expect('NOT is wired to the switch', n1, 1);
  const n2 = autoConnectPart(sh, dm, 'pr');
  expect('probe is wired to the NOT output', n2, 1);
  const sim = new Simulator(sh, dm, {});
  sim.settle();
  expect('signal passes through the auto-wires (NOT of 1 = 0)', sim.getPinValue('pr', 'IN'), 0);
  sim.setInput('sw', 0); sim.settle();
  expect('and follows the switch', sim.getPinValue('pr', 'IN'), 1);
  const far = d.part('Binary Probe', 9000, 9000, 'F', {}, 'far');
  expect('a part far away is not wired', autoConnectPart(sh, dm, 'far'), 0);
  void sw; void g; void pr; void far;
}
{ // ---- symbol editor (stage 3): geometry, conversion, pins, persistence ----
  const se = await import('../src/core/parts/symbolEdit');
  const { remapSymbolPins } = await import('../src/core/edit');
  const near = (a: number, b: number, e = 0.5) => Math.abs(a - b) <= e;
  // arcs: the large-arc flag follows the real angle
  expect('arc of 90° is the short way', /A 50 50 0 0 1/.test(se.arcPath({ t: 'arc', cx: 0, cy: 0, r: 50, a1: 0, a2: 90 })), true);
  expect('arc of 270° is the long way', /A 50 50 0 1 1/.test(se.arcPath({ t: 'arc', cx: 0, cy: 0, r: 50, a1: 0, a2: 270 })), true);
  expect('arc through 0° (300→60) is 120°, short', /0 0 1/.test(se.arcPath({ t: 'arc', cx: 0, cy: 0, r: 50, a1: 300, a2: 60 })), true);
  expect('full circle arc does not collapse', se.arcPath({ t: 'arc', cx: 0, cy: 0, r: 50, a1: 0, a2: 360 }).includes('A 50 50 0 1 1'), true);
  // boxes, moving
  const rect: import('../src/core/model').DrawPrim = { t: 'rect', x: 10, y: 20, w: 100, h: 40 };
  const b = se.primBox(rect);
  expect('rect box', `${b.x1},${b.y1},${b.x2},${b.y2}`, '10,20,110,60');
  const moved = se.movePrim({ t: 'poly', pts: [[0, 0], [10, 0], [10, 10]], close: true }, 5, 7);
  expect('poly moves', JSON.stringify((moved as { pts: unknown }).pts), '[[5,7],[15,7],[15,17]]');
  expect('ellipse box', se.primBox({ t: 'ellipse', cx: 0, cy: 0, rx: 30, ry: 10 }).x2, 30);
  expect('text box grows with the text', se.primBox({ t: 'text', x: 0, y: 0, text: 'abcd', size: 10 }).x2, 24);
  expect('snap to the grid', se.snap(14) + se.snap(16) + se.snap(-4), 10 + 20 + 0);
  // picking
  const prims: import('../src/core/model').DrawPrim[] = [
    { t: 'rect', x: 0, y: 0, w: 100, h: 100, fill: '#fff' },
    { t: 'line', x1: 0, y1: 50, x2: 100, y2: 50 },
    { t: 'circle', cx: 200, cy: 50, r: 30, fill: 'none' },
    { t: 'arc', cx: 300, cy: 50, r: 30, a1: -90, a2: 90 },
  ];
  expect('click on the line picks the line (on top)', se.pickPrim(prims, 50, 52), 1);
  expect('click inside a filled rect picks it', se.pickPrim(prims, 20, 20), 0);
  expect('click inside an unfilled circle misses', se.pickPrim(prims, 200, 50), -1);
  expect('click on the circle outline picks it', se.pickPrim(prims, 230, 50), 2);
  expect('arc is picked on its drawn half', se.pickPrim(prims, 330, 50), 3);
  expect('arc is not picked on the missing half', se.pickPrim(prims, 270, 50), -1);
  expect('a long flat ellipse is not picked far beyond its tip', se.pickPrim([{ t: 'ellipse', cx: 0, cy: 0, rx: 100, ry: 10, fill: 'none' }], 150, 0), -1);
  expect('and is picked on its outline', se.pickPrim([{ t: 'ellipse', cx: 0, cy: 0, rx: 100, ry: 10, fill: 'none' }], 100, 0), 0);
  expect('a shape without fill is filled like it is drawn', se.pickPrim([{ t: 'rect', x: 0, y: 0, w: 100, h: 100 }], 50, 50), 0);
  expect('empty space picks nothing', se.pickPrim(prims, 500, 500), -1);
  // gate path flattening gives a real outline
  const andDef = defsMap.get(findDefByName(project, 'AND-2')!.id)!;
  const flat = se.flattenPath('M 0 0 L 10 0 Q 20 0 20 10 C 20 20 10 30 0 30 Z');
  expect('flattened path has line + curve points', flat.length >= 2 + 6 + 6, true);
  // conversion keeps pins and behaviour
  const shaped = se.toShapeDef(andDef);
  expect('converted body is a shape', shaped.body.kind, 'shape');
  expect('pins are kept', shaped.pins.map((p) => p.name).join(), andDef.pins.map((p) => p.name).join());
  expect('behaviour is kept', JSON.stringify(shaped.behavior), JSON.stringify(andDef.behavior));
  const outline = shaped.body.kind === 'shape' ? (shaped.body.prims.find((q) => q.t === 'poly') as { pts: [number, number][] } | undefined) : undefined;
  expect('AND outline keeps its rounded nose (many points)', (outline?.pts.length ?? 0) >= 12, true);
  const orShape = se.toShapeDef(defsMap.get(findDefByName(project, 'OR-2')!.id)!);
  expect('OR outline is curved too', ((orShape.body.kind === 'shape' && (orShape.body.prims[0] as { pts: unknown[] }).pts.length) || 0) >= 15, true);
  const ap = se.arcPoints(0, 0, 0, 100, 50, 50, false, true);
  expect('half circle arc ends at the end point', `${ap[ap.length - 1]}`, '0,100');
  expect('half circle bulges to the right', Math.max(...ap.map((q) => q[0])) > 49, true);
  expect('gate outline became a polygon', shaped.body.kind === 'shape' && shaped.body.prims.some((q) => q.t === 'poly'), true);
  expect('original definition is not touched', andDef.body.kind, 'gate');
  const nandShape = se.toShapeDef(defsMap.get(findDefByName(project, 'D Flip Flop')!.id)!);
  expect('rect part: box + label', nandShape.body.kind === 'shape' && nandShape.body.prims.some((q) => q.t === 'text') && nandShape.body.prims.some((q) => q.t === 'rect'), true);
  // a converted AND still works in the simulator
  {
    const d = new Builder('se');
    d.project.customDefs.push({ ...shaped, id: 'part:se-and', source: 'subcircuit' });
    const sa = d.part('Binary Switch', 0, 0, 'A', { value: '1' }, 'sa');
    const sb = d.part('Binary Switch', 0, 200, 'B', { value: '1' }, 'sb');
    const g = d.part('part:se-and', 400, 0, 'G', {}, 'g');
    const pr = d.part('Binary Probe', 900, 0, 'P', {}, 'pr');
    const sw = defsMap.get('Binary Switch') ?? findDefByName(project, 'Binary Switch')!;
    const swOut = sw.pins[0].name;
    const prIn = (findDefByName(project, 'Binary Probe')!).pins[0].name;
    const gIn = shaped.pins.filter((p) => p.dir === 'in').map((p) => p.name);
    const gOut = shaped.pins.find((p) => p.dir === 'out')!.name;
    const link = (a: { x: number; y: number }, b: { x: number; y: number }) => d.wire([a, { x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }, b]);
    link(d.pin(sa, swOut), d.pin(g, gIn[0]));
    link(d.pin(sb, swOut), d.pin(g, gIn[1]));
    link(d.pin(g, gOut), d.pin(pr, prIn));
    const dm = new Map([...BUILTIN_DEFS, ...d.project.customDefs].map((x) => [x.id, x]));
    const sim = new Simulator(d.project.sheets[0], dm, {});
    sim.settle();
    expect('shape AND 1·1', sim.getPinValue('pr', prIn), 1);
    sim.setInput('sb', 0); sim.settle();
    expect('shape AND 1·0', sim.getPinValue('pr', prIn), 0);
  }
  // pins
  expect('free pin name', se.uniquePinName([{ name: 'P', x: 0, y: 0, dir: 'in' }, { name: 'P2', x: 0, y: 0, dir: 'in' }]), 'P3');
  expect('first pin name', se.uniquePinName([]), 'P');
  expect('duplicate pin names are refused', se.validatePins([{ name: 'A', x: 0, y: 0, dir: 'in' }, { name: 'A', x: 0, y: 0, dir: 'out' }]) !== null, true);
  expect('empty pin name is refused', se.validatePins([{ name: ' ', x: 0, y: 0, dir: 'in' }]) !== null, true);
  expect('good pins pass', se.validatePins([{ name: 'A', x: 0, y: 0, dir: 'in' }]), null);
  const dff = defsMap.get(findDefByName(project, 'D Flip Flop')!.id)!;
  const renamed = se.renamePin(dff, 'CLK', 'CK');
  expect('rename changes the pin', renamed.pins.some((p) => p.name === 'CK') && !renamed.pins.some((p) => p.name === 'CLK'), true);
  expect('rename follows the clock reference', (renamed.behavior as { clockPin?: string }).clockPin, 'CK');
  expect('rename does not change the original', dff.pins.some((p) => p.name === 'CLK'), true);
  // auto symbol: inputs left, outputs right
  const auto = se.autoSymbol({ ...dff, body: shaped.body });
  expect('auto symbol is a box', auto.body.kind, 'rect');
  expect('auto symbol inputs on the left, outputs on the right', auto.pins.every((p) => (p.dir === 'in' ? p.x < 0 : p.x > 0)), true);
  const norm = se.normalizeShapeDef({ ...shaped, pins: [...shaped.pins, { name: 'FAR', x: 900, y: 700, dir: 'out' }] });
  expect('size grows to cover far pins', norm.body.kind === 'shape' && norm.body.width >= 900 && norm.body.height >= 700, true);
  // wires follow the pins that were moved by an edit
  {
    const d = new Builder('se2');
    const q = { ...shaped, id: 'part:se2' };
    d.project.customDefs.push(q);
    const g = d.part('part:se2', 100, 100, 'G', {}, 'g');
    const outName = q.pins.find((p) => p.dir === 'out')!.name;
    const at = d.pin(g, outName);
    d.wire([at, { x: at.x + 200, y: at.y }]);
    const moved2 = { ...q, pins: q.pins.map((p) => (p.name === outName ? { ...p, y: p.y + 40 } : p)) };
    remapSymbolPins(d.project.sheets[0], new Set(['g']), q, moved2);
    const w = d.project.sheets[0].wires[0];
    expect('wire end follows the moved pin', near(w.points[0].y, at.y + 40), true);
    expect('wire stays orthogonal', w.points.every((pt, k) => k === 0 || near(pt.x, w.points[k - 1].x) || near(pt.y, w.points[k - 1].y)), true);
  }
  // styled drawing survives a library round trip
  {
    const styled = { ...shaped, id: 'part:styled', name: 'Styled', body: { kind: 'shape' as const, width: 200, height: 120, prims: [
      { t: 'ellipse' as const, cx: 100, cy: 60, rx: 80, ry: 40, fill: '#e0f2fe', stroke: '#ef4444', sw: 4 },
      { t: 'text' as const, x: 100, y: 66, text: 'Hi', size: 24, anchor: 'middle' as const, color: '#3b82f6', font: 'Georgia, serif', bold: true, italic: true },
      { t: 'arc' as const, cx: 100, cy: 60, r: 50, a1: 200, a2: 340, stroke: '#22c55e' },
    ] } };
    const lib = newLibrary('Styled lib');
    lib.parts.push({ ...styled, libId: lib.id });
    const back = parseLibFile(serializeLib(lib, [lib]));
    const prm = (back.parts[0].body as { prims: unknown[] }).prims;
    expect('styled primitives are kept in .lclib', JSON.stringify(prm), JSON.stringify(styled.body.prims));
  }
}

console.log(`total: ${tests} checks, ${failed} failures`);
