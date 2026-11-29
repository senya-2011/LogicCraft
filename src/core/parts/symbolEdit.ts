import type { DrawPrim, PartDef, PinDef } from '../model';
import { gatePath } from './render';

/**
 * Pure helpers of the symbol editor: geometry of drawing primitives, editing of the pins and the
 * conversion of any part into an editable "shape" symbol. The UI (src/ui/SymbolEditor.tsx) only calls these.
 */
export const DEFAULT_SW = 2.2;
export const GRID = 10;

export const snap = (v: number, g = GRID) => Math.round(v / g) * g;

const rad = (d: number) => (d * Math.PI) / 180;
const norm360 = (a: number) => ((a % 360) + 360) % 360;

/** SVG path of an arc primitive; the large-arc flag follows the real angle (the old code always drew the short way) */
export function arcPath(p: Extract<DrawPrim, { t: 'arc' }>): string {
  const sweep = norm360(p.a2 - p.a1) || 360;
  const a2 = sweep >= 359.999 ? p.a1 + 359.9 : p.a2;
  const x1 = p.cx + p.r * Math.cos(rad(p.a1));
  const y1 = p.cy + p.r * Math.sin(rad(p.a1));
  const x2 = p.cx + p.r * Math.cos(rad(a2));
  const y2 = p.cy + p.r * Math.sin(rad(a2));
  return `M ${r2(x1)} ${r2(y1)} A ${p.r} ${p.r} 0 ${sweep > 180 ? 1 : 0} 1 ${r2(x2)} ${r2(y2)}`;
}
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function textWidth(p: Extract<DrawPrim, { t: 'text' }>): number {
  return p.text.length * (p.size ?? 20) * 0.6;
}

export function primBox(p: DrawPrim): Box {
  switch (p.t) {
    case 'line':
      return { x1: Math.min(p.x1, p.x2), y1: Math.min(p.y1, p.y2), x2: Math.max(p.x1, p.x2), y2: Math.max(p.y1, p.y2) };
    case 'poly': {
      const xs = p.pts.map((q) => q[0]);
      const ys = p.pts.map((q) => q[1]);
      return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
    }
    case 'rect':
      return { x1: p.x, y1: p.y, x2: p.x + p.w, y2: p.y + p.h };
    case 'circle':
    case 'arc':
      return { x1: p.cx - p.r, y1: p.cy - p.r, x2: p.cx + p.r, y2: p.cy + p.r };
    case 'ellipse':
      return { x1: p.cx - p.rx, y1: p.cy - p.ry, x2: p.cx + p.rx, y2: p.cy + p.ry };
    case 'text': {
      const w = textWidth(p);
      const size = p.size ?? 20;
      const x1 = p.anchor === 'middle' ? p.x - w / 2 : p.anchor === 'end' ? p.x - w : p.x;
      return { x1, y1: p.y - size, x2: x1 + w, y2: p.y + size * 0.25 };
    }
  }
}

/** move a primitive; returns a new object */
export function movePrim(p: DrawPrim, dx: number, dy: number): DrawPrim {
  switch (p.t) {
    case 'line':
      return { ...p, x1: p.x1 + dx, y1: p.y1 + dy, x2: p.x2 + dx, y2: p.y2 + dy };
    case 'poly':
      return { ...p, pts: p.pts.map(([x, y]) => [x + dx, y + dy] as [number, number]) };
    case 'rect':
    case 'text':
      return { ...p, x: p.x + dx, y: p.y + dy };
    default:
      return { ...p, cx: p.cx + dx, cy: p.cy + dy };
  }
}

/** distance from a point to the primitive's outline (0 inside a filled shape), for picking with the mouse */
export function hitDistance(p: DrawPrim, x: number, y: number): number {
  const segDist = (ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
  };
  const filled = (p.t === 'rect' || p.t === 'circle' || p.t === 'ellipse' || p.t === 'poly') && (p as { fill?: string }).fill !== 'none';
  switch (p.t) {
    case 'line':
      return segDist(p.x1, p.y1, p.x2, p.y2);
    case 'poly': {
      let d = Infinity;
      const n = p.pts.length;
      for (let i = 0; i < n - (p.close === false ? 1 : 0); i++) {
        const a = p.pts[i];
        const b = p.pts[(i + 1) % n];
        d = Math.min(d, segDist(a[0], a[1], b[0], b[1]));
      }
      if (filled && p.close !== false && pointInPoly(p.pts, x, y)) return 0;
      return d;
    }
    case 'rect': {
      const inside = x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h;
      if (filled && inside) return 0;
      return Math.min(segDist(p.x, p.y, p.x + p.w, p.y), segDist(p.x + p.w, p.y, p.x + p.w, p.y + p.h), segDist(p.x + p.w, p.y + p.h, p.x, p.y + p.h), segDist(p.x, p.y + p.h, p.x, p.y));
    }
    case 'circle': {
      const d = Math.hypot(x - p.cx, y - p.cy);
      return filled && d <= p.r ? 0 : Math.abs(d - p.r);
    }
    case 'ellipse': {
      if (filled && Math.hypot((x - p.cx) / (p.rx || 1), (y - p.cy) / (p.ry || 1)) <= 1) return 0;
      let d = Infinity;
      for (let k = 0; k < 64; k++) {
        const a = (k / 64) * 2 * Math.PI;
        const b2 = ((k + 1) / 64) * 2 * Math.PI;
        d = Math.min(d, segDist(p.cx + p.rx * Math.cos(a), p.cy + p.ry * Math.sin(a), p.cx + p.rx * Math.cos(b2), p.cy + p.ry * Math.sin(b2)));
      }
      return d;
    }
    case 'arc': {
      const ang = norm360((Math.atan2(y - p.cy, x - p.cx) * 180) / Math.PI);
      const sweep = norm360(p.a2 - p.a1) || 360;
      if (norm360(ang - p.a1) <= sweep) return Math.abs(Math.hypot(x - p.cx, y - p.cy) - p.r);
      const e1 = Math.hypot(x - (p.cx + p.r * Math.cos(rad(p.a1))), y - (p.cy + p.r * Math.sin(rad(p.a1))));
      const e2 = Math.hypot(x - (p.cx + p.r * Math.cos(rad(p.a2))), y - (p.cy + p.r * Math.sin(rad(p.a2))));
      return Math.min(e1, e2);
    }
    case 'text': {
      const b = primBox(p);
      return x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2 ? 0 : Math.hypot(Math.max(b.x1 - x, 0, x - b.x2), Math.max(b.y1 - y, 0, y - b.y2));
    }
  }
}

function pointInPoly(pts: [number, number][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** the topmost primitive under the point within `tol` units, or -1 */
export function pickPrim(prims: DrawPrim[], x: number, y: number, tol = 8): number {
  for (let i = prims.length - 1; i >= 0; i--) if (hitDistance(prims[i], x, y) <= tol) return i;
  return -1;
}

/** the box that contains the drawing and every pin; used to size the symbol */
export function symbolBounds(prims: DrawPrim[], pins: PinDef[]): Box {
  const boxes = [...prims.map(primBox), ...pins.map((p) => ({ x1: p.x, y1: p.y, x2: p.x, y2: p.y }))];
  if (!boxes.length) return { x1: 0, y1: 0, x2: 100, y2: 100 };
  return { x1: Math.min(...boxes.map((b) => b.x1)), y1: Math.min(...boxes.map((b) => b.y1)), x2: Math.max(...boxes.map((b) => b.x2)), y2: Math.max(...boxes.map((b) => b.y2)) };
}

/** every primitive of the symbol in one editable list; a gate or a rectangular body is converted */
export function primsOfDef(def: PartDef): DrawPrim[] {
  const b = def.body;
  if (b.kind === 'shape') return JSON.parse(JSON.stringify(b.prims));
  if (b.kind === 'rect') {
    const x = b.x ?? 0;
    const y = b.y ?? 0;
    const out: DrawPrim[] = [{ t: 'rect', x, y, w: b.width, h: b.height, r: b.rounded ? 14 : 0, fill: '#fffdf7' }];
    const label = b.label ?? def.name;
    if (label) out.push({ t: 'text', x: x + b.width / 2, y: y + b.height / 2 + 7, text: label, size: Math.min(28, Math.max(14, (b.width - 30) / Math.max(label.length * 0.6, 1))), anchor: 'middle' });
    return out;
  }
  // gate: the outline path is sampled into a polygon (M/L/Q/C/A/Z are flattened)
  const pts = flattenPath(gatePath(b, def.pins));
  const out: DrawPrim[] = pts.length > 2 ? [{ t: 'poly', pts, close: true, fill: '#fffdf7' }] : [{ t: 'rect', x: 0, y: 0, w: b.width, h: b.height, fill: '#fffdf7' }];
  return out;
}

/** crude flattening of an SVG path into points (good enough to turn a gate outline into an editable polygon) */
export function flattenPath(d: string): [number, number][] {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const pts: [number, number][] = [];
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    else if (!cmd || cmd.toUpperCase() === 'Z') break;
    const rel = cmd === cmd.toLowerCase();
    const up = cmd.toUpperCase();
    if (up === 'Z') continue;
    if (up === 'M' || up === 'L') {
      const x = num();
      const y = num();
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      pts.push([r2(cx), r2(cy)]);
    } else if (up === 'H') {
      const x = num();
      cx = rel ? cx + x : x;
      pts.push([r2(cx), r2(cy)]);
    } else if (up === 'V') {
      const y = num();
      cy = rel ? cy + y : y;
      pts.push([r2(cx), r2(cy)]);
    } else if (up === 'Q' || up === 'C') {
      const need = up === 'Q' ? 4 : 6;
      const v: number[] = [];
      for (let k = 0; k < need; k++) v.push(num());
      const at = (k: number): [number, number] => [rel ? cx + v[k] : v[k], rel ? cy + v[k + 1] : v[k + 1]];
      const ctrl: [number, number][] = [[cx, cy]];
      for (let k = 0; k < need; k += 2) ctrl.push(at(k));
      for (let st = 1; st <= 6; st++) {
        const t = st / 6;
        const u = 1 - t;
        const [a0, a1, a2, a3] = ctrl;
        const x = ctrl.length === 3 ? u * u * a0[0] + 2 * u * t * a1[0] + t * t * a2[0] : u * u * u * a0[0] + 3 * u * u * t * a1[0] + 3 * u * t * t * a2[0] + t * t * t * a3[0];
        const y = ctrl.length === 3 ? u * u * a0[1] + 2 * u * t * a1[1] + t * t * a2[1] : u * u * u * a0[1] + 3 * u * u * t * a1[1] + 3 * u * t * t * a2[1] + t * t * t * a3[1];
        pts.push([r2(x), r2(y)]);
      }
      const end = ctrl[ctrl.length - 1];
      cx = end[0];
      cy = end[1];
    } else if (up === 'A') {
      let rx = Math.abs(num());
      let ry = Math.abs(num());
      num();
      const large = num();
      const sweep = num();
      const x = num();
      const y = num();
      const ex = rel ? cx + x : x;
      const ey = rel ? cy + y : y;
      for (const q of arcPoints(cx, cy, ex, ey, rx, ry, large === 1, sweep === 1)) pts.push(q);
      rx = ry = 0;
      cx = ex;
      cy = ey;
    } else {
      i++;
    }
  }
  return pts;
}

/** points along an SVG elliptical arc (no x-axis rotation), end point included */
export function arcPoints(x1: number, y1: number, x2: number, y2: number, rxIn: number, ryIn: number, large: boolean, sweep: boolean, steps = 12): [number, number][] {
  let rx = rxIn;
  let ry = ryIn;
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[r2(x2), r2(y2)]];
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const lam = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
  if (lam > 1) {
    rx *= Math.sqrt(lam);
    ry *= Math.sqrt(lam);
  }
  const num = rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx;
  const den = rx * rx * dy * dy + ry * ry * dx * dx;
  const co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (co * rx * dy) / ry;
  const cyp = (-co * ry * dx) / rx;
  const ccx = cxp + (x1 + x2) / 2;
  const ccy = cyp + (y1 + y2) / 2;
  const a1 = Math.atan2((y1 - ccy) / ry, (x1 - ccx) / rx);
  let da = Math.atan2((y2 - ccy) / ry, (x2 - ccx) / rx) - a1;
  if (sweep && da < 0) da += 2 * Math.PI;
  if (!sweep && da > 0) da -= 2 * Math.PI;
  const out: [number, number][] = [];
  for (let k = 1; k <= steps; k++) {
    const a = a1 + (da * k) / steps;
    out.push([r2(ccx + rx * Math.cos(a)), r2(ccy + ry * Math.sin(a))]);
  }
  return out;
}

/** the part as an editable shape symbol: same pins and behaviour, body replaced by drawing primitives */
export function toShapeDef(def: PartDef): PartDef {
  if (def.body.kind === 'shape') return JSON.parse(JSON.stringify(def));
  const prims = primsOfDef(def);
  const pins = JSON.parse(JSON.stringify(def.pins)) as PinDef[];
  const b = symbolBounds(prims, pins);
  const body = def.body;
  const width = body.kind === 'rect' ? (body.x ?? 0) + body.width : Math.max(b.x2, 0);
  const height = body.kind === 'rect' ? (body.y ?? 0) + body.height : Math.max(b.y2, 0);
  return { ...JSON.parse(JSON.stringify(def)), body: { kind: 'shape', width, height, prims } };
}

/** put the body size and the pin stubs in line with the drawing after an edit */
export function normalizeShapeDef(def: PartDef): PartDef {
  if (def.body.kind !== 'shape') return def;
  const b = symbolBounds(def.body.prims, def.pins);
  return { ...def, body: { ...def.body, width: Math.max(def.body.width, Math.ceil(b.x2)), height: Math.max(def.body.height, Math.ceil(b.y2)) } };
}

/** a rectangular automatic symbol for the pins of `def`: inputs on the left, outputs on the right, name in the middle */
export function autoSymbol(def: PartDef): PartDef {
  const ins = def.pins.filter((p) => p.dir === 'in');
  const outs = def.pins.filter((p) => p.dir !== 'in');
  const longest = Math.max(def.name.length * 0.7, ...def.pins.map((p) => p.name.length));
  const width = Math.max(220, 60 + longest * 34);
  const pins = [
    ...ins.map((p, i) => ({ ...p, x: -70, y: 70 + i * 80 })),
    ...outs.map((p, i) => ({ ...p, x: width + 70, y: 70 + i * 80 })),
  ];
  const height = Math.max(160, Math.max(ins.length, outs.length, 1) * 80 + 60);
  return { ...def, pins, body: { kind: 'rect', width, height, label: def.name, rounded: false } };
}

/** a free pin name: `base`, then `base2`, `base3`… */
export function uniquePinName(pins: PinDef[], base = 'P'): string {
  const names = new Set(pins.map((p) => p.name));
  if (!names.has(base)) return base;
  for (let i = 2; ; i++) if (!names.has(base + i)) return base + i;
}

/** error text when the pins cannot be saved (empty or repeated names), else null */
export function validatePins(pins: PinDef[]): string | null {
  const seen = new Set<string>();
  for (const p of pins) {
    if (!p.name.trim()) return 'A pin has no name';
    if (seen.has(p.name)) return `Pin name “${p.name}” is used twice`;
    seen.add(p.name);
  }
  return null;
}

/** rename a pin and keep every behaviour reference to it (clock, clear, enable… pin names) in step */
export function renamePin(def: PartDef, from: string, to: string): PartDef {
  const behavior = { ...def.behavior } as Record<string, unknown>;
  for (const [k, v] of Object.entries(behavior)) if (typeof v === 'string' && v === from && /Pin$|Name$/.test(k)) behavior[k] = to;
  return { ...def, pins: def.pins.map((p) => (p.name === from ? { ...p, name: to } : p)), behavior: behavior as unknown as PartDef['behavior'] };
}
