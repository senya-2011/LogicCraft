import { clone, uid, type PartDef, type PinDef, type Sheet } from '../model';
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
