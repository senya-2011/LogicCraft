import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { exportMinecraft } from '../../src/core/mc';
import { crc32 } from '../../src/core/mc/nbt';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { buildAdder } from '../../tools/demos';

const defs = new Map(BUILTIN_DEFS.map((d) => [d.id, d]));

describe('minecraft export', () => {
  const project = buildAdder(0, 0, 0);
  const r = exportMinecraft(project.sheets[0], new Map([...defs, ...project.customDefs.map((d) => [d.id, d] as const)]), { name: 'Full Adder!' });

  it('exports the full adder', () => {
    expect('errors' in r).toBe(false);
    if ('errors' in r) return;
    expect(r.name).toBe('full_adder');
    expect(r.stats.gates).toBeGreaterThan(5);
    expect(r.layout.inputs).toHaveLength(3);
    expect(r.layout.outputs).toHaveLength(2);
  });

  it('writes a readable gzip NBT structure', () => {
    if ('errors' in r) throw new Error('export failed');
    const raw = gunzipSync(r.nbt);
    expect(raw[0]).toBe(10); // compound
    expect(new TextDecoder().decode(raw)).toContain('DataVersion');
    expect(new TextDecoder().decode(raw)).toContain('minecraft:redstone_wire');
  });

  it('writes a zip with the datapack files and valid checksums', () => {
    if ('errors' in r) throw new Error('export failed');
    const z = r.zip;
    expect([...z.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const dv = new DataView(z.buffer, z.byteOffset, z.byteLength);
    const end = z.length - 22;
    expect(dv.getUint32(end, true)).toBe(0x06054b50);
    expect(dv.getUint16(end + 10, true)).toBe(7);
    let off = dv.getUint32(end + 16, true);
    const names: string[] = [];
    for (let i = 0; i < 4; i++) {
      expect(dv.getUint32(off, true)).toBe(0x02014b50);
      const crc = dv.getUint32(off + 16, true);
      const size = dv.getUint32(off + 24, true);
      const nameLen = dv.getUint16(off + 28, true);
      const lho = dv.getUint32(off + 42, true);
      names.push(new TextDecoder().decode(z.slice(off + 46, off + 46 + nameLen)));
      const start = lho + 30 + dv.getUint16(lho + 26, true);
      expect(crc32(z.slice(start, start + size))).toBe(crc);
      off += 46 + nameLen;
    }
    expect(names).toContain('pack.mcmeta');
    expect(names).toContain('data/logiccraft/structure/full_adder.nbt');
    expect(names).toContain('data/logiccraft/function/place_full_adder.mcfunction');
  });

  it('reports sheets without inputs or outputs', () => {
    const empty = { ...project.sheets[0], parts: [], wires: [], labels: [] };
    const e = exportMinecraft(empty, defs);
    expect('errors' in e).toBe(true);
  });
});

describe('levels, colours and tiles', () => {
  it('exports a repeated part as tiles and uses coloured blocks', async () => {
    const { buildRippleAdder } = await import('../../tools/mc/demos');
    const p = buildRippleAdder(2);
    const defs = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
    const r = exportMinecraft(p.sheets[0], defs, { name: 'ripple', tiles: true });
    if ('errors' in r) throw new Error(r.errors.join());
    expect(r.layout.stats.gates).toBeGreaterThan(70);
    let colored = 0;
    const g = r.layout.grid;
    for (let x = 0; x < g.sx; x += 2) for (let z = 0; z < g.sz; z += 2) if (g.name(x, 1, z).endsWith('_concrete')) colored++;
    expect(colored).toBeGreaterThan(15);
  });
  it('can be exported without colours', async () => {
    const { buildGateShowcase } = await import('../../tools/mc/demos');
    const p = buildGateShowcase();
    const defs = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
    const r = exportMinecraft(p.sheets[0], defs, { name: 'g', colors: false });
    if ('errors' in r) throw new Error(r.errors.join());
    expect(r.layout.grid.name(0, 0, 0)).toBe('minecraft:stone');
  });
});

describe('floors', () => {
  it('spreads a circuit over floors and keeps the inputs and outputs in the same columns', async () => {
    const { buildRippleAdder } = await import('../../tools/mc/demos');
    const p = buildRippleAdder(2);
    const defs = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
    const flat = exportMinecraft(p.sheets[0], defs, { name: 'a', tiles: false, floors: 1 });
    const tall = exportMinecraft(p.sheets[0], defs, { name: 'a', tiles: false, floors: 2 });
    if ('errors' in flat || 'errors' in tall) throw new Error('export failed');
    expect(tall.layout.stats.sizeY).toBeGreaterThan(flat.layout.stats.sizeY);
    expect(tall.layout.stats.sizeX * tall.layout.stats.sizeZ).toBeLessThan(flat.layout.stats.sizeX * flat.layout.stats.sizeZ);
    // switches and lamps stand in one column (the west wall), whatever the floor
    expect(new Set(tall.layout.inputs.map((i) => i.x)).size).toBe(1);
    expect(new Set(tall.layout.outputs.map((o) => o.x)).size).toBe(1);
    expect(tall.layout.outputs[0].x).toBe(tall.layout.inputs[0].lamp![0]); // the lever stands on the west face of its lamp block, which is in the same wall as the output lamps
  });
});
