import { clone, partBBox, pinWorld, uid, type BBox, type PartDef, type PinDef, type Point, type Project, type Sheet } from '../model';
import { pointOnSegment, simplifyPath } from '../geometry';
import { routeAvoiding } from '../route';
import { buildNetlist } from '../connectivity';
import { BUILTIN_MAP } from './library';
import { portName } from '../sim/flatten';

export interface PortInfo {
  name: string;
  /** 'in' enters the circuit (drawn on the left), 'out' leaves it (right) */
  dir: 'in' | 'out' | 'inout';
  y: number;
  x: number;
}

/** the Port parts of a circuit, top to bottom */
export function listPorts(sheet: Sheet, defs: Map<string, PartDef>): PortInfo[] {
  const ports: PortInfo[] = [];
  for (const p of sheet.parts) {
    const d = defs.get(p.defId);
    if (d?.behavior.kind !== 'port') continue;
    ports.push({ name: portName(p), dir: d.id === 'Port In' ? 'in' : d.id === 'Port Out' ? 'out' : 'inout', y: p.y, x: p.x });
  }
  return ports.sort((a, b) => a.y - b.y || a.x - b.x);
}

export interface MakePartOptions {
  name: string;
  category?: string;
  description?: string;
  libId?: string;
}

/** custom (non-builtin) definitions used by a sheet, so the part is self-contained */
export function usedCustomDefs(sheet: Sheet, defs: Map<string, PartDef>): PartDef[] {
  const out = new Map<string, PartDef>();
  for (const p of sheet.parts) {
    const d = defs.get(p.defId);
    if (d && !BUILTIN_MAP.has(d.id)) out.set(d.id, d);
  }
  return [...out.values()];
}

export function refPrefixFor(name: string): string {
  const letters = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return (letters.slice(0, 4) || 'U').replace(/^\d+/, 'U');
}

/** Auto-generated symbol: a box with the inputs on the left and the outputs on the right. */
export function autoSymbolPins(ports: PortInfo[], width: number): { pins: PinDef[]; height: number } {
  const left = ports.filter((p) => p.dir === 'in');
  const right = ports.filter((p) => p.dir !== 'in');
  const pins: PinDef[] = [];
  left.forEach((p, i) => pins.push({ name: p.name, x: -70, y: 70 + i * 80, dir: 'in' }));
  right.forEach((p, i) => pins.push({ name: p.name, x: width + 70, y: 70 + i * 80, dir: p.dir === 'inout' ? 'inout' : 'out' }));
  const rows = Math.max(left.length, right.length, 1);
  return { pins, height: Math.max(160, rows * 80 + 60) };
}

/**
 * Build a user-made part from the circuit on `sheet`. Returns an error string when the circuit has no
 * ports, a port has no name, or two ports share a name.
 */
export function makeSubcircuitDef(sheet: Sheet, defs: Map<string, PartDef>, opts: MakePartOptions): PartDef | string {
  const ports = listPorts(sheet, defs);
  if (!ports.length) return 'В схеме нет портов: добавьте детали Port In / Port Out (палитра «Порты»).';
  const names = new Set<string>();
  for (const p of ports) {
    if (!p.name) return 'У одного из портов нет имени (двойной клик по порту → Value / label → name).';
    if (names.has(p.name)) return `Имя порта «${p.name}» повторяется.`;
    names.add(p.name);
  }
  const width = Math.max(220, 60 + Math.max(...ports.map((p) => p.name.length), opts.name.length * 0.8) * 34);
  const { pins, height } = autoSymbolPins(ports, width);
  const inner = clone(sheet);
  inner.labels = inner.labels.filter((l) => l.kind === 'text' || l.kind === 'net');
  return {
    id: `part:${uid('def')}`,
    name: opts.name,
    category: opts.category ?? 'Мои детали',
    prefix: refPrefixFor(opts.name),
    pins,
    body: { kind: 'rect', width, height, label: opts.name, rounded: false },
    behavior: { kind: 'subcircuit' },
    description: opts.description ?? opts.name,
    source: 'subcircuit',
    libId: opts.libId,
    inner: { sheet: inner, defs: clone(usedCustomDefs(sheet, defs)) },
  };
}

/**
 * New definition after the circuit inside a part was edited. The symbol is kept when the ports did not
 * change (so a customised symbol survives); otherwise it is regenerated from the ports.
 */
export function updateSubcircuitDef(old: PartDef, sheet: Sheet, defs: Map<string, PartDef>): PartDef | string {
  const ports = listPorts(sheet, defs);
  if (!ports.length) return 'В схеме не осталось портов.';
  const names = new Set<string>();
  for (const p of ports) {
    if (!p.name) return 'У одного из портов нет имени.';
    if (names.has(p.name)) return `Имя порта «${p.name}» повторяется.`;
    names.add(p.name);
  }
  const same =
    ports.length === old.pins.length &&
    ports.every((p) => {
      const pin = old.pins.find((q) => q.name === p.name);
      return !!pin && (p.dir === 'in' ? pin.dir === 'in' : pin.dir !== 'in');
    });
  const inner = clone(sheet);
  const innerDefs = clone(usedCustomDefs(sheet, defs));
  if (same) return { ...old, inner: { sheet: inner, defs: innerDefs } };
  const width = old.body.kind === 'rect' ? old.body.width : 220;
  const { pins, height } = autoSymbolPins(ports, width);
  return { ...old, pins, body: { kind: 'rect', width, height, label: old.name, rounded: false }, inner: { sheet: inner, defs: innerDefs } };
}

/**
 * Replace a user-made part on `sheet` by the circuit inside it. The inner circuit is placed where the
 * part was; the Port parts disappear and the wires that were attached to the part's pins are joined to
 * the places where the ports were. Returns ids of the new items (to select them) or an error text.
 */
export function expandPart(project: Project, sheet: Sheet, defs: Map<string, PartDef>, partId: string): string[] | string {
  const part = sheet.parts.find((p) => p.id === partId);
  const def = part ? defs.get(part.defId) : undefined;
  if (!part || !def?.inner) return 'Эта деталь не содержит схемы.';
  const inner = clone(def.inner);
  const innerDefs = new Map<string, PartDef>([...defs, ...inner.defs.map((d): [string, PartDef] => [d.id, d])]);

  // position: centre of the inner circuit goes to the centre of the part
  const boxes: BBox[] = [];
  for (const ip of inner.sheet.parts) {
    const d = innerDefs.get(ip.defId);
    if (d && d.behavior.kind !== 'port') boxes.push(partBBox(ip, d));
  }
  for (const w of inner.sheet.wires) for (const q of w.points) boxes.push({ x1: q.x, y1: q.y, x2: q.x, y2: q.y });
  const innerBox = boxes.length
    ? { x1: Math.min(...boxes.map((b) => b.x1)), y1: Math.min(...boxes.map((b) => b.y1)), x2: Math.max(...boxes.map((b) => b.x2)), y2: Math.max(...boxes.map((b) => b.y2)) }
    : { x1: 0, y1: 0, x2: 0, y2: 0 };
  const pb = partBBox(part, def);
  const w = innerBox.x2 - innerBox.x1;
  const h = innerBox.y2 - innerBox.y1;
  // 1) in place: the centre of the circuit goes to the centre of the part, if there is room for it
  let gx = Math.round(((pb.x1 + pb.x2) / 2 - (innerBox.x1 + innerBox.x2) / 2) / 10) * 10;
  let gy = Math.round(((pb.y1 + pb.y2) / 2 - (innerBox.y1 + innerBox.y2) / 2) / 10) * 10;
  const others = contentBoxes(sheet, defs, partId);
  const target: BBox = { x1: innerBox.x1 + gx - 80, y1: innerBox.y1 + gy - 80, x2: innerBox.x2 + gx + 80, y2: innerBox.y2 + gy + 80 };
  let placedBelow = false;
  if (others.some((o) => boxesOverlap(o, target))) {
    // 2) otherwise just below everything on the sheet, so nothing can touch by accident
    const all = others.length
      ? { x1: Math.min(...others.map((o) => o.x1)), y2: Math.max(...others.map((o) => o.y2)) }
      : { x1: pb.x1, y2: pb.y2 };
    gx = Math.round((all.x1 - innerBox.x1) / 10) * 10;
    gy = Math.round((all.y2 + 400 - innerBox.y1) / 10) * 10;
    placedBelow = true;
  }
  void w;
  void h;
  const move = (p: Point): Point => ({ x: p.x + gx, y: p.y + gy });

  const ns = uid('x');
  const created: string[] = [];
  const portSpots: { name: string; point: Point; left: boolean }[] = [];
  for (const ip of inner.sheet.parts) {
    const d = innerDefs.get(ip.defId);
    if (d?.behavior.kind === 'port') {
      portSpots.push({ name: portName(ip), point: move(pinWorld(ip, d.pins[0])), left: d.id === 'Port In' });
      continue;
    }
    const id = uid('part');
    sheet.parts.push({ ...ip, id, x: ip.x + gx, y: ip.y + gy, ref: `${part.ref}.${ip.ref}`, props: { ...ip.props } });
    created.push(id);
  }
  for (const w of inner.sheet.wires) {
    const id = uid('w');
    sheet.wires.push({ ...w, id, net: w.net ? `${ns}:${w.net}` : undefined, points: w.points.map(move) });
    created.push(id);
  }
  // The part goes away first, so its pins are not obstacles any more.
  sheet.parts = sheet.parts.filter((p) => p.id !== partId);
  // join each pin to its port; the route must not touch anything else, otherwise it would short two nets
  const obstaclePins: Point[] = [];
  for (const q of sheet.parts) {
    const qd = defs.get(q.defId) ?? innerDefs.get(q.defId);
    if (qd) for (const pn of qd.pins) obstaclePins.push(pinWorld(q, pn));
  }
  const bad: string[] = [];
  portSpots.forEach((sp) => {
    const pin = def.pins.find((q) => q.name === sp.name);
    if (!pin) return;
    const a = pinWorld(part, pin);
    const route = routeAvoiding(a, sp.point, sheet, obstaclePins) ?? findCleanRoute(a, sp.point, sp.left, sheet, obstaclePins);
    if (!route) bad.push(sp.name);
    const pts = route ?? simplifyPath([a, { x: sp.point.x, y: a.y }, sp.point]);
    if (pts.length >= 2) {
      const id = uid('w');
      sheet.wires.push({ id, points: pts });
      created.push(id);
    }
  });
  if (bad.length) created.push(`warn:${bad.join(',')}`);
  if (placedBelow) created.push('note:below');
  for (const d of inner.defs) if (!project.customDefs.some((c) => c.id === d.id) && !BUILTIN_MAP.has(d.id)) project.customDefs.push(d);
  return created;
}


/** true when the polyline touches no other wire or pin except at its two ends */
function routeIsClean(route: Point[], a: Point, b: Point, sheet: Sheet, pins: Point[]): boolean {
  const at = (p: Point, q: Point) => Math.abs(p.x - q.x) < 0.5 && Math.abs(p.y - q.y) < 0.5;
  for (let i = 0; i + 1 < route.length; i++) {
    const p = route[i];
    const q = route[i + 1];
    for (const pin of pins) {
      if (at(pin, a) || at(pin, b)) continue;
      if (pointOnSegment(pin, p, q, 0.8)) return false;
    }
    for (const w of sheet.wires) {
      for (let j = 0; j + 1 < w.points.length; j++) {
        const u = w.points[j];
        const v = w.points[j + 1];
        // another wire's vertex on our segment, or our (inner) vertex on its segment: a T-junction
        for (const vert of [u, v]) if (!at(vert, a) && !at(vert, b) && pointOnSegment(vert, p, q, 0.8)) return false;
        if (i > 0 && pointOnSegment(p, u, v, 0.8)) return false;
        if (i + 2 < route.length && pointOnSegment(q, u, v, 0.8)) return false;
        // collinear overlap of positive length
        const horiz = Math.abs(p.y - q.y) < 0.5 && Math.abs(u.y - v.y) < 0.5 && Math.abs(p.y - u.y) < 0.5;
        const vert2 = Math.abs(p.x - q.x) < 0.5 && Math.abs(u.x - v.x) < 0.5 && Math.abs(p.x - u.x) < 0.5;
        if (horiz) {
          const lo = Math.max(Math.min(p.x, q.x), Math.min(u.x, v.x));
          const hi = Math.min(Math.max(p.x, q.x), Math.max(u.x, v.x));
          if (hi - lo > 0.5 && !(at(u, a) || at(v, a) || at(u, b) || at(v, b))) return false;
        } else if (vert2) {
          const lo = Math.max(Math.min(p.y, q.y), Math.min(u.y, v.y));
          const hi = Math.min(Math.max(p.y, q.y), Math.max(u.y, v.y));
          if (hi - lo > 0.5 && !(at(u, a) || at(v, a) || at(u, b) || at(v, b))) return false;
        }
      }
    }
  }
  return true;
}

/** an orthogonal route from the part's pin `a` to the port point `b` that leaves the port from its outer side */
function findCleanRoute(a: Point, b: Point, left: boolean, sheet: Sheet, pins: Point[]): Point[] | null {
  const base = left ? Math.min(a.x, b.x) : Math.max(a.x, b.x);
  for (let k = 1; k <= 120; k++) {
    const mx = base + (left ? -1 : 1) * 30 * k;
    const route = simplifyPath([a, { x: mx, y: a.y }, { x: mx, y: b.y }, b]);
    if (routeIsClean(route, a, b, sheet, pins)) return route;
  }
  return null;
}

/** expand every user-made part on the sheet (and the ones inside them) until only primitives are left */
export function expandAll(project: Project, sheet: Sheet, maxRounds = 12): string[] {
  const warnings: string[] = [];
  for (let round = 0; round < maxRounds; round++) {
    const defs = new Map<string, PartDef>([...BUILTIN_MAP, ...project.customDefs.map((d): [string, PartDef] => [d.id, d])]);
    const next = sheet.parts.find((p) => defs.get(p.defId)?.inner);
    if (!next) return warnings;
    const r = expandPart(project, sheet, defs, next.id);
    if (typeof r === 'string') {
      warnings.push(r);
      return warnings;
    }
    const w = r.find((c) => c.startsWith('warn:'));
    if (w) warnings.push(`${next.ref}: ${w.slice(5)}`);
  }
  warnings.push('Слишком глубокая вложенность деталей');
  return warnings;
}


function boxesOverlap(a: BBox, b: BBox): boolean {
  return a.x1 <= b.x2 && a.x2 >= b.x1 && a.y1 <= b.y2 && a.y2 >= b.y1;
}

/** bounding boxes of everything on the sheet except one part (parts, wire segments) */
function contentBoxes(sheet: Sheet, defs: Map<string, PartDef>, skipId: string): BBox[] {
  const out: BBox[] = [];
  for (const p of sheet.parts) {
    if (p.id === skipId) continue;
    const d = defs.get(p.defId);
    if (d) out.push(partBBox(p, d));
  }
  for (const w of sheet.wires) {
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = w.points[i];
      const b = w.points[i + 1];
      out.push({ x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) });
    }
  }
  return out;
}

/**
 * For circuits that were drawn with test equipment (switches, probes, LEDs): replace the switches by
 * Port In and the probes / LEDs by Port Out, keeping the wires attached. Names come from the net name
 * of the wire, otherwise from the part's label or reference. Returns how many ports were created.
 */
export function convertIOToPorts(sheet: Sheet, defs: Map<string, PartDef>): number {
  const nl = buildNetlist(sheet, defs);
  const used = new Set<string>();
  let made = 0;
  const parts = [...sheet.parts];
  for (const p of parts) {
    const d = defs.get(p.defId);
    if (!d) continue;
    const isIn = ['switch', 'pushbutton', 'clock'].includes(d.behavior.kind);
    const isOut = ['probe', 'led'].includes(d.behavior.kind);
    if (!isIn && !isOut) continue;
    const pin = d.pins.find((q) => (isIn ? q.dir === 'out' : q.dir === 'in')) ?? d.pins[0];
    if (!pin) continue;
    const at = pinWorld(p, pin);
    const netId = nl.pinToNet.get(`${p.id}.${pin.name}`);
    const net = netId != null ? nl.nets.find((n) => n.id === netId) : undefined;
    const base = (net?.named ? net.name : (p.label || p.ref)).trim().replace(/\s+/g, '_') || (isIn ? 'IN' : 'OUT');
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base}${n}`;
    used.add(name);
    const portDef = isIn ? 'Port In' : 'Port Out';
    sheet.parts = sheet.parts.filter((q) => q.id !== p.id);
    sheet.parts.push({
      id: uid('part'),
      defId: portDef,
      // the port's pin must land exactly on the old pin: Port In has its pin at (280, 50), Port Out at (0, 50)
      x: isIn ? at.x - 280 : at.x,
      y: at.y - 50,
      rotation: 0,
      mirror: false,
      ref: name,
      props: { name },
    });
    made++;
  }
  return made;
}
