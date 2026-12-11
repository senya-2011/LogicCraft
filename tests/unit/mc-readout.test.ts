import { describe, expect, it } from 'vitest';
import { exportNetlist } from '../../src/core/mc';
import { rippleAdderNl } from '../../tools/mc/sha256-netlist';

/** the entries of a stored zip as text */
function entries(zip: Uint8Array): Map<string, string> {
  const out = new Map<string, string>();
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let o = 0;
  while (o + 30 <= zip.length && dv.getUint32(o, true) === 0x04034b50) {
    const size = dv.getUint32(o + 18, true);
    const nl = dv.getUint16(o + 26, true);
    const el = dv.getUint16(o + 28, true);
    const name = new TextDecoder().decode(zip.subarray(o + 30, o + 30 + nl));
    out.set(name, new TextDecoder().decode(zip.subarray(o + 30 + nl + el, o + 30 + nl + el + size)));
    o += 30 + nl + el + size;
  }
  return out;
}

describe('hex readout', () => {
  it('read_<name> reads the lamps and prints them as hex', () => {
    const nl = rippleAdderNl(4);
    const ids = nl.outputs.map((o) => o.id);
    const r = exportNetlist(nl, 'adder4', { floors: 1, readouts: [{ label: 'SUM', bits: ids.slice(0, 4).reverse() }] });
    if ('errors' in r) throw new Error(r.errors.join());
    const f = entries(r.zip).get('data/logiccraft/function/read_adder4.mcfunction')!;
    expect(f).toContain('scoreboard players add #n lc 8');
    expect(f).toContain('scoreboard players add #n lc 1');
    expect(f.split('\n').filter((l) => l.includes('matches')).length).toBe(16);
    expect(f).toContain('"text":"SUM: "');
  });

  it('skipAir leaves the air out of the structure', () => {
    const nl = rippleAdderNl(2);
    const a = exportNetlist(nl, 'a', { floors: 1 });
    const b = exportNetlist(nl, 'a', { floors: 1, skipAir: true });
    if ('errors' in a || 'errors' in b) throw new Error('export failed');
    expect(b.nbt.length).toBeLessThan(a.nbt.length / 2);
  });
});
