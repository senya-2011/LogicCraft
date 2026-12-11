import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { CircuitSim } from '../../src/core/text/sim';
import { IV256, K256, refRound, refSchedule } from '../../tools/mc/sha256-netlist';
import { bitcoinText, blockText, roundText, scheduleText } from '../../tools/text/sha256-text';

function simulate(text: string, inputs: Record<string, number>) {
  const r = new CircuitSim().run(text, inputs as Record<string, 0 | 1>);
  expect(r.errors).toEqual([]);
  expect(r.simErrors).toEqual([]);
  expect(r.stable).toBe(true);
  return Object.fromEntries(r.outs.map((o) => [o.name, o.v]));
}
const bits = (name: string, v: number) => Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`${name}${i}`, (v >>> i) & 1]));
const word = (o: Record<string, number>, name: string) => Array.from({ length: 32 }, (_, i) => o[`${name}${i}`] << i).reduce((a, b) => (a | b) >>> 0, 0);
const rnd = (() => { let x = 12345; return () => (x = (Math.imul(x, 1103515245) + 12345) >>> 0); })();

describe('SHA-256 in the circuit language', () => {
  it('a round equals the reference', () => {
    const text = roundText();
    for (let k = 0; k < 3; k++) {
      const s = Array.from({ length: 8 }, rnd);
      const w = rnd(), kk = K256[k];
      const inp: Record<string, number> = { ...bits('W', w), ...bits('K', kk) };
      'abcdefgh'.split('').forEach((n, i) => Object.assign(inp, bits(n, s[i])));
      const o = simulate(text, inp);
      const want = refRound(s, w, kk);
      'ABCDEFGH'.split('').forEach((n, i) => expect(word(o, n)).toBe(want[i]));
    }
  });

  it('a schedule step equals the reference', () => {
    const text = scheduleText();
    const v = [rnd(), rnd(), rnd(), rnd()];
    const o = simulate(text, { ...bits('w2', v[0]), ...bits('w7', v[1]), ...bits('w15', v[2]), ...bits('w16', v[3]) });
    expect(word(o, 'W')).toBe(refSchedule(v[0], v[1], v[2], v[3]));
  });

  it('a whole block gives the SHA-256 of "abc"', () => {
    const msg = Buffer.concat([Buffer.from('abc'), Buffer.from([0x80]), Buffer.alloc(60)]);
    msg.writeUInt32BE(24, 60);
    const inp: Record<string, number> = {};
    for (let i = 0; i < 16; i++) Object.assign(inp, bits(`m${i}_`, msg.readUInt32BE(4 * i)));
    const o = simulate(blockText(), inp);
    const hex = Array.from({ length: 8 }, (_, i) => word(o, `H${i}_`).toString(16).padStart(8, '0')).join('');
    expect(hex).toBe(createHash('sha256').update('abc').digest('hex'));
    expect(IV256.length).toBe(8);
  }, 120000);

  it('the Bitcoin genesis block nonce gives 32 zero bits, another nonce does not', () => {
    const genesis = Buffer.from('0100000000000000000000000000000000000000000000000000000000000000000000003ba3edfd7a7b12b27ac72c3e67768f617fc81bc3888a51323a9fb8aa4b1e5e4a29ab5f49ffff001d', 'hex');
    const text = bitcoinText([...genesis], 32);
    const nonce = Buffer.from('1dac2b7c', 'hex').readUInt32BE(0);
    expect(simulate(text, bits('nonce', nonce)).hit).toBe(1);
    expect(simulate(text, bits('nonce', nonce + 1)).hit).toBe(0);
  }, 240000);
});
