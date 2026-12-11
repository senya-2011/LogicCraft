// SHA-256 netlists of NOR cells: sizes before/after optimisation, correctness checks, netlists in build/mc-nl/*.json.
//   npx esbuild tools/mc/sha256-report.ts --bundle --platform=node --format=esm --outfile=build/mc-sha256.mjs --log-level=error && node build/mc-sha256.mjs [--quick]
// --quick skips the fully unrolled netlists (single block and bitcoin double hash, ~0.25 / 0.7 million cells).
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { evalNetlist, lowerSheet, type McNetlist } from '../../src/core/mc/lower';
import { optimizeNetlist, type OptimizeStats } from '../../src/core/mc/optimize';
import { BUILTIN_DEFS } from '../../src/core/parts/library';
import { buildRippleAdder } from './demos';
import { checkCombinational, checkSequential, NorSim, rng, TimedSim } from './nor-sim';
import {
  add32Nl,
  bitcoinUnrolledNl,
  cellStyle,
  IV256,
  K256,
  refCompress,
  refRound,
  refSchedule,
  rippleAdderNl,
  sha256IterativeNl,
  sha256RoundNl,
  sha256ScheduleStepNl,
  sha256UnrolledNl,
  type GateTag,
  type ShaNetlist,
} from './sha256-netlist';

const quick = process.argv.includes('--quick');
const OUT = 'build/mc-nl';
mkdirSync(OUT, { recursive: true });
const rnd = rng(12345);
const failures: string[] = [];
const check = (what: string, err: string | null) => {
  console.log(`  ${err ? 'FAIL' : 'ok  '} ${what}${err ? `: ${err}` : ''}`);
  if (err) failures.push(`${what}: ${err}`);
};
const t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);

function optimize(nl: McNetlist): { nl: McNetlist; stats: OptimizeStats; ms: number } {
  const t = Date.now();
  const r = optimizeNetlist(nl);
  return { nl: r.netlist, stats: r.stats, ms: Date.now() - t };
}

function save(name: string, nl: McNetlist, tags?: Map<string, GateTag>): void {
  const json = {
    name,
    netCount: nl.netCount,
    inputs: nl.inputs.map(({ id, name, kind, net, initial }) => ({ id, name, kind, net, initial })),
    outputs: nl.outputs.map(({ id, name, net }) => ({ id, name, net })),
    gates: nl.gates.map((g) => ({ id: g.id, inputs: g.inputs, output: g.output, role: g.role, ...(tags?.get(g.id) ?? {}) })),
  };
  writeFileSync(`${OUT}/${name}.json`, JSON.stringify(json));
}

// ---------- rows of the table ----------
interface Row {
  name: string;
  before: number;
  after: number;
  note?: string;
}
const rows: Row[] = [];
let classicRound: McNetlist | undefined;
const row = (name: string, before: number, after: number, note?: string) => rows.push({ name, before, after, note });

// ---------- helpers for words ----------
const rw = () => rnd() >>> 0;
function evalComb(sim: NorSim, ins: Record<string, number>, outs: string[]): number[] {
  for (const [n, v] of Object.entries(ins)) sim.setWord(n, v);
  if (!sim.settle()) throw new Error('did not settle');
  return outs.map((o) => sim.getWord(o));
}

// ---------- machine driver (used below) ----------
function padMessage(msg: Uint8Array): number[][] {
  const len = msg.length;
  const total = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[len] = 0x80;
  const bits = len * 8;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor(bits / 2 ** 32));
  dv.setUint32(total - 4, bits >>> 0);
  const blocks: number[][] = [];
  for (let o = 0; o < total; o += 64) blocks.push(Array.from({ length: 16 }, (_, i) => dv.getUint32(o + i * 4)));
  return blocks;
}
const hex = (ws: number[]) => ws.map((w) => w.toString(16).padStart(8, '0')).join('');

interface SimLike {
  set(id: string, v: number): void;
  setWord(name: string, x: number): void;
  getWord(name: string): number;
  settle(): boolean;
}
class Machine {
  sim: SimLike;
  pulses = 0;
  private twoPhase: boolean;
  constructor(
    nl: McNetlist,
    private kInputs: boolean,
    private bitcoin: boolean,
    private finPulses = 4,
    sim?: SimLike,
  ) {
    this.sim = sim ?? new NorSim(nl);
    this.twoPhase = nl.inputs.some((i) => i.id === 'phi1');
    for (const c of this.ctl()) this.sim.set(c, 0);
    for (const c of this.clocks()) this.sim.set(c, 0);
    if (!this.sim.settle()) throw new Error('machine: no settle at start');
  }
  private clocks() {
    return this.twoPhase ? ['phi1', 'phi2'] : ['clk'];
  }
  private ctl() {
    return ['load', 'fin', 'initH', ...(this.bitcoin ? ['sel2'] : [])];
  }
  pulse(on: string[] = [], m?: number[], k?: number): void {
    for (const c of this.ctl()) this.sim.set(c, on.includes(c) ? 1 : 0);
    if (m) m.forEach((w, i) => this.sim.setWord(`M${i}`, w));
    if (k !== undefined && this.kInputs) this.sim.setWord('K', k);
    for (const c of this.clocks())
      for (const v of [1, 0]) {
        if (!this.sim.settle()) throw new Error('machine: no settle');
        this.sim.set(c, v);
      }
    if (!this.sim.settle()) throw new Error('machine: no settle');
    this.pulses++;
  }
  compress(block: number[], on: string[] = []): void {
    this.pulse(['load', ...on], block);
    for (let t = 0; t < 64; t++) this.pulse([], undefined, K256[t]);
    for (let k = 0; k < this.finPulses; k++) this.pulse(['fin']);
  }
  digest(): number[] {
    return Array.from({ length: 8 }, (_, i) => this.sim.getWord(`H${i}`));
  }
  sha256(msg: Uint8Array): string {
    this.pulse(['initH']);
    for (const b of padMessage(msg)) this.compress(b);
    return hex(this.digest());
  }
  /** bitcoin double SHA-256 of an 80-byte header, the second hash loaded from the digest (sel2) */
  sha256d(header: Uint8Array): string {
    this.pulse(['initH']);
    for (const b of padMessage(header)) this.compress(b);
    this.compress(new Array(16).fill(0), ['sel2', 'initH']);
    return hex(this.digest());
  }
}
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest();
const randBytes = (n: number) => Uint8Array.from({ length: n }, () => rnd() & 255);

// ---------- 1. ripple adders through lowerSheet vs. rippleAdderNl ----------
log('ripple adders');
const defsOf = (p: ReturnType<typeof buildRippleAdder>) => new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
for (const n of [4, 8, 16, 32]) {
  const p = buildRippleAdder(n);
  const raw = lowerSheet(p.sheets[0], defsOf(p), { tiles: false });
  const o = optimize(raw);
  check(`ripple ${n} (lowerSheet): optimised == original`, checkCombinational(raw, o.nl, 300, n));
  const mine = rippleAdderNl(n);
  const mo = optimize(mine);
  check(`ripple ${n}: rippleAdderNl == lowerSheet (by names)`, checkCombinational(raw, mine, 300, n + 1, 'name'));
  check(`ripple ${n}: rippleAdderNl optimised == original`, checkCombinational(mine, mo.nl, 300, n + 2));
  row(`ripple ${n} (lowerSheet)`, raw.gates.length, o.nl.gates.length, `${(raw.gates.length / n).toFixed(0)} → ${(o.nl.gates.length / n).toFixed(1)} /бит`);
  row(`ripple ${n} (rippleAdderNl, Cin/Cout)`, mine.gates.length, mo.nl.gates.length, `${mine.gates.length / n} /бит`);
  save(`ripple${n}-lower`, raw);
  save(`ripple${n}-lower.opt`, o.nl);
  save(`ripple${n}`, mine, mine.tags);
}

// ---------- 1b. the classic templates (FA 9, XOR3 8, HA 6) for comparison ----------
log('classic templates');
cellStyle.exact = false;
{
  const label = '(классика: FA 9, XOR3 8, HA 6)';
  const a = add32Nl();
  row(`add32 ${label}`, a.gates.length, optimize(a).nl.gates.length);
  const r = sha256RoundNl();
  row(`раунд, K — входы ${label}`, r.gates.length, optimize(r).nl.gates.length);
  const sc = sha256ScheduleStepNl();
  row(`шаг расписания ${label}`, sc.gates.length, optimize(sc).nl.gates.length);
  const it = sha256IterativeNl();
  const io = optimize(it);
  const mc = new Machine(io.nl, false, false);
  const msg = randBytes(70);
  check('sha256-iter, classic templates (optimised): sha256 == node:crypto', mc.sha256(msg) === sha(msg).toString('hex') ? null : 'mismatch');
  row(`итеративная машина, K-ROM ${label}`, it.gates.length, io.nl.gates.length);
  classicRound = r;
}
cellStyle.exact = true;

// ---------- 2. add32 ----------
log('add32');
{
  const nl = add32Nl();
  const o = optimize(nl);
  const sims = [new NorSim(nl), new NorSim(o.nl)];
  let err: string | null = null;
  for (let v = 0; v < 200 && !err; v++) {
    const x = rw();
    const y = rw();
    for (const s of sims) if (evalComb(s, { x, y }, ['s'])[0] !== ((x + y) >>> 0)) err = `${x}+${y}`;
  }
  check('add32 == x+y mod 2^32 (raw, optimised)', err);
  row('add32 (mod 2^32, в SHA)', nl.gates.length, o.nl.gates.length, 'HA + 30 FA + FA без переноса');
  save('add32', nl, nl.tags);
}

// ---------- 3. round ----------
log('round');
const roundOuts = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
function testRound(nl: McNetlist, k: number | undefined, vectors: number): string | null {
  const sim = new NorSim(nl);
  for (let v = 0; v < vectors; v++) {
    const s = Array.from({ length: 8 }, rw);
    const w = rw();
    const kk = k ?? rw();
    const ins: Record<string, number> = { W: w };
    'abcdefgh'.split('').forEach((n, i) => (ins[n] = s[i]));
    if (k === undefined) ins.K = kk;
    const got = evalComb(sim, ins, roundOuts);
    const want = refRound(s, w, kk);
    const bad = got.findIndex((x, i) => x !== want[i]);
    if (bad >= 0) return `vector ${v}: ${roundOuts[bad]} = ${got[bad].toString(16)}, want ${want[bad].toString(16)}`;
  }
  return null;
}
const roundNl = sha256RoundNl();
check('round (K inputs, classic templates) == refRound, 20 vectors', testRound(classicRound!, undefined, 20));
const roundOpt = optimize(roundNl);
check('round (K inputs) == refRound, 50 vectors, raw', testRound(roundNl, undefined, 50));
check('round (K inputs) == refRound, 50 vectors, optimised', testRound(roundOpt.nl, undefined, 50));
{
  // the same check with evalNetlist from lower.ts
  let err: string | null = null;
  for (let v = 0; v < 5 && !err; v++) {
    const s = Array.from({ length: 8 }, rw);
    const w = rw();
    const k = rw();
    const vals = new Map<string, 0 | 1>();
    const put = (n: string, x: number) => {
      for (let i = 0; i < 32; i++) vals.set(`${n}[${i}]`, ((x >>> i) & 1) as 0 | 1);
    };
    'abcdefgh'.split('').forEach((n, i) => put(n, s[i]));
    put('W', w);
    put('K', k);
    for (const nl of [roundNl, roundOpt.nl]) {
      const r = evalNetlist(nl, vals);
      const word = (name: string) => {
        let x = 0;
        for (let i = 0; i < 32; i++) x |= r.v[nl.outputs.find((o) => o.id === `${name}[${i}]`)!.net] << i;
        return x >>> 0;
      };
      const want = refRound(s, w, k);
      if (!r.stable || roundOuts.some((o, i) => word(o) !== want[i])) err = `vector ${v}`;
    }
  }
  check('round == refRound with evalNetlist (lower.ts), 5 vectors, raw + optimised', err);
}
row('раунд (K — 32 входа)', roundNl.gates.length, roundOpt.nl.gates.length);
save('sha256-round', roundNl, roundNl.tags);
save('sha256-round.opt', roundOpt.nl, roundNl.tags);
let kConstAfter = 0;
let kConstBefore = 0;
{
  let err: string | null = null;
  for (let t = 0; t < 64; t++) {
    const nl = sha256RoundNl({ k: K256[t] });
    const o = optimize(nl);
    kConstBefore += nl.gates.length;
    kConstAfter += o.nl.gates.length;
    if (t % 8 === 0) err ??= testRound(o.nl, K256[t], 10);
  }
  check('round with constant K_t (t = 0, 8, .., 56) == refRound, optimised', err);
  row('раунд (K_t — константа), среднее по 64', Math.round(kConstBefore / 64), Math.round(kConstAfter / 64), 'константы сворачивает оптимизатор');
}

// ---------- 4. schedule step ----------
log('schedule');
const schedNl = sha256ScheduleStepNl();
const schedOpt = optimize(schedNl);
{
  for (const [nm, nl] of [
    ['raw', schedNl],
    ['optimised', schedOpt.nl],
  ] as const) {
    const sim = new NorSim(nl);
    let err: string | null = null;
    for (let v = 0; v < 50 && !err; v++) {
      const [w2, w7, w15, w16] = [rw(), rw(), rw(), rw()];
      const got = evalComb(sim, { w2, w7, w15, w16 }, ['W'])[0];
      if (got !== refSchedule(w2, w7, w15, w16)) err = `vector ${v}`;
    }
    check(`schedule step == refSchedule, 50 vectors, ${nm}`, err);
  }
  row('шаг расписания W_t', schedNl.gates.length, schedOpt.nl.gates.length);
  save('sha256-sched', schedNl, schedNl.tags);
  save('sha256-sched.opt', schedOpt.nl, schedNl.tags);
}

function topBlock(blk: string): string {
  const [a, b] = blk.split('.');
  return a === 'reg' || a === 'mux' ? `${a}.${b}` : a;
}
function breakdown(nl: McNetlist, tags: Map<string, GateTag>): Map<string, number> {
  const m = new Map<string, number>();
  for (const g of nl.gates) {
    const k = topBlock(tags.get(g.id)?.blk ?? '?');
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

log('iterative machine');
const machines: { name: string; label: string; nl: ShaNetlist; o: ReturnType<typeof optimize>; kInputs: boolean; bitcoin: boolean }[] = [];
for (const [name, label, opts, latch] of [
  ['sha256-iter', 'K-ROM, H+= за 4 такта (2 сумматора), клок φ1/φ2', {}, 'sr'],
  ['sha256-iter-par', 'K-ROM, H+= за 1 такт (8 сумматоров), φ1/φ2', { serialFinal: false }, 'sr'],
  ['sha256-iter-kin', 'K — 32 входа, H+= за 4 такта, φ1/φ2', { kRom: false }, 'sr'],
  ['sha256-iter-btc', 'биткоин: K-ROM + загрузка W из H, φ1/φ2', { bitcoin: true }, 'sr'],
  ['sha256-iter-1clk', 'K-ROM, H+= за 4 такта, один clk', { twoPhase: false }, 'sr'],
  ['sha256-iter-sr8', 'K-ROM, φ1/φ2, защёлки «sr8» (8 ячеек на триггер) — гонка S→R', {}, 'sr8'],
  ['sha256-iter-mux', 'K-ROM, один clk, mux-защёлки (3 ячейки) — НЕНАДЁЖНО', { twoPhase: false }, 'mux'],
] as const) {
  cellStyle.latch = latch;
  const nl = sha256IterativeNl(opts);
  cellStyle.latch = 'sr';
  const o = optimize(nl);
  const m = { name, label, nl, o, kInputs: 'kRom' in opts, bitcoin: 'bitcoin' in opts };
  const finPulses = 'serialFinal' in opts ? 1 : 4;
  machines.push(m);
  save(name, nl, nl.tags);
  save(`${name}.opt`, o.nl, nl.tags);
  for (const [which, net] of [
    ['raw', nl],
    ['optimised', o.nl],
  ] as const) {
    const mc = new Machine(net, m.kInputs, m.bitcoin, finPulses);
    let err: string | null = null;
    for (const len of [0, 3, 55, 56, 64, 100]) {
      const msg = randBytes(len);
      const got = mc.sha256(msg);
      if (got !== sha(msg).toString('hex')) err ??= `len ${len}: ${got}`;
    }
    if (m.bitcoin) {
      for (let v = 0; v < 2; v++) {
        const hdr = randBytes(80);
        const got = mc.sha256d(hdr);
        if (got !== sha(sha(hdr)).toString('hex')) err ??= `sha256d: ${got}`;
      }
    }
    check(`${name} (${which}): sha256 of 6 messages${m.bitcoin ? ' + sha256d of 2 headers' : ''} == node:crypto (${mc.pulses} clocks)`, err);
  }
  log(`${name}: ${nl.gates.length} → ${o.nl.gates.length} (${o.ms} ms, ${o.stats.passes} passes)`);
}
{
  // random control sequence: the optimised machine must follow the original one step by step
  const { nl, o } = machines[0];
  function* steps(): Generator<Record<string, number>> {
    const msg = () => Object.fromEntries(Array.from({ length: 16 * 32 }, (_, k) => [`M${k >> 5}[${k & 31}]`, rnd() & 1]));
    const pulse = function* (ctl: Record<string, number>): Generator<Record<string, number>> {
      yield { load: 0, fin: 0, initH: 0, ...ctl, phi1: 0, phi2: 0 };
      yield { phi1: 1 };
      yield { phi1: 0 };
      yield { phi2: 1 };
      yield { phi2: 0 };
    };
    yield* pulse({ initH: 1 });
    yield* pulse({ load: 1, ...msg() });
    for (let p = 0; p < 400; p++) {
      const r = rnd() % 100;
      yield* pulse(r < 4 ? { load: 1, ...msg() } : r < 8 ? { fin: 1 } : r < 10 ? { initH: 1, fin: 1 } : {});
    }
  }
  check('sha256-iter: optimised == original on 400 random control pulses (load/fin/initH)', checkSequential(nl, o.nl, steps(), 10));
}

// ---------- 5b. timing: random delay per cell input ----------
log('timing simulation');
const timing: string[] = [];
for (const m of process.argv.includes('--no-timing') ? [] : machines.filter((x) => ['sha256-iter', 'sha256-iter-btc', 'sha256-iter-1clk', 'sha256-iter-sr8', 'sha256-iter-mux'].includes(x.name))) {
  for (const maxD of m.name === 'sha256-iter' ? [1, 2, 4, 8, 16] : [1, 2, 4, 8]) {
    let ok = 0;
    const seeds = 2;
    for (let seed = 1; seed <= seeds; seed++) {
      const ts = new TimedSim(m.o.nl, maxD, seed * 7919 + maxD);
      const mc = new Machine(m.o.nl, false, m.bitcoin, 4, ts);
      const msg = randBytes(10);
      try {
        if (m.bitcoin ? mc.sha256d(randBytes(80).fill(seed)) === sha(sha(randBytes(80).fill(seed))).toString('hex') : mc.sha256(msg) === sha(msg).toString('hex')) ok++;
      } catch {
        /* did not settle */
      }
    }
    timing.push(`| ${m.name} | 1..${maxD} | ${ok} / ${seeds} |`);
  }
}

// ---------- 6. unrolled ----------
let unrolled: { before: number; after: number } | undefined;
let btcUnrolled: { before: number; after: number } | undefined;
if (!quick) {
  log('unrolled block');
  const nl = sha256UnrolledNl();
  const o = optimize(nl);
  log(`unrolled: ${nl.gates.length} → ${o.nl.gates.length} (${o.ms} ms)`);
  const sim = new NorSim(o.nl);
  let err: string | null = null;
  for (let v = 0; v < 2; v++) {
    const H = v === 0 ? IV256 : Array.from({ length: 8 }, rw);
    const M = Array.from({ length: 16 }, rw);
    const ins: Record<string, number> = {};
    H.forEach((x, i) => (ins[`H${i}`] = x));
    M.forEach((x, i) => (ins[`M${i}`] = x));
    const got = evalComb(sim, ins, Array.from({ length: 8 }, (_, i) => `O${i}`));
    if (hex(got) !== hex(refCompress(H, M))) err = `vector ${v}`;
  }
  check('unrolled block (optimised) == refCompress, 2 vectors', err);
  unrolled = { before: nl.gates.length, after: o.nl.gates.length };
  save('sha256-unrolled.opt', o.nl, nl.tags);

  log('unrolled bitcoin');
  const bn = bitcoinUnrolledNl();
  const bo = optimize(bn);
  log(`bitcoin unrolled: ${bn.gates.length} → ${bo.nl.gates.length} (${bo.ms} ms)`);
  const bs = new NorSim(bo.nl);
  err = null;
  for (let v = 0; v < 2; v++) {
    const hdr = randBytes(80);
    const dv = new DataView(hdr.buffer);
    const ins: Record<string, number> = {};
    for (let i = 0; i < 20; i++) ins[`P${i}`] = dv.getUint32(i * 4);
    const got = evalComb(bs, ins, Array.from({ length: 8 }, (_, i) => `D${i}`));
    if (hex(got) !== sha(sha(hdr)).toString('hex')) err = `header ${v}`;
  }
  check('bitcoin double hash unrolled (optimised) == node:crypto sha256d, 2 headers', err);
  btcUnrolled = { before: bn.gates.length, after: bo.nl.gates.length };
  save('sha256d-unrolled.opt', bo.nl, bn.tags);
}

// ---------- 7. tables ----------
const fmt = (n: number) => n.toLocaleString('ru-RU');
const pct = (a: number, b: number) => `${(100 * (1 - b / a)).toFixed(0)}%`;
console.log('\n## NOR-ячейки до/после оптимизации\n');
console.log('| схема | до | после | −% | примечание |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) console.log(`| ${r.name} | ${fmt(r.before)} | ${fmt(r.after)} | ${pct(r.before, r.after)} | ${r.note ?? ''} |`);
for (const m of machines) {
  console.log(`| итеративная машина (${m.label}) | ${fmt(m.nl.gates.length)} | ${fmt(m.o.nl.gates.length)} | ${pct(m.nl.gates.length, m.o.nl.gates.length)} | |`);
}
const est = (r: number, s: number, a: number) => 64 * r + 48 * s + 8 * a;
const add32Row = rows.find((r) => r.name.startsWith('add32'))!;
console.log(
  `| развёрнутый блок, оценка 64·раунд(K конст.) + 48·расписание + 8·add32 | ${fmt(est(kConstBefore / 64, schedNl.gates.length, add32Row.before))} | ${fmt(Math.round(est(kConstAfter / 64, schedOpt.nl.gates.length, add32Row.after)))} | | |`,
);
if (unrolled) console.log(`| развёрнутый блок, построен целиком (H, M — входы) | ${fmt(unrolled.before)} | ${fmt(unrolled.after)} | ${pct(unrolled.before, unrolled.after)} | |`);
if (btcUnrolled)
  console.log(
    `| двойной хеш биткоина развёрнуто (3 блока, IV и паддинг — константы) | ${fmt(btcUnrolled.before)} | ${fmt(btcUnrolled.after)} | ${pct(btcUnrolled.before, btcUnrolled.after)} | |`,
  );

console.log('\n## Итеративная машина: разбивка по блокам (K-ROM / K-входы / биткоин)\n');
{
  const parts = machines.map((m) => ({ b: breakdown(m.nl, m.nl.tags), a: breakdown(m.o.nl, m.nl.tags) }));
  const keys = [...new Set(parts.flatMap((p) => [...p.b.keys()]))].sort();
  console.log(`| блок | ${machines.map((m) => `${m.name.replace('sha256-', '')} до | после`).join(' | ')} |`);
  console.log(`|---|${machines.map(() => '---:|---:').join('|')}|`);
  for (const k of keys) console.log(`| ${k} | ${parts.map((p) => `${fmt(p.b.get(k) ?? 0)} | ${fmt(p.a.get(k) ?? 0)}`).join(' | ')} |`);
  console.log(
    `| **всего** | ${machines.map((m) => `${fmt(m.nl.gates.length)} | ${fmt(m.o.nl.gates.length)}`).join(' | ')} |`,
  );
  const m = machines[0];
  console.log(`\nтактов на блок: 69 (load + 64 раунда + 4 fin; с 8 сумматорами 66), +1 на initH; двойной хеш биткоина: 1 + 3·69 = 208 тактов.`);
  console.log(`входы: ${m.nl.inputs.length} (phi1, phi2, load, fin, initH, M0..M15), выходы: ${m.nl.outputs.length} (H0..H7)`);
}

console.log('\n## Тайминг: задержка каждого входа каждой ячейки случайна (1..D тиков), sha256 одного блока (70 тактов)\n');
console.log('| машина | задержка ребра | верных хешей (разные случайные задержки) |');
console.log('|---|---|---|');
for (const t of timing) console.log(t);

// ---------- 8. round statistics ----------
function netStats(nl: McNetlist, tags: Map<string, GateTag>) {
  const bitOfInput = new Map<number, number>();
  for (const i of nl.inputs) {
    const m = /\[(\d+)\]$/.exec(i.id);
    if (m) bitOfInput.set(i.net, Number(m[1]));
  }
  const driverBit = new Map<number, number>();
  for (const g of nl.gates) driverBit.set(g.output, tags.get(g.id)?.bit ?? -1);
  const fan = new Map<number, number>();
  const hist = new Map<string, number>();
  const longBy = new Map<string, number>();
  const bucket = (d: number) => (d < 0 ? '?' : d === 0 ? '0' : d === 1 ? '1' : d < 4 ? '2-3' : d < 8 ? '4-7' : d < 16 ? '8-15' : '16-31');
  let edges = 0;
  const wires = new Map<string, Set<string>>();
  for (const g of nl.gates) {
    const rb = tags.get(g.id)?.bit ?? -1;
    for (const n of g.inputs) {
      edges++;
      fan.set(n, (fan.get(n) ?? 0) + 1);
      const db = driverBit.get(n) ?? bitOfInput.get(n) ?? -1;
      const d = db < 0 || rb < 0 ? -1 : Math.abs(db - rb);
      const k = bucket(d);
      hist.set(k, (hist.get(k) ?? 0) + 1);
      if (d >= 1) {
        const kind = d === 1 ? '1' : '2+';
        if (!wires.has(kind)) wires.set(kind, new Set());
        wires.get(kind)!.add(`${n}>${rb}`);
      }
      if (d >= 2) {
        const blk = tags.get(g.id)?.blk.split('.').slice(1).join('.') ?? '?';
        longBy.set(blk, (longBy.get(blk) ?? 0) + 1);
      }
    }
  }
  const fo = [0, 0, 0, 0];
  for (const c of fan.values()) fo[Math.min(c, 4) - 1]++;
  // logic depth (cells) on the longest path
  const drv = new Map(nl.gates.map((g) => [g.output, g]));
  const depth = new Map<number, number>();
  const dep = (n: number): number => {
    const g = drv.get(n);
    if (!g) return 0;
    const c = depth.get(n);
    if (c !== undefined) return c;
    depth.set(n, 0);
    const v = 1 + Math.max(...g.inputs.map(dep));
    depth.set(n, v);
    return v;
  };
  const maxDepth = Math.max(...nl.outputs.map((o) => dep(o.net)));
  return { nets: fan.size, edges, fo, hist, longBy, maxDepth, wires1: wires.get('1')?.size ?? 0, wires2: wires.get('2+')?.size ?? 0 };
}
console.log('\n## Раунд: цепи, fan-out, межбитовые связи\n');
for (const [nm, nl] of [
  ['до', roundNl],
  ['после', roundOpt.nl],
] as const) {
  const s = netStats(nl, roundNl.tags);
  console.log(`### раунд (${nm} оптимизации): ${fmt(nl.gates.length)} ячеек, ${fmt(s.nets)} цепей с приёмниками, ${fmt(s.edges)} рёбер (вход ячейки), глубина ${s.maxDepth} ячеек`);
  console.log(`- fan-out: 1 → ${fmt(s.fo[0])}, 2 → ${fmt(s.fo[1])}, 3 → ${fmt(s.fo[2])}, 4+ → ${fmt(s.fo[3])}`);
  const order = ['0', '1', '2-3', '4-7', '8-15', '16-31', '?'];
  console.log(`- |Δбит| по рёбрам: ${order.map((k) => `${k}: ${fmt(s.hist.get(k) ?? 0)}`).join(', ')}  (1 = перенос, ≥2 = ротации)`);
  console.log(`- длинные (|Δбит| ≥ 2) рёбра по блоку приёмника: ${[...s.longBy].map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`- межбитовые провода (цепь → другой разряд, считая один раз на разряд-приёмник): |Δбит| = 1: ${s.wires1} (переносы), ≥ 2: ${s.wires2} (ротации Σ0/Σ1)`);
}

console.log(`\nнетлисты: ${OUT}/*.json (gates: id, inputs, output, role, blk, bit; inputs; outputs)`);
log(failures.length ? `FAILED: ${failures.length}` : 'all checks passed');
if (failures.length) process.exit(1);
