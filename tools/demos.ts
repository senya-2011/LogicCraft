// Демонстрационные схемы для README и папки examples/: полный сумматор и счётчик с hex-индикатором.
// Они же проверяются в tools/check-parts.ts (сумматор: все 8 комбинаций входов).
import { createEmptyProject, pinWorld, type PartInstance, type Point, type Project, type Wire } from '../src/core/model';
import { BUILTIN_DEFS } from '../src/core/parts/library';
import { makeSubcircuitDef } from '../src/core/parts/subcircuit';
import type { PartDef } from '../src/core/model';
import { newLibrary, type PartLibrary } from '../src/core/libraries';

const defs = new Map(BUILTIN_DEFS.map((d) => [d.id, d]));

export class Builder {
  project: Project;
  n = 0;
  constructor(name: string) {
    this.project = createEmptyProject(name);
  }
  def(id: string) {
    return this.project.customDefs.find((d) => d.id === id) ?? defs.get(id);
  }
  part(defId: string, x: number, y: number, ref: string, props: Record<string, string> = {}, id = `p${this.n++}`): PartInstance {
    const def = this.def(defId);
    if (!def) throw new Error(`нет детали ${defId}`);
    const p: PartInstance = { id, defId, x, y, rotation: 0, mirror: false, ref, props: { ...(def.defaults ?? {}), showRef: '1', ...props } };
    this.project.sheets[0].parts.push(p);
    return p;
  }
  pin(p: PartInstance, name: string): Point {
    const pin = this.def(p.defId)!.pins.find((q) => q.name === name);
    if (!pin) throw new Error(`${p.defId}: нет вывода ${name}`);
    return pinWorld(p, pin);
  }
  wire(points: Point[], name?: string): Wire {
    const w: Wire = { id: `w${this.n++}`, points, netName: name };
    this.project.sheets[0].wires.push(w);
    return w;
  }
}
const P = (x: number, y: number): Point => ({ x, y });

/** Полный сумматор: Sum = A xor B xor Cin, Cout = A·B + (A xor B)·Cin. */
export function buildAdder(a = 1, b = 0, cin = 1): Project {
  const d = new Builder('Full adder');
  const sw = (ref: string, y: number, v: number, id: string) => d.part('Binary Switch', -1400, y, ref, { value: String(v) }, id);
  const swA = sw('A', -450, a, 'swA');
  const swB = sw('B', -190, b, 'swB');
  const swC = sw('Cin', -640, cin, 'swC');
  const xor1 = d.part('XOR-2', -600, -400, 'XOR1');
  const and1 = d.part('AND-2', -600, 800, 'AND1');
  const xor2 = d.part('XOR-2', 300, -330, 'XOR2');
  const and2 = d.part('AND-2', 300, 400, 'AND2');
  const or1 = d.part('OR-2', 1200, 600, 'OR1');
  const pSum = d.part('Binary Probe', 1100, -260, 'Sum', {}, 'pSum');
  const pCout = d.part('Binary Probe', 2000, 670, 'Cout', {}, 'pCout');

  d.wire([d.pin(swA, 'OUT'), P(-1100, -370), P(-1100, -330), d.pin(xor1, 'INA')], 'A');
  d.wire([P(-800, -330), P(-800, 870), d.pin(and1, 'INA')]);
  d.wire([d.pin(swB, 'OUT'), P(-1050, -110), P(-1050, -190), d.pin(xor1, 'INB')], 'B');
  d.wire([P(-900, -190), P(-900, 1010), d.pin(and1, 'INB')]);
  d.wire([d.pin(swC, 'OUT'), P(200, -560), P(200, -260), d.pin(xor2, 'INA')], 'Cin');
  d.wire([P(200, -260), P(200, 610), d.pin(and2, 'INB')]);
  d.wire([d.pin(xor1, 'OUT'), P(100, -260), P(100, 470), d.pin(and2, 'INA')]);
  d.wire([P(100, -120), d.pin(xor2, 'INB')]);
  d.wire([d.pin(xor2, 'OUT'), d.pin(pSum, 'IN')], 'Sum');
  d.wire([d.pin(and2, 'OUT'), P(960, 540), P(960, 670), d.pin(or1, 'INA')]);
  d.wire([d.pin(and1, 'OUT'), P(1100, 940), P(1100, 810), d.pin(or1, 'INB')]);
  d.wire([d.pin(or1, 'OUT'), d.pin(pCout, 'IN')], 'Cout');
  return d.project;
}

/** Счётчик 0..F: тактовый генератор -> Counter-4 -> Hex Display, выходы с именами для диаграммы Timing. */
export function buildCounter(freq = '4'): Project {
  const d = new Builder('Counter');
  const cnt = d.part('Counter-4', 0, 0, 'CNT', {}, 'cnt');
  const clk = d.part('Clock', -500, -120, 'CLK', { freq }, 'clk');
  const en = d.part('Binary Switch', -1100, 60, 'EN', { value: '1' }, 'swEN');
  const up = d.part('Binary Switch', -1100, 260, 'UP', { value: '1' }, 'swUP');
  const ld = d.part('Binary Switch', -1100, 460, 'LD', { value: '1' }, 'swLD');
  // CLR (как у остальных вентилей и счётчиков в модели) активен на нуле: 1 = счёт разрешён
  const clr = d.part('Binary Switch', -300, -420, 'CLR', { value: '1' }, 'swCLR');
  const hex = d.part('Hex Display', 1000, 40, 'HEX', {}, 'hex');

  d.wire([d.pin(clk, 'OUT'), P(-150, -50), P(-150, 60), d.pin(cnt, 'CLK')], 'CLK');
  d.wire([d.pin(en, 'OUT'), d.pin(cnt, 'EN')]);
  d.wire([d.pin(up, 'OUT'), P(-240, 340), P(-240, 220), d.pin(cnt, 'UP')]);
  d.wire([d.pin(ld, 'OUT'), P(-180, 540), P(-180, 300), d.pin(cnt, 'LD/')]);
  d.wire([d.pin(clr, 'OUT'), P(140, -340), d.pin(cnt, 'CLR')]);
  d.wire([d.pin(cnt, 'Q0'), P(800, 60), P(800, 90), d.pin(hex, 'D0')], 'Q0');
  d.wire([d.pin(cnt, 'Q1'), d.pin(hex, 'D1')], 'Q1');
  d.wire([d.pin(cnt, 'Q2'), P(800, 200), P(800, 170), d.pin(hex, 'D2')], 'Q2');
  d.wire([d.pin(cnt, 'Q3'), P(850, 270), P(850, 210), d.pin(hex, 'D3')], 'Q3');
  return d.project;
}

/** helper: a circuit with ports -> user-made part */
function partFrom(b: Builder, name: string, extra: PartDef[] = [], id?: string): PartDef {
  const defsMap = new Map([...BUILTIN_DEFS, ...extra].map((d) => [d.id, d]));
  const r = makeSubcircuitDef(b.project.sheets[0], defsMap, { name });
  if (typeof r === 'string') throw new Error(r);
  return id ? { ...r, id } : r;
}

/** XOR drawn from four NAND gates (a classic): A, B -> S */
export function buildXorPart(): PartDef {
  const d = new Builder('XOR4');
  const a = d.part('Port In', 0, 0, 'A', { name: 'A' }, 'pa');
  const bb = d.part('Port In', 0, 600, 'B', { name: 'B' }, 'pb');
  const n1 = d.part('NAND-2', 600, 100, 'N1', {}, 'n1');
  const n2 = d.part('NAND-2', 1400, -150, 'N2', {}, 'n2');
  const n3 = d.part('NAND-2', 1400, 450, 'N3', {}, 'n3');
  const n4 = d.part('NAND-2', 2200, 150, 'N4', {}, 'n4');
  const s = d.part('Port Out', 3000, 200, 'S', { name: 'S' }, 'ps');
  d.wire([d.pin(a, 'P'), P(300, 50), P(300, 170), d.pin(n1, 'INA')]);
  d.wire([P(300, 50), P(1000, 50), P(1000, -80), d.pin(n2, 'INA')]);
  d.wire([d.pin(bb, 'P'), P(400, 650), P(400, 310), d.pin(n1, 'INB')]);
  d.wire([P(400, 650), P(1000, 650), P(1000, 520), d.pin(n3, 'INB')]);
  d.wire([d.pin(n1, 'OUT'), P(1100, 240), P(1100, 60), d.pin(n2, 'INB')]);
  d.wire([P(1100, 240), P(1100, 520 - 70), P(1200, 520 - 70), P(1200, 520), d.pin(n3, 'INA')]);
  d.wire([d.pin(n2, 'OUT'), P(2000, -10), P(2000, 220), d.pin(n4, 'INA')]);
  d.wire([d.pin(n3, 'OUT'), P(2000, 590), P(2000, 360), d.pin(n4, 'INB')]);
  d.wire([d.pin(n4, 'OUT'), d.pin(s, 'P')]);
  return partFrom(d, 'XOR4', [], 'part:demo-xor4');
}

/** Half adder from the XOR part and an AND gate: A, B -> S, C */
export function buildHalfAdderPart(xor: PartDef): PartDef {
  const d = new Builder('HA');
  d.project.customDefs.push(xor);
  const a = d.part('Port In', 0, 0, 'A', { name: 'A' }, 'pa');
  const bb = d.part('Port In', 0, 500, 'B', { name: 'B' }, 'pb');
  const x = d.part(xor.id, 900, 0, 'X1', {}, 'x1');
  const g = d.part('AND-2', 900, 500, 'G1', {}, 'g1');
  const s = d.part('Port Out', 2400, 100, 'S', { name: 'S' }, 'ps');
  const c = d.part('Port Out', 2400, 600, 'C', { name: 'C' }, 'pc');
  d.wire([d.pin(a, 'P'), P(400, 50), P(400, d.pin(x, 'A').y), d.pin(x, 'A')]);
  d.wire([P(400, 50), P(600, 50), P(600, d.pin(g, 'INA').y), d.pin(g, 'INA')]);
  d.wire([d.pin(bb, 'P'), P(500, 550), P(500, d.pin(x, 'B').y), d.pin(x, 'B')]);
  d.wire([P(500, 550), P(700, 550), P(700, d.pin(g, 'INB').y), d.pin(g, 'INB')]);
  d.wire([d.pin(x, 'S'), d.pin(s, 'P')]);
  d.wire([d.pin(g, 'OUT'), d.pin(c, 'P')]);
  return partFrom(d, 'HalfAdder', [xor], 'part:demo-halfadder');
}

/** Full adder from two half adders and an OR gate, as a part */
export function buildFullAdderPart(ha: PartDef): PartDef {
  const d = new Builder('FA');
  d.project.customDefs.push(ha);
  const a = d.part('Port In', 0, 0, 'A', { name: 'A' }, 'pa');
  const bb = d.part('Port In', 0, 200, 'B', { name: 'B' }, 'pb');
  const ci = d.part('Port In', 0, 800, 'Cin', { name: 'Cin' }, 'pc');
  const h1 = d.part(ha.id, 800, 0, 'H1', {}, 'h1');
  const h2 = d.part(ha.id, 2200, 300, 'H2', {}, 'h2');
  const o = d.part('OR-2', 3600, 700, 'O1', {}, 'o1');
  const s = d.part('Port Out', 3600, 100, 'S', { name: 'S' }, 'ps');
  const co = d.part('Port Out', 4800, 760, 'Cout', { name: 'Cout' }, 'pco');
  const link = (from: Point, to: Point, bendX: number) => d.wire([from, P(bendX, from.y), P(bendX, to.y), to]);
  link(d.pin(a, 'P'), d.pin(h1, 'A'), 400);
  link(d.pin(bb, 'P'), d.pin(h1, 'B'), 500);
  link(d.pin(h1, 'S'), d.pin(h2, 'A'), 1800);
  link(d.pin(ci, 'P'), d.pin(h2, 'B'), 1900);
  d.wire([d.pin(h2, 'S'), d.pin(s, 'P')]);
  link(d.pin(h1, 'C'), d.pin(o, 'INA'), 3300);
  link(d.pin(h2, 'C'), d.pin(o, 'INB'), 3400);
  d.wire([d.pin(o, 'OUT'), d.pin(co, 'P')]);
  return partFrom(d, 'FullAdder', [ha, ...ha.inner!.defs], 'part:demo-fulladder');
}

/** An ordinary circuit that uses the nested full-adder part: switches A, B, Cin and probes Sum, Cout */
export function buildNestedAdderCircuit(): Project {
  const xor = buildXorPart();
  const ha = buildHalfAdderPart(xor);
  const fa = buildFullAdderPart(ha);
  const d = new Builder('Nested adder');
  d.project.customDefs.push(fa);
  const swA = d.part('Binary Switch', -1400, -200, 'A', { value: '0' }, 'swA');
  const swB = d.part('Binary Switch', -1400, 0, 'B', { value: '0' }, 'swB');
  const swC = d.part('Binary Switch', -1400, 200, 'Cin', { value: '0' }, 'swC');
  const u = d.part(fa.id, 0, -100, 'FA1', {}, 'fa1');
  const pS = d.part('Binary Probe', 1100, -200, 'Sum', {}, 'pSum');
  const pC = d.part('Binary Probe', 1100, 100, 'Cout', {}, 'pCout');
  d.wire([d.pin(swA, 'OUT'), d.pin(u, 'A')], 'A');
  d.wire([d.pin(swB, 'OUT'), P(-600, d.pin(swB, 'OUT').y), P(-600, d.pin(u, 'B').y), d.pin(u, 'B')], 'B');
  d.wire([d.pin(swC, 'OUT'), P(-500, d.pin(swC, 'OUT').y), P(-500, d.pin(u, 'Cin').y), d.pin(u, 'Cin')], 'Cin');
  d.wire([d.pin(u, 'S'), P(800, d.pin(u, 'S').y), P(800, d.pin(pS, 'IN').y), d.pin(pS, 'IN')], 'Sum');
  d.wire([d.pin(u, 'Cout'), P(900, d.pin(u, 'Cout').y), P(900, d.pin(pC, 'IN').y), d.pin(pC, 'IN')], 'Cout');
  return d.project;
}

/** the demo libraries: "Basic gates" (XOR from NANDs) and "Arithmetic" (half and full adder, built from it) */
export function buildDemoLibraries(): { basic: PartLibrary; arithmetic: PartLibrary } {
  const basic = newLibrary('Basic gates', 'XOR drawn from four NAND gates');
  basic.id = 'lib_demo_basic';
  basic.createdAt = basic.updatedAt = '2026-01-01T00:00:00.000Z';
  const xor = { ...buildXorPart(), libId: basic.id };
  basic.parts.push(xor);
  const arithmetic = newLibrary('Arithmetic', 'Half and full adders built from the Basic gates library');
  arithmetic.id = 'lib_demo_arithmetic';
  arithmetic.createdAt = arithmetic.updatedAt = '2026-01-01T00:00:00.000Z';
  const ha = { ...buildHalfAdderPart(xor), libId: arithmetic.id };
  const fa = { ...buildFullAdderPart(ha), libId: arithmetic.id };
  arithmetic.parts.push(ha, fa);
  return { basic, arithmetic };
}
