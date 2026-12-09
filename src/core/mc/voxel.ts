/**
 * A small block grid for the redstone exporter. Blocks are kept as strings such as
 * `minecraft:redstone_wire[east=side,west=side,power=3]` (name plus sorted properties), shared through a palette.
 * Coordinates: x east, y up, z south, all >= 0.
 */
export const AIR = 'minecraft:air';

export interface BlockState {
  name: string;
  props: Record<string, string>;
}

export function blockString(name: string, props?: Record<string, string | number | boolean>): string {
  if (!props) return name;
  const keys = Object.keys(props).sort();
  if (!keys.length) return name;
  return `${name}[${keys.map((k) => `${k}=${props[k]}`).join(',')}]`;
}

export function parseBlock(s: string): BlockState {
  const i = s.indexOf('[');
  if (i < 0) return { name: s, props: {} };
  const props: Record<string, string> = {};
  for (const kv of s.slice(i + 1, -1).split(',')) {
    const [k, v] = kv.split('=');
    props[k] = v;
  }
  return { name: s.slice(0, i), props };
}

export class VoxelGrid {
  readonly palette: string[] = [AIR];
  private index = new Map<string, number>([[AIR, 0]]);
  readonly data: Uint16Array;
  constructor(
    readonly sx: number,
    readonly sy: number,
    readonly sz: number,
  ) {
    this.data = new Uint16Array(sx * sy * sz);
  }
  private at(x: number, y: number, z: number): number {
    return (y * this.sz + z) * this.sx + x;
  }
  inside(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz;
  }
  set(x: number, y: number, z: number, block: string): void {
    if (!this.inside(x, y, z)) throw new Error(`block outside the structure: ${x},${y},${z}`);
    let id = this.index.get(block);
    if (id === undefined) {
      id = this.palette.length;
      this.palette.push(block);
      this.index.set(block, id);
    }
    this.data[this.at(x, y, z)] = id;
  }
  get(x: number, y: number, z: number): string {
    if (!this.inside(x, y, z)) return AIR;
    return this.palette[this.data[this.at(x, y, z)]];
  }
  /** name of the block without properties */
  name(x: number, y: number, z: number): string {
    const s = this.get(x, y, z);
    const i = s.indexOf('[');
    return i < 0 ? s : s.slice(0, i);
  }
  /** number of blocks that are not air */
  count(): number {
    let n = 0;
    for (const v of this.data) if (v !== 0) n++;
    return n;
  }
}

const DIRS = [
  { key: 'east', dx: 1, dz: 0 },
  { key: 'south', dx: 0, dz: 1 },
  { key: 'west', dx: -1, dz: 0 },
  { key: 'north', dx: 0, dz: -1 },
] as const;

/** full blocks that conduct redstone: stone, coloured concrete, lamps */
export const isSolidName = (n: string): boolean => n === 'minecraft:stone' || n === 'minecraft:redstone_lamp' || n.endsWith('_concrete');
const SOLID = { has: isSolidName };
const SIGNAL_SOURCE = new Set(['minecraft:lever', 'minecraft:redstone_wall_torch', 'minecraft:redstone_torch', 'minecraft:redstone_block', 'minecraft:stone_button']);

/**
 * The connection state of the dust at (x,y,z) exactly as the game computes it when the dust is placed
 * (verified against a real server, see tools/mc/shapes.mjs and docs/MINECRAFT.md):
 * a neighbour dust/signal source/repeater on the axis connects; dust on top of a solid neighbour connects "up"
 * unless a solid block lies above this dust; dust below a non-solid neighbour connects "side";
 * a single connection is extended to the opposite side.
 */
export function dustConnections(g: VoxelGrid, x: number, y: number, z: number): Record<string, 'none' | 'side' | 'up'> {
  const res: Record<string, 'none' | 'side' | 'up'> = { east: 'none', south: 'none', west: 'none', north: 'none' };
  const solidAbove = SOLID.has(g.name(x, y + 1, z));
  const connectable = (bx: number, by: number, bz: number, d: (typeof DIRS)[number]): boolean => {
    const n = g.name(bx, by, bz);
    if (n === 'minecraft:redstone_wire' || SIGNAL_SOURCE.has(n)) return true;
    if (n === 'minecraft:repeater') {
      const f = parseBlock(g.get(bx, by, bz)).props.facing;
      return f === d.key || f === DIRS[(DIRS.indexOf(d) + 2) % 4].key;
    }
    return false;
  };
  for (const d of DIRS) {
    const nx = x + d.dx;
    const nz = z + d.dz;
    const nb = g.name(nx, y, nz);
    if (!solidAbove && SOLID.has(nb) && g.name(nx, y + 1, nz) === 'minecraft:redstone_wire') res[d.key] = 'up';
    else if (connectable(nx, y, nz, d) || (!SOLID.has(nb) && g.name(nx, y - 1, nz) === 'minecraft:redstone_wire')) res[d.key] = 'side';
  }
  const conn = DIRS.filter((d) => res[d.key] !== 'none');
  if (conn.length === 1) {
    const opp = DIRS[(DIRS.indexOf(conn[0]) + 2) % 4];
    res[opp.key] = 'side';
  }
  return res;
}
