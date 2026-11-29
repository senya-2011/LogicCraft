import type { PartDef, PinDef, Project } from './model';
import { findDefByName } from './parts/library';
import type { CatalogPart, CatalogLibrary } from '../platform';

const POWER = /^(vcc|vdd|gnd|ground|\+?5v|power|pwr)/i;

export function cleanPartName(name: string): string {
  let n = name.trim();
  // A couple of library names carry an unbalanced '(' suffix.
  if (n.includes('(') && !n.includes(')')) n += ')';
  return n;
}

export function knownDef(project: Project, part: CatalogPart): PartDef | undefined {
  return findDefByName(project, cleanPartName(part.name));
}

export function genericDef(project: Project, lib: CatalogLibrary, part: CatalogPart): PartDef {
  const name = cleanPartName(part.name);
  const id = `lib:${lib.name}#${name}`;
  const existing = project.customDefs.find((d) => d.id === id);
  if (existing) return existing;
  const pins = part.pins.length ? part.pins : ['PIN1', 'PIN2'];
  const power = pins.filter((p) => POWER.test(p));
  const rest = pins.filter((p) => !POWER.test(p));
  const leftCount = Math.ceil(rest.length / 2);
  const h = Math.max(140, leftCount * 70 + 80);
  const w = 220;
  const pinDefs: PinDef[] = [];
  let li = 0;
  let ri = 0;
  rest.forEach((pname, i) => {
    if (i < leftCount) {
      pinDefs.push({ name: pname, x: -70, y: 60 + li++ * 70, dir: 'in' });
    } else {
      pinDefs.push({ name: pname, x: w + 70, y: 60 + ri++ * 70, dir: 'out' });
    }
  });
  power.forEach((pname, i) => {
    pinDefs.push({
      name: pname,
      x: w / 2 - 20 + i * 40,
      y: i % 2 === 0 ? -70 : h + 70,
      dir: 'power',
    });
  });
  const short = name.length > 20 ? `${name.slice(0, 19)}…` : name;
  return {
    id,
    name,
    category: lib.name,
    prefix: /^74_/.test(name) ? 'U' : 'U',
    pins: pinDefs,
    body: { kind: 'rect', width: w, height: h, label: short, rounded: false },
    behavior: { kind: 'unknown' },
    description: `${name} — ${lib.name}`,
    source: 'imported',
    libName: lib.name,
  };
}

export function defForCatalogPart(project: Project, lib: CatalogLibrary, part: CatalogPart): PartDef {
  const own = lib.defs?.find((d) => d.name === part.name);
  if (own) return own;
  return knownDef(project, part) ?? genericDef(project, lib, part);
}

export function libraryEntries(project: Project, libraries: CatalogLibrary[], selected: string): { lib: CatalogLibrary; part: CatalogPart; def: PartDef }[] {
  const out: { lib: CatalogLibrary; part: CatalogPart; def: PartDef }[] = [];
  for (const lib of libraries) {
    if (selected !== 'ALL LIBRARIES' && lib.name !== selected) continue;
    for (const part of lib.parts) out.push({ lib, part, def: defForCatalogPart(project, lib, part) });
  }
  return out;
}
