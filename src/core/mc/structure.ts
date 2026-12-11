import { gzipStored, NbtWriter, TAG } from './nbt';
import { parseBlock, type VoxelGrid } from './voxel';

/** Data version of the Minecraft release the structure is written for (1.21.11); newer versions upgrade it on load. */
export const DATA_VERSION = 4671;
export const MC_VERSION = '1.21.11';

/** Structure template (`.nbt`, gzip) of the whole grid; air is included so that the space is cleared on placement. */
export function structureNbt(grid: VoxelGrid, opts: { skipAir?: boolean } = {}): Uint8Array {
  const airIdx = opts.skipAir ? grid.palette.indexOf('minecraft:air') : -1;
  let count = grid.sx * grid.sy * grid.sz;
  if (airIdx >= 0) { count = 0; for (let i = 0; i < grid.data.length; i++) if (grid.data[i] !== airIdx) count++; }
  const w = new NbtWriter();
  w.head(TAG.COMPOUND, '');
  w.head(TAG.INT, 'DataVersion');
  w.i32(DATA_VERSION);
  w.head(TAG.LIST, 'size');
  w.u8(TAG.INT);
  w.i32(3);
  w.i32(grid.sx);
  w.i32(grid.sy);
  w.i32(grid.sz);
  w.head(TAG.LIST, 'palette');
  w.u8(TAG.COMPOUND);
  w.i32(grid.palette.length);
  for (const s of grid.palette) {
    const b = parseBlock(s);
    w.head(TAG.STRING, 'Name');
    w.str(b.name);
    const keys = Object.keys(b.props);
    if (keys.length) {
      w.head(TAG.COMPOUND, 'Properties');
      for (const k of keys) {
        w.head(TAG.STRING, k);
        w.str(b.props[k]);
      }
      w.u8(TAG.END);
    }
    w.u8(TAG.END);
  }
  w.head(TAG.LIST, 'blocks');
  w.u8(TAG.COMPOUND);
  w.i32(count);
  for (let y = 0; y < grid.sy; y++)
    for (let z = 0; z < grid.sz; z++)
      for (let x = 0; x < grid.sx; x++) {
        if (grid.data[(y * grid.sz + z) * grid.sx + x] === airIdx) continue;
        w.head(TAG.INT, 'state');
        w.i32(grid.data[(y * grid.sz + z) * grid.sx + x]);
        w.head(TAG.LIST, 'pos');
        w.u8(TAG.INT);
        w.i32(3);
        w.i32(x);
        w.i32(y);
        w.i32(z);
        w.u8(TAG.END);
      }
  w.head(TAG.LIST, 'entities');
  w.u8(TAG.END);
  w.i32(0);
  w.u8(TAG.END);
  return gzipStored(w.bytes());
}
