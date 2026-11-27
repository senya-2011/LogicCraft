/* 4-state logic: 0, 1, X (unknown/conflict), Z (high impedance). */
export type Bit = 0 | 1 | 2 | 3;
export const L0: Bit = 0;
export const L1: Bit = 1;
export const LX: Bit = 2;
export const LZ: Bit = 3;

export function bitName(b: Bit): string {
  return b === 0 ? '0' : b === 1 ? '1' : b === 2 ? 'X' : 'Z';
}

export function parseBit(s: string): Bit {
  if (s === '1') return L1;
  if (s === '0') return L0;
  if (s.toLowerCase() === 'z') return LZ;
  return LX;
}

export function isDefined(b: Bit): boolean {
  return b === 0 || b === 1;
}

export function bitNot(b: Bit): Bit {
  return b === 0 ? 1 : b === 1 ? 0 : 2;
}

export function bitAnd(a: Bit, b: Bit): Bit {
  if (a === 0 || b === 0) return 0;
  if (a === 1 && b === 1) return 1;
  return 2;
}

export function bitOr(a: Bit, b: Bit): Bit {
  if (a === 1 || b === 1) return 1;
  if (a === 0 && b === 0) return 0;
  return 2;
}

export function bitXor(a: Bit, b: Bit): Bit {
  if (!isDefined(a) || !isDefined(b)) return 2;
  return (a ^ b) as Bit;
}

export function reduceAnd(bits: Bit[]): Bit {
  let out: Bit = 1;
  for (const b of bits) out = bitAnd(out, b);
  return out;
}

export function reduceOr(bits: Bit[]): Bit {
  let out: Bit = 0;
  for (const b of bits) out = bitOr(out, b);
  return out;
}

export function reduceXor(bits: Bit[]): Bit {
  let out: Bit = 0;
  for (const b of bits) out = bitXor(out, b);
  return out;
}

/** Resolve several drivers on one net. Z yields; conflicting 0/1 => X. */
export function resolveDrivers(values: Iterable<Bit>): Bit {
  let out: Bit = 3;
  for (const v of values) {
    if (v === 3) continue;
    if (out === 3) {
      out = v;
      continue;
    }
    if (out === 2 || v === 2) {
      out = 2;
      continue;
    }
    if (out !== v) out = 2;
  }
  return out;
}

export function bitToNumber(bits: Bit[], lsbFirst = true): number | null {
  let n = 0;
  const arr = lsbFirst ? bits : [...bits].reverse();
  for (let i = 0; i < arr.length; i++) {
    if (!isDefined(arr[i])) return null;
    n += arr[i] * Math.pow(2, i);
  }
  return n;
}

export function numberToBits(n: number, width: number): Bit[] {
  const out: Bit[] = [];
  for (let i = 0; i < width; i++) out.push(((n >> i) & 1) as Bit);
  return out;
}

export function bitsToString(bits: Bit[], lsbFirst = true): string {
  const arr = lsbFirst ? [...bits].reverse() : bits;
  return arr.map(bitName).join('');
}

export function hexDigit(bits: Bit[]): string {
  const n = bitToNumber(bits, true);
  return n == null ? 'X' : n.toString(16).toUpperCase();
}
