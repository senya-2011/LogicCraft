// Builds small hand-made circuits (built-in parts) and exports them as LogicWorks .cct.
// Run: npx esbuild tools/make-small-cct.ts --bundle --platform=node --format=esm --outfile=/tmp/m.mjs && node /tmp/m.mjs <outdir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createEmptyProject, uid, type PartInstance, type Point, type Wire } from '../src/core/model';
import { exportCct } from '../src/core/io/cctExport';
import type { LwSymbolDb } from '../src/core/io/lwSymbols';
import { getDef } from '../src/core/parts/library';
import { pinWorld } from '../src/core/model';

const out = process.argv[2] ?? '/tmp';
mkdirSync(out, { recursive: true });
const db = JSON.parse(readFileSync('public/lwsymbols.json', 'utf8')) as LwSymbolDb;

function part(p: ReturnType<typeof createEmptyProject>, defId: string, x: number, y: number, ref: string): PartInstance {
  const inst: PartInstance = { id: uid('part'), defId, x, y, rotation: 0, mirror: false, ref, props: {} };
  p.sheets[0].parts.push(inst);
  return inst;
}
function wire(p: ReturnType<typeof createEmptyProject>, pts: Point[], netName?: string): Wire {
  const w: Wire = { id: uid('wire'), points: pts, netName };
  p.sheets[0].wires.push(w);
  return w;
}
const pin = (p: ReturnType<typeof createEmptyProject>, inst: PartInstance, name: string): Point => {
  const def = getDef(p, inst.defId)!;
  return pinWorld(inst, def.pins.find((q) => q.name === name)!);
};

// 1) one gate, two switches, one probe
{
  const p = createEmptyProject('small-and');
  const a = part(p, 'Binary Switch', 0, 0, 'SW1');
  const b = part(p, 'Binary Switch', 0, 560, 'SW2');
  const g = part(p, 'AND-2', 1400, 140, 'U1');
  const o = part(p, 'Binary Probe', 2800, 210, 'P1');
  const mid = (pa: Point, pb: Point): Point[] => [pa, { x: pb.x - 350, y: pa.y }, { x: pb.x - 350, y: pb.y }, pb];
  wire(p, mid(pin(p, a, 'OUT'), pin(p, g, 'INA')));
  wire(p, mid(pin(p, b, 'OUT'), pin(p, g, 'INB')));
  wire(p, [pin(p, g, 'OUT'), pin(p, o, 'IN')], 'result');
  const r = exportCct(p, p.sheets[0], db);
  console.log('small-and', r.stats, r.warnings);
  writeFileSync(`${out}/small-and.cct`, r.bytes);
}
// 2) single wire between two parts
{
  const p = createEmptyProject('one-wire');
  const a = part(p, 'Binary Switch', 0, 0, 'SW1');
  const o = part(p, 'Binary Probe', 1400, 0, 'P1');
  wire(p, [pin(p, a, 'OUT'), pin(p, o, 'IN')]);
  const r = exportCct(p, p.sheets[0], db);
  console.log('one-wire', r.stats, r.warnings);
  writeFileSync(`${out}/one-wire.cct`, r.bytes);
}
