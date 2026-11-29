// Демонстрационные схемы для README и папки examples/: полный сумматор и счётчик с hex-индикатором.
// Они же проверяются в tools/check-parts.ts (сумматор: все 8 комбинаций входов).
import { createEmptyProject, pinWorld, type PartInstance, type Point, type Project, type Wire } from '../src/core/model';
import { BUILTIN_DEFS } from '../src/core/parts/library';

const defs = new Map(BUILTIN_DEFS.map((d) => [d.id, d]));

class Builder {
  project: Project;
  n = 0;
  constructor(name: string) {
    this.project = createEmptyProject(name);
  }
  part(defId: string, x: number, y: number, ref: string, props: Record<string, string> = {}, id = `p${this.n++}`): PartInstance {
    const def = defs.get(defId);
    if (!def) throw new Error(`нет детали ${defId}`);
    const p: PartInstance = { id, defId, x, y, rotation: 0, mirror: false, ref, props: { ...(def.defaults ?? {}), ...props } };
    this.project.sheets[0].parts.push(p);
    return p;
  }
  pin(p: PartInstance, name: string): Point {
    const pin = defs.get(p.defId)!.pins.find((q) => q.name === name);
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
  const clk = d.part('Clock', -1300, -10, 'CLK', { freq }, 'clk');
  const en = d.part('Binary Switch', -1800, 250, 'EN', { value: '1' }, 'swEN');
  const up = d.part('Binary Switch', -1800, 470, 'UP', { value: '1' }, 'swUP');
  const ld = d.part('Binary Switch', -1800, 690, 'LD', { value: '1' }, 'swLD');
  // CLR (как у остальных вентилей и счётчиков в модели) активен на нуле: 1 = счёт разрешён
  const clr = d.part('Binary Switch', -700, -700, 'CLR', { value: '1' }, 'swCLR');
  const hex = d.part('Hex Display', 1000, 40, 'HEX', {}, 'hex');

  d.wire([d.pin(clk, 'OUT'), d.pin(cnt, 'CLK')], 'CLK');
  d.wire([d.pin(en, 'OUT'), P(-300, 330), P(-300, 140), d.pin(cnt, 'EN')]);
  d.wire([d.pin(up, 'OUT'), P(-240, 550), P(-240, 220), d.pin(cnt, 'UP')]);
  d.wire([d.pin(ld, 'OUT'), P(-180, 770), P(-180, 300), d.pin(cnt, 'LD/')]);
  d.wire([d.pin(clr, 'OUT'), P(140, -620), d.pin(cnt, 'CLR')]);
  d.wire([d.pin(cnt, 'Q0'), P(550, 60), P(550, 90), d.pin(hex, 'D0')], 'Q0');
  d.wire([d.pin(cnt, 'Q1'), P(600, 130), d.pin(hex, 'D1')], 'Q1');
  d.wire([d.pin(cnt, 'Q2'), P(650, 200), P(650, 170), d.pin(hex, 'D2')], 'Q2');
  d.wire([d.pin(cnt, 'Q3'), P(700, 270), P(700, 210), d.pin(hex, 'D3')], 'Q3');
  return d.project;
}
