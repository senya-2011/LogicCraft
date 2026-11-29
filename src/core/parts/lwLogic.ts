import type { Behavior, PartDef, PinDef } from '../model';

/**
 * Exact versions of the standard "Simulation Logic" parts of the original library: the pins are the
 * ones of the original symbols (same names, same order) and the polarity of every control pin follows
 * the original's own test vectors (counters clear on a HIGH level, EN is active low, LD loads on LOW, ...).
 * Built at build time from the symbol list (tools/build-lw-devices.ts) and checked by `npm run check:vectors`.
 */
export interface LwSymbolPins {
  name: string;
  pins: { name: string; io: number }[];
}

const count = (pins: { name: string }[], re: RegExp) => pins.filter((p) => re.test(p.name)).length;

function behaviorFor(sym: LwSymbolPins): Behavior | null {
  const n = sym.name;
  const has = (pn: string) => sym.pins.some((p) => p.name === pn);
  const qBits = count(sym.pins, /^Q\d+$/);
  let m: RegExpExecArray | null;
  if (/^Counter-/.test(n) && qBits) {
    return {
      kind: 'counter',
      bits: qBits,
      clockPin: 'CLK',
      clearPin: has('CLR') ? 'CLR' : undefined,
      clearActiveHigh: true,
      loadPin: has('LD') ? 'LD' : undefined,
      enablePin: has('EN') ? 'EN' : undefined,
      enableActiveLow: true,
      upPin: has('UP') ? 'UP' : undefined,
      carryPin: has('CO') ? 'CO' : has('C0') ? 'C0' : undefined,
    };
  }
  if (/^Reg-/.test(n) && qBits) return { kind: 'reg', bits: qBits, clockPin: 'CLK', clearPin: has('CLR') ? 'CLR' : undefined, clearActiveHigh: !/inv CLR/.test(n) };
  if (/^Shift Reg-/.test(n) && qBits) return { kind: 'shift', bits: qBits, clockPin: 'CLK', loadPin: has('LD') ? 'LD' : undefined, serialIn: 'SI' };
  if (/^Adder-\d+/.test(n)) return { kind: 'adder', bits: count(sym.pins, /^S\d+$/) };
  if ((m = /^Decoder-(\d+)/.exec(n))) {
    const nonInv = /Non Inv/.test(n);
    return { kind: 'decoder', selects: count(sym.pins, /^S\d+$/), outActiveLow: !nonInv, enableActiveHigh: nonInv };
  }
  if (/^D Latch/.test(n)) return { kind: 'latch', enablePin: 'CLK', clearPin: has('R/') ? 'R/' : undefined, setPin: has('S/') ? 'S/' : undefined };
  if (/^T Flip Flop/.test(n)) return { kind: 'tff', clockPin: 'C', clearPin: has('R/') ? 'R/' : undefined };
  if (/^JK Flip Flop$/.test(n)) return { kind: 'jkff', clockPin: 'C', clearPin: 'R/', setPin: 'S/' };
  if (/^D Flip Flop( wo\/[A-Z/]+)?$/.test(n) && !/ En /.test(n)) return { kind: 'dff', clockPin: 'CLK', clearPin: has('R/') ? 'R/' : undefined, setPin: has('S/') ? 'S/' : undefined };
  return null;
}

export function lwLogicDef(sym: LwSymbolPins, libId: string, libName: string): PartDef | null {
  const behavior = behaviorFor(sym);
  if (!behavior) return null;
  const inputs = sym.pins.filter((p) => p.io === 0);
  const outputs = sym.pins.filter((p) => p.io !== 0);
  const longest = Math.max(...sym.pins.map((p) => p.name.length), sym.name.length * 0.7);
  const width = Math.max(240, 60 + longest * 40);
  const pins: PinDef[] = [
    ...inputs.map((p, i) => ({
      name: p.name,
      x: -70,
      y: 70 + i * 80,
      dir: 'in' as const,
      inverted: /\/$/.test(p.name) && !(behavior.enableActiveHigh && p.name === 'EN/'),
      clock: /^(CLK|C)$/.test(p.name),
    })),
    ...outputs.map((p, i) => ({ name: p.name, x: width + 70, y: 70 + i * 80, dir: 'out' as const, inverted: /\/$/.test(p.name) })),
  ];
  const height = Math.max(160, Math.max(inputs.length, outputs.length) * 80 + 60);
  return {
    id: `${libId}#${sym.name}`,
    name: sym.name,
    category: libName,
    prefix: 'U',
    pins,
    body: { kind: 'rect', width, height, label: sym.name, rounded: false },
    behavior,
    description: sym.name,
    source: 'builtin',
    libId,
  };
}
