import { partBBox, type BBox, type PartDef, type PartInstance, type Point } from './model';

/** text shown above a part: its name (reference) and optional value */
export function refLabelText(part: PartInstance): string {
  return `${part.ref}${part.label ? ` · ${part.label}` : ''}`;
}

/** user offset of the label (dragged with the mouse); stored in props so it is saved with the part */
export function labelOffset(part: PartInstance): Point {
  const dx = Number(part.props?.labelDx);
  const dy = Number(part.props?.labelDy);
  return { x: Number.isFinite(dx) ? dx : 0, y: Number.isFinite(dy) ? dy : 0 };
}

/** left end of the label's baseline in world coordinates */
export function refLabelPos(part: PartInstance, def: PartDef): Point {
  const b = partBBox(part, def);
  const o = labelOffset(part);
  return { x: b.x1 + o.x, y: b.y1 - 46 + o.y };
}

export const LABEL_FONT = 60;

/** clickable area of the label (the font is ~0.6 em wide per character) */
export function refLabelBox(part: PartInstance, def: PartDef): BBox {
  const p = refLabelPos(part, def);
  const w = Math.max(60, refLabelText(part).length * LABEL_FONT * 0.6);
  return { x1: p.x - 8, y1: p.y - LABEL_FONT, x2: p.x + w + 8, y2: p.y + 14 };
}
