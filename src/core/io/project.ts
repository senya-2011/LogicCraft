import { clone, createEmptyProject, uid, type Project } from '../model';

export const PROJECT_EXT = '.lwlab';
export const AUTOSAVE_KEY = 'logiccraft-web:autosave:v1';

export function serializeProject(project: Project): string {
  return JSON.stringify(project, null, 2);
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
    throw new Error('Неизвестный формат проекта. Ожидается файл «.lwlab» (LogicCraft).');
  }
  if (!Array.isArray(p.sheets) || !p.sheets.length) throw new Error('В проекте нет листов.');
  const project: Project = {
    ...createEmptyProject(p.name ?? 'Проект'),
    ...p,
    customDefs: Array.isArray(p.customDefs) ? p.customDefs : [],
    settings: {
      grid: p.settings?.grid ?? 10,
      showGrid: p.settings?.showGrid ?? true,
      snap: p.settings?.snap ?? true,
      showPinNames: p.settings?.showPinNames ?? true,
    },
    sheets: p.sheets.map((s) => ({
      id: s.id ?? uid('sheet'),
      name: s.name ?? 'Лист',
      parts: Array.isArray(s.parts) ? s.parts : [],
      wires: Array.isArray(s.wires) ? s.wires : [],
      labels: Array.isArray(s.labels) ? s.labels : [],
    })),
  };
  return project;
}

export function saveAutosave(project: Project): void {
  try {
    localStorage.setItem(AUTOSAVE_KEY, serializeProject(project));
  } catch {
    /* quota / privacy mode */
  }
}

export function loadAutosave(): Project | null {
  try {
    const text = localStorage.getItem(AUTOSAVE_KEY);
    if (!text) return null;
    return parseProject(text);
  } catch {
    return null;
  }
}

export function clearAutosave(): void {
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    /* ignore */
  }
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
  const base = name.trim().replace(/\.(cct|lwlab)$/i, '').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ') || 'schematic';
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
