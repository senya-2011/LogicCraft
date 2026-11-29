import { describe, expect, it } from 'vitest';
import {
  L0,
  L1,
  LX,
  LZ,
  bitAnd,
  bitName,
  bitNot,
  bitOr,
  bitToNumber,
  bitXor,
  bitsToString,
  hexDigit,
  isDefined,
  numberToBits,
  parseBit,
  reduceAnd,
  reduceOr,
  reduceXor,
  resolveDrivers,
} from '../../src/core/values';

describe('4-state values', () => {
  it('names and parses all four states', () => {
    expect([L0, L1, LX, LZ].map(bitName)).toEqual(['0', '1', 'X', 'Z']);
    expect(parseBit('0')).toBe(L0);
    expect(parseBit('1')).toBe(L1);
    expect(parseBit('z')).toBe(LZ);
    expect(parseBit('?')).toBe(LX);
    expect([L0, L1].every(isDefined)).toBe(true);
    expect([LX, LZ].some(isDefined)).toBe(false);
  });

  it('implements the truth tables with X propagation', () => {
    expect(bitNot(L0)).toBe(L1);
    expect(bitNot(LX)).toBe(LX);
    expect(bitNot(LZ)).toBe(LX);

    expect([bitAnd(L0, LX), bitAnd(L1, L1), bitAnd(L1, LX), bitAnd(LX, LX)]).toEqual([L0, L1, LX, LX]);
    expect([bitOr(L1, LX), bitOr(L0, L0), bitOr(L0, LX), bitOr(LX, LX)]).toEqual([L1, L0, LX, LX]);
    expect([bitXor(L0, L1), bitXor(L1, L1), bitXor(LX, L1), bitXor(LZ, L0)]).toEqual([L1, L0, LX, LX]);
  });

  it('reduces vectors', () => {
    expect(reduceAnd([])).toBe(L1);
    expect(reduceOr([])).toBe(L0);
    expect(reduceXor([])).toBe(L0);
    expect(reduceAnd([L1, L1, L1])).toBe(L1);
    expect(reduceAnd([L1, L0, LX])).toBe(L0);
    expect(reduceOr([L0, L0, L1])).toBe(L1);
    expect(reduceXor([L1, L1, L1])).toBe(L1);
    expect(reduceXor([L1, LX])).toBe(LX);
  });

  it('resolves wired drivers: Z yields, conflicting 0/1 becomes X', () => {
    expect(resolveDrivers([LZ, LZ])).toBe(LZ);
    expect(resolveDrivers([LZ, L1])).toBe(L1);
    expect(resolveDrivers([L0, L0, LZ])).toBe(L0);
    expect(resolveDrivers([L0, L1])).toBe(LX);
    expect(resolveDrivers([LX, L0])).toBe(LX);
    expect(resolveDrivers([])).toBe(LZ);
  });

  it('converts between bits, numbers and hex digits', () => {
    expect(bitToNumber([L1, L0, L1])).toBe(5);
    expect(bitToNumber([L1, L0, L0, L1], false)).toBe(9);
    expect(bitToNumber([L1, LX])).toBeNull();
    expect(numberToBits(10, 4)).toEqual([L0, L1, L0, L1]);
    expect(bitsToString([L1, L0, L1])).toBe('101');
    expect(hexDigit([L0, L1, L0, L1])).toBe('A');
    expect(hexDigit([LX, L0, L0, L0])).toBe('X');
  });
});
