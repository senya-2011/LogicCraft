/**
 * Minimal NBT writer (big endian) and a dependency-free gzip using stored deflate blocks.
 * Enough for Minecraft structure files; it runs synchronously in the app, in Node and in tests.
 */
export class NbtWriter {
  private buf = new Uint8Array(1 << 16);
  private len = 0;
  private enc = new TextEncoder();
  private ensure(n: number) {
    if (this.len + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.len + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  }
  u8(v: number) {
    this.ensure(1);
    this.buf[this.len++] = v & 0xff;
  }
  u16(v: number) {
    this.u8(v >> 8);
    this.u8(v);
  }
  i32(v: number) {
    this.u8(v >> 24);
    this.u8(v >> 16);
    this.u8(v >> 8);
    this.u8(v);
  }
  str(s: string) {
    const b = this.enc.encode(s);
    this.u16(b.length);
    this.ensure(b.length);
    this.buf.set(b, this.len);
    this.len += b.length;
  }
  /** tag header: type byte and name */
  head(type: number, name: string) {
    this.u8(type);
    this.str(name);
  }
  bytes(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}

export const TAG = { END: 0, INT: 3, STRING: 8, LIST: 9, COMPOUND: 10 } as const;

let crcTable: Uint32Array | undefined;
export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function le32(out: number[], v: number) {
  out.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
}

/** Deflate "stored" blocks of at most 65535 bytes. */
export function deflateStored(data: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(data.length / 65535));
  const out = new Uint8Array(data.length + blocks * 5);
  let o = 0;
  for (let b = 0; b < blocks; b++) {
    const start = b * 65535;
    const n = Math.min(65535, data.length - start);
    out[o++] = b === blocks - 1 ? 1 : 0;
    out[o++] = n & 0xff;
    out[o++] = n >> 8;
    out[o++] = ~n & 0xff;
    out[o++] = (~n >> 8) & 0xff;
    out.set(data.subarray(start, start + n), o);
    o += n;
  }
  return out;
}

let rawDeflate: (data: Uint8Array) => Uint8Array = deflateStored;
/** plug a real deflate (e.g. node:zlib deflateRawSync) in for big structures; null goes back to stored blocks */
export function setDeflate(fn: ((data: Uint8Array) => Uint8Array) | null): void {
  rawDeflate = fn ?? deflateStored;
}

export function gzipStored(data: Uint8Array): Uint8Array {
  const head = [0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff];
  const body = rawDeflate(data);
  const tail: number[] = [];
  le32(tail, crc32(data));
  le32(tail, data.length >>> 0);
  const out = new Uint8Array(head.length + body.length + 8);
  out.set(head, 0);
  out.set(body, head.length);
  out.set(tail, head.length + body.length);
  return out;
}
