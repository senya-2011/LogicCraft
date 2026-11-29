import { partBBox, type BBox, type PartDef, type PartInstance, type Point } from './model';

/** the name is only drawn when the user gave one (props.showRef = '1', set by editing the name) or a label */
export function nameShown(part: PartInstance): boolean {
  return part.props?.showRef === '1';
}

/** text shown above a part: its name (when set) and optional value; empty = nothing is drawn */
export function refLabelText(part: PartInstance): string {
  const name = nameShown(part) ? part.ref : '';
  if (name && part.label) return `${name} · ${part.label}`;
  return name || part.label || '';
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
  const text = refLabelText(part);
  if (!text) return { x1: 1e9, y1: 1e9, x2: 1e9, y2: 1e9 };
  const w = Math.max(60, text.length * LABEL_FONT * 0.6);
  return { x1: p.x - 8, y1: p.y - LABEL_FONT, x2: p.x + w + 8, y2: p.y + 14 };
}
