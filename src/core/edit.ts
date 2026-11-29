import {
  nextRef,
  refPrefix,
  partBBox,
  pinWorld,
  uid,
  type BBox,
  type LabelItem,
  type PartDef,
  type PinDef,
  type PartInstance,
  type Project,
  type Sheet,
  type Wire,
} from './model';
import { orthoPath, pointOnSegment, samePoint, simplifyPath, unionBBox } from './geometry';
import { clone, type Point } from './model';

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
    copy.ref = def ? nextRef(sheet, refPrefix(def)) : `${copy.ref}_copy`;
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


/** Move wire ends that sit exactly on `from` to `to`, keeping the wire orthogonal. */
export function remapWireEnds(sheet: Sheet, moves: { from: Point; to: Point }[]): void {
  if (!moves.length) return;
  for (const w of sheet.wires) {
    const pts = w.points.map((p) => ({ x: p.x, y: p.y }));
    let changed = false;
    for (const end of ['first', 'last'] as const) {
      const i = end === 'first' ? 0 : pts.length - 1;
      const m = moves.find((mv) => samePoint(mv.from, pts[i]));
      if (!m || samePoint(m.from, m.to)) continue;
      const nb = pts[end === 'first' ? 1 : pts.length - 2];
      const wasH = Math.abs(m.from.y - nb.y) < 0.01;
      const wasV = Math.abs(m.from.x - nb.x) < 0.01;
      pts[i] = { ...m.to };
      const aligned = Math.abs(m.to.x - nb.x) < 0.01 || Math.abs(m.to.y - nb.y) < 0.01;
      if (!aligned) {
        const elbow = wasH || !wasV ? { x: nb.x, y: m.to.y } : { x: m.to.x, y: nb.y };
        if (end === 'first') pts.splice(1, 0, elbow);
        else pts.splice(pts.length - 1, 0, elbow);
      }
      changed = true;
    }
    if (changed) w.points = simplifyPath(pts);
  }
}

/** Apply a patch to a part; a changed size moves the pins, so attached wires follow. */
export function patchPart(sheet: Sheet, defs: Map<string, PartDef>, partId: string, patch: Partial<PartInstance>): void {
  const part = sheet.parts.find((p) => p.id === partId);
  if (!part) return;
  const def = defs.get(part.defId);
  const before = def ? def.pins.map((p) => pinWorld(part, p)) : [];
  Object.assign(part, patch);
  if (!def) return;
  const moves = def.pins.map((p, i) => ({ from: before[i], to: pinWorld(part, p) }));
  remapWireEnds(sheet, moves);
}

/** A copy of the sheet as the original LogicWorks sees it: default sizes (appearance props are dropped). */
export function normalizeForExport(sheet: Sheet, defs: Map<string, PartDef>): Sheet {
  const out = clone(sheet);
  const moves: { from: Point; to: Point }[] = [];
  for (const part of out.parts) {
    const def = defs.get(part.defId);
    if (def && part.props.scale && Number(part.props.scale) !== 1) {
      const plain = { ...part, props: { ...part.props, scale: '1' } };
      for (const p of def.pins) moves.push({ from: pinWorld(part, p), to: pinWorld(plain, p) });
    }
    for (const k of ['scale', 'fill', 'stroke', 'color', 'labelDx', 'labelDy']) delete part.props[k];
  }
  remapWireEnds(out, moves);
  return out;
}

/**
 * A part that was just placed next to other parts is wired to them: each of its free pins is joined by a
 * short orthogonal wire to the nearest free pin of a compatible direction (output <-> input) within
 * `radius`. Pins that already touch a wire or another pin are left alone. Returns how many wires were added.
 */
export function autoConnectPart(sheet: Sheet, defs: Map<string, PartDef>, partId: string, radius = 380): number {
  const part = sheet.parts.find((p) => p.id === partId);
  const def = part ? defs.get(part.defId) : undefined;
  if (!part || !def) return 0;
  const touchesWire = (pt: Point) =>
    sheet.wires.some((w) => w.points.some((q, i) => samePoint(q, pt) || (i + 1 < w.points.length && pointOnSegment(pt, q, w.points[i + 1], 0.8))));
  const free: { pin: PinDef; at: Point; owner: string }[] = [];
  for (const other of sheet.parts) {
    const d = defs.get(other.defId);
    if (!d) continue;
    for (const pin of d.pins) {
      const at = pinWorld(other, pin);
      if (touchesWire(at)) continue;
      free.push({ pin, at, owner: other.id });
    }
  }
  // a pin that sits exactly on another pin is connected already
  const coincide = (pt: Point, ownerId: string) => free.some((f) => f.owner !== ownerId && samePoint(f.at, pt));
  const compatible = (a: PinDef, b: PinDef): boolean => {
    if (a.dir === 'power' || b.dir === 'power') return false;
    if (a.dir === 'out' && b.dir === 'out') return false;
    if (a.dir === 'in' && b.dir === 'in') return false;
    return true;
  };
  const mine = def.pins
    .map((pin) => ({ pin, at: pinWorld(part, pin) }))
    .filter((m) => !touchesWire(m.at) && !coincide(m.at, part.id));
  const taken = new Set<number>();
  let added = 0;
  const pairs: { m: number; f: number; d: number }[] = [];
  mine.forEach((m, mi) =>
    free.forEach((f, fi) => {
      if (f.owner === part.id || !compatible(m.pin, f.pin)) return;
      const d = Math.hypot(m.at.x - f.at.x, m.at.y - f.at.y);
      if (d <= radius && d > 0.5) pairs.push({ m: mi, f: fi, d });
    }),
  );
  pairs.sort((x, y) => x.d - y.d);
  const usedMine = new Set<number>();
  for (const pr of pairs) {
    if (usedMine.has(pr.m) || taken.has(pr.f)) continue;
    usedMine.add(pr.m);
    taken.add(pr.f);
    const a = mine[pr.m].at;
    const b = free[pr.f].at;
    const pts = simplifyPath(orthoPath(a, b, 'auto', 'h'));
    if (pts.length >= 2) {
      sheet.wires.push({ id: uid('w'), points: pts });
      added++;
    }
  }
  return added;
}

/**
 * After the symbol of a part was edited: the wires attached to the pins of the given instances follow the
 * pins to their new positions (pins are matched by name; pins that no longer exist leave their wire in place).
 */
export function remapSymbolPins(sheet: Sheet, partIds: Set<string>, oldDef: PartDef, newDef: PartDef): void {
  const moves: { from: Point; to: Point }[] = [];
  for (const part of sheet.parts) {
    if (!partIds.has(part.id)) continue;
    for (const op of oldDef.pins) {
      const np = newDef.pins.find((p) => p.name === op.name);
      if (np) moves.push({ from: pinWorld(part, op), to: pinWorld(part, np) });
    }
  }
  remapWireEnds(sheet, moves);
}
