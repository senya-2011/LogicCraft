import { describe, expect, it } from 'vitest';
import { createEmptyProject, partBBox, pinWorld, worldToLocal, localToWorld, partScale, nextRef, type PartInstance } from '../../src/core/model';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import {
  autoConnectPart,
  deleteItems,
  mirrorPart,
  newLabel,
  normalizeForExport,
  patchPart,
  rotatePart,
  translateItems,
} from '../../src/core/edit';
import { insertVertex, moveSegment, moveVertex } from '../../src/core/wireEdit';
import { routeAvoiding } from '../../src/core/route';
import { Builder } from '../../tools/demos';

const defs = new Map(BUILTIN_DEFS.map((d) => [d.id, d]));
const def = (id: string) => defs.get(id)!;
const p = (x: number, y: number) => ({ x, y });

describe('part transforms', () => {
  it('round-trips local and world coordinates with rotation, mirror and scale', () => {
    const inst: PartInstance = { id: 'p', defId: 'AND-2', x: 1000, y: -500, rotation: 90, mirror: true, ref: 'U1', props: { scale: '2' } };
    const local = p(30, 40);
    expect(worldToLocal(inst, localToWorld(inst, local))).toEqual(local);
    expect(partScale(inst)).toBe(2);
    expect(partScale({ ...inst, props: { scale: '99' } })).toBe(6);
    expect(partScale({ ...inst, props: { scale: '0' } })).toBe(1);
  });

  it('rotates and mirrors around the centre', () => {
    const d = new Builder('rotate');
    const part = d.part('AND-2', 0, 0, 'U1', {}, 'u');
    const before = partBBox(part, def('AND-2'));
    rotatePart(d.project.sheets[0], part, def('AND-2'));
    const after = partBBox(part, def('AND-2'));
    expect(part.rotation).toBe(90);
    expect((after.x1 + after.x2) / 2).toBeCloseTo((before.x1 + before.x2) / 2, 0);
    expect((after.y1 + after.y2) / 2).toBeCloseTo((before.y1 + before.y2) / 2, 0);

    mirrorPart(d.project.sheets[0], part, def('AND-2'));
    expect(part.mirror).toBe(true);
  });

  it('assigns fresh references', () => {
    const d = new Builder('refs');
    d.part('AND-2', 0, 0, 'AND1', {}, 'a');
    d.part('AND-2', 0, 0, 'AND2', {}, 'b');
    expect(nextRef(d.project.sheets[0], 'AND')).toBe('AND3');
  });
});

describe('editing helpers', () => {
  it('adds exactly one label', () => {
    const sheet = createEmptyProject('labels').sheets[0];
    const label = newLabel(sheet, 10, 20, 'CLK', 'net');
    expect(sheet.labels).toEqual([label]);
  });

  it('moves and deletes parts, wires and labels', () => {
    const d = new Builder('move');
    const sw = d.part('Binary Switch', 0, 0, 'SW1', {}, 'sw');
    const w = d.wire([p(0, 0), p(100, 0)]);
    const l = newLabel(d.project.sheets[0], 5, 5, 'X');
    translateItems(d.project.sheets[0], new Set(['sw', w.id, l.id]), 10, 20);
    expect([sw.x, sw.y]).toEqual([10, 20]);
    expect(w.points[0]).toEqual(p(10, 20));
    expect([l.x, l.y]).toEqual([15, 25]);
    deleteItems(d.project.sheets[0], new Set(['sw', w.id, l.id]));
    expect(d.project.sheets[0].parts).toEqual([]);
    expect(d.project.sheets[0].wires).toEqual([]);
    expect(d.project.sheets[0].labels).toEqual([]);
  });

  it('keeps wires attached when a part is resized', () => {
    const d = new Builder('patch');
    const sw = d.part('Binary Switch', 0, 0, 'SW1', {}, 'sw');
    const gate = d.part('AND-2', 1000, 0, 'U1', {}, 'g');
    const w = d.wire([d.pin(sw, 'OUT'), d.pin(gate, 'INA')]);
    patchPart(d.project.sheets[0], defs, 'g', { props: { scale: '2' } });
    expect(w.points[w.points.length - 1]).toEqual(pinWorld(gate, def('AND-2').pins.find((x) => x.name === 'INA')!));
  });

  it('drops appearance properties for export and follows the default size', () => {
    const d = new Builder('export');
    const gate = d.part('AND-2', 1000, 0, 'U1', { scale: '2', fill: '#f00', stroke: '#0f0' }, 'g');
    d.wire([p(0, 0), d.pin(gate, 'INA')]);
    const out = normalizeForExport(d.project.sheets[0], defs);
    expect(out.parts[0].props.scale).toBeUndefined();
    expect(out.parts[0].props.fill).toBeUndefined();
    expect(out.parts[0].props.stroke).toBeUndefined();
    expect(out.wires[0].points[out.wires[0].points.length - 1]).toEqual(pinWorld({ ...gate, props: {} }, def('AND-2').pins.find((x) => x.name === 'INA')!));
  });

  it('auto-connects a new part to a nearby compatible pin', () => {
    const d = new Builder('auto');
    const sw = d.part('Binary Switch', 0, 0, 'SW1', {}, 'sw');
    d.part('AND-2', 300, 0, 'U1', {}, 'g');
    const added = autoConnectPart(d.project.sheets[0], defs, 'g', 1000);
    expect(added).toBeGreaterThan(0);
    expect(d.project.sheets[0].wires.length).toBe(added);
    expect(sw).toBeDefined();
  });
});

describe('wire editing', () => {
  it('moves a segment sideways while keeping the ends anchored', () => {
    expect(moveSegment([p(0, 0), p(10, 0)], 0, 5, 5)).toEqual([p(0, 0), p(0, 5), p(10, 5), p(10, 0)]);
    expect(moveSegment([p(0, 0), p(10, 0)], 0, 5, 0)).toEqual([p(0, 0), p(10, 0)]);
  });

  it('moves a vertex sideways and keeps the wire orthogonal', () => {
    const out = moveVertex([p(0, 0), p(10, 0), p(10, 10), p(20, 10)], 2, 5, 0);
    expect(out.some((q) => q.x === 15 && q.y === 10)).toBe(true);
    for (let i = 1; i < out.length; i++) expect(out[i].x === out[i - 1].x || out[i].y === out[i - 1].y).toBe(true);
  });

  it('inserts a vertex without changing the geometry', () => {
    expect(insertVertex([p(0, 0), p(10, 0)], 0, p(5, 0))).toEqual([p(0, 0), p(5, 0), p(10, 0)]);
  });
});

describe('collision-free routing', () => {
  it('returns an orthogonal route between two points', () => {
    const d = new Builder('route');
    const path = routeAvoiding(p(0, 0), p(1000, 1000), d.project.sheets[0], []);
    expect(path).not.toBeNull();
    expect(path!.length).toBeGreaterThanOrEqual(2);
    expect(path![0]).toEqual(p(0, 0));
    expect(path![path!.length - 1]).toEqual(p(1000, 1000));
    for (let i = 1; i < path!.length; i++) expect(path![i].x === path![i - 1].x || path![i].y === path![i - 1].y).toBe(true);
  });
});
