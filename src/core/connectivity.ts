import { pinWorld, type PartDef, type PinDef, type Point, type Sheet } from './model';
import { distToSegment, pointOnSegment, samePoint, segmentsOf } from './geometry';

export interface NetPin {
  partId: string;
  pinName: string;
  pin: PinDef;
  point: Point;
}

export interface Net {
  id: number;
  name: string;
  width: number;
  pins: NetPin[];
  wires: string[];
  points: Point[];
  named: boolean;
}

export interface Netlist {
  nets: Net[];
  pinToNet: Map<string, number>;
  /** net id at a given wire point (for hit testing / probes) */
  pointToNet: Map<string, number>;
}

class UnionFind {
  private parent = new Map<string, string>();
  find(a: string): string {
    let p = this.parent.get(a);
    if (p === undefined) {
      this.parent.set(a, a);
      return a;
    }
    if (p === a) return a;
    p = this.find(p);
    this.parent.set(a, p);
    return p;
  }
  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export function pointKey(p: Point): string {
  return `${Math.round(p.x * 100) / 100},${Math.round(p.y * 100) / 100}`;
}

export function pinKey(partId: string, pinName: string): string {
  return `${partId}.${pinName}`;
}

interface WireInfo {
  net?: string;
  id: string;
  points: Point[];
  netName?: string;
}

export function buildNetlist(sheet: Sheet, defs: Map<string, PartDef>): Netlist {
  const uf = new UnionFind();
  const points = new Map<string, Point>();
  const pointNet = new Map<string, string | undefined>();
  const addPoint = (p: Point, ns?: string): string => {
    const k = ns ? `${ns}#${pointKey(p)}` : pointKey(p);
    pointNet.set(k, ns);
    if (!points.has(k)) points.set(k, { x: p.x, y: p.y });
    uf.find(k);
    return k;
  };

  const wires: WireInfo[] = sheet.wires
    .filter((w) => w.points.length >= 2)
    .map((w) => ({ id: w.id, net: w.net, points: w.points.map((p) => ({ x: p.x, y: p.y })), netName: w.netName }));

  const segs: { a: Point; b: Point; wireId: string; index: number; ka: string; kb: string; net?: string }[] = [];
  for (const w of wires) {
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = w.points[i];
      const b = w.points[i + 1];
      const ka = addPoint(a, w.net);
      const kb = addPoint(b, w.net);
      uf.union(ka, kb);
      segs.push({ a, b, wireId: w.id, index: i, ka, kb, net: w.net });
    }
  }

  // Pins: attach to every wire segment they touch.
  const netPins: NetPin[] = [];
  for (const part of sheet.parts) {
    const def = defs.get(part.defId);
    if (!def) continue;
    for (const pin of def.pins) {
      if (pin.hideName && pin.dir === 'power') {
        // still electrically connected
      }
      const p = pinWorld(part, pin);
      const pk = addPoint(p);
      netPins.push({ partId: part.id, pinName: pin.name, pin, point: p });
      for (const s of segs) {
        if (pointOnSegment(p, s.a, s.b, 0.8)) uf.union(pk, s.ka);
      }
    }
  }

  // explicit pin-to-pin links (expanded user-made parts)
  if (sheet.links?.length) {
    const byId = new Map(sheet.parts.map((p) => [p.id, p]));
    const pinPoint = (ref: { part: string; pin: string }): Point | null => {
      const part = byId.get(ref.part);
      const def = part ? defs.get(part.defId) : undefined;
      const pin = def?.pins.find((q) => q.name === ref.pin);
      return part && pin ? pinWorld(part, pin) : null;
    };
    for (const l of sheet.links) {
      const a = pinPoint(l.a);
      const b = pinPoint(l.b);
      if (a && b) uf.union(addPoint(a), addPoint(b));
    }
  }

  // T-junctions: a wire vertex lying on another wire's segment connects.
  for (const [k, p] of points) {
    for (const s of segs) {
      if (pointsEqual(p, s.a) || pointsEqual(p, s.b)) continue;
      const pn = pointNet.get(k);
      if (pn !== undefined && s.net !== undefined && pn !== s.net) continue; // different imported nets do not touch
      if (pointOnSegment(p, s.a, s.b, 0.8)) uf.union(k, s.ka);
    }
  }

  // Group roots -> nets.
  const rootToNet = new Map<string, Net>();
  const pinToNet = new Map<string, number>();
  const pointToNet = new Map<string, number>();

  const ensureNet = (root: string): Net => {
    let n = rootToNet.get(root);
    if (!n) {
      n = {
        id: rootToNet.size,
        name: '',
        width: 1,
        pins: [],
        wires: [],
        points: [],
        named: false,
      };
      rootToNet.set(root, n);
    }
    return n;
  };

  for (const [k] of points) {
    const root = uf.find(k);
    ensureNet(root);
  }

  for (const pin of netPins) {
    const root = uf.find(pointKey(pin.point));
    const net = ensureNet(root);
    net.pins.push(pin);
    pinToNet.set(pinKey(pin.partId, pin.pinName), net.id);
    net.width = Math.max(net.width, pin.pin.width ?? 1);
  }

  for (const w of wires) {
    const root = uf.find(w.net ? `${w.net}#${pointKey(w.points[0])}` : pointKey(w.points[0]));
    const net = ensureNet(root);
    if (!net.wires.includes(w.id)) net.wires.push(w.id);
    for (const p of w.points) {
      net.points.push(p);
      pointToNet.set(pointKey(p), net.id);
    }
    if (w.netName && !net.named) {
      net.name = w.netName;
      net.named = true;
    }
  }

  // Explicit net labels attach to the nearest wire point/segment.
  for (const label of sheet.labels) {
    if (label.kind !== 'net' || !label.text.trim()) continue;
    let found: Net | undefined;
    for (const s of segs) {
      if (distToSegment(label, s.a, s.b) <= 6) {
        const root = uf.find(s.ka);
        found = ensureNet(root);
        break;
      }
    }
    if (found && !found.named) {
      found.name = label.text.trim();
      found.named = true;
    }
  }

  const nets = [...rootToNet.values()];
  // Assign fallback names in stable order.
  let unnamed = 0;
  for (const net of nets) {
    if (!net.name) net.name = `N${++unnamed}`;
  }

  // De-duplicate points per net.
  for (const net of nets) {
    const seen = new Set<string>();
    net.points = net.points.filter((p) => {
      const k = pointKey(p);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  return { nets, pinToNet, pointToNet };
}

function pointsEqual(a: Point, b: Point): boolean {
  return samePoint(a, b);
}

/** Find the net id at a canvas point (pin or wire). */
export function netAtPoint(netlist: Netlist, p: Point, radius = 6): number | null {
  for (const net of netlist.nets) {
    for (const pin of net.pins) {
      if (samePoint(pin.point, p)) return net.id;
    }
    for (const q of net.points) {
      if (Math.hypot(q.x - p.x, q.y - p.y) <= radius) return net.id;
    }
  }
  return null;
}
