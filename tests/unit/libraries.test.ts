import { describe, expect, it } from 'vitest';
import { clone, createEmptyProject, type PartDef } from '../../src/core/model';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import {
  contentHash,
  importLibFile,
  libraryDeps,
  newLibrary,
  parseLibFile,
  serializeLib,
  upsertPart,
} from '../../src/core/libraries';

function part(id: string, libId?: string): PartDef {
  const base = clone(BUILTIN_DEFS.find((d) => d.id === 'AND-2')!);
  return { ...base, id, name: `Part ${id}`, libId };
}

describe('libraries', () => {
  it('hashes content independently of the library name', () => {
    const a = newLibrary('A');
    const b = newLibrary('B');
    a.parts.push(part('p1'));
    b.parts.push(part('p1'));
    expect(contentHash(a)).toBe(contentHash(b));
    b.parts[0].name = 'Changed';
    expect(contentHash(a)).not.toBe(contentHash(b));
  });

  it('round-trips a .lclib file', () => {
    const lib = newLibrary('My lib', 'description');
    lib.parts.push(part('p1', lib.id));
    const back = parseLibFile(serializeLib(lib, [lib]));
    expect(back.name).toBe('My lib');
    expect(back.format).toBe('logiccraft-lib');
    expect(back.parts).toHaveLength(1);
    expect(back.parts[0].id).toBe('p1');
  });

  it('carries dependent libraries', () => {
    const base = newLibrary('Base');
    const basePart = part('base-part', base.id);
    base.parts.push(basePart);
    const top = newLibrary('Top');
    top.parts.push({ ...part('top-part', top.id), inner: { sheet: createEmptyProject('inner').sheets[0], defs: [basePart] } });

    expect(libraryDeps(top, [base, top]).map((l) => l.name)).toEqual(['Base']);
    const file = parseLibFile(serializeLib(top, [base, top]));
    expect(file.deps?.map((l) => l.name)).toEqual(['Base']);
  });

  it('imports new, identical and changed libraries', () => {
    const first = newLibrary('Lib');
    first.parts.push(part('p1', first.id));
    const added = importLibFile(parseLibFile(serializeLib(first, [first])), []);
    expect(added.report.added).toEqual(['Lib']);
    expect(added.registry).toHaveLength(1);

    const same = importLibFile(parseLibFile(serializeLib(first, [first])), added.registry);
    expect(same.report.skipped).toEqual(['Lib']);
    expect(same.registry).toHaveLength(1);

    const changed = { ...first, parts: [...first.parts, part('p2', first.id)] };
    const versioned = importLibFile(parseLibFile(serializeLib(changed, [changed])), added.registry);
    expect(versioned.report.versioned).toEqual(['Lib']);
    expect(versioned.registry).toHaveLength(2);
    expect(versioned.registry[1].id).not.toBe(first.id);
    expect(versioned.registry[1].name).toMatch(/^Lib \(v/);
  });

  it('replaces a part with the same id and appends a new one', () => {
    const lib = newLibrary('Lib');
    const p1 = part('p1', lib.id);
    const withP1 = upsertPart(lib, p1);
    expect(withP1.parts).toHaveLength(1);
    const updated = upsertPart(withP1, { ...p1, name: 'Renamed' });
    expect(updated.parts).toHaveLength(1);
    expect(updated.parts[0].name).toBe('Renamed');
    expect(upsertPart(updated, part('p2', lib.id)).parts).toHaveLength(2);
  });

  it('rejects files that are not libraries', () => {
    expect(() => parseLibFile('{')).toThrow(/библиотек/i);
    expect(() => parseLibFile('{}')).toThrow(/формат/i);
    expect(() => parseLibFile(JSON.stringify({ format: 'logiccraft-lib', parts: [] }))).toThrow(/формат/i);
  });
});
