import { createEmptyProject, pinWorld, uid, type PartDef, type PartInstance, type Point, type Project, type Sheet, type Wire } from '../model';
import { BUILTIN_MAP } from '../parts/library';

export function makeDemoProject(): Project {
  const project = createEmptyProject('Демо — 4-битный счётчик');
  const sheet = project.sheets[0];
  sheet.name = 'Счётчик';
  const clock = addPart(sheet, 'Clock', 'CLK1', 60, 190, { freq: '4' });
  const counter = addPart(sheet, 'Counter-4', 'U1', 400, 200);
  const display = addPart(sheet, 'Hex Display', 'U2', 1200, 200);
  const probe = addPart(sheet, 'Binary Probe', 'P1', 860, 560);
  sheet.labels.push({ id: uid('label'), x: 90, y: 80, text: '4-битный счётчик', kind: 'text', size: 30 });

  // clock -> CLK
  connect(sheet, clock, 'OUT', counter, 'CLK');
  // Q0..Q3 -> HEX D0..D3 with separate routing corridors
  const corridors = [980, 1010, 1040, 1070];
  for (let i = 0; i < 4; i++) {
    const a = pinOf(counter, `Q${i}`);
    const b = pinOf(display, `D${i}`);
    sheet.wires.push({
      id: uid('wire'),
      points: [a, { x: corridors[i], y: a.y }, { x: corridors[i], y: b.y }, b],
      netName: `Q${i}`,
    });
    void probe;
  }
  connect(sheet, probe, 'IN', counter, 'Q0', 800);
  project.updatedAt = new Date().toISOString();
  return project;
}

function addPart(sheet: Sheet, defId: string, ref: string, x: number, y: number, props: Record<string, string> = {}): PartInstance {
  const def = BUILTIN_MAP.get(defId);
  if (!def) throw new Error(`demo: unknown part ${defId}`);
  const part: PartInstance = {
    id: uid('part'),
    defId,
    ref,
    x,
    y,
    rotation: 0,
    mirror: false,
    props: { ...(def.defaults ?? {}), ...props },
  };
  sheet.parts.push(part);
  return part;
}

function pinOf(part: PartInstance, name: string): Point {
  const def = BUILTIN_MAP.get(part.defId)!;
  const pin = def.pins.find((p) => p.name === name);
  if (!pin) throw new Error(`demo: no pin ${name}`);
  return pinWorld(part, pin);
}

function connect(sheet: Sheet, a: PartInstance, ap: string, b: PartInstance, bp: string, midX?: number): Wire {
  const pa = pinOf(a, ap);
  const pb = pinOf(b, bp);
  const points: Point[] = pa.x === pb.x || pa.y === pb.y ? [pa, pb] : midX != null ? [pa, { x: midX, y: pa.y }, { x: midX, y: pb.y }, pb] : [pa, { x: pb.x, y: pa.y }, pb];
  const w: Wire = { id: uid('wire'), points };
  sheet.wires.push(w);
  return w;
}
