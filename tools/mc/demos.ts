// Circuits for the Minecraft export: used by npm run test:mc and written to examples/minecraft/*.lcraft (npm run examples)
import type { Point, Project } from '../../src/core/model';
import { BUILTIN_MAP } from '../../src/core/parts/library';
import { Builder, buildFullAdderPart, buildHalfAdderPart, buildXorPart } from '../demos';

const P = (x: number, y: number): Point => ({ x, y });

/** every basic gate with its own switches and lamp: shows the colour of each gate kind */
export function buildGateShowcase(): Project {
  const d = new Builder('Gate showcase');
  ['NOT', 'AND-2', 'OR-2', 'XOR-2', 'NAND-2', 'NOR-2', 'XNOR-2', 'AND-3'].forEach((defId, k) => {
    const def = BUILTIN_MAP.get(defId)!;
    const y = k * 700;
    const g = d.part(defId, 0, y, `U${k + 1}`, {}, `g${k}`);
    def.pins
      .filter((p) => p.dir === 'in')
      .forEach((pin, i) => {
        const s = d.part('Binary Switch', -1200, y + i * 250, `${defId}.${pin.name}`, { value: '0' }, `s${k}_${i}`);
        d.wire([d.pin(s, 'OUT'), d.pin(g, pin.name)]);
      });
    const lamp = d.part('Binary Probe', 1400, y, `${defId}.out`, {}, `p${k}`);
    d.wire([d.pin(g, 'OUT'), d.pin(lamp, 'IN')]);
  });
  return d.project;
}

/** n-bit ripple-carry adder from a user-made full-adder part used n times (each becomes a tile in Minecraft) */
export function buildRippleAdder(n = 4): Project {
  const fa = buildFullAdderPart(buildHalfAdderPart(buildXorPart()));
  const d = new Builder(`${n}-bit ripple adder`);
  d.project.customDefs.push(fa, ...fa.inner!.defs);
  const STEP = 2200;
  let prevCout: Point | undefined;
  for (let i = 0; i < n; i++) {
    const x = i * STEP;
    const u = d.part(fa.id, x, 0, `FA${i}`, {}, `fa${i}`);
    const a = d.part('Binary Switch', x - 1500, -250, `A${i}`, { value: '0' }, `sa${i}`);
    const b = d.part('Binary Switch', x - 1500, -50, `B${i}`, { value: '0' }, `sb${i}`);
    const pa = d.pin(u, 'A');
    const pb = d.pin(u, 'B');
    d.wire([d.pin(a, 'OUT'), P(x - 500, d.pin(a, 'OUT').y), P(x - 500, pa.y), pa]);
    d.wire([d.pin(b, 'OUT'), P(x - 650, d.pin(b, 'OUT').y), P(x - 650, pb.y), pb]);
    const cin = d.pin(u, 'Cin');
    if (i === 0) {
      const c = d.part('Binary Switch', x - 1500, 350, 'Cin', { value: '0' }, 'sc');
      d.wire([d.pin(c, 'OUT'), P(x - 190, d.pin(c, 'OUT').y), P(x - 190, cin.y), cin]);
    } else {
      d.wire([prevCout!, P(prevCout!.x + 120, prevCout!.y), P(prevCout!.x + 120, 330), P(x - 190, 330), P(x - 190, cin.y), cin]);
    }
    const s = d.part('Binary Probe', x + 700, -500, `S${i}`, {}, `ps${i}`);
    const sp = d.pin(u, 'S');
    d.wire([sp, P(x + 550, sp.y), P(x + 550, d.pin(s, 'IN').y), d.pin(s, 'IN')]);
    prevCout = d.pin(u, 'Cout');
  }
  const last = (n - 1) * STEP;
  const pc = d.part('Binary Probe', last + 700, 300, 'Cout', {}, 'pcout');
  d.wire([prevCout!, P(prevCout!.x + 150, prevCout!.y), P(prevCout!.x + 150, d.pin(pc, 'IN').y), d.pin(pc, 'IN')]);
  return d.project;
}

/** an SR latch from two NOR gates: set, reset and the stored value stay in redstone */
export function buildSrLatch(): Project {
  const d = new Builder('SR latch');
  const s = d.part('Binary Switch', -1200, 0, 'S', { value: '0' }, 'sS');
  const r = d.part('Binary Switch', -1200, 700, 'R', { value: '0' }, 'sR');
  const n1 = d.part('NOR-2', 0, 0, 'N1', {}, 'n1');
  const n2 = d.part('NOR-2', 0, 700, 'N2', {}, 'n2');
  const q = d.part('Binary Probe', 1300, 0, 'Q', {}, 'pQ');
  const qn = d.part('Binary Probe', 1300, 700, 'QN', {}, 'pQN');
  d.wire([d.pin(r, 'OUT'), d.pin(n1, 'INA')]);
  d.wire([d.pin(s, 'OUT'), d.pin(n2, 'INB')]);
  d.wire([d.pin(n1, 'OUT'), d.pin(q, 'IN')], 'Q');
  d.wire([d.pin(n1, 'OUT'), d.pin(n2, 'INA')], 'Q');
  d.wire([d.pin(n2, 'OUT'), d.pin(qn, 'IN')], 'QN');
  d.wire([d.pin(n2, 'OUT'), d.pin(n1, 'INB')], 'QN');
  return d.project;
}
