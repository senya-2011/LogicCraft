import { describe, expect, it } from 'vitest';
import { clone, createEmptyProject, type PartDef, type Project } from '../../src/core/model';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { newLibrary } from '../../src/core/libraries';
import { parseProject, resolveLibRefs, safeFileName, serializeProject } from '../../src/core/io/project';

function customPart(libId: string): PartDef {
  const base = clone(BUILTIN_DEFS.find((d) => d.id === 'AND-2')!);
  return {
    ...base,
    id: 'part:custom-and',
    name: 'Custom AND',
    libId,
    source: 'subcircuit',
    inner: { sheet: createEmptyProject('inner').sheets[0], defs: [] },
  };
}

function projectWithOnePart(): Project {
  const project = createEmptyProject('Round trip');
  project.sheets[0].parts.push({ id: 'p1', defId: 'AND-2', x: 100, y: 200, rotation: 90, mirror: true, ref: 'U1', props: { value: '1' } });
  project.sheets[0].wires.push({ id: 'w1', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], netName: 'N1' });
  project.sheets[0].labels.push({ id: 'l1', x: 10, y: 20, text: 'CLK', kind: 'net' });
  project.settings.showGrid = false;
  return project;
}

describe('project files', () => {
  it('round-trips a project through JSON', () => {
    const original = projectWithOnePart();
    const parsed = parseProject(serializeProject(original));
    expect(parsed.name).toBe('Round trip');
    expect(parsed.format).toBe('logiccraft-web');
    expect(parsed.version).toBe(1);
    expect(parsed.settings.showGrid).toBe(false);
    expect(parsed.sheets[0].parts).toEqual(original.sheets[0].parts);
    expect(parsed.sheets[0].wires).toEqual(original.sheets[0].wires);
    expect(parsed.sheets[0].labels).toEqual(original.sheets[0].labels);
  });

  it('saves library-backed parts as stubs and resolves them back', () => {
    const lib = newLibrary('Custom');
    const def = customPart(lib.id);
    lib.parts.push(def);
    const project = createEmptyProject('Small');
    project.settings.embedLibs = false;
    project.customDefs.push(def);

    const text = serializeProject(project, [lib]);
    const file = JSON.parse(text) as Project;
    expect(file.customDefs[0].stub).toBe(true);
    expect(file.customDefs[0].inner).toBeUndefined();
    expect(file.libRefs).toHaveLength(1);

    const parsed = parseProject(text);
    const resolved = resolveLibRefs(parsed, [lib]);
    expect(resolved.missing).toEqual([]);
    expect(resolved.project.customDefs[0].inner).toBeDefined();

    const missing = resolveLibRefs(parsed, []);
    expect(missing.missing).toHaveLength(1);
    expect(missing.missing[0].name).toBe('Custom');
  });

  it('ignores an embedded library reference when libraries are embedded', () => {
    const lib = newLibrary('Custom');
    const project = createEmptyProject('Embedded');
    project.customDefs.push(customPart(lib.id));
    project.libRefs = [{ libId: 'old', name: 'Old', hash: 'abc' }];
    const text = serializeProject(project, [lib]);
    expect(JSON.parse(text).libRefs).toBeUndefined();
  });

  it('rejects malformed files with useful errors', () => {
    expect(() => parseProject('not json')).toThrow(/JSON/);
    expect(() => parseProject('null')).toThrow();
    expect(() => parseProject('{}')).toThrow(/формат/);
    expect(() => parseProject(JSON.stringify({ format: 'other', version: 1, sheets: [] }))).toThrow(/формат/);
    expect(() => parseProject(JSON.stringify({ format: 'logiccraft-web', version: 1, sheets: [] }))).toThrow(/листов/);
    expect(() => parseProject(JSON.stringify({ format: 'logiccraft-web', version: 1, sheets: [null] }))).toThrow(/лист/i);
  });

  it('filters broken array items instead of crashing', () => {
    const parsed = parseProject(
      JSON.stringify({
        format: 'logiccraft-web',
        version: 1,
        sheets: [{ parts: null, wires: [null, { id: 'w1', points: [] }], labels: ['bad'] }],
      }),
    );
    expect(parsed.sheets[0].parts).toEqual([]);
    expect(parsed.sheets[0].wires).toHaveLength(1);
    expect(parsed.sheets[0].labels).toEqual([]);
    expect(parsed.settings.grid).toBe(10);
  });

  it('makes safe file names', () => {
    expect(safeFileName('My / circuit', '.lcraft')).toBe('My _ circuit.lcraft');
    expect(safeFileName('already.lcraft', '.lcraft')).toBe('already.lcraft');
    expect(safeFileName('   ', '.lcraft')).toBe('schematic.lcraft');
  });
});
