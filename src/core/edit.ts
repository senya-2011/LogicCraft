import {
  nextRef,
  partBBox,
  pinWorld,
  uid,
  type BBox,
  type LabelItem,
  type PartDef,
  type PartInstance,
  type Project,
  type Sheet,
  type Wire,
} from './model';
import { unionBBox } from './geometry';

export function rotatePart(sheet: Sheet, part: PartInstance, def: PartDef, step = 90): void {
  const before = partBBox(part, def);
  const cx = (before.x1 + before.x2) / 2;
  const cy = (before.y1 + before.y2) / 2;
  part.rotation = ((part.rotation + step) % 360) as PartInstance['rotation'];
  const after = partBBox(part, def);
  part.x += Math.round(cx - (after.x1 + after.x2) / 2);
  part.y += Math.round(cy - (after.y1 + after.y2) / 2);
}

export function mirrorPart(sheet: Sheet, part: PartInstance, def: PartDef): void {
  const before = partBBox(part, def);
  const cx = (before.x1 + before.x2) / 2;
  const cy = (before.y1 + before.y2) / 2;
  part.mirror = !part.mirror;
  const after = partBBox(part, def);
  part.x += Math.round(cx - (after.x1 + after.x2) / 2);
  part.y += Math.round(cy - (after.y1 + after.y2) / 2);
}

export function deleteItems(sheet: Sheet, ids: Set<string>): void {
  sheet.parts = sheet.parts.filter((p) => !ids.has(p.id));
  sheet.wires = sheet.wires.filter((w) => !ids.has(w.id));
  sheet.labels = sheet.labels.filter((l) => !ids.has(l.id));
}

export function translateItems(sheet: Sheet, ids: Set<string>, dx: number, dy: number): void {
  for (const p of sheet.parts) {
    if (ids.has(p.id)) {
      p.x += dx;
      p.y += dy;
    }
  }
  for (const w of sheet.wires) {
    if (ids.has(w.id)) {
      for (const pt of w.points) {
        pt.x += dx;
        pt.y += dy;
      }
    }
  }
  for (const l of sheet.labels) {
    if (ids.has(l.id)) {
      l.x += dx;
      l.y += dy;
    }
  }
}

/** Wire vertices that must follow a moving component pin. */
export function attachedWireVertices(sheet: Sheet, movingParts: PartInstance[], defs: Map<string, PartDef>): Map<string, Set<number>> {
  const pinPoints = new Set<string>();
  for (const part of movingParts) {
    const def = defs.get(part.defId);
    if (!def) continue;
    for (const pin of def.pins) {
      const p = pinWorld(part, pin);
      pinPoints.add(`${Math.round(p.x * 100)},${Math.round(p.y * 100)}`);
    }
  }
  const out = new Map<string, Set<number>>();
  if (!pinPoints.size) return out;
  for (const wire of sheet.wires) {
    wire.points.forEach((p, i) => {
      const k = `${Math.round(p.x * 100)},${Math.round(p.y * 100)}`;
      if (pinPoints.has(k)) {
        let set = out.get(wire.id);
        if (!set) {
          set = new Set();
          out.set(wire.id, set);
        }
        set.add(i);
      }
    });
  }
  return out;
}

export function sheetBBox(sheet: Sheet, defs: Map<string, PartDef>): BBox | null {
  let box: BBox | null = null;
  for (const part of sheet.parts) {
    const def = defs.get(part.defId);
    if (!def) continue;
    const b = partBBox(part, def);
    box = box ? unionBBox(box, b) : b;
  }
  for (const w of sheet.wires) {
    for (const p of w.points) {
      const b = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
      box = box ? unionBBox(box, b) : b;
    }
  }
  for (const l of sheet.labels) {
    const b = { x1: l.x, y1: l.y - (l.size ?? 22), x2: l.x + l.text.length * (l.size ?? 22) * 0.62, y2: l.y + 6 };
    box = box ? unionBBox(box, b) : b;
  }
  return box;
}

export function newLabel(sheet: Sheet, x: number, y: number, text: string, kind: LabelItem['kind'] = 'text'): LabelItem {
  const label: LabelItem = { id: uid('label'), x, y, text, kind, size: 80 };
  sheet.labels.push(label);
  return label;
}

export function cloneItemsFromProject(project: Project, sheet: Sheet, ids: Set<string>): { parts: PartInstance[]; wires: Wire[]; labels: LabelItem[] } {
  return {
    parts: sheet.parts.filter((p) => ids.has(p.id)).map((p) => JSON.parse(JSON.stringify(p)) as PartInstance),
    wires: sheet.wires.filter((w) => ids.has(w.id)).map((w) => JSON.parse(JSON.stringify(w)) as Wire),
    labels: sheet.labels.filter((l) => ids.has(l.id)).map((l) => JSON.parse(JSON.stringify(l)) as LabelItem),
  };
}

export function pasteItems(
  sheet: Sheet,
  items: { parts: PartInstance[]; wires: Wire[]; labels: LabelItem[] },
  dx: number,
  dy: number,
  defs: Map<string, PartDef>,
): Set<string> {
  const selection = new Set<string>();
  const idMap = new Map<string, string>();
  for (const part of items.parts) {
    const copy = JSON.parse(JSON.stringify(part)) as PartInstance;
    copy.id = uid('part');
    copy.x += dx;
    copy.y += dy;
    const def = defs.get(copy.defId);
    copy.ref = def ? nextRef(sheet, def.prefix) : `${copy.ref}_copy`;
    idMap.set(part.id, copy.id);
    sheet.parts.push(copy);
    selection.add(copy.id);
  }
  for (const wire of items.wires) {
    const copy = JSON.parse(JSON.stringify(wire)) as Wire;
    copy.id = uid('wire');
    for (const p of copy.points) {
      p.x += dx;
      p.y += dy;
    }
    sheet.wires.push(copy);
    selection.add(copy.id);
  }
  for (const label of items.labels) {
    const copy = JSON.parse(JSON.stringify(label)) as LabelItem;
    copy.id = uid('label');
    copy.x += dx;
    copy.y += dy;
    sheet.labels.push(copy);
    selection.add(copy.id);
  }
  return selection;
}

/** Bounding box of the largest spatially connected cluster of parts. */
export function densestClusterBox(sheet: Sheet, defs: Map<string, PartDef>): BBox | null {
  const items = sheet.parts
    .map((p) => {
      const def = defs.get(p.defId);
      return def ? { part: p, box: partBBox(p, def) } : null;
    })
    .filter((x): x is { part: PartInstance; box: BBox } => !!x);
  if (!items.length) return null;
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  const near = (a: BBox, b: BBox, gap: number) =>
    a.x1 - gap <= b.x2 && a.x2 + gap >= b.x1 && a.y1 - gap <= b.y2 && a.y2 + gap >= b.y1;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (near(items[i].box, items[j].box, 350)) union(i, j);
    }
  }
  const groups = new Map<number, number[]>();
  items.forEach((_, i) => {
    const r = find(i);
    const g = groups.get(r) ?? [];
    g.push(i);
    groups.set(r, g);
  });
  const best = [...groups.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  if (!best.length) return null;
  let box: BBox | null = null;
  for (const i of best) {
    const b = items[i].box;
    box = box ? unionBBox(box, b) : { ...b };
  }
  return box;
}
