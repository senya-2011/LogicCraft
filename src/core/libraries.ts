import { nowIso, uid, type PartDef } from './model';

/** A user library: a named set of user-made parts. Stored in the app and exchanged as a `.lclib` file. */
export interface PartLibrary {
  format: 'logiccraft-lib';
  version: 1;
  id: string;
  name: string;
  description?: string;
  parts: PartDef[];
  createdAt: string;
  updatedAt: string;
}

/** contents of a `.lclib` file: the library plus the libraries its parts were built from */
export interface LibFile extends PartLibrary {
  deps?: PartLibrary[];
}

export const LIB_EXT = '.lclib';

export function newLibrary(name: string, description?: string): PartLibrary {
  const ts = nowIso();
  return { format: 'logiccraft-lib', version: 1, id: uid('lib'), name, description, parts: [], createdAt: ts, updatedAt: ts };
}

/** stable 53-bit hash (cyrb53) rendered as hex */
function hash53(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/** identity of the library content (parts only: renaming the library does not change it) */
export function contentHash(lib: Pick<PartLibrary, 'parts'>): string {
  return hash53(JSON.stringify(lib.parts));
}

/** ids of libraries that parts of `lib` were built from (found in the inner definitions) */
function referencedLibIds(defs: PartDef[], own: string, acc = new Set<string>(), seen = new Set<PartDef>()): Set<string> {
  for (const d of defs) {
    if (seen.has(d)) continue;
    seen.add(d);
    if (d.libId && d.libId !== own) acc.add(d.libId);
    if (d.inner) referencedLibIds(d.inner.defs, own, acc, seen);
  }
  return acc;
}

/** the libraries `lib` depends on, found in `registry` (transitively) */
export function libraryDeps(lib: PartLibrary, registry: PartLibrary[]): PartLibrary[] {
  const out = new Map<string, PartLibrary>();
  const visit = (l: PartLibrary) => {
    for (const id of referencedLibIds(l.parts, l.id)) {
      const dep = registry.find((r) => r.id === id);
      if (dep && dep.id !== lib.id && !out.has(dep.id)) {
        out.set(dep.id, dep);
        visit(dep);
      }
    }
  };
  visit(lib);
  return [...out.values()];
}

export function serializeLib(lib: PartLibrary, registry: PartLibrary[]): string {
  const file: LibFile = { ...lib, deps: libraryDeps(lib, registry) };
  return JSON.stringify(file, null, 1);
}

export function parseLibFile(text: string): LibFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Файл не является библиотекой LogicCraft (.lclib).');
  }
  const f = raw as Partial<LibFile>;
  if (!f || f.format !== 'logiccraft-lib' || !Array.isArray(f.parts) || typeof f.id !== 'string') {
    throw new Error('Неизвестный формат библиотеки. Ожидается файл .lclib (LogicCraft).');
  }
  const norm = (l: Partial<PartLibrary>): PartLibrary => ({
    format: 'logiccraft-lib',
    version: 1,
    id: String(l.id),
    name: String(l.name ?? 'Library'),
    description: l.description,
    parts: Array.isArray(l.parts) ? l.parts : [],
    createdAt: l.createdAt ?? nowIso(),
    updatedAt: l.updatedAt ?? nowIso(),
  });
  return { ...norm(f), deps: Array.isArray(f.deps) ? f.deps.filter((d) => d && typeof d.id === 'string').map(norm) : [] };
}

export interface ImportReport {
  added: string[];
  skipped: string[];
  versioned: string[];
}

/**
 * Add the libraries of a `.lclib` file to the registry. A library that is already there with the same
 * content is not added again; with the same id but different content it is added as a separate version.
 */
export function importLibFile(file: LibFile, registry: PartLibrary[]): { registry: PartLibrary[]; report: ImportReport } {
  const report: ImportReport = { added: [], skipped: [], versioned: [] };
  const next = [...registry];
  const { deps, ...main } = file;
  for (const lib of [...(deps ?? []), main as PartLibrary]) {
    const h = contentHash(lib);
    const same = next.find((r) => r.id === lib.id);
    if (!same) {
      next.push(lib);
      report.added.push(lib.name);
    } else if (contentHash(same) === h) {
      report.skipped.push(lib.name);
    } else {
      const vid = `${lib.id}@${h.slice(0, 6)}`;
      if (next.some((r) => r.id === vid)) {
        report.skipped.push(lib.name);
      } else {
        next.push({ ...lib, id: vid, name: `${lib.name} (v${h.slice(0, 4)})` });
        report.versioned.push(lib.name);
      }
    }
  }
  return { registry: next, report };
}

/** add or replace a part in a library (same id replaces) */
export function upsertPart(lib: PartLibrary, def: PartDef): PartLibrary {
  const parts = lib.parts.some((p) => p.id === def.id) ? lib.parts.map((p) => (p.id === def.id ? def : p)) : [...lib.parts, def];
  return { ...lib, parts, updatedAt: nowIso() };
}

const KEY = 'logiccraft.libraries';

export function loadLibraries(): PartLibrary[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((l) => l && l.format === 'logiccraft-lib') : [];
  } catch {
    return [];
  }
}

export function saveLibraries(libs: PartLibrary[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(libs));
  } catch {
    /* storage full or unavailable: libraries stay in memory for this session */
  }
}
