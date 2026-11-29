import {
  clone,
  createEmptyProject,
  uid,
  type LabelItem,
  type LibRef,
  type PartDef,
  type PartInstance,
  type PinLink,
  type Project,
  type Sheet,
  type Wire,
} from '../model';
import { contentHash, type PartLibrary } from '../libraries';

export const PROJECT_EXT = '.lcraft';

export function serializeProject(project: Project, libs: PartLibrary[] = []): string {
  if (project.settings.embedLibs === false) {
    // small file: parts that come from a library are saved as stubs (symbol only) plus a reference to the library
    const refs = new Map<string, LibRef>();
    const customDefs = project.customDefs.map((d) => {
      const lib = d.libId ? libs.find((l) => l.id === d.libId && l.parts.some((p) => p.id === d.id)) : undefined;
      if (!d.inner || !lib) return d;
      refs.set(lib.id, { libId: lib.id, name: lib.name, hash: contentHash(lib) });
      const { inner: _inner, ...rest } = d;
      return { ...rest, stub: true } as PartDef;
    });
    return JSON.stringify({ ...project, customDefs, libRefs: [...refs.values()] }, null, 2);
  }
  const { libRefs: _refs, ...rest } = project;
  return JSON.stringify(rest, null, 2);
}

/**
 * Fill the stubs of a project (parts saved without their circuit) from the installed libraries.
 * Returns the references of libraries that are not installed.
 */
export function resolveLibRefs(project: Project, libs: PartLibrary[]): { project: Project; missing: LibRef[] } {
  if (!project.customDefs.some((d) => d.stub)) return { project, missing: [] };
  const missing = new Map<string, LibRef>();
  const customDefs = project.customDefs.map((d) => {
    if (!d.stub) return d;
    const full = libs.flatMap((l) => l.parts).find((p) => p.id === d.id);
    if (full) return full;
    const ref = project.libRefs?.find((r) => r.libId === d.libId) ?? { libId: d.libId ?? '?', name: d.libId ?? 'unknown library', hash: '' };
    missing.set(ref.libId, ref);
    return d;
  });
  return { project: { ...project, customDefs }, missing: [...missing.values()] };
}

export function parseProject(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Файл не является JSON-проектом LogicCraft.');
  }
  if (!raw || typeof raw !== 'object') throw new Error('Некорректный файл проекта.');
  const p = raw as Partial<Project>;
  const fmt = String(p.format ?? '');
  if (fmt !== 'logiccraft-web' && !(fmt.endsWith('-web') && p.version === 1)) {
    throw new Error('Неизвестный формат проекта. Ожидается файл «.lcraft» (LogicCraft).');
  }
  if (!Array.isArray(p.sheets) || !p.sheets.length) throw new Error('В проекте нет листов.');
  const objects = <T>(value: unknown): T[] =>
    Array.isArray(value) ? value.filter((x): x is T => !!x && typeof x === 'object') : [];
  const sheets: Sheet[] = p.sheets.map((raw) => {
    if (!raw || typeof raw !== 'object') throw new Error('Некорректный лист проекта.');
    const s = raw as Partial<Sheet>;
    return {
      id: typeof s.id === 'string' && s.id ? s.id : uid('sheet'),
      name: typeof s.name === 'string' && s.name ? s.name : 'Лист',
      parts: objects<PartInstance>(s.parts),
      wires: objects<Wire>(s.wires),
      labels: objects<LabelItem>(s.labels),
      ...(Array.isArray(s.links) ? { links: objects<PinLink>(s.links) } : {}),
    };
  });
  const project: Project = {
    ...createEmptyProject(typeof p.name === 'string' && p.name ? p.name : 'Проект'),
    ...p,
    customDefs: objects<PartDef>(p.customDefs),
    settings: {
      grid: Number.isFinite(p.settings?.grid) ? Number(p.settings?.grid) : 10,
      showGrid: p.settings?.showGrid ?? true,
      snap: p.settings?.snap ?? true,
      showPinNames: p.settings?.showPinNames ?? true,
      embedLibs: p.settings?.embedLibs,
    },
    sheets,
  };
  return project;
}

export function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(fileName: string, text: string, mime = 'application/json'): void {
  downloadBlob(fileName, new Blob([text], { type: `${mime};charset=utf-8` }));
}

export function safeFileName(name: string, ext: string): string {
  const base = name.trim().replace(/\.(cct|lcraft|lwlab)$/i, '').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ') || 'schematic';
  return base.endsWith(ext) ? base : `${base}${ext}`;
}

export async function readFileText(file: File): Promise<string> {
  return await file.text();
}

export async function readFileBuffer(file: File): Promise<ArrayBuffer> {
  return await file.arrayBuffer();
}

export function duplicateProject(project: Project): Project {
  return clone(project);
}
