/* Core document model. Deliberately framework-free: this module can be ported to Rust/WASM. */

export type Rotation = 0 | 90 | 180 | 270;
export type PinDir = 'in' | 'out' | 'inout' | 'power' | 'passive';

export interface Point {
  x: number;
  y: number;
}

export interface PinDef {
  name: string;
  x: number;
  y: number;
  dir: PinDir;
  /** bit width of the pin (1 = scalar) */
  width?: number;
  /** draw an inversion bubble at the connection point */
  inverted?: boolean;
  /** draw a clock wedge inside the body */
  clock?: boolean;
  /** hide the pin name inside the symbol */
  hideName?: boolean;
  /** active-low pin: name ending in "/" is automatically active-low */
  activeLow?: boolean;
  /** text drawn next to the pin when it differs from the name (e.g. "S" for the active-high pin "S/") */
  label?: string;
  /** alternative names used by importers / netlists */
  aliases?: string[];
}

export type BodyDef =
  | {
      kind: 'gate';
      shape: 'and' | 'or' | 'xor' | 'not' | 'buffer';
      width: number;
      height: number;
      label?: string;
      /** explicit body edges in local coords (used by imported symbols) */
      left?: number;
      top?: number;
      right?: number;
      bottom?: number;
    }
  | {
      kind: 'rect';
      width: number;
      height: number;
      label?: string;
      sublabel?: string;
      /** draw the body as a rounded rectangle */
      rounded?: boolean;
      /** pins are drawn with stubs outside the body */
      stub?: number;
      /** body offset in local coords */
      x?: number;
      y?: number;
    }
  | {
      kind: 'shape';
      width: number;
      height: number;
      prims: DrawPrim[];
    };

/** line style shared by every drawing primitive (all optional: the theme colours are used by default) */
export interface PrimStyle {
  /** outline colour, `#rrggbb` */
  stroke?: string;
  /** outline width in drawing units (default 2.2) */
  sw?: number;
}

export type DrawPrim =
  | ({ t: 'line'; x1: number; y1: number; x2: number; y2: number } & PrimStyle)
  | ({ t: 'poly'; pts: [number, number][]; close?: boolean; fill?: string } & PrimStyle)
  | ({ t: 'rect'; x: number; y: number; w: number; h: number; fill?: string; r?: number } & PrimStyle)
  | ({ t: 'circle'; cx: number; cy: number; r: number; fill?: string } & PrimStyle)
  | ({ t: 'ellipse'; cx: number; cy: number; rx: number; ry: number; fill?: string } & PrimStyle)
  /** circular arc from angle a1 to a2 (degrees, clockwise on the screen, y points down) */
  | ({ t: 'arc'; cx: number; cy: number; r: number; a1: number; a2: number } & PrimStyle)
  | { t: 'text'; x: number; y: number; text: string; size?: number; anchor?: 'start' | 'middle' | 'end'; color?: string; font?: string; bold?: boolean; italic?: boolean };

export type DeviceKind =
  | 'gate'
  | 'not'
  | 'buffer'
  | 'tristate'
  | 'switch'
  | 'pushbutton'
  | 'clock'
  | 'const'
  | 'probe'
  | 'led'
  | 'hexdisplay'
  | 'sevenseg'
  | 'ascii'
  | 'dff'
  | 'latch'
  | 'jkff'
  | 'tff'
  | 'reg'
  | 'counter'
  | 'shift'
  | 'mux'
  | 'decoder'
  | 'adder'
  | 'comparator'
  | 'ram'
  | 'rom'
  | 'keyboard'
  | 'ic'
  | 'port'
  | 'pla'
  | 'pullup'
  | 'subcircuit'
  | 'unknown';

export interface Behavior {
  kind: DeviceKind;
  /** gate operation */
  op?: 'and' | 'or' | 'xor';
  /** number of inputs for gates / bits for registers */
  inputs?: number;
  bits?: number;
  /** indexes (0-based) of inverted gate inputs */
  invertedInputs?: number[];
  /** output bubble */
  invertedOutput?: boolean;
  /** active-low control pins */
  activeLow?: boolean;
  /** asynchronous set / clear are active HIGH ("n.i." = non-inverting symbols of the original libraries) */
  setActiveHigh?: boolean;
  clearActiveHigh?: boolean;
  /** tri-state enable pin name */
  enablePin?: string;
  /** clock pin name */
  clockPin?: string;
  /** asynchronous clear / set pin names */
  clearPin?: string;
  setPin?: string;
  /** 74xx family behaviour id */
  ic?: string;
  /** mux/decoder select bits */
  selects?: number;
  /** decoder outputs are active low */
  outActiveLow?: boolean;
  /** programmable logic array: per output a list of product terms (OR of ANDs over the input bits) */
  pla?: { nIn: number; outs: { mask: number; val: number }[][] };
  /** counters of the original library: pin names, EN is active LOW, CO is an active-low ripple carry */
  loadPin?: string;
  upPin?: string;
  carryPin?: string;
  enableActiveLow?: boolean;
  /** shift register serial input */
  serialIn?: string;
  /** decoder: EN/ enables on a HIGH level ("Non Inv." variants) */
  enableActiveHigh?: boolean;
  /** configurable */
  updown?: boolean;
  load?: boolean;
}

/** The circuit inside a user-made part (see src/core/sim/flatten.ts). Ports are `Port In/Out/InOut` parts named by props.name. */
export interface InnerCircuit {
  sheet: Sheet;
  /** custom definitions used inside (builtin ones are looked up by id) */
  defs: PartDef[];
}

export interface PartDef {
  id: string;
  name: string;
  category: string;
  prefix: string;
  pins: PinDef[];
  body: BodyDef;
  behavior: Behavior;
  description?: string;
  keywords?: string[];
  defaults?: Record<string, string>;
  /** circuit inside a user-made part */
  inner?: InnerCircuit;
  /** the circuit was left out of a saved project to keep it small: take it from the library on open */
  stub?: boolean;
  /** id of the library this part belongs to */
  libId?: string;
  /** where this definition came from */
  source?: 'builtin' | 'imported' | 'subcircuit';
  /** for imported symbols: original library / unit */
  libName?: string;
}

export interface PartInstance {
  id: string;
  defId: string;
  x: number;
  y: number;
  rotation: Rotation;
  mirror: boolean;
  /** reference designator, e.g. U1, SW2 */
  ref: string;
  /** user visible label / value */
  label?: string;
  props: Record<string, string>;
}

export interface Wire {
  id: string;
  points: Point[];
  /** net name displayed on the wire */
  netName?: string;
  /** id of the net this wire belonged to in an imported file: wires of different imported nets never connect by geometry alone */
  net?: string;
  /** bus width; 1 or undefined = scalar */
  width?: number;
  color?: string;
}

export interface LabelItem {
  id: string;
  x: number;
  y: number;
  text: string;
  kind: 'net' | 'text';
  size?: number;
}

/** explicit electrical connection between two pins (used by the simulator when it expands user-made parts) */
export interface PinLink {
  a: { part: string; pin: string };
  b: { part: string; pin: string };
}

export interface Sheet {
  id: string;
  links?: PinLink[];
  name: string;
  parts: PartInstance[];
  wires: Wire[];
  labels: LabelItem[];
}

/** a library a project was built with (kept when the project is saved without embedding the libraries) */
export interface LibRef {
  libId: string;
  name: string;
  hash: string;
}

export interface ProjectSettings {
  /** keep the circuits of user-made parts inside the saved file (default); off = only references to libraries */
  embedLibs?: boolean;
  grid: number;
  showGrid: boolean;
  snap: boolean;
  showPinNames: boolean;
}

export interface Project {
  format: 'logiccraft-web';
  version: 1;
  name: string;
  sheets: Sheet[];
  customDefs: PartDef[];
  /** libraries the project needs when its file does not embed them */
  libRefs?: LibRef[];
  settings: ProjectSettings;
  createdAt: string;
  updatedAt: string;
}

let uidCounter = 0;
export function uid(prefix = 'id'): string {
  uidCounter++;
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}_${rnd}`;
}

export const GRID = 10;

export function nowIso(): string {
  return new Date().toISOString();
}

export function createEmptyProject(name = 'Новая схема'): Project {
  const ts = nowIso();
  return {
    format: 'logiccraft-web',
    version: 1,
    name,
    sheets: [{ id: uid('sheet'), name: 'Circuit.cct', parts: [], wires: [], labels: [] }],
    customDefs: [],
    settings: { grid: GRID, showGrid: true, snap: true, showPinNames: true },
    createdAt: ts,
    updatedAt: ts,
  };
}

export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function rotatePoint(p: Point, rotation: Rotation): Point {
  switch (rotation) {
    case 90:
      return { x: -p.y, y: p.x };
    case 180:
      return { x: -p.x, y: -p.y };
    case 270:
      return { x: p.y, y: -p.x };
    default:
      return { x: p.x, y: p.y };
  }
}

/** user-chosen size multiplier of a part (props.scale); 1 = original size */
export function partScale(inst: PartInstance): number {
  const k = Number(inst.props?.scale);
  return Number.isFinite(k) && k > 0 ? Math.min(6, Math.max(0.2, k)) : 1;
}

export function localToWorld(inst: PartInstance, p: Point): Point {
  const k = partScale(inst);
  let pt = k === 1 ? p : { x: p.x * k, y: p.y * k };
  if (inst.mirror) pt = { x: -pt.x, y: pt.y };
  pt = rotatePoint(pt, inst.rotation);
  return { x: inst.x + pt.x, y: inst.y + pt.y };
}

export function worldToLocal(inst: PartInstance, p: Point): Point {
  const q = { x: p.x - inst.x, y: p.y - inst.y };
  let pt = rotatePoint(q, ((360 - inst.rotation) % 360) as Rotation);
  if (inst.mirror) pt = { x: -pt.x, y: pt.y };
  const k = partScale(inst);
  return k === 1 ? pt : { x: pt.x / k, y: pt.y / k };
}

export function pinWorld(inst: PartInstance, pin: PinDef): Point {
  return localToWorld(inst, { x: pin.x, y: pin.y });
}

export function isActiveLowPin(pin: PinDef): boolean {
  return pin.activeLow ?? /\/$/.test(pin.name);
}

export function findPin(def: PartDef, name: string): PinDef | undefined {
  return def.pins.find((p) => p.name === name);
}

export interface BBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function partBBox(inst: PartInstance, def: PartDef): BBox {
  const b = def.body;
  // body-local bounds
  let bx1 = 0;
  let by1 = 0;
  let bx2 = b.width;
  let by2 = b.height;
  if (b.kind === 'gate') {
    bx1 = b.left ?? 0;
    by1 = b.top ?? 0;
    bx2 = b.right ?? b.width;
    by2 = b.bottom ?? b.height;
  } else if (b.kind === 'rect') {
    bx1 = b.x ?? 0;
    by1 = b.y ?? 0;
    bx2 = bx1 + b.width;
    by2 = by1 + b.height;
  }
  const pts: Point[] = [
    { x: bx1, y: by1 },
    { x: bx2, y: by1 },
    { x: bx2, y: by2 },
    { x: bx1, y: by2 },
  ];
  // include pins
  for (const p of def.pins) pts.push({ x: p.x, y: p.y });
  const world = pts.map((p) => localToWorld(inst, p));
  return {
    x1: Math.min(...world.map((p) => p.x)),
    y1: Math.min(...world.map((p) => p.y)),
    x2: Math.max(...world.map((p) => p.x)),
    y2: Math.max(...world.map((p) => p.y)),
  };
}

export function partCenter(inst: PartInstance, def: PartDef): Point {
  const b = partBBox(inst, def);
  return { x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 };
}

export function resolveDef(project: Project, defId: string): PartDef | undefined {
  return project.customDefs.find((d) => d.id === defId) ?? undefined;
}

export function listRefPrefixes(sheet: Sheet): Record<string, number> {
  const result: Record<string, number> = {};
  for (const p of sheet.parts) {
    const m = /^([A-Za-z_]+)(\d+)$/.exec(p.ref);
    if (m) result[m[1]] = Math.max(result[m[1]] ?? 0, Number(m[2]));
  }
  return result;
}

/** Reference prefix for a part: gates are named after their type (NAND1, NOT2), the rest use def.prefix. */
export function refPrefix(def: PartDef): string {
  const k = def.behavior.kind;
  if (def.prefix === 'U' && (k === 'gate' || k === 'not' || k === 'buffer')) {
    const m = /^([A-Za-z]+)/.exec(def.name.trim());
    if (m) return m[1].toUpperCase().replace(/^BUFFER$/, 'BUF');
  }
  return def.prefix;
}

export function nextRef(sheet: Sheet, prefix: string): string {
  const used = listRefPrefixes(sheet);
  let n = (used[prefix] ?? 0) + 1;
  const names = new Set(sheet.parts.map((p) => p.ref));
  while (names.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export function activeSheet(project: Project): Sheet {
  return project.sheets[0];
}

export function touch(project: Project): Project {
  project.updatedAt = nowIso();
  return project;
}

/** LogicalWorks page geometry (units are 1/1000 inch). */
export const PAGE = { x: -5500, y: -4250, w: 11000, h: 8500 };
