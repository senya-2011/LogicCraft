import { buildNetlist, type Netlist, type NetPin } from '../connectivity';
import { pinWorld, type PartDef, type PartInstance, type Sheet } from '../model';
import { bitAnd, bitNot, bitOr, bitXor, L0, L1, LX, LZ, reduceAnd, reduceOr, type Bit } from '../values';

export interface SimOptions {
  onNetChange?: (netId: number, value: Bit, time: number) => void;
  onUnstable?: () => void;
}

export interface SimNet {
  id: number;
  name: string;
  width: number;
  value: Bit;
  drivers: Map<string, Bit>;
  pins: NetPin[];
}

interface SimEvent {
  t: number;
  seq: number;
  fn: () => void;
}

class EventHeap {
  private a: SimEvent[] = [];
  get size(): number {
    return this.a.length;
  }
  peek(): SimEvent | undefined {
    return this.a[0];
  }
  push(e: SimEvent): void {
    const a = this.a;
    a.push(e);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].t < a[i].t || (a[p].t === a[i].t && a[p].seq <= a[i].seq)) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): SimEvent | undefined {
    const a = this.a;
    if (!a.length) return undefined;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && (a[l].t < a[m].t || (a[l].t === a[m].t && a[l].seq < a[m].seq))) m = l;
        if (r < a.length && (a[r].t < a[m].t || (a[r].t === a[m].t && a[r].seq < a[m].seq))) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

interface SimPart {
  inst: PartInstance;
  def: PartDef;
  pinNet: Map<string, number | null>;
  state: Record<string, Bit | number>;
  prevClock: Bit | undefined;
  pending: boolean;
  initial: boolean;
}

const DELAY = 2; // ns, visible only at deep zoom

export class Simulator {
  readonly sheet: Sheet;
  readonly defs: Map<string, PartDef>;
  readonly netlist: Netlist;
  readonly nets: SimNet[] = [];
  readonly parts = new Map<string, SimPart>();
  time = 0;
  unstable = false;
  private queue = new EventHeap();
  private seq = 0;
  private opts: SimOptions;
  private deltaEvents = 0;
  private lastDeltaTime = -1;
  private stopped = false;
  private eventBudget = 0;
  private initializing = true;
  /** nets with a pull-up resistor */
  private pulledUp = new Set<number>();

  constructor(sheet: Sheet, defs: Map<string, PartDef>, opts: SimOptions = {}) {
    this.sheet = sheet;
    this.defs = defs;
    this.opts = opts;
    this.netlist = buildNetlist(sheet, defs);
    for (const n of this.netlist.nets) {
      this.nets.push({ id: n.id, name: n.name, width: n.width, value: LZ, drivers: new Map(), pins: n.pins });
    }
    for (const part of sheet.parts) {
      const def = defs.get(part.defId);
      if (!def) continue;
      if (def.behavior.kind === 'pullup') {
        for (const pin of def.pins) {
          const id = this.netlist.pinToNet.get(`${part.id}.${pin.name}`);
          if (id != null) this.pulledUp.add(id);
        }
      }
      const pinNet = new Map<string, number | null>();
      for (const pin of def.pins) {
        const id = this.netlist.pinToNet.get(`${part.id}.${pin.name}`);
        pinNet.set(pin.name, id ?? null);
        if (id != null && (pin.dir === 'out' || pin.dir === 'inout')) {
          this.nets[id].drivers.set(`${part.id}.${pin.name}`, LZ);
        }
      }
      this.parts.set(part.id, {
        inst: part,
        def,
        pinNet,
        state: {},
        prevClock: undefined,
        pending: false,
        initial: true,
      });
    }
    this.initialize();
  }

  get netlistData(): Netlist {
    return this.netlist;
  }

  private schedule(delay: number, fn: () => void): void {
    this.queue.push({ t: this.time + Math.max(0, delay), seq: this.seq++, fn });
  }

  private noteDelta(): void {
    if (this.time !== this.lastDeltaTime) {
      this.lastDeltaTime = this.time;
      this.deltaEvents = 0;
    }
    this.deltaEvents++;
    if (this.deltaEvents > 4000 && !this.unstable) {
      this.unstable = true;
      this.opts.onUnstable?.();
    }
  }

  private initialize(): void {
    for (const part of this.parts.values()) {
      this.evaluate(part, true);
    }
    // a pulled-up net with nothing driving it reads 1 from the start
    for (const id of this.pulledUp) this.schedule(0, () => this.updateNet(id));
    this.settleAtZero();
  }

  private settleAtZero(): void {
    let guard = 0;
    while (this.queue.size && guard++ < 200000) {
      const e = this.queue.peek()!;
      if (e.t > 0) break;
      this.queue.pop();
      this.time = e.t;
      e.fn();
    }
    this.initializing = false;
    this.time = 0;
  }

  /** is the asynchronous clear active? (the original libraries clear on a HIGH level, 'inv CLR' variants on LOW) */
  private clearOn(b: PartDef['behavior'], read: (n: string) => Bit): boolean {
    if (!b.clearPin) return false;
    return read(b.clearPin) === (b.clearActiveHigh ? L1 : L0);
  }

  private evaluate(part: SimPart, initial = false): void {
    this.noteDelta();
    const def = part.def;
    const b = def.behavior;
    const read = (name: string): Bit => {
      const id = part.pinNet.get(name);
      if (id == null) return LZ;
      const net = this.nets[id];
      return net ? net.value : LZ;
    };
    const drive = (name: string, value: Bit) => this.drive(part, name, value);
    const outs = def.pins.filter((p) => p.dir === 'out' || p.dir === 'inout');
    const inputs = def.pins.filter((p) => p.dir === 'in');
    const setAll = (value: Bit) => outs.forEach((p) => drive(p.name, value));
    const outName = (preferred = 'OUT') => def.pins.find((p) => p.name === preferred && p.dir !== 'in')?.name ?? outs[0]?.name ?? preferred;

    switch (b.kind) {
      case 'gate': {
        const n = b.inputs ?? inputs.length;
        let vals = inputs.slice(0, n).map((p, i) => {
          const v = read(p.name);
          return b.invertedInputs?.includes(i) ? bitNot(v) : v;
        });
        if (!vals.length) vals = [L0];
        let out: Bit;
        if (b.op === 'and') out = reduceAnd(vals);
        else if (b.op === 'or') out = reduceOr(vals);
        else out = vals.reduce<Bit>((a, v) => bitXor(a, v), L0);
        if (b.invertedOutput) out = bitNot(out);
        drive(outName('OUT'), out);
        break;
      }
      case 'not':
      case 'buffer': {
        const v = read(inputs[0]?.name ?? 'IN');
        drive(outName('OUT'), b.kind === 'not' ? bitNot(v) : v);
        break;
      }
      case 'tristate': {
        const enName = b.enablePin ?? 'EN/';
        const enPin = def.pins.find((p) => p.name === enName);
        const en = read(enName);
        const enabled = enPin?.inverted ? en === L0 : en === L1;
        if ((b.bits ?? 1) > 1) {
          // several buffers with one enable: D0..Dn -> Q0..Qn
          for (let i = 0; i < b.bits!; i++) drive(`Q${i}`, enabled ? read(`D${i}`) : en === LX ? LX : LZ);
          break;
        }
        const d = read('D');
        const qn = outName('Q');
        if ((b as any).openCollector) {
          drive(qn, d === L0 ? L0 : LZ);
        } else {
          drive(qn, enabled ? d : LZ);
        }
        break;
      }
      case 'switch': {
        const v = (part.inst.props.value ?? '0') === '1' ? L1 : L0;
        const target = def.pins.find((p) => p.dir === 'out')?.name ?? def.pins[0]?.name;
        if (target) drive(target, v);
        break;
      }
      case 'pushbutton': {
        const v = (part.inst.props.value ?? '0') === '1' ? L1 : L0;
        const target = def.pins.find((p) => p.dir === 'out')?.name ?? def.pins[0]?.name;
        if (target) drive(target, v);
        break;
      }
      case 'const': {
        const v = (part.inst.props.value ?? (def.defaults?.value ?? '0')) === '1' ? L1 : L0;
        // power symbols use dir 'power', so drive every pin, not only outputs
        for (const pin of def.pins) drive(pin.name, v);
        break;
      }
      case 'clock': {
        if (initial) {
          drive(outName('OUT'), L0);
          this.scheduleClock(part, 0);
        }
        break;
      }
      case 'keyboard': {
        const val = (parseInt(String(part.inst.props.value ?? '0'), 16) || 0) & 0xf;
        // imported symbols may name their outputs differently: drive the output pins in order
        const names = outs.length ? outs.map((p) => p.name) : ['Q0', 'Q1', 'Q2', 'Q3'];
        names.slice(0, 4).forEach((n, i) => drive(n, ((val >> i) & 1) as Bit));
        break;
      }
      case 'probe': {
        const inp = inputs[0]?.name ?? 'IN';
        const ov = outs[0]?.name;
        if (ov) drive(ov, read(inp));
        break;
      }
      case 'led':
      case 'hexdisplay':
      case 'sevenseg':
      case 'ascii':
        break;
      case 'dff':
      case 'jkff':
      case 'tff': {
        if (initial) {
          part.state.q = LX; // like LogicWorks: unknown until set, reset or clocked
          part.prevClock = read(b.clockPin ?? 'CLK');
        }
        let q = (part.state.q as Bit) ?? L0;
        const clr = b.clearPin ? read(b.clearPin) : L1;
        const set = b.setPin ? read(b.setPin) : L1;
        const clrActive = b.clearPin ? clr === (b.clearActiveHigh ? L1 : L0) : false;
        const setActive = b.setPin ? set === (b.setActiveHigh ? L1 : L0) : false;
        if (clrActive && setActive) q = LX;
        else if (clrActive) q = L0;
        else if (setActive) q = L1;
        else {
          const clk = read(b.clockPin ?? 'CLK');
          const rising = part.prevClock === L0 && clk === L1;
          if (b.kind === 'dff') {
            if (rising) q = read('D');
          } else if (b.kind === 'jkff') {
            if (rising) {
              const j = read('J');
              const k = read('K');
              if (j === L1 && k === L1) q = bitNot(q);
              else if (j === L1 && k === L0) q = L1;
              else if (j === L0 && k === L1) q = L0;
              else if (j === LX || k === LX) q = LX;
            }
          } else {
            if (rising) {
              const t = read('T');
              if (t === L1) q = bitNot(q);
              else if (t === LX) q = LX;
            }
          }
          part.prevClock = clk;
          if (b.kind === 'dff' || b.kind === 'jkff' || b.kind === 'tff') part.prevClock = clk;
        }
        part.state.q = q;
        drive('Q', q);
        if (def.pins.some((p) => p.name === 'Q/')) drive('Q/', bitNot(q));
        break;
      }
      case 'latch': {
        if (initial) part.state.q = LX;
        let q = (part.state.q as Bit) ?? LX;
        const en = read(b.enablePin ?? 'EN');
        const set = b.setPin ? read(b.setPin) : L1;
        const clr = b.clearPin ? read(b.clearPin) : L1;
        const clrActive = b.clearPin ? clr === (b.clearActiveHigh ? L1 : L0) : false;
        const setActive = b.setPin ? set === (b.setActiveHigh ? L1 : L0) : false;
        if (clrActive && setActive) q = LX;
        else if (clrActive) q = L0;
        else if (setActive) q = L1;
        else if (en === L1) q = read('D');
        else if (en === LX) q = LX;
        part.state.q = q;
        drive('Q', q);
        if (def.pins.some((p) => p.name === 'Q/')) drive('Q/', bitNot(q));
        break;
      }
      case 'reg': {
        const bits = b.bits ?? 4;
        if (initial) {
          // counters/registers start at 0 (the original NAND.cct counter runs without a reset)
          for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
          part.prevClock = read(b.clockPin ?? 'CLK');
        }
        if (this.clearOn(b, read)) {
          for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
        } else {
          const clk = read(b.clockPin ?? 'CLK');
          if (part.prevClock === L0 && clk === L1) {
            for (let i = 0; i < bits; i++) part.state[`q${i}`] = read(`D${i}`);
          }
          part.prevClock = clk;
        }
        for (let i = 0; i < bits; i++) drive(`Q${i}`, (part.state[`q${i}`] as Bit) ?? LX);
        break;
      }
      case 'counter': {
        const bits = b.bits ?? 4;
        if (initial) {
          // counters/registers start at 0 (the original NAND.cct counter runs without a reset)
          for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
          part.prevClock = read(b.clockPin ?? 'CLK');
        }
        const has = (n: string) => def.pins.some((p) => p.name === n);
        const ldName = b.loadPin ?? (has('LD/') ? 'LD/' : undefined);
        const enName = b.enablePin ?? (has('EN') ? 'EN' : undefined);
        const upName = b.upPin ?? (has('UP') ? 'UP' : undefined);
        const enOn = (): boolean => (enName ? (b.enableActiveLow ? read(enName) === L0 : read(enName) !== L0) : true);
        const upOn = (): boolean => (upName ? read(upName) !== L0 : true);
        if (this.clearOn(b, read)) {
          for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
        } else {
          const clk = read(b.clockPin ?? 'CLK');
          if (part.prevClock === L0 && clk === L1) {
            const ld = ldName ? read(ldName) === L0 : false;
            if (ld) {
              for (let i = 0; i < bits; i++) if (has(`D${i}`)) part.state[`q${i}`] = read(`D${i}`);
            } else if (enOn()) {
              const up = upOn();
              const anyUnknown = Array.from({ length: bits }, (_, i) => part.state[`q${i}`]).some((v) => v !== L0 && v !== L1);
              if (anyUnknown) {
                for (let i = 0; i < bits; i++) part.state[`q${i}`] = LX; // counting from an unknown value stays unknown
              } else {
                const cur = this.readStateNumber(part, bits);
                const next = up ? (cur + 1) % (1 << bits) : (cur - 1 + (1 << bits)) % (1 << bits);
                for (let i = 0; i < bits; i++) part.state[`q${i}`] = ((next >> i) & 1) as Bit;
              }
            }
          }
          part.prevClock = clk;
        }
        for (let i = 0; i < bits; i++) drive(`Q${i}`, (part.state[`q${i}`] as Bit) ?? LX);
        if (b.carryPin && has(b.carryPin)) {
          // ripple carry out, active low: low while counting is enabled and the counter is at its end
          const cur = Array.from({ length: bits }, (_, i) => (part.state[`q${i}`] as Bit) ?? LX);
          if (cur.some((v) => v !== L0 && v !== L1)) drive(b.carryPin, LX);
          else {
            const n = cur.reduce<number>((acc, v, i) => acc + (v === L1 ? 1 << i : 0), 0);
            const atEnd = upOn() ? n === (1 << bits) - 1 : n === 0;
            drive(b.carryPin, enOn() && atEnd ? L0 : L1);
          }
        }
        if (has('RCO')) {
          const all = Array.from({ length: bits }, (_, i) => (part.state[`q${i}`] as Bit) ?? LX);
          drive('RCO', reduceAnd(all));
        }
        break;
      }
      case 'shift': {
        const bits = b.bits ?? 4;
        if (initial) {
          // counters/registers start at 0 (the original NAND.cct counter runs without a reset)
          for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
          part.prevClock = read(b.clockPin ?? 'CLK');
        }
        if (this.clearOn(b, read)) {
          for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
        } else {
          const clk = read(b.clockPin ?? 'CLK');
          if (part.prevClock === L0 && clk === L1) {
            const shName = b.loadPin ?? (def.pins.some((p) => p.name === 'SH/LD') ? 'SH/LD' : undefined);
            const shift = shName ? read(shName) === L1 : true;
            if (shift) {
              for (let i = bits - 1; i > 0; i--) part.state[`q${i}`] = (part.state[`q${i - 1}`] as Bit) ?? LX;
              part.state.q0 = read(b.serialIn ?? 'SI');
            } else {
              for (let i = 0; i < bits; i++) if (def.pins.some((p) => p.name === `D${i}`)) part.state[`q${i}`] = read(`D${i}`);
            }
          }
          part.prevClock = clk;
        }
        for (let i = 0; i < bits; i++) drive(`Q${i}`, (part.state[`q${i}`] as Bit) ?? LX);
        break;
      }
      case 'mux': {
        const selects = b.selects ?? 1;
        const sels: Bit[] = [];
        for (let i = 0; i < selects; i++) sels.push(read(`S${i}`));
        const n = 1 << selects;
        const yName = def.pins.find((p) => p.dir === 'out')?.name ?? 'Y';
        const enMux = def.pins.some((p) => p.name === 'EN') ? read('EN') : L1;
        if (enMux === L0) drive(yName, L0);
        else if (enMux !== L1) drive(yName, LX);
        else if (sels.some((s) => s !== L0 && s !== L1)) drive(yName, LX);
        else {
          const idx = sels.reduce<number>((a, s, i) => a + (s === L1 ? 1 << i : 0), 0);
          if (idx < n && def.pins.some((p) => p.name === `D${idx}`)) drive(yName, read(`D${idx}`));
          else drive(yName, LX);
        }
        break;
      }
      case 'decoder': {
        const selects = b.selects ?? 2;
        const n = 1 << selects;
        const sels: Bit[] = [];
        for (let i = 0; i < selects; i++) sels.push(read(`S${i}`));
        const valid = sels.every((s) => s === L0 || s === L1);
        // EN/ (active low): a high level switches every output to its inactive level
        const enRaw = def.pins.some((p) => p.name === 'EN/') ? read('EN/') : L0;
        const enDec: Bit = b.enableActiveHigh && enRaw !== LX ? bitNot(enRaw) : enRaw;
        const idx = valid && enDec === L0 ? sels.reduce<number>((a, s, i) => a + (s === L1 ? 1 << i : 0), 0) : -1;
        if (enDec === LX) {
          for (let i = 0; i < n; i++) if (def.pins.some((p) => p.name === `Q${i}`)) drive(`Q${i}`, LX);
          break;
        }
        for (let i = 0; i < n; i++) {
          const pin = `Q${i}`;
          if (!def.pins.some((p) => p.name === pin)) continue;
          const active = i === idx;
          drive(pin, b.outActiveLow ? (active ? L0 : L1) : active ? L1 : L0);
        }
        break;
      }
      case 'adder': {
        const bits = b.bits ?? 4;
        let carry = def.pins.some((p) => p.name === 'CI') ? read('CI') : L0;
        for (let i = 0; i < bits; i++) {
          const a = read(`A${i}`);
          const bb = def.pins.some((p) => p.name === `B${i}`) ? read(`B${i}`) : L0; // incrementers have no B
          const s1 = bitXor(a, bb);
          const sum = bitXor(s1, carry);
          const c1 = bitAnd(a, bb);
          const c2 = bitAnd(s1, carry);
          carry = bitOr(c1, c2);
          drive(`S${i}`, sum);
        }
        if (def.pins.some((p) => p.name === 'CO')) drive('CO', carry);
        break;
      }
      case 'comparator': {
        const bits = b.bits ?? 4;
        const a = this.readStateNumber(part, bits, 'A');
        const bb = this.readStateNumber(part, bits, 'B');
        const av = this.readPinsNumber(def, read, bits, 'A');
        const bv = this.readPinsNumber(def, read, bits, 'B');
        if (av == null || bv == null) {
          drive('EQ', LX);
          drive('GT', LX);
          drive('LT', LX);
        } else {
          drive('EQ', av === bv ? L1 : L0);
          drive('GT', av > bv ? L1 : L0);
          drive('LT', av < bv ? L1 : L0);
        }
        break;
      }
      case 'ic': {
        this.evaluateIC(part, read, drive, initial);
        break;
      }
      case 'pla': {
        // inputs I0..In-1 then outputs O0..Om-1; input j is bit (nIn-1-j) of the stored terms
        const pla = b.pla;
        if (!pla) break;
        const ins: Bit[] = [];
        for (let j = 0; j < pla.nIn; j++) ins.push(read(`I${j}`));
        pla.outs.forEach((terms, o) => {
          let result: Bit = L0;
          for (const t of terms) {
            let term: Bit = L1;
            for (let j = 0; j < pla.nIn; j++) {
              const bit = pla.nIn - 1 - j;
              if (!((t.mask >> bit) & 1)) continue;
              const want = (t.val >> bit) & 1;
              const v = ins[j];
              const lit: Bit = v === L0 ? (want ? L0 : L1) : v === L1 ? (want ? L1 : L0) : LX;
              term = bitAnd(term, lit);
              if (term === L0) break;
            }
            result = bitOr(result, term);
            if (result === L1) break;
          }
          drive(`O${o}`, result);
        });
        break;
      }
      case 'pullup': // handled in updateNet
      case 'port': // joined to the outer pin by flatten.ts, nothing to compute
      case 'subcircuit': // its pins are joined to the inner ports; the inner parts do the work
      case 'unknown':
      default:
        break;
    }
    part.initial = false;
  }

  private readStateNumber(part: SimPart, bits: number, prefix = 'q'): number {
    let n = 0;
    for (let i = 0; i < bits; i++) if ((part.state[`${prefix}${i}`] as Bit) === L1) n |= 1 << i;
    return n;
  }

  private readPinsNumber(def: PartDef, read: (n: string) => Bit, bits: number, prefix: string): number | null {
    let n = 0;
    for (let i = 0; i < bits; i++) {
      if (!def.pins.some((p) => p.name === `${prefix}${i}`)) return null;
      const v = read(`${prefix}${i}`);
      if (v !== L0 && v !== L1) return null;
      if (v === L1) n |= 1 << i;
    }
    return n;
  }

  private scheduleClock(part: SimPart, delay: number): void {
    const freq = Math.max(0.0001, Number(part.inst.props.freq ?? '10'));
    const half = Math.max(1, Math.round(1e9 / (2 * freq)));
    const out = part.def.pins.find((p) => p.dir === 'out')?.name ?? 'OUT';
    this.schedule(delay + half, () => {
      if (this.stopped) return;
      const netId = part.pinNet.get(out);
      if (netId == null) return;
      const cur = this.nets[netId].value === L1 ? L1 : L0;
      this.drive(part, out, cur === L1 ? L0 : L1);
      this.scheduleClock(part, 0);
    });
  }

  private drive(part: SimPart, pinName: string, value: Bit): void {
    const netId = part.pinNet.get(pinName);
    if (netId == null) return;
    const key = `${part.inst.id}.${pinName}`;
    const net = this.nets[netId];
    if (net.drivers.get(key) === value) return;
    net.drivers.set(key, value);
    this.schedule(this.initializing || part.initial ? 0 : DELAY, () => this.updateNet(netId));
  }

  private updateNet(netId: number): void {
    this.noteDelta();
    const net = this.nets[netId];
    let v: Bit = LZ;
    for (const d of net.drivers.values()) {
      if (d === LZ) continue;
      if (v === LZ) v = d;
      else if (v === LX || d === LX) v = LX;
      else if (v !== d) v = LX;
    }
    // a pull-up resistor makes an undriven net high
    if (v === LZ && this.pulledUp.has(netId)) v = L1;
    if (v === net.value) return;
    net.value = v;
    this.opts.onNetChange?.(net.id, v, this.time);
    for (const pin of net.pins) {
      const part = this.parts.get(pin.partId);
      if (!part) continue;
      const pinDef = part.def.pins.find((p) => p.name === pin.pinName);
      if (!pinDef) continue;
      if (pinDef.dir === 'in' || pinDef.dir === 'inout') {
        this.requestEval(part);
      }
    }
  }

  private requestEval(part: SimPart): void {
    if (part.pending) return;
    part.pending = true;
    this.schedule(0, () => {
      part.pending = false;
      this.evaluate(part);
    });
  }

  /** advance to absolute time (ns) */
  advanceTo(targetTime: number): void {
    this.eventBudget = 250000;
    while (this.queue.size && this.eventBudget-- > 0) {
      const e = this.queue.peek()!;
      if (e.t > targetTime) break;
      this.queue.pop();
      this.time = Math.max(this.time, e.t);
      e.fn();
      if (this.stopped) break;
    }
    this.time = Math.max(this.time, targetTime);
  }

  /** Clear unknown (X) stored values: flip-flops, latches, registers and counters resolve to 0. */
  clearUnknowns(): void {
    for (const part of this.parts.values()) {
      let changed = false;
      for (const k of Object.keys(part.state)) {
        if (/^q\d*$/.test(k) && part.state[k] === LX) {
          part.state[k] = L0;
          changed = true;
        }
      }
      if (changed) this.evaluate(part);
    }
    this.settle();
  }

  /** Propagate pending logic changes immediately without advancing visible time (live edit mode). */
  settle(): void {
    const t0 = this.time;
    this.advanceTo(t0 + 20_000);
    this.time = t0;
  }

  runFor(deltaNs: number): void {
    this.advanceTo(this.time + Math.max(0, deltaNs));
  }

  /** process exactly the next scheduled event */
  stepEvent(): boolean {
    const e = this.queue.peek();
    if (!e) return false;
    this.queue.pop();
    this.time = Math.max(this.time, e.t);
    e.fn();
    return true;
  }

  nextEventTime(): number | null {
    return this.queue.peek()?.t ?? null;
  }

  setStopped(v: boolean): void {
    this.stopped = v;
  }

  setInput(partId: string, value: string | number): void {
    const part = this.parts.get(partId);
    if (!part) return;
    const v = typeof value === 'number' ? value.toString(16) : value;
    part.inst.props.value = v;
    this.evaluate(part);
  }

  setSwitch(partId: string, on: boolean): void {
    this.setInput(partId, on ? '1' : '0');
  }

  press(partId: string, down: boolean): void {
    this.setInput(partId, down ? '1' : '0');
  }

  getNetValue(netId: number): Bit {
    return this.nets[netId]?.value ?? LZ;
  }

  getNetName(netId: number): string {
    return this.nets[netId]?.name ?? '';
  }

  getPinValue(partId: string, pinName: string): Bit | undefined {
    const part = this.parts.get(partId);
    if (!part) return undefined;
    const netId = part.pinNet.get(pinName);
    if (netId == null) return undefined;
    return this.nets[netId].value;
  }

  pinValues(): Map<string, Bit> {
    const map = new Map<string, Bit>();
    for (const part of this.parts.values()) {
      for (const pin of part.def.pins) {
        const id = part.pinNet.get(pin.name);
        if (id != null) map.set(`${part.inst.id}.${pin.name}`, this.nets[id].value);
      }
    }
    return map;
  }

  netValues(): Map<number, Bit> {
    const map = new Map<number, Bit>();
    for (const n of this.nets) map.set(n.id, n.value);
    return map;
  }

  private evaluateIC(part: SimPart, read: (n: string) => Bit, drive: (n: string, v: Bit) => void, initial: boolean): void {
    const kind = part.def.behavior.ic ?? '';
    const has = (n: string) => part.def.pins.some((p) => p.name === n);
    const hzOuts = () => {
      for (const p of part.def.pins) if (p.dir === 'out' || p.dir === 'inout') drive(p.name, LZ);
    };
    const dffStage = (clkName: string, dName: string, qName: string, qbName: string, clrName: string, preName: string, key: string) => {
      if (initial) part.state[`${key}q`] = L0;
      let q = (part.state[`${key}q`] as Bit) ?? L0;
      const clr = has(clrName) ? read(clrName) : L1;
      const pre = has(preName) ? read(preName) : L1;
      if (clr === L0 && pre === L0) q = LX;
      else if (clr === L0) q = L0;
      else if (pre === L0) q = L1;
      else {
        const clk = read(clkName);
        const pk = `${key}clk` as keyof typeof part.state;
        const prev = (part.state[pk] as Bit) ?? undefined;
        if (prev === L0 && clk === L1) q = read(dName);
        part.state[pk] = clk;
      }
      part.state[`${key}q`] = q;
      drive(qName, q);
      if (has(qbName)) drive(qbName, bitNot(q));
    };

    if (/^74_(00|02|08|32|86)$/.test(kind)) {
      const count = 4;
      for (let g = 1; g <= count; g++) {
        const a = read(`A${g}`);
        const b = read(`B${g}`);
        let out: Bit;
        if (kind === '74_00') out = bitNot(bitAnd(a, b));
        else if (kind === '74_02') out = bitNot(bitOr(a, b));
        else if (kind === '74_08') out = bitAnd(a, b);
        else if (kind === '74_32') out = bitOr(a, b);
        else out = bitXor(a, b);
        drive(`X${g}`, out);
      }
      return;
    }
    if (kind === '74_04') {
      for (let g = 1; g <= 6; g++) drive(`X${g}`, bitNot(read(`A${g}`)));
      return;
    }
    if (kind === '74_10') {
      for (let g = 1; g <= 3; g++) drive(`X${g}`, bitNot(reduceAnd([read(`A${g}`), read(`B${g}`), read(`C${g}`)])));
      return;
    }
    if (kind === '74_20') {
      for (let g = 1; g <= 2; g++) drive(`X${g}`, bitNot(reduceAnd([read(`A${g}`), read(`B${g}`), read(`C${g}`), read(`D${g}`)])));
      return;
    }
    if (kind === '74_30') {
      drive('Y', bitNot(reduceAnd(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(read))));
      return;
    }
    if (kind === '74_74') {
      dffStage('CK1', 'D1', 'Q1', 'Q1/', 'CLR1', 'PRE1', 'a');
      dffStage('CK2', 'D2', 'Q2', 'Q2/', 'CLR2', 'PRE2', 'b');
      return;
    }
    if (kind === '74_73') {
      for (const [idx, ck, clr, pre] of [
        [1, 'CK1', 'CLR1', 'PRE1'],
        [2, 'CK2', 'CLR2', 'PRE2'],
      ] as const) {
        const qk = `q${idx}`;
        if (initial) part.state[qk] = L0;
        let q = (part.state[qk] as Bit) ?? L0;
        const clrV = read(clr);
        const preV = read(pre);
        if (clrV === L0 && preV === L0) q = LX;
        else if (clrV === L0) q = L0;
        else if (preV === L0) q = L1;
        else {
          const clk = read(ck);
          const pk = `ck${idx}`;
          if ((part.state[pk] as Bit) === L0 && clk === L1) {
            const j = read(`J${idx}`);
            const k = read(`K${idx}`);
            if (j === L1 && k === L1) q = bitNot(q);
            else if (j === L1 && k === L0) q = L1;
            else if (j === L0 && k === L1) q = L0;
            else if (j === LX || k === LX) q = LX;
          }
          part.state[pk] = clk;
        }
        part.state[qk] = q;
        drive(`Q${idx}`, q);
        drive(`Q${idx}/`, bitNot(q));
      }
      return;
    }
    if (kind === '74_85') {
      const av = this.readPinsNumber(part.def, read, 4, 'A');
      const bv = this.readPinsNumber(part.def, read, 4, 'B');
      if (av == null || bv == null) {
        drive('EQ', LX);
        drive('GT', LX);
        drive('LT', LX);
      } else {
        drive('EQ', av === bv ? L1 : L0);
        drive('GT', av > bv ? L1 : L0);
        drive('LT', av < bv ? L1 : L0);
      }
      return;
    }
    if (kind === '74_138') {
      const a = read('A');
      const b = read('B');
      const c = read('C');
      const g1 = read('G1');
      const g2a = read('G2A/');
      const g2b = read('G2B/');
      const enabled = g1 === L1 && g2a === L0 && g2b === L0;
      const valid = (a === L0 || a === L1) && (b === L0 || b === L1) && (c === L0 || c === L1);
      const idx = valid ? (a === L1 ? 1 : 0) + (b === L1 ? 2 : 0) + (c === L1 ? 4 : 0) : -1;
      for (let i = 0; i < 8; i++) drive(`Y${i}/`, enabled && i === idx ? L0 : L1);
      return;
    }
    if (kind === '74_139') {
      for (const g of [1, 2] as const) {
        const ga = read(`G${g}/`);
        const a = read(`A${g}`);
        const b = read(`B${g}`);
        const valid = (a === L0 || a === L1) && (b === L0 || b === L1);
        const idx = valid ? (a === L1 ? 1 : 0) + (b === L1 ? 2 : 0) : -1;
        for (let i = 0; i < 4; i++) drive(`Y${g}_${i}/`, ga === L0 && i === idx ? L0 : L1);
      }
      return;
    }
    if (kind === '74_151') {
      const e = read('E/');
      const s0 = read('S0');
      const s1 = read('S1');
      const s2 = read('S2');
      const valid = [s0, s1, s2].every((s) => s === L0 || s === L1);
      const idx = valid ? (s0 === L1 ? 1 : 0) + (s1 === L1 ? 2 : 0) + (s2 === L1 ? 4 : 0) : -1;
      let y: Bit = LX;
      if (e === L1) y = LZ;
      else if (e === L0 && idx >= 0) y = read(`D${idx}`);
      drive('Y', y);
      drive('Y/', bitNot(y));
      return;
    }
    if (kind === '74_153') {
      const s0 = read('S0');
      const s1 = read('S1');
      const valid = (s0 === L0 || s0 === L1) && (s1 === L0 || s1 === L1);
      const idx = valid ? (s0 === L1 ? 1 : 0) + (s1 === L1 ? 2 : 0) : -1;
      for (const g of [1, 2] as const) {
        const en = read(`G${g}/`);
        let y: Bit = LX;
        if (en === L1) y = LZ;
        else if (en === L0 && idx >= 0) y = read(`D${g}_${idx}`);
        drive(`Y${g}`, y);
      }
      return;
    }
    if (kind === '74_161') {
      const bits = 4;
      if (initial) {
        for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
        part.state.ck = read('CLK');
      }
      const clr = read('CLR/');
      if (clr === L0) {
        for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
      } else {
        const clk = read('CLK');
        if ((part.state.ck as Bit) === L0 && clk === L1) {
          if (read('LD/') === L0) {
            for (let i = 0; i < bits; i++) part.state[`q${i}`] = read('ABCD'[i]);
          } else if (read('ENP') === L1 && read('ENT') === L1) {
            const cur = this.readStateNumber(part, bits);
            const next = (cur + 1) & 0xf;
            for (let i = 0; i < bits; i++) part.state[`q${i}`] = ((next >> i) & 1) as Bit;
          }
        }
        part.state.ck = clk;
      }
      for (let i = 0; i < bits; i++) drive(`Q${'ABCD'[i]}`, (part.state[`q${i}`] as Bit) ?? L0);
      const all = Array.from({ length: bits }, (_, i) => (part.state[`q${i}`] as Bit) ?? LX);
      drive('RCO', read('ENT') === L1 && reduceAnd(all) === L1 ? L1 : L0);
      return;
    }
    if (kind === '74_160' || kind === '74_162' || kind === '74_163') {
      const bits = 4;
      const decade = kind !== '74_163';
      if (initial) {
        for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
        part.state.ck = read('CLK');
      }
      const clr = read('CLR/');
      if (clr === L0) {
        for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
      } else {
        const clk = read('CLK');
        if ((part.state.ck as Bit) === L0 && clk === L1) {
          if (read('LD/') === L0) {
            for (let i = 0; i < bits; i++) part.state[`q${i}`] = read('ABCD'[i]);
          } else if (read('ENP') !== L0 && read('ENT') !== L0) {
            const cur = this.readStateNumber(part, bits);
            const max = decade ? 9 : 15;
            const next = cur >= max ? 0 : cur + 1;
            for (let i = 0; i < bits; i++) part.state[`q${i}`] = ((next >> i) & 1) as Bit;
          }
        }
        part.state.ck = clk;
      }
      for (let i = 0; i < bits; i++) drive(`Q${'ABCD'[i]}`, (part.state[`q${i}`] as Bit) ?? L0);
      const all = Array.from({ length: bits }, (_, i) => (part.state[`q${i}`] as Bit) ?? LX);
      const rco = decade ? all[3] === L1 && all[0] === L1 : reduceAnd(all) === L1;
      drive('RCO', read('ENT') === L1 && rco ? L1 : L0);
      return;
    }
    if (kind === '74_174' || kind === '74_175') {
      const count = kind === '74_174' ? 6 : 4;
      if (initial) {
        for (let i = 1; i <= count; i++) part.state[`q${i}`] = L0;
        part.state.ck = read('CLK');
      }
      const clr = read('CLR/');
      const clk = read('CLK');
      const rising = (part.state.ck as Bit) === L0 && clk === L1;
      for (let i = 1; i <= count; i++) {
        if (clr === L0) part.state[`q${i}`] = L0;
        else if (rising) part.state[`q${i}`] = read(`D${i}`);
        const q = (part.state[`q${i}`] as Bit) ?? L0;
        drive(`Q${i}`, q);
        if (has(`Q${i}/`)) drive(`Q${i}/`, bitNot(q));
      }
      part.state.ck = clk;
      return;
    }
    if (kind === '74_244') {
      const o1 = read('1OE/');
      const o2 = read('2OE/');
      for (let i = 1; i <= 4; i++) {
        drive(`1Y${i}`, o1 === L0 ? read(`1A${i}`) : LZ);
        drive(`2Y${i}`, o2 === L0 ? read(`2A${i}`) : LZ);
      }
      return;
    }
    if (kind === '74_374' || kind === '74_273') {
      const bits = 8;
      if (initial) {
        for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
        part.state.ck = read('CLK');
      }
      const clr = kind === '74_273' ? read('CLR/') : L1;
      if (clr === L0) {
        for (let i = 0; i < bits; i++) part.state[`q${i}`] = L0;
      } else {
        const clk = read('CLK');
        if ((part.state.ck as Bit) === L0 && clk === L1) {
          for (let i = 0; i < bits; i++) part.state[`q${i}`] = read(`D${i}`);
        }
        part.state.ck = clk;
      }
      const oe = kind === '74_374' ? read('OE/') : L0;
      for (let i = 0; i < bits; i++) drive(`Q${i}`, oe === L0 ? ((part.state[`q${i}`] as Bit) ?? L0) : LZ);
      return;
    }
    if (kind === '74_283') {
      let carry = read('CI');
      for (let i = 0; i < 4; i++) {
        const a = read(`A${i}`);
        const b = read(`B${i}`);
        const s1 = bitXor(a, b);
        const sum = bitXor(s1, carry);
        carry = bitOr(bitAnd(a, b), bitAnd(s1, carry));
        drive(`S${i}`, sum);
      }
      drive('CO', carry);
      return;
    }
    if (kind === '74_157') {
      const s = read('S');
      const e = read('E/');
      for (let i = 1; i <= 4; i++) {
        const a = read(`${i}A`);
        const b = read(`${i}B`);
        const y = e === L1 ? LZ : s === L0 ? a : s === L1 ? b : LX;
        drive(`${i}Y`, y);
      }
      return;
    }
    if (kind === '74_283' || kind === '74_157' || kind === '74_244') {
      // fallback: unsupported family releases its outputs
      hzOuts();
      return;
    }
    hzOuts();
  }

  getPartPinPoint(partId: string, pinName: string): { x: number; y: number } | null {
    const part = this.parts.get(partId);
    if (!part) return null;
    const pin = part.def.pins.find((p) => p.name === pinName);
    if (!pin) return null;
    return pinWorld(part.inst, pin);
  }
}
