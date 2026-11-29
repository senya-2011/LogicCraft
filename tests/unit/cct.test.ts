import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { importCct } from '../../src/core/io/cct';
import { exportCct } from '../../src/core/io/cctExport';
import { parseSexp, kidsOf, firstKid, parseHex, toHex } from '../../src/core/io/cctSexp';
import type { LwSymbolDb } from '../../src/core/io/lwSymbols';

const symbols = JSON.parse(readFileSync('public/lwsymbols.json', 'utf8')) as LwSymbolDb;
const nand = new Uint8Array(readFileSync('public/samples/NAND.cct'));

describe('.cct S-expression parser', () => {
  it('parses nested nodes and atoms', () => {
    const tree = parseSexp('(A 1 (B 22 "x))', 0);
    expect(tree.tag).toBe('A');
    expect(kidsOf(tree, 'B')).toHaveLength(1);
    expect(firstKid(tree, 'B')?.tag).toBe('B');
  });

  it('converts between hex numbers', () => {
    expect(parseHex('FF')).toBe(255);
    expect(parseHex('-10')).toBe(-16);
    expect(toHex(255)).toBe('FF');
    expect(toHex(-16)).toBe('-10');
  });
});

describe('.cct import and export', () => {
  it('imports the LogicWorks NAND sample', () => {
    const result = importCct(nand, 'NAND.cct');
    expect(result.project.format).toBe('logiccraft-web');
    expect(result.stats.parts).toBeGreaterThan(0);
    expect(result.stats.wires).toBeGreaterThan(0);
    expect(result.stats.symbols).toBeGreaterThan(0);
    expect(result.bounds.x2).toBeGreaterThan(result.bounds.x1);
  });

  it('exports a readable project and keeps the part/wire counts on re-import', () => {
    const imported = importCct(nand, 'NAND.cct');
    const out = exportCct(imported.project, imported.project.sheets[0], symbols);
    expect(out.bytes.length).toBeGreaterThan(100);
    expect(out.text.startsWith('(F')).toBe(true);
    expect(out.stats.parts).toBeGreaterThan(0);
    expect(out.warnings).toEqual([]);

    const back = importCct(out.bytes, 'out.cct');
    expect(back.stats.parts).toBe(imported.stats.parts);
    expect(back.stats.wires).toBe(imported.stats.wires);
  });

  it('imports the 24-D fixture without warnings about the file itself', () => {
    const data = new Uint8Array(readFileSync('tools/fixtures/24-D.cct'));
    const result = importCct(data, '24-D.cct');
    expect(result.stats.parts).toBeGreaterThan(0);
    expect(result.stats.wires).toBeGreaterThan(0);
    expect(result.warnings.join('\n')).not.toMatch(/not a LogicWorks/i);
  });
});
