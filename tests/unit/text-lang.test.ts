import { describe, expect, it } from 'vitest';
import { compileCircuit, sheetToText } from '../../src/core/text/lang';
import { lowerSheet, evalNetlist } from '../../src/core/mc/lower';
import { BUILTIN_MAP } from '../../src/core/parts/library';

const FA = `circuit full adder
in a, b, cin
out sum, cout
sum = a ^ b ^ cin
cout = (a & b) | (cin & (a ^ b))
`;

function run(text: string, inputs: Record<string, number>) {
  const c = compileCircuit(text);
  expect(c.errors).toEqual([]);
  const nl = lowerSheet(c.project!.sheets[0], BUILTIN_MAP, { tiles: false });
  expect(nl.errors).toEqual([]);
  const init = new Map(nl.inputs.map((i) => [i.id, (i.kind === 'block' ? i.initial : (inputs[i.name] ?? 0)) as 0 | 1]));
  const ev = evalNetlist(nl, init);
  return Object.fromEntries(nl.outputs.map((o) => [o.name, ev.v[o.net]]));
}

describe('circuit text', () => {
  it('a full adder from text adds', () => {
    for (let k = 0; k < 8; k++) {
      const a = k & 1, b = (k >> 1) & 1, cin = (k >> 2) & 1;
      const r = run(FA, { a, b, cin });
      expect(r.sum).toBe((a + b + cin) & 1);
      expect(r.cout).toBe((a + b + cin) >> 1);
    }
  });

  it('functions with many arguments, constants and aliases', () => {
    const t = `in a, b, c, d, e, f, g
out y, z
y = and(a, b, c, d, e, f, g)
w = nand(a, b)
z = xor(w, 1, y)
`;
    for (const v of [0, 1]) {
      const r = run(t, { a: v, b: v, c: v, d: v, e: v, f: v, g: v });
      expect(r.y).toBe(v);
      expect(r.z).toBe(((1 - (v & v)) ^ 1 ^ v) & 1);
    }
  });

  it('a latch may use signals before they are defined', () => {
    const t = `in s, r
out q, qn
q = nor(r, qn)
qn = nor(s, q)
`;
    expect(run(t, { s: 1, r: 0 })).toEqual({ q: 1, qn: 0 });
  });

  it('wires connect only what they should', () => {
    const c = compileCircuit(FA);
    const nl = lowerSheet(c.project!.sheets[0], BUILTIN_MAP, { tiles: false });
    expect(nl.warnings).toEqual([]);
  });

  it('writes a sheet back as text that means the same', () => {
    const c = compileCircuit(FA);
    const back = sheetToText(c.project!.sheets[0], BUILTIN_MAP, 'full adder');
    expect(back.warnings).toEqual([]);
    for (let k = 0; k < 8; k++) {
      const a = k & 1, b = (k >> 1) & 1, cin = (k >> 2) & 1;
      const r = run(back.text, { a, b, cin });
      expect(r.sum).toBe((a + b + cin) & 1);
      expect(r.cout).toBe((a + b + cin) >> 1);
    }
  });

  it('reports mistakes with the line number', () => {
    expect(compileCircuit('in a\nout y\ny = a &\n').errors[0].line).toBe(3);
    expect(compileCircuit('in a\nout y\ny = b\n').errors[0].message).toMatch(/never defined/);
    expect(compileCircuit('in a\nout y\ny = not(a, a)\n').errors[0].message).toMatch(/exactly one/);
  });

  it('the direct netlist path computes the same as the drawn sheet', () => {
    const src = `in a, b, c, d\nout x, y, z\nx = a ^ b ^ c\ny = nand(a, b, c, d) | ~(c & d)\nz = xnor(a, d) & nor(b, c, d)`;
    const c = compileCircuit(src, { netlistOnly: true });
    expect(c.errors).toEqual([]);
    for (let k = 0; k < 16; k++) {
      const v = { a: k & 1, b: (k >> 1) & 1, c: (k >> 2) & 1, d: (k >> 3) & 1 };
      const init = new Map(c.netlist!.inputs.map((i) => [i.id, (v as Record<string, number>)[i.name] as 0 | 1]));
      const ev = evalNetlist(c.netlist!, init);
      const direct = Object.fromEntries(c.netlist!.outputs.map((o) => [o.name, ev.v[o.net]]));
      expect(direct).toEqual(run(src, v));
    }
  });
});
