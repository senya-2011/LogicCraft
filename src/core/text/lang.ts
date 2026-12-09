/*
 * LogicCraft circuit text: a small language for gate circuits.
 *
 *   circuit full adder            # optional title
 *   in a, b, cin                  # switches (in a = 1: starts on)
 *   button go                     # push button
 *   out sum, cout                 # probes
 *   sum  = a ^ b ^ cin            # operators: ~ (not), & (and), ^ (xor), | (or)
 *   cout = (a & b) | (cin & (a ^ b))
 *   q  = nor(r, qn)               # functions: and or xor nand nor xnor not buf, any number of arguments
 *   qn = nor(s, q)                # signals may be used before they are defined (latches)
 *
 * `compileCircuit` draws the text as a sheet (gates, switches, probes, wires); `sheetToText` writes a sheet back.
 */
import { createEmptyProject, pinWorld, type PartDef, type PartInstance, type Point, type Project, type Sheet, type Wire } from '../model';
import { BUILTIN_DEFS, BUILTIN_MAP } from '../parts/library';
import { buildNetlist } from '../connectivity';
import { Builder, type McInput, type McNetlist, type McOutput, type McRole } from '../mc/lower';

export interface TextError {
  line: number;
  message: string;
}

export interface Compiled {
  project?: Project;
  errors: TextError[];
  name: string;
  inputs: { name: string; initial: 0 | 1; button: boolean }[];
  outputs: string[];
  /** the NOR netlist, when asked for (`netlistOnly`): no sheet is drawn, so it is fast for huge circuits */
  netlist?: McNetlist;
}

/* ------------------------------------------------------------------ */
/* Parser                                                             */
/* ------------------------------------------------------------------ */

type Expr = { k: 'id'; name: string; line: number } | { k: 'const'; v: 0 | 1; line: number } | { k: 'call'; fn: string; args: Expr[]; line: number };

const FUNCS = new Set(['and', 'or', 'xor', 'nand', 'nor', 'xnor', 'not', 'buf']);

interface Tok {
  t: 'id' | 'num' | 'sym';
  s: string;
}

function tokenize(src: string, line: number, errors: TextError[]): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) i++;
    else if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_.[\]]/.test(src[j])) j++;
      out.push({ t: 'id', s: src.slice(i, j) });
      i = j;
    } else if (/[0-9]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[0-9]/.test(src[j])) j++;
      out.push({ t: 'num', s: src.slice(i, j) });
      i = j;
    } else if ('()&|^~!,='.includes(c)) {
      out.push({ t: 'sym', s: c });
      i++;
    } else {
      errors.push({ line, message: `unexpected character "${c}"` });
      i++;
    }
  }
  return out;
}

class ExprParser {
  private p = 0;
  constructor(
    private toks: Tok[],
    private line: number,
    private errors: TextError[],
  ) {}
  private peek = () => this.toks[this.p];
  private take = () => this.toks[this.p++];
  private isSym = (s: string) => this.peek()?.t === 'sym' && this.peek().s === s;
  done() {
    return this.p >= this.toks.length;
  }
  fail(message: string): never {
    this.errors.push({ line: this.line, message });
    throw new Error(message);
  }
  parse(): Expr {
    const e = this.or();
    if (!this.done()) this.fail(`unexpected "${this.peek().s}"`);
    return e;
  }
  private bin(next: () => Expr, op: string, fn: string): Expr {
    let e = next();
    while (this.isSym(op)) {
      this.take();
      const r = next();
      e = e.k === 'call' && e.fn === fn && (e as { chain?: boolean }).chain ? { ...e, args: [...e.args, r] } : { k: 'call', fn, args: [e, r], line: this.line, chain: true } as Expr;
    }
    return e;
  }
  private or = (): Expr => this.bin(this.xor, '|', 'or');
  private xor = (): Expr => this.bin(this.and, '^', 'xor');
  private and = (): Expr => this.bin(this.not, '&', 'and');
  private not = (): Expr => {
    if (this.isSym('~') || this.isSym('!')) {
      this.take();
      return { k: 'call', fn: 'not', args: [this.not()], line: this.line };
    }
    return this.atom();
  };
  private atom(): Expr {
    const t = this.take();
    if (!t) this.fail('the expression ends too early');
    if (t.t === 'num') {
      if (t.s !== '0' && t.s !== '1') this.fail(`only 0 and 1 are numbers here, not ${t.s}`);
      return { k: 'const', v: t.s === '1' ? 1 : 0, line: this.line };
    }
    if (t.t === 'id') {
      if (this.isSym('(') && FUNCS.has(t.s.toLowerCase())) {
        this.take();
        const args: Expr[] = [];
        if (!this.isSym(')')) {
          for (;;) {
            args.push(this.or());
            if (this.isSym(',')) this.take();
            else break;
          }
        }
        if (!this.isSym(')')) this.fail('")" is missing');
        this.take();
        return { k: 'call', fn: t.s.toLowerCase(), args, line: this.line };
      }
      return { k: 'id', name: t.s, line: this.line };
    }
    if (t.s === '(') {
      const e = this.or();
      if (!this.isSym(')')) this.fail('")" is missing');
      this.take();
      return e;
    }
    return this.fail(`unexpected "${t.s}"`);
  }
}

interface Parsed {
  name: string;
  inputs: { name: string; initial: 0 | 1; button: boolean; line: number }[];
  outputs: { name: string; line: number }[];
  assigns: { name: string; expr: Expr; line: number }[];
}

function parseText(text: string, errors: TextError[]): Parsed {
  const res: Parsed = { name: 'Circuit', inputs: [], outputs: [], assigns: [] };
  const lines = text.split(/\r?\n/);
  // a statement may continue on the next lines while parentheses are open
  let buf = '';
  let startLine = 0;
  let depth = 0;
  const statements: { src: string; line: number }[] = [];
  lines.forEach((raw, k) => {
    const src = raw.replace(/(#|\/\/).*$/, '');
    if (!buf && !src.trim()) return;
    if (!buf) startLine = k + 1;
    buf += ` ${src}`;
    depth += (src.match(/\(/g)?.length ?? 0) - (src.match(/\)/g)?.length ?? 0);
    if (depth <= 0) {
      statements.push({ src: buf.trim(), line: startLine });
      buf = '';
      depth = 0;
    }
  });
  if (buf.trim()) statements.push({ src: buf.trim(), line: startLine });

  const seen = new Set<string>();
  const declare = (name: string, line: number) => {
    if (seen.has(name)) errors.push({ line, message: `"${name}" is declared twice` });
    seen.add(name);
  };
  for (const { src, line } of statements) {
    const m = /^(circuit|title)\s+(.*)$/i.exec(src);
    if (m) {
      res.name = m[2].trim().replace(/^"|"$/g, '') || res.name;
      continue;
    }
    const decl = /^(in|input|button|out|output)\b\s*(.*)$/i.exec(src);
    if (decl) {
      const kind = decl[1].toLowerCase();
      const rest = decl[2];
      // "out name = expr" declares the probe and the signal at once
      const assign = kind.startsWith('out') ? /^([A-Za-z_][A-Za-z0-9_.[\]]*)\s*=(.*)$/.exec(rest) : null;
      if (assign) {
        res.outputs.push({ name: assign[1], line });
        const toks = tokenize(assign[2], line, errors);
        try {
          res.assigns.push({ name: assign[1], expr: new ExprParser(toks, line, errors).parse(), line });
        } catch {
          /* reported */
        }
        continue;
      }
      for (const part of rest.split(',')) {
        const p = part.trim();
        if (!p) continue;
        const d = /^([A-Za-z_][A-Za-z0-9_.[\]]*)\s*(?:=\s*([01]))?$/.exec(p);
        if (!d) {
          errors.push({ line, message: `cannot read "${p}" in the ${kind} line` });
          continue;
        }
        if (kind.startsWith('out')) res.outputs.push({ name: d[1], line });
        else {
          declare(d[1], line);
          res.inputs.push({ name: d[1], initial: d[2] === '1' ? 1 : 0, button: kind === 'button', line });
        }
      }
      continue;
    }
    const a = /^([A-Za-z_][A-Za-z0-9_.[\]]*)\s*=(.*)$/.exec(src);
    if (!a) {
      errors.push({ line, message: `cannot read the line "${src.slice(0, 40)}"` });
      continue;
    }
    declare(a[1], line);
    const toks = tokenize(a[2], line, errors);
    try {
      res.assigns.push({ name: a[1], expr: new ExprParser(toks, line, errors).parse(), line });
    } catch {
      /* reported */
    }
  }
  return res;
}

/* ------------------------------------------------------------------ */
/* Graph of gates                                                     */
/* ------------------------------------------------------------------ */

type Src = { node: Node } | { sig: string; line: number };

interface Node {
  id: number;
  kind: 'in' | 'gate' | 'const' | 'probe';
  defId: string;
  name?: string;
  value?: 0 | 1;
  args: Src[];
  line: number;
  col: number;
  y: number;
}

const OPS: Record<string, { op: 'and' | 'or' | 'xor'; inv: boolean }> = {
  and: { op: 'and', inv: false },
  or: { op: 'or', inv: false },
  xor: { op: 'xor', inv: false },
  nand: { op: 'and', inv: true },
  nor: { op: 'or', inv: true },
  xnor: { op: 'xor', inv: true },
};

const gateDefs = BUILTIN_DEFS.filter((d) => d.behavior.kind === 'gate' && !d.behavior.invertedInputs?.length);
const gateDef = (op: string, inv: boolean, n: number) => gateDefs.find((d) => d.behavior.op === op && !!d.behavior.invertedOutput === inv && d.behavior.inputs === n);
const arities = (op: string, inv: boolean) =>
  gateDefs
    .filter((d) => d.behavior.op === op && !!d.behavior.invertedOutput === inv)
    .map((d) => d.behavior.inputs ?? 0)
    .sort((a, b) => a - b);
const NOT_DEF = BUILTIN_DEFS.find((d) => d.behavior.kind === 'not' && d.pins.length === 2)?.id ?? 'NOT';
const BUF_DEF = BUILTIN_DEFS.find((d) => d.behavior.kind === 'buffer')?.id ?? 'Buffer';

class Graph {
  nodes: Node[] = [];
  errors: TextError[];
  constructor(errors: TextError[]) {
    this.errors = errors;
  }
  add(kind: Node['kind'], defId: string, args: Src[], line: number, extra: Partial<Node> = {}): Node {
    const n: Node = { id: this.nodes.length, kind, defId, args, line, col: 0, y: 0, ...extra };
    this.nodes.push(n);
    return n;
  }
  lower(e: Expr): Src {
    if (e.k === 'id') return { sig: e.name, line: e.line };
    if (e.k === 'const') return { node: this.add('const', e.v ? '+5V' : 'Ground', [], e.line, { value: e.v }) };
    const args = e.args.map((a) => this.lower(a));
    return this.call(e.fn, args, e.line);
  }
  call(fn: string, args: Src[], line: number): Src {
    if (fn === 'not' || fn === 'buf') {
      if (args.length !== 1) {
        this.errors.push({ line, message: `${fn} takes exactly one argument` });
        return args[0] ?? { node: this.add('const', 'Ground', [], line, { value: 0 }) };
      }
      return { node: this.add('gate', fn === 'not' ? NOT_DEF : BUF_DEF, args, line) };
    }
    const { op, inv } = OPS[fn];
    if (!args.length) {
      this.errors.push({ line, message: `${fn} needs arguments` });
      return { node: this.add('const', 'Ground', [], line, { value: 0 }) };
    }
    if (args.length === 1) return inv ? { node: this.add('gate', NOT_DEF, args, line) } : args[0];
    const finalAr = arities(op, inv);
    const baseAr = arities(op, false);
    const cur = [...args];
    // more arguments than one gate has inputs: fold the first ones into plain gates
    while (!finalAr.includes(cur.length) || (cur.length > Math.max(...finalAr))) {
      const a = [...baseAr].reverse().find((x) => x <= cur.length && x >= 2);
      if (!a || (finalAr.includes(cur.length) && cur.length <= Math.max(...finalAr))) break;
      const chunk = cur.splice(0, a);
      cur.unshift({ node: this.add('gate', gateDef(op, false, a)!.id, chunk, line) });
      if (cur.length === 1) return inv ? { node: this.add('gate', NOT_DEF, cur, line) } : cur[0];
    }
    return { node: this.add('gate', gateDef(op, inv, cur.length)?.id ?? gateDef(op, false, cur.length)!.id, cur, line) };
  }
}

/* ------------------------------------------------------------------ */
/* Text -> sheet                                                      */
/* ------------------------------------------------------------------ */

const DEFS = BUILTIN_MAP;

export function compileCircuit(text: string, opts: { netlistOnly?: boolean } = {}): Compiled {
  const errors: TextError[] = [];
  const parsed = parseText(text, errors);
  const g = new Graph(errors);
  const driver = new Map<string, Src>(); // signal -> what drives it
  const named = new Map<Node, string>();
  for (const inp of parsed.inputs) driver.set(inp.name, { node: g.add('in', inp.button ? 'Pushbutton' : 'Binary Switch', [], inp.line, { name: inp.name, value: inp.initial }) });
  for (const a of parsed.assigns) {
    const src = g.lower(a.expr);
    driver.set(a.name, src);
    if ('node' in src && !named.has(src.node)) named.set(src.node, a.name);
  }
  // resolve the signal references (aliases are followed, a loop of aliases is an error)
  const resolve = (s: Src, depth = 0): Node | undefined => {
    if ('node' in s) return s.node;
    const d = driver.get(s.sig);
    if (!d) {
      errors.push({ line: s.line, message: `the signal "${s.sig}" is never defined` });
      return undefined;
    }
    if (depth > 100) {
      errors.push({ line: s.line, message: `"${s.sig}" is defined by itself` });
      return undefined;
    }
    return resolve(d, depth + 1);
  };
  const probes: Node[] = [];
  for (const o of parsed.outputs) {
    const d = driver.get(o.name);
    if (!d) {
      errors.push({ line: o.line, message: `the output "${o.name}" is never defined` });
      continue;
    }
    probes.push(g.add('probe', 'Binary Probe', [{ sig: o.name, line: o.line }], o.line, { name: o.name }));
  }
  const ins = new Map<Node, (Node | undefined)[]>();
  for (const n of g.nodes) ins.set(n, n.args.map((a) => resolve(a)));
  const result = (project?: Project): Compiled => ({
    project,
    errors,
    name: parsed.name,
    inputs: parsed.inputs.map((i) => ({ name: i.name, initial: i.initial, button: i.button })),
    outputs: parsed.outputs.map((o) => o.name),
  });
  if (errors.length) return result();
  if (!parsed.inputs.length && !parsed.outputs.length) {
    errors.push({ line: 1, message: 'the circuit has no inputs and no outputs' });
    return result();
  }

  if (opts.netlistOnly) {
    // straight to NOR cells: the net of a node is its index
    const b = new Builder();
    b.netCount = g.nodes.length;
    const inputs: McInput[] = [];
    const outputs: McOutput[] = [];
    const warnings: string[] = [];
    for (const n of g.nodes) {
      const args = ins.get(n)!.map((a) => (a ? a.id : b.net()));
      if (n.kind === 'in') inputs.push({ id: `i${n.id}`, partId: `i${n.id}`, name: n.name!, kind: n.defId === 'Pushbutton' ? 'button' : 'lever', net: n.id, initial: n.value ?? 0 });
      else if (n.kind === 'const') { if (n.value) inputs.push({ id: `c${n.id}`, partId: `c${n.id}`, name: `const${n.id}`, kind: 'block', net: n.id, initial: 1 }); }
      else if (n.kind === 'probe') outputs.push({ id: `o${n.id}`, partId: `o${n.id}`, name: n.name!, net: args[0] });
      else {
        const bh = BUILTIN_MAP.get(n.defId)!.behavior;
        if (bh.kind === 'not' || bh.kind === 'buffer') {
          b.role = 'not';
          if (bh.kind === 'not') b.not(args[0], n.id);
          else b.not(b.not(args[0]), n.id);
        } else {
          const op = bh.op ?? 'and';
          const role: McRole = op === 'and' ? 'and' : op === 'or' ? (bh.invertedOutput ? 'nor' : 'or') : 'xor';
          b.role = role;
          const inv = !!bh.invertedOutput;
          if (op === 'and') void (inv ? b.nand(args, n.id) : b.and(args, n.id));
          else if (op === 'or') void (inv ? b.nor_(args, n.id) : b.or(args, n.id));
          else void (inv ? b.xnor(args, n.id) : b.xor(args, n.id));
        }
      }
    }
    return { ...result(), netlist: { netCount: b.netCount, macros: [], modules: new Map(), inputs, outputs, gates: b.gates, warnings, errors: [] } };
  }

  // columns by logic depth (loops are cut where they come back)
  const depth = new Map<Node, number>();
  const visiting = new Set<Node>();
  const depthOf = (n: Node): number => {
    if (depth.has(n)) return depth.get(n)!;
    if (n.kind === 'in' || n.kind === 'const') {
      depth.set(n, 0);
      return 0;
    }
    if (visiting.has(n)) return 0;
    visiting.add(n);
    let d = 0;
    for (const a of ins.get(n)!) if (a) d = Math.max(d, depthOf(a) + 1);
    visiting.delete(n);
    depth.set(n, Math.max(d, 1));
    return depth.get(n)!;
  };
  for (const n of g.nodes) n.col = depthOf(n);
  const lastCol = Math.max(...g.nodes.map((n) => n.col)) + 1;
  for (const p of probes) p.col = lastCol;
  const nCols = lastCol + 2; // one more column after the probes: room for the wires that leave the last column

  // rows: in the order of the barycentre of the sources of every node
  const cols: Node[][] = Array.from({ length: nCols }, () => []);
  for (const n of g.nodes) cols[n.col].push(n);
  const SLOT = 160;
  const rowY = new Map<Node, number>();
  const heightOf = (n: Node) => (DEFS.get(n.defId)!.body as { height?: number }).height ?? 160;
  const widthOf = (n: Node) => (DEFS.get(n.defId)!.body as { width?: number }).width ?? 200;
  cols.forEach((col, c) => {
    const key = (n: Node) => {
      const ys = (ins.get(n) ?? []).filter((a): a is Node => !!a && rowY.has(a)).map((a) => rowY.get(a)!);
      return ys.length ? ys.reduce((s, y) => s + y, 0) / ys.length : n.id * 1e3;
    };
    col.sort((a, b) => key(a) - key(b) || a.id - b.id);
    let y = 0;
    for (const n of col) {
      n.y = Math.max(y, Math.round(key(n) / 10) * 10 - (c > 0 ? heightOf(n) / 2 : 0));
      y = n.y + heightOf(n) + SLOT;
      rowY.set(n, n.y + heightOf(n) / 2);
    }
  });

  // wires: (source node, sink node, sink pin) with its channel in the gap after the source column / before the sink column
  interface Link {
    from: Node;
    to: Node;
    pin: string;
  }
  const links: Link[] = [];
  for (const n of g.nodes) {
    const srcs = ins.get(n)!;
    const def = DEFS.get(n.defId)!;
    const inPins = def.pins.filter((p) => p.dir === 'in' || p.dir === 'passive');
    srcs.forEach((s, k) => {
      if (s) links.push({ from: s, to: n, pin: inPins[k]?.name ?? 'IN' });
    });
  }
  // a probe is not an argument of anything: the sink is the probe itself (its source is the signal's driver, already resolved above)
  const gapSrc = new Array(nCols + 1).fill(0); // wires leaving column c use the gap after it
  const gapSnk = new Array(nCols + 1).fill(0); // wires entering column c use the gap before it
  for (const l of links) {
    gapSrc[l.from.col]++;
    gapSnk[l.to.col]++;
  }
  const STEP = 40;
  const colX: number[] = [];
  let x = 400;
  const colW = cols.map((col) => Math.max(0, ...col.map(widthOf)));
  for (let c = 0; c < nCols; c++) {
    colX.push(x);
    x += colW[c] + 200 + STEP * (gapSrc[c] + gapSnk[c + 1]);
  }
  const lanePart = (c: number) => ({ srcStart: colX[c] + colW[c] + 100, sinkEnd: (colX[c + 1] ?? colX[c] + colW[c] + 400) - 100 });

  const project = createEmptyProject(parsed.name);
  const sheet: Sheet = project.sheets[0];
  const placed = new Map<Node, PartInstance>();
  let uCount = 0;
  for (const n of g.nodes) {
    const def = DEFS.get(n.defId)!;
    const w = widthOf(n);
    const ref = n.name ?? named.get(n) ?? (n.kind === 'gate' ? `U${++uCount}` : n.kind === 'const' ? (n.value ? '1' : '0') : n.defId);
    const props: Record<string, string> = { ...(def.defaults ?? {}), showRef: '1' };
    if (n.kind === 'in') props.value = String(n.value ?? 0);
    const part: PartInstance = { id: `t${n.id}`, defId: n.defId, x: colX[n.col] + (colW[n.col] - w), y: n.y, rotation: 0, mirror: false, ref, props };
    placed.set(n, part);
    sheet.parts.push(part);
  }
  const pinPoint = (n: Node, name: string): Point => {
    const part = placed.get(n)!;
    const pin = DEFS.get(n.defId)!.pins.find((p) => p.name === name)!;
    return pinWorld(part, pin);
  };
  const outPin = (n: Node) => DEFS.get(n.defId)!.pins.find((p) => p.dir === 'out' || p.dir === 'power')!.name;
  const bottom = Math.max(...g.nodes.map((n) => n.y + heightOf(n))) + 150;
  const usedLane = new Map<number, Set<number>>();
  const srcUsed = new Array(nCols + 1).fill(0);
  const snkUsed = new Array(nCols + 1).fill(0);
  let wireN = 0;
  let bottomLane = 0;
  const laneY = (gap: number, y0: number) => {
    const set = usedLane.get(gap) ?? new Set<number>();
    usedLane.set(gap, set);
    let y = Math.round(y0 / 10) * 10 + 5; // never on the row of a pin (pins are on multiples of 10)
    while (set.has(y)) y += 10;
    set.add(y);
    return y;
  };
  const sigName = (n: Node) => n.name ?? named.get(n);
  for (const l of links) {
    const S = pinPoint(l.from, outPin(l.from));
    const T = pinPoint(l.to, l.pin);
    const cs = l.from.col;
    const ct = l.to.col;
    const xs = lanePart(cs).srcStart + STEP * srcUsed[cs]++;
    const xb = lanePart(Math.max(0, ct - 1)).sinkEnd - STEP * snkUsed[ct]++;
    let pts: Point[];
    if (ct === cs + 1 && Math.abs(S.y - T.y) < 1) pts = [S, T];
    else if (ct === cs + 1) {
      const y = laneY(cs, (S.y + T.y) / 2);
      pts = [S, { x: xs, y: S.y }, { x: xs, y }, { x: xb, y }, { x: xb, y: T.y }, T];
    } else {
      const y = bottom + 50 * bottomLane++ + 5;
      pts = [S, { x: xs, y: S.y }, { x: xs, y }, { x: xb, y }, { x: xb, y: T.y }, T];
    }
    const w: Wire = { id: `tw${wireN++}`, points: pts, netName: sigName(l.from) };
    sheet.wires.push(w);
  }
  return result(project);
}

/* ------------------------------------------------------------------ */
/* Sheet -> text                                                      */
/* ------------------------------------------------------------------ */

const ident = (s: string, fallback: string) => {
  const t = s
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return !t ? fallback : /^[0-9]/.test(t) ? `s${t}` : t;
};

/** write a sheet of gates, switches and probes as circuit text; other parts are reported and skipped */
export function sheetToText(sheet: Sheet, defs: Map<string, PartDef>, title = ''): { text: string; warnings: string[] } {
  const warnings: string[] = [];
  const nl = buildNetlist(sheet, defs);
  const parts = [...sheet.parts].sort((a, b) => a.x - b.x || a.y - b.y);
  const names = new Map<number, string>(); // net -> name
  const used = new Set<string>(FUNCS);
  ['in', 'out', 'button', 'circuit'].forEach((k) => used.add(k));
  const claim = (net: number | undefined, base: string) => {
    if (net === undefined || names.has(net)) return;
    let n = ident(base, `n${net}`);
    while (used.has(n)) n += '_';
    used.add(n);
    names.set(net, n);
  };
  const netOf = (p: PartInstance, pin: string) => nl.pinToNet.get(`${p.id}.${pin}`);
  const kindOf = (p: PartInstance) => defs.get(p.defId)?.behavior.kind;
  for (const p of parts) if (kindOf(p) === 'switch' || kindOf(p) === 'pushbutton') claim(netOf(p, 'OUT'), p.ref || p.id);
  for (const p of parts) {
    const d = defs.get(p.defId);
    if (d && (d.behavior.kind === 'gate' || d.behavior.kind === 'not' || d.behavior.kind === 'buffer')) claim(netOf(p, 'OUT'), nl.nets[netOf(p, 'OUT') ?? -1]?.named ? nl.nets[netOf(p, 'OUT')!].name : p.ref || p.id);
  }
  const inLines: string[] = [];
  const btnLines: string[] = [];
  const outNames: string[] = [];
  const body: string[] = [];
  const netName = (net: number | undefined) => (net === undefined ? '0' : (names.get(net) ?? (claim(net, `n${net}`), names.get(net)!)));
  for (const p of parts) {
    const d = defs.get(p.defId);
    if (!d) continue;
    const k = d.behavior.kind;
    if (k === 'switch' || k === 'pushbutton') {
      const nm = netName(netOf(p, 'OUT'));
      (k === 'switch' ? inLines : btnLines).push(k === 'switch' && p.props.value === '1' ? `${nm} = 1` : nm);
    } else if (k === 'gate' || k === 'not' || k === 'buffer') {
      const inPins = d.pins.filter((q) => q.dir === 'in');
      const args = inPins.map((q, i) => (d.behavior.invertedInputs?.includes(i) ? `~${netName(netOf(p, q.name))}` : netName(netOf(p, q.name))));
      const fn = k === 'not' ? 'not' : k === 'buffer' ? 'buf' : `${d.behavior.invertedOutput ? { and: 'nand', or: 'nor', xor: 'xnor' }[d.behavior.op!] : d.behavior.op}`;
      body.push(`${netName(netOf(p, 'OUT'))} = ${fn}(${args.join(', ')})`);
    } else if (k === 'probe' || k === 'led') {
      const net = netOf(p, 'IN');
      const label = ident(p.ref || p.id, 'out');
      const nm = netName(net);
      if (label !== nm && !used.has(label)) {
        used.add(label);
        body.push(`${label} = ${nm}`);
        outNames.push(label);
      } else outNames.push(nm);
    } else if (k === 'const') {
      // constants are written where they are used: the net of the pin is a fixed 0 or 1
      const net = netOf(p, d.pins[0].name);
      if (net !== undefined) names.set(net, d.id === '+5V' ? '1' : '0');
    } else if (k !== 'subcircuit') warnings.push(`${p.ref || p.id} (${d.name}) cannot be written as text and was skipped`);
  }
  const head = [`circuit ${title || 'Circuit'}`];
  if (inLines.length) head.push(`in ${inLines.join(', ')}`);
  if (btnLines.length) head.push(`button ${btnLines.join(', ')}`);
  if (outNames.length) head.push(`out ${outNames.join(', ')}`);
  return { text: `${head.join('\n')}\n\n${body.join('\n')}\n`, warnings };
}
