import type { BodyDef, PartDef, PinDef, Point } from '../model';

export function gateBounds(body: Extract<BodyDef, { kind: 'gate' }>, pins?: PinDef[]) {
  const w = body.width;
  const h = body.height;
  const left = body.left ?? 70;
  const right = body.right ?? w - 100;
  let top = body.top ?? 10;
  let bottom = body.bottom ?? h - 10;
  if (body.shape === 'not' || body.shape === 'buffer') {
    // inverter / buffer: equilateral triangle centred between the pins (also for imported symbols)
    const side = Math.min(bottom - top, 200);
    const len = side * 0.866;
    // centre between the real pins (imported symbols are wider than their pin span)
    const xs = pins?.map((p) => p.x) ?? [];
    const ys = pins?.map((p) => p.y) ?? [];
    const cy = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : (top + bottom) / 2;
    top = cy - side / 2;
    bottom = cy + side / 2;
    const l = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 - len / 2 : Math.max(0, (w - len) / 2);
    return { left: l, right: l + len, top, bottom, bubbleX: l + len, bubbleY: cy, bubbleR: 10 };
  }
  return { left, right, top, bottom, bubbleX: right, bubbleY: top + (bottom - top) / 2, bubbleR: 10 };
}

export function gatePath(body: Extract<BodyDef, { kind: 'gate' }>, pins?: PinDef[]): string {
  const { left, right, top, bottom } = gateBounds(body, pins);
  const h = bottom - top;
  const cy = (top + bottom) / 2;
  if (body.shape === 'and') {
    // very tall gates (NAND-16) get an elliptical nose instead of a semicircle wider than the body
    const rx = Math.min(h / 2, (right - left) * 0.5);
    const ry = h / 2;
    return `M ${left} ${top} L ${right - rx} ${top} A ${rx} ${ry} 0 0 1 ${right - rx} ${bottom} L ${left} ${bottom} Z`;
  }
  if (body.shape === 'or' || body.shape === 'xor') {
    const dx = body.shape === 'xor' ? 12 : 0;
    const w = right - left;
    const k = (f: number) => Math.min(h, w * 1.3) * f; // horizontal offsets must not scale with very tall gates
    return [
      `M ${left + dx} ${top}`,
      `C ${left + k(0.55)} ${top} ${right - k(0.28)} ${top + h * 0.18} ${right} ${cy}`,
      `C ${right - k(0.28)} ${bottom - h * 0.18} ${left + k(0.55)} ${bottom} ${left + dx} ${bottom}`,
      `C ${left + k(0.3)} ${bottom - h * 0.2} ${left + k(0.3)} ${top + h * 0.2} ${left + dx} ${top}`,
      'Z',
    ].join(' ');
  }
  // not / buffer triangle
  return `M ${left} ${top} L ${left} ${bottom} L ${right} ${cy} Z`;
}

/** x of a cubic bezier at the parameter where its y equals `y` (curves here are monotonic in y) */
function bezierXAtY(p0: Point, p1: Point, p2: Point, p3: Point, y: number): number {
  let lo = 0;
  let hi = 1;
  const inc = p3.y > p0.y;
  const at = (t: number, a: number, b: number, c: number, d: number) => {
    const u = 1 - t;
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  };
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const yy = at(mid, p0.y, p1.y, p2.y, p3.y);
    if (yy < y === inc) lo = mid;
    else hi = mid;
  }
  const t = (lo + hi) / 2;
  return at(t, p0.x, p1.x, p2.x, p3.x);
}

/** point on the body edge for a pin (where the stub ends / bubble sits) */
export function bodyEdge(def: PartDef, pin: PinDef): Point {
  const b = def.body;
  if (b.kind === 'gate') {
    const g = gateBounds(b, def.pins);
    if (pin.dir === 'out' || pin.x >= g.right) return { x: g.right, y: pin.y };
    if (pin.x <= g.left) {
      // OR / XOR have a concave back: the input stub must reach the curve, not the bounding box
      if (b.shape === 'or' || b.shape === 'xor') {
        const h = g.bottom - g.top;
        const w = g.right - g.left;
        const k = (f: number) => Math.min(h, w * 1.3) * f;
        const dx = b.shape === 'xor' ? 12 : 0;
        const y = Math.min(g.bottom, Math.max(g.top, pin.y));
        const back = bezierXAtY(
          { x: g.left + dx, y: g.bottom },
          { x: g.left + k(0.3), y: g.bottom - h * 0.2 },
          { x: g.left + k(0.3), y: g.top + h * 0.2 },
          { x: g.left + dx, y: g.top },
          y,
        );
        // the extra XOR arc sits further left and is what the stubs touch
        if (b.shape === 'xor') {
          const outer = bezierXAtY(
            { x: g.left - 22, y: g.top },
            { x: g.left + 40, y: g.top + 10 },
            { x: g.left + 40, y: g.bottom - 10 },
            { x: g.left - 22, y: g.bottom },
            y,
          );
          return { x: outer, y: pin.y };
        }
        return { x: back, y: pin.y };
      }
      return { x: g.left, y: pin.y };
    }
    return { x: Math.max(g.left, Math.min(g.right, pin.x)), y: pin.y };
  }
  if (b.kind === 'rect') {
    const x0 = b.x ?? 0;
    const y0 = b.y ?? 0;
    if (pin.x < x0) return { x: x0, y: pin.y };
    if (pin.x > x0 + b.width) return { x: x0 + b.width, y: pin.y };
    if (pin.y < y0) return { x: pin.x, y: y0 };
    if (pin.y > y0 + b.height) return { x: pin.x, y: y0 + b.height };
    return { x: pin.x, y: pin.y };
  }
  // generic shape: closest side of the declared body box
  const cx = b.width / 2;
  const cy = b.height / 2;
  const dx = pin.x - cx;
  const dy = pin.y - cy;
  if (Math.abs(dx / (b.width || 1)) > Math.abs(dy / (b.height || 1))) {
    return { x: dx > 0 ? b.width : 0, y: pin.y };
  }
  return { x: pin.x, y: dy > 0 ? b.height : 0 };
}

export function bodyBox(def: PartDef): { x: number; y: number; w: number; h: number } {
  const b = def.body;
  if (b.kind === 'gate') {
    const g = gateBounds(b, def.pins);
    return { x: g.left, y: g.top, w: g.right - g.left, h: g.bottom - g.top };
  }
  if (b.kind === 'rect') return { x: b.x ?? 0, y: b.y ?? 0, w: b.width, h: b.height };
  return { x: 0, y: 0, w: b.width, h: b.height };
}

export function isInputPin(pin: PinDef): boolean {
  return pin.dir === 'in';
}
