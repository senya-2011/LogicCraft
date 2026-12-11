import { buildNetlist, pinKey } from '../connectivity';
import type { PartDef, PartInstance, Sheet } from '../model';
import { flattenSheet } from '../sim/flatten';

/**
 * Lowering of a LogicCraft sheet to the primitives that the Minecraft exporter can build:
 *  - a NOR gate with 1..3 inputs (NOR with one input is a NOT): a redstone torch on a block that the inputs power,
 *  - inputs (lever / button / redstone block) and outputs (lamps).
 * Every other gate is composed of those (De Morgan), so the exported redstone computes the same logic function.
 */
export type McInputKind = 'lever' | 'button' | 'block' | 'port';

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

/** an instance of a module (a user-made part that is used several times and is built once as a tile) */
export interface McMacro {
  id: string;
  /** key in McNetlist.modules */
  module: string;
  /** nets that feed the module's input ports (same order as module.inputs) */
  inputs: number[];
  /** nets driven by the module's output ports (same order as module.outputs) */
  outputs: number[];
  label: string;
}

export interface McNetlist {
  netCount: number;
  macros: McMacro[];
  /** modules shared by all macros (also referenced from nested modules) */
  modules: Map<string, McNetlist>;
  inputs: McInput[];
  outputs: McOutput[];
  gates: McGate[];
  warnings: string[];
  /** parts that cannot be exported: the circuit would not be equivalent, so the export must stop */
  errors: string[];
}

export class Builder {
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

/** Total number of NOR gates, counting every instance of every module. */
export function countGates(nl: McNetlist): number {
  return nl.gates.length + nl.macros.reduce((n, m) => n + countGates(nl.modules.get(m.module)!), 0);
}

function hasCycle(nl: McNetlist): boolean {
  const driver = new Map<number, { ins: number[] }>();
  for (const g of nl.gates) driver.set(g.output, { ins: g.inputs });
  for (const m of nl.macros) for (const o of m.outputs) driver.set(o, { ins: m.inputs });
  const state = new Map<number, number>();
  const visit = (net: number): boolean => {
    const d = driver.get(net);
    if (!d) return false;
    const st = state.get(net);
    if (st === 1) return true;
    if (st === 2) return false;
    state.set(net, 1);
    for (const i of d.ins) if (visit(i)) return true;
    state.set(net, 2);
    return false;
  };
  for (const net of driver.keys()) if (visit(net)) return true;
  return false;
}

export interface LowerOptions {
  /** build sub-circuits that are used several times once, as tiles (default true) */
  tiles?: boolean;
}

/** Reduce the sheet to a netlist of NOR gates, inputs and outputs; repeated user-made parts become modules. */
export function lowerSheet(sheet: Sheet, defs: Map<string, PartDef>, opts: LowerOptions = {}): McNetlist {
  const useTiles = opts.tiles ?? true;
  const flat = flattenSheet(sheet, defs);
  const gnl = buildNetlist(flat.sheet, flat.defs);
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
  const modules = new Map<string, McNetlist>();

  // user-made part instances (the flattened sheet keeps them next to their expanded insides)
  const instDef = new Map<string, PartDef>();
  for (const p of flat.sheet.parts) {
    const d = flat.defs.get(p.defId);
    if (d?.inner) instDef.set(p.id, d);
  }
  const useCount = new Map<PartDef, number>();
  for (const d of instDef.values()) useCount.set(d, (useCount.get(d) ?? 0) + 1);
  const moduleOf = new Map<PartDef, string | null>();
  const depthOf = (id: string) => id.split('/').length;

  interface Ctx {
    b: Builder;
    nm: (globalNet: number) => number;
    top: boolean;
    /** may repeated parts below this scope become tiles (only the outermost level is tiled) */
    tiles: boolean;
    fail: boolean;
    macros: McMacro[];
  }

  const lowerPart = (part: PartInstance, ctx: Ctx): void => {
    const def = flat.defs.get(part.defId);
    if (!def) {
      errors.push(`${part.ref || part.id}: unknown part "${part.defId}"`);
      return;
    }
    if (def.inner || def.behavior.kind === 'subcircuit') return; // its inner parts were expanded
    const { b } = ctx;
    const label = part.label || part.ref || part.id;
    const netOf = (pinName: string): number | undefined => {
      const g = gnl.pinToNet.get(pinKey(part.id, pinName));
      return g === undefined ? undefined : ctx.nm(g);
    };
    const undriven = (what: string): number => {
      warnings.push(`${what}: an unconnected pin is treated as 0`);
      return b.net();
    };
    const bh = def.behavior;
    switch (bh.kind) {
      case 'port':
      case 'pullup':
        break;
      case 'switch':
      case 'pushbutton': {
        if (!ctx.top) return void (ctx.fail = true);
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
        if (!ctx.top) return void (ctx.fail = true);
        const pin = def.pins[0]?.name ?? 'OUT';
        const net = netOf(pin);
        const value = (part.props.value ?? def.defaults?.value ?? '0') === '1';
        if (net !== undefined && value) inputs.push({ id: part.id, partId: part.id, name: uniqueName(label, part.id), kind: 'block', net, initial: 1 });
        break;
      }
      case 'led':
      case 'probe': {
        if (!ctx.top) return void (ctx.fail = true);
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
        if (!ctx.top) return void (ctx.fail = true);
        errors.push(`${label} (${def.name}): this kind of part cannot be built from redstone yet`);
    }
  };

  /** lower every part below `prefix` ('' = the whole sheet); repeated user-made parts become macros */
  const lowerScope = (prefix: string, ctx: Ctx): void => {
    const parts = flat.sheet.parts.filter((p) => p.id.startsWith(prefix));
    const skip: string[] = [];
    if (ctx.tiles) {
      const insts = parts.filter((p) => instDef.has(p.id)).sort((x, y) => depthOf(x.id) - depthOf(y.id));
      for (const inst of insts) {
        if (skip.some((sp) => inst.id.startsWith(sp))) continue;
        const def = instDef.get(inst.id)!;
        if ((useCount.get(def) ?? 0) < 2) continue;
        const key = tileModule(def, inst);
        if (!key) continue;
        skip.push(`${inst.id}/`);
        const mod = modules.get(key)!;
        const pinNet = (pinName: string): number | undefined => {
          const g = gnl.pinToNet.get(pinKey(inst.id, pinName));
          return g === undefined ? undefined : ctx.nm(g);
        };
        const label = inst.label || inst.ref || inst.id;
        ctx.macros.push({
          id: inst.id,
          module: key,
          label,
          inputs: mod.inputs.map((pi) => pinNet(pi.id) ?? (warnings.push(`${label}.${pi.id}: an unconnected pin is treated as 0`), ctx.b.net())),
          outputs: mod.outputs.map((po) => pinNet(po.id) ?? ctx.b.net()),
        });
      }
    }
    for (const part of parts) {
      if (skip.some((sp) => part.id.startsWith(sp))) continue;
      lowerPart(part, ctx);
    }
  };

  /** build the module of a user-made part once (from one instance); null when it cannot be a tile */
  const tileModule = (def: PartDef, inst: PartInstance): string | null => {
    if (moduleOf.has(def)) return moduleOf.get(def)!;
    moduleOf.set(def, null);
    const mb = new Builder();
    const local = new Map<number, number>();
    let fresh = -1;
    const nm = (g: number): number => {
      let l = local.get(g);
      if (l === undefined) {
        l = mb.net();
        local.set(g, l);
      }
      return l;
    };
    const mIn: McInput[] = [];
    const mOut: McOutput[] = [];
    for (const pin of def.pins) {
      if (pin.dir !== 'in' && pin.dir !== 'out') return null;
      const g = gnl.pinToNet.get(pinKey(inst.id, pin.name));
      const net = nm(g ?? fresh--);
      if (pin.dir === 'in') mIn.push({ id: pin.name, partId: pin.name, name: pin.name, kind: 'port', net, initial: 0 });
      else mOut.push({ id: pin.name, partId: pin.name, name: pin.name, net });
    }
    const ports = [...mIn.map((i) => i.net), ...mOut.map((o) => o.net)];
    if (new Set(ports).size !== ports.length || !mIn.length || !mOut.length) return null;
    const ctx: Ctx = { b: mb, nm, top: false, tiles: false, fail: false, macros: [] };
    lowerScope(`${inst.id}/`, ctx);
    if (ctx.fail) return null;
    const mod: McNetlist = { netCount: mb.netCount, macros: ctx.macros, modules, inputs: mIn, outputs: mOut, gates: mb.gates, warnings: [], errors: [] };
    if (countGates(mod) < 3 || hasCycle(mod)) return null;
    const driven = new Set<number>([...mb.gates.map((g) => g.output), ...ctx.macros.flatMap((m) => m.outputs)]);
    if (mIn.some((i) => driven.has(i.net)) || mOut.some((o) => !driven.has(o.net))) return null;
    const key = `m${modules.size}`;
    modules.set(key, mod);
    moduleOf.set(def, key);
    return key;
  };

  const b = new Builder();
  b.netCount = gnl.nets.length;
  const top: Ctx = { b, nm: (g) => g, top: true, tiles: useTiles, fail: false, macros: [] };
  lowerScope('', top);

  // every net may have at most one driver
  const driver = new Map<number, string>();
  const claim = (net: number, who: string) => {
    const prev = driver.get(net);
    if (prev) errors.push(`two outputs drive the same wire (${prev} and ${who})`);
    else driver.set(net, who);
  };
  for (const g of b.gates) claim(g.output, `gate ${g.id}`);
  for (const m of top.macros) for (const o of m.outputs) claim(o, m.label);
  for (const i of inputs) claim(i.net, i.name);

  return { netCount: b.netCount, macros: top.macros, modules, inputs, outputs, gates: b.gates, warnings, errors };
}

/**
 * Evaluate the netlist: the settled value of every net for the given input values (by input id).
 * Loops (latches) are iterated to a fixed point; `stable` is false when it never settled.
 */
export function evalNetlist(nl: McNetlist, values: ReadonlyMap<string, 0 | 1>, prev?: Uint8Array): { v: Uint8Array; stable: boolean } {
  const v = prev ? Uint8Array.from(prev) : new Uint8Array(nl.netCount);
  for (const i of nl.inputs) v[i.net] = values.get(i.id) ?? i.initial;
  const driven = new Set(nl.inputs.map((i) => i.net));
  for (let round = 0; round < (nl.gates.length + nl.macros.length) * 2 + 8; round++) {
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
    for (const m of nl.macros) {
      const mod = nl.modules.get(m.module)!;
      const r = evalNetlist(mod, new Map(mod.inputs.map((p, k) => [p.id, v[m.inputs[k]] as 0 | 1])));
      mod.outputs.forEach((o, k) => {
        if (v[m.outputs[k]] !== r.v[o.net]) {
          v[m.outputs[k]] = r.v[o.net];
          changed = true;
        }
      });
    }
    if (!changed) return { v, stable: true };
  }
  return { v, stable: false };
}
