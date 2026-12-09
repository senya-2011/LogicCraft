import { buildNetlist, pinKey } from '../connectivity';
import type { PartDef, Sheet } from '../model';
import { flattenSheet } from '../sim/flatten';

/**
 * Lowering of a LogicCraft sheet to the primitives that the Minecraft exporter can build:
 *  - a NOR gate with 1..3 inputs (NOR with one input is a NOT): a redstone torch on a block that the inputs power,
 *  - inputs (lever / button / redstone block) and outputs (lamps).
 * Every other gate is composed of those (De Morgan), so the exported redstone computes the same logic function.
 */
export type McInputKind = 'lever' | 'button' | 'block';

export interface McInput {
  id: string;
  /** id of the LogicCraft part (after flattening) */
  partId: string;
  name: string;
  kind: McInputKind;
  net: number;
  initial: 0 | 1;
}

export interface McOutput {
  id: string;
  partId: string;
  name: string;
  net: number;
}

export interface McGate {
  id: string;
  /** 1..3 input nets */
  inputs: number[];
  output: number;
  /** the kind of LogicCraft gate this cell was made for (used to colour the blocks) */
  role: McRole;
}

export type McRole = 'and' | 'or' | 'xor' | 'not' | 'nor';

export interface McNetlist {
  netCount: number;
  inputs: McInput[];
  outputs: McOutput[];
  gates: McGate[];
  warnings: string[];
  /** parts that cannot be exported: the circuit would not be equivalent, so the export must stop */
  errors: string[];
}

class Builder {
  netCount = 0;
  role: McRole = 'nor';
  gates: McGate[] = [];
  net(): number {
    return this.netCount++;
  }
  nor(ins: number[], out?: number): number {
    if (ins.length < 1 || ins.length > 3) throw new Error('NOR cell takes 1..3 inputs');
    const o = out ?? this.net();
    this.gates.push({ id: `g${this.gates.length}`, inputs: [...ins], output: o, role: this.role });
    return o;
  }
  not(a: number, out?: number): number {
    return this.nor([a], out);
  }
  /** the value of x on net `out` (or x itself when no target net is demanded) */
  private ret(x: number, out?: number): number {
    return out === undefined ? x : this.not(this.not(x), out);
  }
  or(xs: number[], out?: number): number {
    if (xs.length === 1) return this.ret(xs[0], out);
    if (xs.length <= 3) return this.not(this.nor(xs), out);
    const parts: number[] = [];
    for (let i = 0; i < xs.length; i += 3) parts.push(this.or(xs.slice(i, i + 3)));
    return this.or(parts, out);
  }
  nor_(xs: number[], out?: number): number {
    if (xs.length <= 3) return this.nor(xs, out);
    return this.not(this.or(xs), out);
  }
  and(xs: number[], out?: number): number {
    if (xs.length === 1) return this.ret(xs[0], out);
    return this.nor_(xs.map((x) => this.not(x)), out);
  }
  nand(xs: number[], out?: number): number {
    if (xs.length === 1) return this.not(xs[0], out);
    return this.or(xs.map((x) => this.not(x)), out);
  }
  xor2(a: number, b: number, out?: number): number {
    return this.nor([this.nor([a, b]), this.and([a, b])], out);
  }
  xor(xs: number[], out?: number): number {
    if (xs.length === 1) return this.ret(xs[0], out);
    let acc = xs[0];
    for (let i = 1; i < xs.length; i++) acc = this.xor2(acc, xs[i], i === xs.length - 1 ? out : undefined);
    return acc;
  }
  xnor(xs: number[], out?: number): number {
    if (xs.length === 1) return this.not(xs[0], out);
    return this.not(this.xor(xs), out);
  }
}

/** Reduce the sheet (sub-circuits are expanded first) to a netlist of NOR gates, inputs and outputs. */
export function lowerSheet(sheet: Sheet, defs: Map<string, PartDef>): McNetlist {
  const flat = flattenSheet(sheet, defs);
  const nl = buildNetlist(flat.sheet, flat.defs);
  const b = new Builder();
  b.netCount = nl.nets.length;
  const warnings: string[] = [...flat.warnings];
  const errors: string[] = [];
  const inputs: McInput[] = [];
  const outputs: McOutput[] = [];
  const names = new Set<string>();
  const uniqueName = (base: string, id: string) => {
    let n = base || id;
    if (names.has(n)) n = `${n}_${id}`;
    names.add(n);
    return n;
  };
  const undriven = (what: string): number => {
    warnings.push(`${what}: an unconnected pin is treated as 0`);
    return b.net();
  };

  for (const part of flat.sheet.parts) {
    const def = flat.defs.get(part.defId);
    if (!def) {
      errors.push(`${part.ref || part.id}: unknown part "${part.defId}"`);
      continue;
    }
    if (def.inner || def.behavior.kind === 'subcircuit') continue; // its inner parts were expanded
    const label = part.label || part.ref || part.id;
    const netOf = (pinName: string): number | undefined => nl.pinToNet.get(pinKey(part.id, pinName));
    const bh = def.behavior;
    switch (bh.kind) {
      case 'port':
      case 'pullup':
        break;
      case 'switch':
      case 'pushbutton': {
        const out = def.pins.find((p) => p.dir === 'out')?.name ?? 'OUT';
        const net = netOf(out);
        if (net === undefined) break; // a switch that drives nothing
        inputs.push({
          id: part.id,
          partId: part.id,
          name: uniqueName(label, part.id),
          kind: bh.kind === 'switch' ? 'lever' : 'button',
          net,
          initial: bh.kind === 'switch' && (part.props.value ?? '0') === '1' ? 1 : 0,
        });
        break;
      }
      case 'const': {
        const pin = def.pins[0]?.name ?? 'OUT';
        const net = netOf(pin);
        const value = (part.props.value ?? def.defaults?.value ?? '0') === '1';
        if (net !== undefined && value) inputs.push({ id: part.id, partId: part.id, name: uniqueName(label, part.id), kind: 'block', net, initial: 1 });
        break;
      }
      case 'led':
      case 'probe': {
        const pin = def.pins.find((p) => p.dir === 'in')?.name ?? 'IN';
        const net = netOf(pin);
        outputs.push({ id: part.id, partId: part.id, name: uniqueName(label, part.id), net: net ?? undriven(label) });
        break;
      }
      case 'not':
      case 'buffer': {
        const inPin = def.pins.find((p) => p.dir === 'in')?.name ?? 'IN';
        const outNet = netOf('OUT');
        if (outNet === undefined) break;
        const inNet = netOf(inPin) ?? undriven(label);
        b.role = 'not';
        if (bh.kind === 'not') b.not(inNet, outNet);
        else b.not(b.not(inNet), outNet);
        break;
      }
      case 'gate': {
        const outNet = netOf('OUT');
        if (outNet === undefined) break;
        const op = bh.op ?? 'and';
        const inPins = def.pins.filter((p) => p.dir === 'in');
        b.role = op === 'and' ? 'and' : op === 'or' ? (bh.invertedOutput ? 'nor' : 'or') : 'xor';
        let ins = inPins.map((p) => netOf(p.name) ?? undriven(`${label}.${p.name}`));
        const inv = bh.invertedInputs ?? [];
        ins = ins.map((n, i) => (inv.includes(i) ? b.not(n) : n));
        const invOut = !!bh.invertedOutput;
        if (op === 'and') void (invOut ? b.nand(ins, outNet) : b.and(ins, outNet));
        else if (op === 'or') void (invOut ? b.nor_(ins, outNet) : b.or(ins, outNet));
        else void (invOut ? b.xnor(ins, outNet) : b.xor(ins, outNet));
        break;
      }
      default:
        errors.push(`${label} (${def.name}): this kind of part cannot be built from redstone yet`);
    }
  }

  // every net may have at most one driver
  const driver = new Map<number, string>();
  const claim = (net: number, who: string) => {
    const prev = driver.get(net);
    if (prev) errors.push(`two outputs drive the same wire (${prev} and ${who})`);
    else driver.set(net, who);
  };
  for (const g of b.gates) claim(g.output, `gate ${g.id}`);
  for (const i of inputs) claim(i.net, i.name);

  return { netCount: b.netCount, inputs, outputs, gates: b.gates, warnings, errors };
}

/**
 * Evaluate the netlist: the settled value of every net for the given input values (by input id).
 * Loops (latches) are iterated to a fixed point; `stable` is false when it never settled.
 */
export function evalNetlist(nl: McNetlist, values: ReadonlyMap<string, 0 | 1>, prev?: Uint8Array): { v: Uint8Array; stable: boolean } {
  const v = prev ? Uint8Array.from(prev) : new Uint8Array(nl.netCount);
  for (const i of nl.inputs) v[i.net] = values.get(i.id) ?? i.initial;
  const driven = new Set(nl.inputs.map((i) => i.net));
  for (let round = 0; round < nl.gates.length * 2 + 8; round++) {
    let changed = false;
    for (const g of nl.gates) {
      let any = 0;
      for (const n of g.inputs) any |= v[n];
      const o = any ? 0 : 1;
      if (!driven.has(g.output) && v[g.output] !== o) {
        v[g.output] = o;
        changed = true;
      }
    }
    if (!changed) return { v, stable: true };
  }
  return { v, stable: false };
}
