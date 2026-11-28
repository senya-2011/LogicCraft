import { invoke } from '@tauri-apps/api/core';
import type { LwSymbolDb } from './core/io/lwSymbols';
import { ask, open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface CatalogPart {
  name: string;
  pins: string[];
}
export interface CatalogLibrary {
  name: string;
  path: string;
  parts: CatalogPart[];
}
export interface Catalog {
  dir: string | null;
  libraries: CatalogLibrary[];
  warnings: string[];
}

export async function loadCatalog(): Promise<Catalog> {
  if (isTauri) return await invoke<Catalog>('list_libraries');
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}catalog.json`);
    if (res.ok) return await res.json();
  } catch {
    /* fall through */
  }
  return { dir: null, libraries: [], warnings: ['Каталог LIBS не загружен'] };
}

export interface OpenedFile {
  path?: string;
  name: string;
  bytes: Uint8Array;
}

const EXT_CCT = ['cct'];
const EXT_PROJECT = ['lwlab', 'json'];
const EXT_ALL = ['cct', 'lwlab', 'json'];

function fileFromInput(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export async function openAnyFile(): Promise<OpenedFile | null> {
  if (isTauri) {
    const selected = await openDialog({
      multiple: false,
      directory: false,
      filters: [{ name: 'LogicCraft schematic', extensions: EXT_ALL }],
    });
    if (!selected || Array.isArray(selected)) return null;
    const bytes = await invoke<number[]>('read_binary_file', { path: selected });
    return { path: selected, name: selected.split(/[\\/]/).pop() ?? 'file', bytes: new Uint8Array(bytes) };
  }
  const f = await fileFromInput('.cct,.lwlab,.json');
  if (!f) return null;
  return { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
}

export async function openImportCct(): Promise<OpenedFile | null> {
  if (isTauri) {
    const selected = await openDialog({
      multiple: false,
      directory: false,
      filters: [{ name: 'LogicCraft circuit', extensions: EXT_CCT }],
    });
    if (!selected || Array.isArray(selected)) return null;
    const bytes = await invoke<number[]>('read_binary_file', { path: selected });
    return { path: selected, name: selected.split(/[\\/]/).pop() ?? 'circuit.cct', bytes: new Uint8Array(bytes) };
  }
  const f = await fileFromInput('.cct');
  if (!f) return null;
  return { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
}

export async function saveTextAs(defaultName: string, contents: string): Promise<string | null> {
  if (isTauri) {
    const ext = defaultName.split('.').pop() || 'lwlab';
    const path = await saveDialog({
      defaultPath: defaultName,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (!path) return null;
    await invoke('write_text_file', { path, contents });
    return path;
  }
  const blob = new Blob([contents], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = defaultName;
  a.click();
  URL.revokeObjectURL(url);
  return defaultName;
}

export async function saveBytesAs(defaultName: string, bytes: Uint8Array): Promise<string | null> {
  if (isTauri) {
    const ext = defaultName.split('.').pop() || 'bin';
    const path = await saveDialog({ defaultPath: defaultName, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (!path) return null;
    await invoke('write_binary_file', { path, contents: Array.from(bytes) });
    return path;
  }
  const blob = new Blob([Uint8Array.from(bytes)]);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = defaultName;
  a.click();
  URL.revokeObjectURL(url);
  return defaultName;
}

export async function readTextAt(path: string): Promise<string> {
  if (isTauri) return await invoke<string>('read_text_file', { path });
  throw new Error('native only');
}

export async function loadSampleCct(name: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}samples/${name}`);
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
}

let lwSymbolDb: Promise<LwSymbolDb> | null = null;

/** LogicWorks symbol library (converted .clf files) used by the .cct exporter. */
export function loadLwSymbolDb(): Promise<LwSymbolDb> {
  lwSymbolDb ??= fetch(`${import.meta.env.BASE_URL}lwsymbols.json`).then((res) => {
    if (!res.ok) throw new Error('Не удалось загрузить библиотеку символов LogicWorks');
    return res.json() as Promise<LwSymbolDb>;
  });
  lwSymbolDb.catch(() => {
    lwSymbolDb = null;
  });
  return lwSymbolDb;
}

/** Ask before throwing away unsaved work. Resolves true when it is fine to continue. */
export async function confirmDiscard(message: string): Promise<boolean> {
  if (isTauri) {
    try {
      return await ask(message, { title: 'LogicCraft', kind: 'warning' });
    } catch {
      return true;
    }
  }
  return window.confirm(message);
}
