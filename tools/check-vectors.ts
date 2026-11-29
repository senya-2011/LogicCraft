// Прогоняет тестовые векторы из оригинальных библиотек LogicWorks (public/lwsymbols.json, поле TestVectors.Dev)
// через наши модели деталей: это эталон поведения, снятый с самого оригинала.
//   npm run check:vectors
import { readFileSync } from 'node:fs';
import { createEmptyProject, pinWorld, uid, type PartInstance } from '../src/core/model';
import { BUILTIN_DEFS, findDefByName } from '../src/core/parts/library';
import { lwLogicDef } from '../src/core/parts/lwLogic';
import { Simulator } from '../src/core/sim/engine';

interface Sym { name: string; lib: string; block: string; pins: { name: string; io: number }[] }
const db = JSON.parse(readFileSync('public/lwsymbols.json', 'utf-8')) as { symbols: Sym[] };
const project = createEmptyProject('v');
const strict = process.argv.includes('--strict');

interface Col { kind: 'I' | 'E' | 'O'; names: string[] } // names MSB first; one name = scalar
function parseCol(h: string): Col | null {
  const m = /^\$([IEO])\s+(.*)$/.exec(h.trim());
  if (!m) return null;
  const kind = m[1] as Col['kind'];
  const t = m[2].trim();
  const bus = /^\[(.*)\]$/.exec(t);
  if (!bus) return { kind, names: [t] };
  const inner = bus[1].trim();
  const range = /^([A-Za-z]*)(\d+)\.\.(?:[A-Za-z]*)(\d+)$/.exec(inner);
  if (range) {
    const [, pre, a, b] = range;
    const hi = Number(a), lo = Number(b);
    const names: string[] = [];
    for (let i = hi; i >= lo; i--) names.push(`${pre}${i}`);
    return { kind, names };
  }
  return { kind, names: inner.split(/\s+/) };
}
const norm = (n: string) => n.toUpperCase().replace(/\//g, '_N');

let pass = 0, fail = 0, skipped = 0;
for (const sym of db.symbols) {
  const i = sym.block.indexOf('$TIME');
  if (i < 0) continue;
  const tv = sym.block.slice(i, sym.block.indexOf('))', i));
  const lines = tv.split(/[\r\n]+/).filter((l) => l.length);
  const cols = lines[0].split('\t').slice(1).map(parseCol);
  if (cols.some((c) => !c)) { skipped++; continue; }
  const lwd = lwLogicDef({ name: sym.name, pins: (sym as unknown as { pins: { name: string; io: number }[] }).pins }, 'lw:v', 'v');
  const def = lwd ?? findDefByName(project, sym.name);
  if (!def || /\bn\.i\./i.test(sym.name)) { console.log(`skip  ${sym.name}: ${def ? 'n.i. (covered by the 24-D fixture)' : 'no model'}`); skipped++; continue; }
  const pinByNorm = new Map(def.pins.map((p) => [norm(p.name), p]));
  // vectors sometimes name an active-low pin without the slash (LD for LD/) or the other way round
  for (const p of def.pins) {
    const alt = p.name.endsWith('/') ? norm(p.name.slice(0, -1)) : norm(p.name + '/');
    if (!pinByNorm.has(alt)) pinByNorm.set(alt, p);
  }
  const needed = (cols as Col[]).flatMap((c) => c.names);
  const missing = needed.filter((n) => !pinByNorm.has(norm(n)));
  if (missing.length) { console.log(`skip  ${sym.name}: no pins ${missing.join(',')}`); skipped++; continue; }

  const sheet = createEmptyProject('x').sheets[0];
  const part: PartInstance = { id: 'D', defId: def.id, x: 1000, y: 0, rotation: 0, mirror: false, ref: 'U1', props: {} };
  sheet.parts.push(part);
  const defs = new Map(BUILTIN_DEFS.map((d) => [d.id, d]));
  defs.set(def.id, def);
  const sw = defs.get('Binary Switch')!, pr = defs.get('Binary Probe')!;
  const swId = (n: string) => `S_${norm(n)}`, prId = (n: string) => `P_${norm(n)}`;
  (cols as Col[]).forEach((c, ci) => c.names.forEach((n, k) => {
    const pin = pinByNorm.get(norm(n))!;
    if (c.kind === 'I') {
      const s: PartInstance = { id: swId(n), defId: 'Binary Switch', x: -3000, y: (ci * 20 + k) * 400, rotation: 0, mirror: false, ref: 'S', props: { value: '0' } };
      sheet.parts.push(s);
      sheet.wires.push({ id: uid('w'), points: [pinWorld(s, sw.pins[0]), pinWorld(part, pin)] });
    } else {
      const q: PartInstance = { id: prId(n), defId: 'Binary Probe', x: 4000, y: (ci * 20 + k) * 400, rotation: 0, mirror: false, ref: 'P', props: {} };
      sheet.parts.push(q);
      sheet.wires.push({ id: uid('w'), points: [pinWorld(part, pin), pinWorld(q, pr.pins[0])] });
    }
  }));
  const sim = new Simulator(sheet, defs, {});
  sim.settle();
  const setBit = (n: string, v: number) => { sim.setInput(swId(n), v); };
  const errors: string[] = [];
  lines.slice(1).forEach((line, ri) => {
    const cells = line.split('\t').slice(1);
    if (line.startsWith('$')) return;
    // 1) inputs
    const pulses: { n: string; kind: string }[] = [];
    (cols as Col[]).forEach((c, ci) => {
      if (c.kind !== 'I') return;
      const cell = (cells[ci] ?? '').trim();
      if (cell === '.DC' || cell === '') return;
      if (cell === '.N' || cell === '.P' || cell === '.C') { pulses.push({ n: c.names[0], kind: cell }); return; }
      if (cell === '.X' || cell === '.Z') return;
      const bits = c.names.length;
      const val = parseInt(cell, 16);
      if (Number.isNaN(val)) return;
      c.names.forEach((n, k) => setBit(n, (val >> (bits - 1 - k)) & 1));
    });
    sim.settle();
    for (const p of pulses) {
      if (p.kind === '.N') { setBit(p.n, 0); sim.settle(); setBit(p.n, 1); sim.settle(); }
      else { setBit(p.n, 1); sim.settle(); setBit(p.n, 0); sim.settle(); }
    }
    // 2) expected outputs
    (cols as Col[]).forEach((c, ci) => {
      if (c.kind === 'I') return;
      const cell = (cells[ci] ?? '').trim();
      if (c.kind === 'O' || cell === '' || cell.startsWith('.')) return;
      const bits = c.names.length;
      const exp = parseInt(cell, 16);
      if (Number.isNaN(exp)) return;
      let got = 0, undefinedBit = false;
      c.names.forEach((n, k) => {
        const v = sim.getPinValue(prId(n), 'IN');
        if (v !== 0 && v !== 1) undefinedBit = true; else got |= v << (bits - 1 - k);
      });
      if (undefinedBit || got !== exp) errors.push(`row ${ri + 1} ${c.names.join(',')}: expected ${cell}, got ${undefinedBit ? 'X' : got.toString(16).toUpperCase()}`);
    });
  });
  if (errors.length) { fail++; console.log(`FAIL  ${sym.name} (${errors.length} mismatches) e.g. ${errors.slice(0, 2).join(' | ')}`); }
  else { pass++; console.log(`ok    ${sym.name}`); }
}
console.log(`\ntest vectors: ${pass} ok, ${fail} failed, ${skipped} skipped`);
if (strict && fail) process.exit(1);
