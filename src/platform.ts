import { invoke } from '@tauri-apps/api/core';
import type { LwSymbolDb } from './core/io/lwSymbols';
import type { PartDef } from './core/model';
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
  /** user libraries carry their real definitions (user-made parts with a circuit inside) */
  defs?: PartDef[];
  user?: boolean;
  libId?: string;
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
const EXT_PROJECT = ['lcraft', 'lwlab', 'json'];
const EXT_ALL = ['cct', 'lcraft', 'lwlab', 'json', 'lctext'];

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
  const f = await fileFromInput('.cct,.lcraft,.lwlab,.json,.lctext');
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

/** pick a circuit text file (.lctext / .txt) */
export async function openTextFile(): Promise<string | null> {
  if (isTauri) {
    const selected = await openDialog({ multiple: false, directory: false, filters: [{ name: 'Circuit text', extensions: ['lctext', 'txt'] }] });
    if (!selected || Array.isArray(selected)) return null;
    return await invoke<string>('read_text_file', { path: selected });
  }
  const f = await fileFromInput('.lctext,.txt');
  return f ? await f.text() : null;
}

export async function saveTextAs(defaultName: string, contents: string): Promise<string | null> {
  if (isTauri) {
    const ext = defaultName.split('.').pop() || 'lcraft';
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


/** Several files at once (native: multi-select dialog; web: multiple file input). */
export async function openManyFiles(): Promise<OpenedFile[]> {
  if (isTauri) {
    const selected = await openDialog({
      multiple: true,
      directory: false,
      filters: [{ name: 'LogicCraft schematic', extensions: EXT_ALL }],
    });
    if (!selected) return [];
    const paths = Array.isArray(selected) ? selected : [selected];
    return await Promise.all(paths.map((p) => readFileAt(p)));
  }
  return await new Promise<OpenedFile[]>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.cct,.lcraft,.lwlab,.json,.lctext';
    input.onchange = async () => {
      const files = Array.from(input.files ?? []);
      resolve(await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))));
    };
    input.click();
  });
}

export async function readFileAt(path: string): Promise<OpenedFile> {
  if (path.startsWith(WEB_PREFIX)) {
    const name = path.slice(WEB_PREFIX.length);
    const bytes = await idbGet(name);
    if (!bytes) throw new Error('file is no longer stored');
    return { name, bytes };
  }
  const bytes = await invoke<number[]>('read_binary_file', { path });
  return { path, name: path.split(/[\\/]/).pop() ?? 'file', bytes: new Uint8Array(bytes) };
}

export interface RecentFile {
  path: string;
  name: string;
}
const RECENT_KEY = 'logiccraft.recent';
/** In the browser there are no file paths: recent files keep a copy of their bytes in IndexedDB. */
const WEB_PREFIX = 'idb:';
const WEB_LIMIT = 8 * 1024 * 1024;

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('logiccraft', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('recent');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbGet(name: string): Promise<Uint8Array | null> {
  try {
    const db = await idb();
    return await new Promise((resolve) => {
      const r = db.transaction('recent').objectStore('recent').get(name);
      r.onsuccess = () => resolve(r.result ? new Uint8Array(r.result as ArrayBuffer) : null);
      r.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}
async function idbPut(name: string, bytes: Uint8Array): Promise<void> {
  try {
    const db = await idb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction('recent', 'readwrite');
      tx.objectStore('recent').put(bytes.slice().buffer, name);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    /* storage unavailable: the entry just will not open later */
  }
}
async function idbDelete(name: string): Promise<void> {
  try {
    const db = await idb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction('recent', 'readwrite');
      tx.objectStore('recent').delete(name);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    /* ignore */
  }
}

function saveRecent(list: RecentFile[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export function getRecent(): RecentFile[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((r) => r && typeof r.path === 'string').slice(0, 10) : [];
  } catch {
    return [];
  }
}

export function addRecent(path: string): RecentFile[] {
  const name = path.split(/[\\/]/).pop() ?? path;
  const list = [{ path, name }, ...getRecent().filter((r) => r.path !== path)].slice(0, 10);
  saveRecent(list);
  return list;
}

/** Browser version: remember a file (name + bytes) so it can be reopened from File > Recent. */
export async function addRecentWeb(name: string, bytes: Uint8Array): Promise<RecentFile[]> {
  if (bytes.length > WEB_LIMIT) return getRecent();
  await idbPut(name, bytes);
  const path = WEB_PREFIX + name;
  const old = getRecent();
  const list = [{ path, name }, ...old.filter((r) => r.path !== path)].slice(0, 10);
  for (const r of old.slice(9)) if (r.path.startsWith(WEB_PREFIX)) void idbDelete(r.path.slice(WEB_PREFIX.length));
  saveRecent(list);
  return list;
}

export function removeRecent(path: string): RecentFile[] {
  if (path.startsWith(WEB_PREFIX)) void idbDelete(path.slice(WEB_PREFIX.length));
  const list = getRecent().filter((r) => r.path !== path);
  saveRecent(list);
  return list;
}

export const REPO_URL = 'https://github.com/senya-2011/LogicCraft';
export const SITE_URL = 'https://senya-2011.github.io/LogicCraft/';

export async function openRepoUrl(url: string): Promise<void> {
  if (isTauri) await invoke('open_url', { url });
  else window.open(url, '_blank', 'noopener');
}

const verParts = (v: string) => v.replace(/^v/i, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
export function isNewerVersion(latest: string, current: string): boolean {
  const a = verParts(latest);
  const b = verParts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

/** Latest published release on GitHub, or null when offline / nothing is published. */
export async function fetchLatestRelease(): Promise<{ tag: string; url: string } | null> {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch('https://api.github.com/repos/senya-2011/LogicCraft/releases/latest', { signal: ctl.signal, headers: { Accept: 'application/vnd.github+json' } });
    clearTimeout(timer);
    if (!res.ok) return null;
    const j = await res.json();
    return typeof j.tag_name === 'string' ? { tag: j.tag_name, url: typeof j.html_url === 'string' ? j.html_url : `${REPO_URL}/releases` } : null;
  } catch {
    return null;
  }
}


export interface ReleaseAsset {
  name: string;
  url: string;
}

/** Published assets of the latest GitHub release (empty when offline). */
export async function fetchLatestAssets(): Promise<{ tag: string; page: string; assets: ReleaseAsset[] } | null> {
  // preview of the "update available" notice: open the site with ?fakeLatest=v9.9.9
  const fake = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('fakeLatest') : null;
  if (fake && /^v?\d+\.\d+\.\d+$/.test(fake)) {
    const v = fake.replace(/^v/, '');
    return {
      tag: `v${v}`,
      page: `${REPO_URL}/releases/latest`,
      assets: [
        { name: `LogicCraft-${v}-darwin-aarch64.dmg`, url: `${REPO_URL}/releases/latest` },
        { name: `LogicCraft-${v}-darwin-x64.dmg`, url: `${REPO_URL}/releases/latest` },
        { name: `LogicCraft-${v}-windows-x64-setup.exe`, url: `${REPO_URL}/releases/latest` },
        { name: `LogicCraft-${v}-linux-amd64.AppImage`, url: `${REPO_URL}/releases/latest` },
        { name: `LogicCraft-${v}-linux-amd64.deb`, url: `${REPO_URL}/releases/latest` },
      ],
    };
  }
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch('https://api.github.com/repos/senya-2011/LogicCraft/releases/latest', { signal: ctl.signal, headers: { Accept: 'application/vnd.github+json' } });
    clearTimeout(timer);
    if (!res.ok) return null;
    const j = await res.json();
    if (typeof j.tag_name !== 'string' || !Array.isArray(j.assets)) return null;
    const assets: ReleaseAsset[] = j.assets
      .filter((a: { name?: unknown; browser_download_url?: unknown }) => typeof a.name === 'string' && typeof a.browser_download_url === 'string')
      .map((a: { name: string; browser_download_url: string }) => ({ name: a.name, url: a.browser_download_url }));
    return { tag: j.tag_name, page: typeof j.html_url === 'string' ? j.html_url : `${REPO_URL}/releases`, assets };
  } catch {
    return null;
  }
}


/** pick a `.lclib` file: returns its text and name (null when cancelled) */
export async function openLibFile(): Promise<{ name: string; text: string } | null> {
  if (isTauri) {
    const selected = await openDialog({ multiple: false, directory: false, filters: [{ name: 'LogicCraft library', extensions: ['lclib'] }] });
    if (!selected || Array.isArray(selected)) return null;
    const bytes = await invoke<number[]>('read_binary_file', { path: selected });
    return { name: selected.split(/[\\/]/).pop() ?? 'library.lclib', text: new TextDecoder('utf-8').decode(new Uint8Array(bytes)) };
  }
  const f = await fileFromInput('.lclib,.json');
  if (!f) return null;
  return { name: f.name, text: await f.text() };
}


export interface LwDevices {
  libs: { name: string; devices: PartDef[] }[];
  unsupported: { lib: string; name: string; reason: string }[];
}

/** parts with a circuit inside, read from the original libraries at build time (tools/build-lw-devices.ts) */
export async function loadLwDevices(): Promise<LwDevices | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}lwdevices.json`);
    if (!res.ok) return null;
    return (await res.json()) as LwDevices;
  } catch {
    return null;
  }
}
