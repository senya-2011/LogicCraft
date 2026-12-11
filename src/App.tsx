import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PAGE,
  createEmptyProject,
  nextRef,
  refPrefix,
  type BBox,
  type PartDef,
  type PartInstance,
  type Point,
  type Project,
  type Sheet,
  type Wire,
} from './core/model';
import { buildNetlist, pointKey } from './core/connectivity';
import { BUILTIN_DEFS, defsByCategory, registerLwDevices } from './core/parts/library';
import { importCct } from './core/io/cct';
import { exportCct } from './core/io/cctExport';
import { exportMinecraftAsync } from './core/mc/exportAsync';
import { trMc } from './core/mc/messages';
import { parseProject, resolveLibRefs, safeFileName, serializeProject } from './core/io/project';
import { autoConnectPart, remapSymbolPins, normalizeForExport, patchPart, cloneItemsFromProject, deleteItems, mirrorPart, newLabel, pasteItems, rotatePart } from './core/edit';
import { svgStringForSheet, printSheet } from './core/io/export';
import { useDocument } from './ui/useDocument';
import { useSimulation } from './ui/useSimulation';
import { getLang, setLang, t, useLang } from './i18n';
import { deleteBranch, setWireColor } from './core/wireEdit';
import { clone, partBBox, uid } from './core/model';
import { Canvas } from './ui/Canvas';
import { ClassicMenu } from './ui/ClassicMenu';
import { buildMenus } from './ui/menuData';
import type { DocSnapshot } from './ui/useDocument';
import { Toolbars } from './ui/Toolbars';
import { LibraryPanel, type PendingPart } from './ui/LibraryPanel';
import { TimingPanel } from './ui/TimingPanel';
import { StatusBar } from './ui/StatusBar';
import { ClassicDialog } from './ui/ClassicDialog';
import { TextCircuitDialog } from './ui/TextCircuitDialog';
import { sheetToText } from './core/text/lang';
import { useWithBusy } from './ui/BusyOverlay';
import { setBusyProgress } from './ui/busyProgress';
import { mcProgressBar } from './ui/mcProgress';
import { TopBar } from './ui/TopBar';
import { colorFromName } from './core/parts/colors';
import { LibrariesDialog } from './ui/LibrariesDialog';
import { MakePartDialog } from './ui/MakePartDialog';
import { importLibFile, loadLibraries, newLibrary, parseLibFile, saveLibraries, serializeLib, upsertPart, type PartLibrary } from './core/libraries';
import { convertIOToPorts, expandAll, expandPart, listPorts, makeSubcircuitDef, updateSubcircuitDef } from './core/parts/subcircuit';
import { PartInfoDialog } from './ui/PartInfoDialog';
import { SymbolEditor } from './ui/SymbolEditor';
import type { Tool, View } from './ui/types';
import {
  confirmDiscard,
  isTauri,
  loadCatalog,
  openAnyFile,
  openImportCct,
  loadSampleCct,
  loadLwSymbolDb,
  saveBytesAs,
  openManyFiles,
  openLibFile,
  loadLwDevices,
  REPO_URL,
  SITE_URL,
  openRepoUrl,
  isNewerVersion,
  fetchLatestRelease,
  readFileAt,
  getRecent,
  addRecentWeb,
  addRecent,
  removeRecent,
  type OpenedFile,
  type RecentFile,
  saveTextAs,
  openTextFile,
  type Catalog,
} from './platform';

type DialogState =
  | { kind: 'about' }
  | { kind: 'shortcuts' }
  | { kind: 'message'; title: string; lines: string[] }
  | { kind: 'renameWire'; id: string; value: string }
  | { kind: 'orientation' }
  | { kind: 'textLabel'; x: number; y: number }
  | { kind: 'attributes' }
  | { kind: 'libraries' }
  | { kind: 'userLibs' }
  | { kind: 'makePart'; error?: string }
  | { kind: 'popUp' }
  | { kind: 'missingLibs'; refs: { libId: string; name: string }[] }
  | { kind: 'partInfo'; id: string }
  | { kind: 'symbolEdit'; id: string }
  | null;

/** unique default name for a new port: IN1, IN2… / OUT1, OUT2… */
function nextPortName(sheet: Sheet, defId: string): string {
  const base = defId === 'Port In' ? 'IN' : defId === 'Port Out' ? 'OUT' : 'IO';
  const used = new Set(sheet.parts.map((p) => p.props?.name));
  let n = 1;
  while (used.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

/** a document that shows the circuit inside a user-made part (Push Into) */
interface InnerMeta {
  parentId: string;
  defId: string;
  instanceId: string;
}

interface Clipboard {
  parts: PartInstance[];
  wires: Wire[];
  labels: Sheet['labels'];
}

const BUILTIN_CATALOG: Catalog = {
  dir: null,
  warnings: [],
  libraries: [
    {
      name: 'Built-in',
      path: '',
      parts: BUILTIN_DEFS.map((d) => ({ name: d.name, pins: d.pins.map((p) => p.name) })),
    },
  ],
};

/** bounding box of everything on the first sheet (null for an empty sheet) */
function contentBounds(p: Project): { x1: number; y1: number; x2: number; y2: number } | null {
  const sheet = p.sheets[0];
  const defMap = new Map([...BUILTIN_DEFS, ...p.customDefs].map((d) => [d.id, d]));
  const boxes: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (const part of sheet.parts) {
    const def = defMap.get(part.defId);
    if (def) boxes.push(partBBox(part, def));
  }
  for (const w of sheet.wires) for (const pt of w.points) boxes.push({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  if (!boxes.length) return null;
  return {
    x1: Math.min(...boxes.map((b) => b.x1)),
    y1: Math.min(...boxes.map((b) => b.y1)),
    x2: Math.max(...boxes.map((b) => b.x2)),
    y2: Math.max(...boxes.map((b) => b.y2)),
  };
}

export default function App() {
  const withBusy = useWithBusy();
  const doc = useDocument(createEmptyProject('Circuit.cct'));
  const project = doc.project;
  const [sheetIdx, setSheetIdx] = useState(0);
  const sheet = project.sheets[Math.min(sheetIdx, project.sheets.length - 1)] ?? project.sheets[0];
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [tool, setTool] = useState<Tool>('select');
  const [pending, setPending] = useState<PendingPart | null>(null);
  const [pendingRot, setPendingRot] = useState<0 | 90 | 180 | 270>(0);
  const [pendingMirror, setPendingMirror] = useState(false);
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 0.35 });
  const [fitRequest, setFitRequest] = useState(0);
  const [fitBox, setFitBox] = useState<BBox | null>(null);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [catalog, setCatalog] = useState<Catalog>(BUILTIN_CATALOG);
  const [lwDev, setLwDev] = useState<{ name: string; devices: PartDef[] }[]>([]);
  useEffect(() => {
    void loadLwDevices().then((d) => {
      if (!d) return;
      registerLwDevices(d.libs.flatMap((l) => l.devices));
      setLwDev(d.libs);
    });
  }, []);
  const [userLibs, setUserLibs] = useState<PartLibrary[]>(() => loadLibraries());
  useEffect(() => saveLibraries(userLibs), [userLibs]);
  // user libraries appear in the palette next to the original .clf libraries
  const catalogAll = useMemo<Catalog>(
    () => ({
      ...catalog,
      libraries: [
        // parts of the original libraries that carry a circuit use it (Push Into works on them)
        ...catalog.libraries.map((l) => {
          const dev = lwDev.find((x) => x.name.toLowerCase() === l.name.toLowerCase());
          return dev ? { ...l, defs: dev.devices } : l;
        }),
        // the inputs and outputs of custom parts live in their own small library
        {
          name: 'Ports',
          path: 'builtin:ports',
          user: true,
          defs: ['Port In', 'Port Out', 'Port InOut'].map((id) => BUILTIN_DEFS.find((d) => d.id === id)!),
          parts: ['Port In', 'Port Out', 'Port InOut'].map((n) => ({ name: n, pins: ['P'] })),
        },
        ...userLibs.map((l) => ({
          name: `★ ${l.name}`,
          path: l.id,
          libId: l.id,
          user: true,
          defs: l.parts,
          parts: l.parts.map((p) => ({ name: p.name, pins: p.pins.map((x) => x.name) })),
        })),
      ],
    }),
    [catalog, userLibs, lwDev],
  );
  const [selectedLib, setSelectedLib] = useState('Built-in');
  const [filter, setFilter] = useState('');
  const [preview, setPreview] = useState(true);
  const [signalIds, setSignalIds] = useState<Set<number>>(new Set());
  const [timingOpen, setTimingOpen] = useState(true);
  const [timingH, setTimingH] = useState(168);
  const [timingWin, setTimingWin] = useState(2e9);
  const zoomTiming = useCallback((f: number) => setTimingWin((w) => Math.min(3600e9, Math.max(1e3, w * f))), []);
  const [levelColors, setLevelColors] = useState(false);
  const [showDrawBar, setShowDrawBar] = useState(true);
  const [showSimBar, setShowSimBar] = useState(true);
  const [showStatus, setShowStatus] = useState(true);
  const [autoAdd, setAutoAdd] = useState(true);
  const [showLibrary, setShowLibrary] = useState(true);
  const [dialog, setDialog] = useState<DialogState>(null);
  const circuitTextRef = useRef('');
  /** the code editor is a floating window beside the sheet, not a modal dialog */
  const [codeWin, setCodeWin] = useState<{ text: string; tab?: 'sim' | 'ref'; n: number } | null>(null);
  const [statusMsg, setStatusMsg] = useState('Ready');
  const [projectPath, setProjectPath] = useState<string | null>(null);
  const projectPathRef = useRef<string | null>(null);
  projectPathRef.current = projectPath;
  const [clipboard, setClipboard] = useState<Clipboard | null>(null);
  const [latest, setLatest] = useState<{ tag: string; url: string } | null>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const autoSignals = useRef(false);
  useEffect(() => {
    if (dialog?.kind !== 'about') return;
    setLatest(null);
    let live = true;
    void fetchLatestRelease().then((r) => { if (live) setLatest(r); });
    return () => { live = false; };
  }, [dialog?.kind]);

  const defs = useMemo(() => new Map([...BUILTIN_DEFS, ...project.customDefs].map((d) => [d.id, d])), [project.customDefs]);
  const netlist = useMemo(() => buildNetlist(sheet, defs), [sheet, defs]);
  useLang();
  const sim = useSimulation(sheet, defs);
  const [recent, setRecent] = useState<RecentFile[]>(() => getRecent());
  const docsRef = useRef<{ id: string; path: string | null; state: DocSnapshot | null; inner?: InnerMeta }[]>([{ id: 'd0', path: null, state: null }]);
  const activeDocRef = useRef('d0');
  const docSeq = useRef(0);
  const popUpRef = useRef<(mode?: 'everywhere' | 'detach' | 'discard') => void>(() => {});
  const [docsTick, setDocsTick] = useState(0);
  const docNames = docsRef.current.map((d) => ({ id: d.id, name: d.id === activeDocRef.current ? project.name : d.state?.present.name ?? 'Circuit.cct' }));
  const docNamesKey = docNames.map((d) => `${d.id}:${d.name}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const menus = useMemo(() => buildMenus(recent, docNames, !isTauri), [recent, docNamesKey, docsTick]);
  const shortcutMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const menu of menus) for (const en of menu.entries) if ('id' in en && en.shortcut) m.set(en.shortcut.toUpperCase().replace('CTRL+SHIFT+', 'Ctrl+Shift+').replace(/^CTRL\+/, 'Ctrl+'), en.id);
    return m;
  }, [menus]);

  const notify = useCallback((text: string, error = false) => {
    setToast({ text: t(text), error });
    setStatusMsg(text);
    window.setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 4200);
  }, []);

  const requestFit = useCallback((box: BBox | null) => {
    setFitBox(box);
    setFitRequest((n) => n + 1);
  }, []);
  // Start at a comfortable working size around the middle of the sheet instead of the whole page.
  const fitPage = useCallback(() => requestFit({ x1: -900, y1: -500, x2: 900, y2: 500 }), [requestFit]);
  const fitContent = useCallback(() => requestFit(null), [requestFit]);

  useEffect(() => {
    fitPage();
  }, [fitPage]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('sample') !== 'nand') return;
    loadSampleCct('NAND.cct').then((bytes) => {
      if (!bytes) return;
      const r = importCct(bytes, 'NAND.cct');
      doc.replace(r.project, false);
      setSheetIdx(0);
      setSelection(new Set());
      setProjectPath(null);
      setFitBox({ x1: r.bounds.x1 - 300, y1: r.bounds.y1 - 300, x2: r.bounds.x2 + 300, y2: r.bounds.y2 + 300 });
      setFitRequest((n) => n + 1);
      setStatusMsg(`${r.stats.parts} parts, ${r.stats.wires} wires imported`);
    });
  }, []);

  useEffect(() => {
    loadCatalog().finally(() => window.dispatchEvent(new Event('lc-ready'))).then((c) => {
      if (c.libraries.length) {
        setCatalog(c);
        const pref = c.libraries.find((l) => l.name.toLowerCase() === 'simulation gates.clf');
        setSelectedLib(pref?.name ?? c.libraries[0].name);
      } else {
        setCatalog(BUILTIN_CATALOG);
        setSelectedLib('Built-in');
      }
    });
  }, []);

  useEffect(() => {
    const title = `${project.name} - LogicCraft`;
    document.title = title;
    if (isTauri) {
      import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().setTitle(title).catch(() => {}));
    }
  }, [project.name]);

  useEffect(() => {
    setSelection((prev) => {
      const alive = new Set([...sheet.parts.map((p) => p.id), ...sheet.wires.map((w) => w.id), ...sheet.labels.map((l) => l.id)]);
      const next = new Set([...prev].filter((id) => alive.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [sheet]);

  useEffect(() => {
    if (sim.status === 'idle') {
      autoSignals.current = false;
      return;
    }
    if (autoSignals.current || !autoAdd) return;
    autoSignals.current = true;
    const ids = new Set<number>();
    for (const part of sheet.parts) {
      const def = defs.get(part.defId);
      if (!def) continue;
      if (['probe', 'led', 'hexdisplay', 'sevenseg', 'ascii', 'clock'].includes(def.behavior.kind)) {
        const pin = def.behavior.kind === 'clock' ? def.pins.find((p) => p.dir === 'out') : def.pins.find((p) => p.dir === 'in') ?? def.pins[0];
        if (pin) {
          const id = netlist.pinToNet.get(`${part.id}.${pin.name}`);
          if (id != null) ids.add(id);
        }
      }
    }
    for (const w of sheet.wires) {
      if (!w.netName) continue;
      const id = netlist.pointToNet.get(pointKey(w.points[0]));
      if (id != null) ids.add(id);
    }
    setSignalIds(new Set([...ids].slice(0, 8)));
  }, [sim.status, sheet, defs, netlist, autoAdd]);

  // Editing is locked while the simulation is running (as in LogicWorks).
  const lastLockNote = useRef(0);
  const locked = sim.status === 'running';
  const editBlocked = useCallback(() => {
    if (!locked) return false;
    const now = Date.now();
    if (now - lastLockNote.current > 2000) {
      lastLockNote.current = now;
      notify('Stop the simulation to edit the circuit', true);
    }
    return true;
  }, [locked, notify]);

  const updateSheet = useCallback(
    (fn: (draft: Sheet) => void, history = true) => {
      if (editBlocked()) return;
      doc.update((d) => {
        const s = d.sheets[Math.min(sheetIdx, d.sheets.length - 1)];
        if (s) fn(s);
      }, history);
    },
    [doc, sheetIdx, editBlocked],
  );
  const updateProject = useCallback((fn: (d: Project) => void, history = true) => { if (!editBlocked()) doc.update(fn, history); }, [doc, editBlocked]);

  const lastWirePick = useRef<{ id: string; p: Point } | null>(null);
  const uidWire = () => `wire_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const deleteBranchAt = useCallback(
    (id: string, p: Point) => {
      updateSheet((d) => deleteBranch(d, defs, id, p, uidWire));
      setSelection(new Set());
    },
    [updateSheet, defs],
  );
  const setColorOnWires = useCallback(
    (ids: string[], color: string | undefined, wholeNet: boolean) => {
      const set = new Set(ids);
      if (wholeNet) {
        for (const net of netlist.nets) if (net.wires.some((w) => set.has(w))) net.wires.forEach((w) => set.add(w));
      }
      updateSheet((d) => setWireColor(d, set, color));
    },
    [updateSheet, netlist],
  );

  const deleteSelection = useCallback(() => {
    if (!selection.size) return;
    // a single picked wire: delete only the branch up to the nearest junctions
    const pick = lastWirePick.current;
    if (selection.size === 1 && pick && selection.has(pick.id) && sheet.wires.some((w) => w.id === pick.id)) {
      deleteBranchAt(pick.id, pick.p);
      return;
    }
    const ids = selection;
    updateSheet((d) => deleteItems(d, ids));
    setSelection(new Set());
  }, [selection, updateSheet, sheet.wires, deleteBranchAt]);

  const copySelection = useCallback(() => {
    if (!selection.size) return;
    setClipboard(cloneItemsFromProject(project, sheet, selection));
    notify('Copied');
  }, [selection, project, sheet, notify]);

  const pasteClipboard = useCallback(() => {
    if (!clipboard) return;
    let ids = new Set<string>();
    // drop the copied items so their top-left corner lands on the mouse cursor (grid snapped)
    let dx = 20;
    let dy = 20;
    if (cursor) {
      const xs = [...clipboard.parts.map((p) => p.x), ...clipboard.wires.flatMap((w) => w.points.map((q) => q.x)), ...clipboard.labels.map((l) => l.x)];
      const ys = [...clipboard.parts.map((p) => p.y), ...clipboard.wires.flatMap((w) => w.points.map((q) => q.y)), ...clipboard.labels.map((l) => l.y)];
      if (xs.length) {
        const g = project.settings.grid || 10;
        dx = Math.round((cursor.x - Math.min(...xs)) / g) * g;
        dy = Math.round((cursor.y - Math.min(...ys)) / g) * g;
      }
    }
    updateSheet((d) => { ids = pasteItems(d, clipboard, dx, dy, defs); });
    setSelection(ids);
  }, [clipboard, updateSheet, defs, cursor, project.settings.grid]);

  const duplicateSelection = useCallback(() => {
    if (!selection.size) return;
    const clip = cloneItemsFromProject(project, sheet, selection);
    let ids = new Set<string>();
    updateSheet((d) => { ids = pasteItems(d, clip, 20, 20, defs); });
    setSelection(ids);
  }, [selection, project, sheet, updateSheet, defs]);

  const selectAll = useCallback(() => {
    setSelection(new Set([...sheet.parts.map((p) => p.id), ...sheet.wires.map((w) => w.id), ...sheet.labels.map((l) => l.id)]));
  }, [sheet]);

  const rotateSelection = useCallback(() => {
    if (pending) {
      setPendingRot((r) => ((r + 90) % 360) as 0 | 90 | 180 | 270);
      return;
    }
    if (!selection.size) return;
    updateSheet((d) => {
      for (const p of d.parts) {
        if (!selection.has(p.id)) continue;
        const def = defs.get(p.defId);
        if (def) rotatePart(d, p, def);
      }
    });
  }, [pending, selection, updateSheet, defs]);

  const mirrorSelection = useCallback(() => {
    if (pending) {
      setPendingMirror((v) => !v);
      return;
    }
    if (!selection.size) return;
    updateSheet((d) => {
      for (const p of d.parts) {
        if (!selection.has(p.id)) continue;
        const def = defs.get(p.defId);
        if (def) mirrorPart(d, p, def);
      }
    });
  }, [pending, selection, updateSheet, defs]);

  const placePart = useCallback(
    (x: number, y: number) => {
      if (!pending || editBlocked()) return;
      const def = pending.def;
      const partId = `part_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      let wired = 0;
      doc.update((d) => {
        const s = d.sheets[Math.min(sheetIdx, d.sheets.length - 1)];
        if (!s) return;
        if (!d.customDefs.some((cd) => cd.id === def.id) && !BUILTIN_DEFS.some((bd) => bd.id === def.id)) {
          d.customDefs.push(def);
        }
        s.parts.push({
          id: partId,
          defId: def.id,
          x,
          y,
          rotation: pendingRot,
          mirror: pendingMirror,
          ref: nextRef(s, refPrefix(def)),
          props: { ...(def.defaults ?? {}), ...(def.behavior.kind === 'port' ? { name: nextPortName(s, def.id) } : {}), ...(['led', 'sevenseg'].includes(def.behavior.kind) && colorFromName(pending.part.name) ? { color: colorFromName(pending.part.name)! } : {}) },
        });
        // placed next to other parts: join the free pins with short wires
        wired = autoConnectPart(s, new Map(defs).set(def.id, def), partId);
      });
      setSelection(new Set([partId]));
      setPending(null);
      setTool('select');
      setStatusMsg(wired ? `${pending.part.name} placed and connected (${wired})` : `${pending.part.name} placed`);
      if (def.behavior.kind === 'unknown') notify(`${pending.part.name}: symbol placed, no simulation model yet`, true);
    },
    [pending, doc, sheetIdx, pendingRot, pendingMirror, notify, editBlocked],
  );

  const addWire = useCallback(
    (points: Point[]) => {
      const id = `wire_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      updateSheet((d) => d.wires.push({ id, points }));
      setSelection(new Set([id]));
    },
    [updateSheet],
  );

  const addSignal = useCallback((netId: number) => {
    setSignalIds((prev) => new Set([...prev, netId]));
    setTimingOpen(true);
  }, []);

  const interact = useCallback(
    (partId: string, down: boolean, keyValue?: number) => {
      const part = sheet.parts.find((p) => p.id === partId);
      const def = part ? defs.get(part.defId) : undefined;
      if (!part || !def) return;
      const kind = def.behavior.kind;
      if (!['switch', 'pushbutton', 'keyboard'].includes(kind)) return;
      const out = def.pins.find((p) => p.dir === 'out')?.name ?? def.pins[0]?.name ?? 'OUT';
      let value: number;
      if (kind === 'pushbutton') value = down ? 1 : 0;
      else if (kind === 'keyboard' && keyValue !== undefined) value = keyValue & 0xf;
      else if (kind === 'keyboard') {
        value = ((parseInt(String(part.props.value ?? '0'), 16) || 0) + 1) & 0xf;
      } else {
        const cur = sim.display.pinValues?.get(`${part.id}.${out}`) === 1 ? 1 : 0;
        value = cur ? 0 : 1;
      }
      sim.setInput(partId, value);
    },
    [sheet, defs, sim],
  );

  const discardOk = useCallback(
    async () => !doc.dirty || (await confirmDiscard(t('Discard unsaved changes?'))),
    [doc.dirty],
  );

  /** keep the current document's state aside so another one can take the window */
  const stashCurrent = useCallback(() => {
    const e = docsRef.current.find((d) => d.id === activeDocRef.current);
    if (e) {
      e.state = doc.snapshot();
      e.path = projectPathRef.current;
    }
  }, [doc]);

  /** show a freshly loaded project: reuse the window if it is an untouched empty document, else open a new document */
  const showProject = useCallback(
    (p: Project, path: string | null, fit?: { x1: number; y1: number; x2: number; y2: number }) => {
      const pristine = docsRef.current.length === 1 && !doc.dirty && !projectPathRef.current && sheet.parts.length === 0 && sheet.wires.length === 0;
      if (!pristine) {
        stashCurrent();
        const id = `d${++docSeq.current}`;
        docsRef.current.push({ id, path, state: null });
        activeDocRef.current = id;
      }
      doc.reset(p);
      setSheetIdx(0);
      setSelection(new Set());
      setProjectPath(path);
      projectPathRef.current = path;
      setPending(null);
      const box = fit ?? contentBounds(p);
      if (box) {
        setFitBox({ x1: box.x1 - 200, y1: box.y1 - 200, x2: box.x2 + 200, y2: box.y2 + 200 });
        setFitRequest((n) => n + 1);
      } else fitPage();
      setDocsTick((n) => n + 1);
    },
    [doc, sheet, stashCurrent, fitPage],
  );

  const newProject = useCallback(async () => {
    stashCurrent();
    const id = `d${++docSeq.current}`;
    docsRef.current.push({ id, path: null, state: null });
    activeDocRef.current = id;
    doc.reset(createEmptyProject('Circuit.cct'));
    setSheetIdx(0);
    setSelection(new Set());
    setProjectPath(null);
    projectPathRef.current = null;
    setPending(null);
    fitPage();
    setDocsTick((n) => n + 1);
  }, [doc, fitPage, stashCurrent]);

  const switchDoc = useCallback(
    (id: string) => {
      if (id === activeDocRef.current) return;
      const target = docsRef.current.find((d) => d.id === id);
      if (!target?.state) return;
      stashCurrent();
      activeDocRef.current = id;
      doc.load(target.state);
      setProjectPath(target.path);
      projectPathRef.current = target.path;
      setSheetIdx(0);
      setSelection(new Set());
      setPending(null);
      setDocsTick((n) => n + 1);
    },
    [doc, stashCurrent],
  );

  const closeDoc = useCallback(async () => {
    if (docsRef.current.find((d) => d.id === activeDocRef.current)?.inner) {
      popUpRef.current();
      return;
    }
    if (doc.dirty && !(await confirmDiscard(t('Discard unsaved changes?')))) return;
    const list = docsRef.current;
    const idx = list.findIndex((d) => d.id === activeDocRef.current);
    list.splice(idx, 1);
    const next = list[Math.min(idx, list.length - 1)];
    if (next?.state) {
      activeDocRef.current = next.id;
      doc.load(next.state);
      setProjectPath(next.path);
      projectPathRef.current = next.path;
    } else {
      const id = `d${++docSeq.current}`;
      list.push({ id, path: null, state: null });
      activeDocRef.current = id;
      doc.reset(createEmptyProject('Circuit.cct'));
      setProjectPath(null);
      projectPathRef.current = null;
    }
    setSheetIdx(0);
    setSelection(new Set());
    setPending(null);
    setDocsTick((n) => n + 1);
  }, [doc]);

  /** open one file (.cct is imported, .lcraft/.lwlab/.json are native projects) */
  const openLoadedFile = useCallback(
    (f: OpenedFile, announce: boolean) => {
      if (f.name.toLowerCase().endsWith('.lctext')) {
        const text = new TextDecoder('utf-8').decode(f.bytes);
        circuitTextRef.current = text;
        setCodeWin((w) => ({ text, n: (w?.n ?? 0) + 1 }));
      } else if (f.name.toLowerCase().endsWith('.cct')) {
        const r = importCct(f.bytes, f.name);
        showProject(r.project, null, r.bounds);
        if (announce) setDialog({ kind: 'message', title: 'Import LogicCraft', lines: [`${f.name}: ${r.stats.parts} parts, ${r.stats.wires} wires, ${r.stats.skippedParts} skipped.`, ...r.warnings] });
        else if (r.warnings.length) notify(`${f.name}: ${r.warnings.length} warning(s)`);
      } else {
        const r0 = resolveLibRefs(parseProject(new TextDecoder('utf-8').decode(f.bytes)), userLibs);
        const p = r0.project;
        showProject(p, f.path ?? null);
        if (r0.missing.length) setDialog({ kind: 'missingLibs', refs: r0.missing });
        notify(`Opened ${f.name}`);
      }
      if (f.path) setRecent(addRecent(f.path));
      else if (!isTauri) void addRecentWeb(f.name, f.bytes).then(setRecent);
    },
    [showProject, notify, userLibs],
  );

  const importFile = useCallback(async () => {
    try {
      const f = await openImportCct();
      if (!f) return;
      openLoadedFile(f, true);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Import failed', true);
    }
  }, [openLoadedFile, notify]);

  const openFile = useCallback(async () => {
    try {
      const files = await openManyFiles();
      await withBusy(async () => {
        files.forEach((f, i) => {
          try {
            openLoadedFile(f, files.length === 1 && i === 0);
          } catch (e) {
            notify(`${f.name}: ${e instanceof Error ? e.message : 'Open failed'}`, true);
          }
        });
      });
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Open failed', true);
    }
  }, [openLoadedFile, notify, withBusy]);

  const openRecent = useCallback(
    async (i: number) => {
      const r = recent[i];
      if (!r) return;
      try {
        openLoadedFile(await readFileAt(r.path), false);
      } catch (e) {
        setRecent(removeRecent(r.path));
        notify(`${r.name}: ${e instanceof Error ? e.message : 'cannot open'}`, true);
      }
    },
    [recent, openLoadedFile, notify],
  );

  const saveAs = useCallback(async () => {
    try {
      const name = safeFileName(project.name, '.lcraft');
      const text = serializeProject(project, userLibs);
      const path = await saveTextAs(name, text);
      if (path) {
        if (!isTauri) void addRecentWeb(path, new TextEncoder().encode(text)).then(setRecent);
        setProjectPath(path);
        doc.markSaved();
        notify(`Saved ${path.split(/[\\/]/).pop()}`);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Save failed', true);
    }
  }, [project, doc, notify]);

  const save = useCallback(async () => {
    if (isTauri && projectPath && /\.(lcraft|lwlab)$/i.test(projectPath)) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('write_text_file', { path: projectPath, contents: serializeProject(project, userLibs) });
        doc.markSaved();
        notify(`Saved ${projectPath.split(/[\\/]/).pop()}`);
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Save failed', true);
      }
      return;
    }
    await saveAs();
  }, [projectPath, project, doc, notify, saveAs]);

  const exportSvg = useCallback(async () => {
    const svg = svgStringForSheet(sheet, defs, true, sheet.name);
    const path = await saveTextAs(safeFileName(project.name, '.svg'), svg);
    if (path) notify('SVG exported');
  }, [sheet, defs, project.name, notify]);

  const exportPng = useCallback(async () => {
    const svg = svgStringForSheet(sheet, defs, true, sheet.name);
    const img = new Image();
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('PNG render failed'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = Math.round((1600 / img.width) * img.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) return;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const path = await saveBytesAs(safeFileName(project.name, '.png'), bytes);
    if (path) notify('PNG exported');
  }, [sheet, defs, project.name, notify]);

  const exportCctFile = useCallback(async (override?: Project) => {
    try {
      const db = await loadLwSymbolDb();
      // user-made parts are written as the circuits inside them (the original LogicWorks does not know them)
      const work = clone(override ?? project);
      const wsheet = work.sheets[Math.min(override ? 0 : sheetIdx, work.sheets.length - 1)];
      const expandWarnings = expandAll(work, wsheet);
      const wdefs = new Map([...BUILTIN_DEFS, ...work.customDefs].map((d) => [d.id, d] as [string, PartDef]));
      const r = exportCct(work, { ...wsheet, ...normalizeForExport(wsheet, wdefs) }, db);
      r.warnings.push(...expandWarnings);
      const path = await saveBytesAs(safeFileName(work.name, '.cct'), r.bytes);
      if (!path) return;
      const lines = [`${path.split(/[\\/]/).pop()}: ${r.stats.parts} parts, ${r.stats.nets} nets.`, ...r.warnings];
      if (r.warnings.length) setDialog({ kind: 'message', title: 'Export LogicWorks .cct', lines });
      else notify(`Exported ${path.split(/[\\/]/).pop()}`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Export failed', true);
    }
  }, [project, sheet, notify]);

  const exportMinecraftFile = useCallback(async (override?: Project) => {
    try {
      const work = clone(override ?? project);
      const wsheet = work.sheets[Math.min(override ? 0 : sheetIdx, work.sheets.length - 1)];
      // plain data only: it is sent to the worker
      const wdefs = JSON.parse(JSON.stringify([...BUILTIN_DEFS, ...work.customDefs])) as PartDef[];
      let firstOverlap = 0;
      let reached = 0;
      const r = await exportMinecraftAsync({ sheet: wsheet, defs: wdefs, name: work.name }, (p) => {
        if (p.stage === 'fix') firstOverlap ||= p.total;
        const bar = mcProgressBar(p, getLang() === 'ru', firstOverlap);
        // a denser layout that did not fit is retried: the bar does not jump back
        reached = Math.max(reached, bar.fraction);
        setBusyProgress({ ...bar, fraction: reached });
      }).finally(() => setBusyProgress(null));
      const title = t('Export to Minecraft');
      if ('errors' in r) {
        return () => setDialog({ kind: 'message', title, lines: r.errors.map(trMc) });
      }
      const path = await saveBytesAs(`${r.name}.zip`, r.zip);
      if (!path) return;
      const st = r.stats;
      const file = path.split(/[\\/]/).pop();
      const ru = getLang() === 'ru';
      const cmd = `/function ${r.namespace}:place_${r.name}`;
      const lines = ru
        ? [
            `${file}: вентилей ${st.gates}, повторителей ${st.repeaters}, блоков ${st.blocks}, размер ${st.sizeX}×${st.sizeY}×${st.sizeZ}; сигнал проходит от входа к выходу примерно за ${st.criticalPathTicks} тактов редстоуна.`,
            'Что делать (Minecraft Java 1.21.x), по порядку:',
            '1. Положите этот zip (не распаковывая) в папку <мир>/datapacks (мир: Singleplayer → выбрать мир → Edit → Open World Folder).',
            '2. Зайдите в мир (в творческом режиме или с читами) и выполните /reload.',
            '3. Встаньте там, где должен быть северо-западный угол схемы (схема растёт на восток, юг и вверх; блок под ногами заменится полом).',
            `4. Выполните ОДНУ команду: ${cmd}`,
            'Она сама загрузит нужные чанки, дождётся их и построит схему за несколько секунд; в чате появится «готово». Ничего запускать второй раз не нужно.',
            'Все рычаги и кнопки (с табличками и лампами-индикаторами) — наверху западной стены, лампы выходов — под ними на той же стене. Координаты записаны в файле .mcmap.json внутри архива.',
          ]
        : [
            `${file}: ${st.gates} gates, ${st.repeaters} repeaters, ${st.blocks} blocks, ${st.sizeX}x${st.sizeY}x${st.sizeZ}; about ${st.criticalPathTicks} redstone ticks from input to output.`,
            'What to do (Minecraft Java 1.21.x), in order:',
            '1. Put this zip (do not unpack it) into <world>/datapacks (Singleplayer: select the world, Edit, Open World Folder).',
            '2. Open the world (creative mode or cheats on) and run /reload.',
            '3. Stand where the north-west corner of the circuit should be (it grows east, south and up; the block under you is replaced by the floor).',
            `4. Run ONE command: ${cmd}`,
            'It loads the chunks itself, waits for them and builds the circuit in a few seconds; the chat says "done". Nothing has to be run twice.',
            'All levers and buttons (with name signs and indicator lamps) are at the top of the west wall, the output lamps below them on the same wall. Positions are listed in the .mcmap.json inside the zip.',
          ];
      return () => setDialog({ kind: 'message', title, lines: [...lines, ...r.warnings.map(trMc)] });
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Export failed', true);
    }
  }, [project, sheetIdx, notify]);

  /** open the circuit inside a user-made part in its own tab (Push Into) */
  const pushInto = useCallback(
    (partId?: string) => {
      const part = sheet.parts.find((p) => p.id === (partId ?? [...selection][0]));
      const def = part ? defs.get(part.defId) : undefined;
      if (!part || !def?.inner) {
        notify('Select a user-made part first', true);
        return;
      }
      stashCurrent();
      const proj = createEmptyProject(`${def.name} (inside)`);
      proj.sheets[0] = { ...clone(def.inner.sheet), name: `${def.name} (inside)` };
      proj.customDefs = clone(def.inner.defs);
      const id = `d${++docSeq.current}`;
      docsRef.current.push({ id, path: null, state: null, inner: { parentId: activeDocRef.current, defId: def.id, instanceId: part.id } });
      activeDocRef.current = id;
      doc.reset(proj);
      setSheetIdx(0);
      setSelection(new Set());
      setProjectPath(null);
      projectPathRef.current = null;
      setPending(null);
      const box = contentBounds(proj);
      if (box) {
        setFitBox({ x1: box.x1 - 200, y1: box.y1 - 200, x2: box.x2 + 200, y2: box.y2 + 200 });
        setFitRequest((n) => n + 1);
      } else fitPage();
      setDocsTick((n) => n + 1);
    },
    [sheet, defs, selection, notify, stashCurrent, doc, fitPage],
  );

  /** leave the inner view; `mode` decides what happens to the edits */
  const popUp = useCallback(
    (mode?: 'everywhere' | 'detach' | 'discard') => {
      const list = docsRef.current;
      const entry = list.find((d) => d.id === activeDocRef.current);
      const meta = entry?.inner;
      if (!entry || !meta) return;
      if (!mode) {
        if (doc.dirty) {
          setDialog({ kind: 'popUp' });
          return;
        }
        mode = 'discard';
      }
      const parent = list.find((d) => d.id === meta.parentId);
      if (mode !== 'discard') {
        const innerDefs = new Map([...BUILTIN_DEFS, ...project.customDefs].map((d) => [d.id, d] as [string, PartDef]));
        const oldDef = parent?.state?.present.customDefs.find((d) => d.id === meta.defId) ?? userLibs.flatMap((l) => l.parts).find((d) => d.id === meta.defId);
        if (!oldDef) {
          notify('The part is no longer in the parent document', true);
          mode = 'discard';
        } else {
          const nd = updateSubcircuitDef(oldDef, sheet, innerDefs);
          if (typeof nd === 'string') {
            notify(nd, true);
            return; // stay inside and fix the ports
          }
          if (mode === 'everywhere') {
            for (const e of list) {
              if (e.state && e.state.present.customDefs.some((d) => d.id === nd.id)) {
                e.state = { ...e.state, dirty: true, present: { ...e.state.present, customDefs: e.state.present.customDefs.map((d) => (d.id === nd.id ? nd : d)) } };
              }
            }
            setUserLibs((libs) => libs.map((l) => (l.parts.some((p) => p.id === nd.id) ? upsertPart(l, nd) : l)));
          } else if (parent?.state) {
            const copy = { ...nd, id: `part:${uid('def')}`, name: `${oldDef.name} (copy)`, libId: undefined };
            const pr = clone(parent.state.present);
            pr.customDefs.push(copy);
            for (const sh of pr.sheets) for (const p of sh.parts) if (p.id === meta.instanceId) p.defId = copy.id;
            parent.state = { ...parent.state, dirty: true, present: pr };
          }
        }
      }
      list.splice(list.indexOf(entry), 1);
      if (parent?.state) {
        activeDocRef.current = parent.id;
        doc.load(parent.state);
        setProjectPath(parent.path);
        projectPathRef.current = parent.path;
      } else {
        const id = `d${++docSeq.current}`;
        list.push({ id, path: null, state: null });
        activeDocRef.current = id;
        doc.reset(createEmptyProject('Circuit.cct'));
        setProjectPath(null);
        projectPathRef.current = null;
      }
      setSheetIdx(0);
      setSelection(new Set());
      setPending(null);
      setDialog(null);
      setDocsTick((n) => n + 1);
      if (mode === 'everywhere') notify('Part updated everywhere');
    },
    [doc, project, sheet, userLibs, notify],
  );
  popUpRef.current = popUp;

  /** replace the selected user-made part by the circuit inside it */
  const expandSelected = useCallback(
    (partId?: string) => {
      const id = partId ?? [...selection][0];
      const part = sheet.parts.find((p) => p.id === id);
      const def = part ? defs.get(part.defId) : undefined;
      if (!part || !def?.inner) {
        notify('Select a user-made part first', true);
        return;
      }
      if (editBlocked()) return;
      let created: string[] = [];
      let err = '';
      updateProject((d) => {
        const sh = d.sheets[Math.min(sheetIdx, d.sheets.length - 1)];
        const r = expandPart(d, sh, defs, id);
        if (typeof r === 'string') err = r;
        else created = r;
      });
      if (err) {
        notify(err, true);
        return;
      }
      const warn = created.find((c) => c.startsWith('warn:'));
      setSelection(new Set(created.filter((c) => !c.startsWith('warn:') && !c.startsWith('note:'))));
      const below = created.includes('note:below');
      notify(
        warn
          ? `Expanded, but the ports ${warn.slice(5)} could not be joined cleanly: check the wires`
          : below
            ? `“${def.name}” expanded below the drawing (there was no room in place); the new items are selected, move them where you like`
            : `“${def.name}” expanded into its circuit`,
        !!warn,
      );
    },
    [selection, sheet, defs, sheetIdx, updateProject, notify, editBlocked],
  );

  /** make the selected part an independent copy of its definition (no longer tied to the library master) */
  const detachSelected = useCallback(() => {
    const id = [...selection][0];
    const part = sheet.parts.find((p) => p.id === id);
    const def = part ? defs.get(part.defId) : undefined;
    if (!part || !def?.inner) {
      notify('Select a user-made part first', true);
      return;
    }
    if (editBlocked()) return;
    const copy = { ...clone(def), id: `part:${uid('def')}`, name: `${def.name} (copy)`, libId: undefined };
    updateProject((d) => {
      d.customDefs.push(copy);
      for (const sh of d.sheets) for (const p of sh.parts) if (p.id === id) p.defId = copy.id;
    });
    notify(`Detached: “${copy.name}” is now independent of the library`);
  }, [selection, sheet, defs, updateProject, notify, editBlocked]);

  /** open the symbol editor for the selected part */
  const editSymbol = useCallback(() => {
    const id = [...selection][0];
    const part = sheet.parts.find((p) => p.id === id);
    if (!part || !defs.get(part.defId)) {
      notify('Select a part first', true);
      return;
    }
    if (editBlocked()) return;
    setDialog({ kind: 'symbolEdit', id });
  }, [selection, sheet, defs, notify, editBlocked]);

  /**
   * Store an edited symbol. A user-made part is changed everywhere (and in its library); a standard part is
   * copied into the project as a new user part and only the chosen instance uses the copy.
   */
  const saveSymbol = useCallback(
    (partId: string, nd: PartDef) => {
      const part = sheet.parts.find((p) => p.id === partId);
      const old = part ? defs.get(part.defId) : undefined;
      if (!part || !old) return;
      const own = project.customDefs.some((d) => d.id === old.id);
      if (own) {
        const next = { ...nd, id: old.id, libId: old.libId };
        updateProject((d) => {
          d.customDefs = d.customDefs.map((c) => (c.id === old.id ? next : c));
          for (const sh of d.sheets) remapSymbolPins(sh, new Set(sh.parts.filter((p) => p.defId === old.id).map((p) => p.id)), old, next);
        });
        if (old.libId) setUserLibs((ls) => ls.map((l) => (l.id === old.libId ? { ...l, parts: l.parts.map((q) => (q.id === old.id ? next : q)) } : l)));
        notify(`Symbol of “${next.name}” saved`);
      } else {
        const copy: PartDef = { ...nd, id: `part:${uid('def')}`, source: old.source, libId: undefined, category: 'Мои детали' };
        updateProject((d) => {
          d.customDefs.push(copy);
          for (const sh of d.sheets) {
            for (const p of sh.parts) if (p.id === partId) p.defId = copy.id;
            remapSymbolPins(sh, new Set([partId]), old, copy);
          }
        });
        notify(`“${copy.name}” is now your own part with the edited symbol`);
      }
    },
    [sheet, defs, project, updateProject, notify],
  );

  /** open a part of a library: it is put on a scratch sheet and entered, so edits go back to the library */
  const openLibPartInside = useCallback(
    (lib: PartLibrary, def: PartDef) => {
      stashCurrent();
      const scratch = createEmptyProject(`${lib.name}`);
      scratch.customDefs = [clone(def)];
      const inst = { id: `part_${Date.now().toString(36)}`, defId: def.id, x: 0, y: 0, rotation: 0 as const, mirror: false, ref: def.prefix + '1', props: {} };
      scratch.sheets[0].parts.push(inst);
      const sid = `d${++docSeq.current}`;
      docsRef.current.push({ id: sid, path: null, state: null });
      activeDocRef.current = sid;
      doc.reset(scratch);
      setDialog(null);
      setDocsTick((n) => n + 1);
      // enter the part right away
      const inner = clone(def.inner ?? { sheet: createEmptyProject('x').sheets[0], defs: [] });
      stashCurrent();
      const proj = createEmptyProject(`${def.name} (inside)`);
      proj.sheets[0] = { ...inner.sheet, name: `${def.name} (inside)` };
      proj.customDefs = inner.defs;
      const id = `d${++docSeq.current}`;
      docsRef.current.push({ id, path: null, state: null, inner: { parentId: sid, defId: def.id, instanceId: inst.id } });
      activeDocRef.current = id;
      doc.reset(proj);
      setSheetIdx(0);
      setSelection(new Set());
      setProjectPath(null);
      projectPathRef.current = null;
      const box = contentBounds(proj);
      if (box) {
        setFitBox({ x1: box.x1 - 200, y1: box.y1 - 200, x2: box.x2 + 200, y2: box.y2 + 200 });
        setFitRequest((n) => n + 1);
      } else fitPage();
      setDocsTick((n) => n + 1);
    },
    [stashCurrent, doc, fitPage],
  );

  /** create a part from the circuit on the current sheet and save it into a library */
  const createPart = useCallback(
    (o: { name: string; description: string; libId: string | null; newLibName: string }) => {
      const sh = sheet;
      let lib = o.libId ? userLibs.find((l) => l.id === o.libId) : undefined;
      if (!lib) lib = newLibrary(o.newLibName || 'My library');
      let name = o.name;
      let n = 2;
      while (lib.parts.some((p) => p.name === name)) name = `${o.name} ${n++}`;
      const made = makeSubcircuitDef(sh, defs, { name, description: o.description || undefined, libId: lib.id });
      if (typeof made === 'string') {
        setDialog({ kind: 'makePart', error: made });
        return;
      }
      const updated = upsertPart(lib, made);
      setUserLibs((libs) => (libs.some((l) => l.id === updated.id) ? libs.map((l) => (l.id === updated.id ? updated : l)) : [...libs, updated]));
      setSelectedLib(`★ ${updated.name}`);
      setShowLibrary(true);
      setDialog(null);
      notify(`Part “${name}” saved to library “${updated.name}”`);
    },
    [sheet, defs, userLibs, notify],
  );

  const importLib = useCallback(async () => {
    try {
      const f = await openLibFile();
      if (!f) return;
      const r = importLibFile(parseLibFile(f.text), userLibs);
      setUserLibs(r.registry);
      const lines = [
        ...(r.report.added.length ? [`${t('Added')}: ${r.report.added.join(', ')}`] : []),
        ...(r.report.skipped.length ? [`${t('Already installed (same content)')}: ${r.report.skipped.join(', ')}`] : []),
        ...(r.report.versioned.length ? [`${t('Added as a separate version (different content)')}: ${r.report.versioned.join(', ')}`] : []),
      ];
      notify(`${f.name}: ${lines.join('; ') || 'nothing to import'}`);
      // parts of the open project that were waiting for a library get their circuits
      const resolved = resolveLibRefs(project, r.registry);
      if (resolved.project !== project) {
        doc.update((d) => void (d.customDefs = resolved.project.customDefs), false);
        setDialog((dlg) => (dlg?.kind === 'missingLibs' ? (resolved.missing.length ? { kind: 'missingLibs', refs: resolved.missing } : null) : dlg));
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Import failed', true);
    }
  }, [userLibs, notify, project, doc]);

  const exportLib = useCallback(
    async (lib: PartLibrary) => {
      try {
        const path = await saveTextAs(safeFileName(lib.name, '.lclib'), serializeLib(lib, userLibs));
        if (path) notify(`Saved ${path.split(/[\\/]/).pop()}`);
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Save failed', true);
      }
    },
    [userLibs, notify],
  );

  const handleAction = useCallback(
    (id: string) => {
      switch (id) {
        case 'file.new': void newProject(); break;
        case 'file.open': void openFile(); break;
        case 'file.importCct': void importFile(); break;
        case 'lib.manage': setDialog({ kind: 'userLibs' }); break;
        case 'file.embedLibs': updateProject((d) => void (d.settings.embedLibs = d.settings.embedLibs === false)); break;
        case 'lib.make': setDialog({ kind: 'makePart' }); break;
        case 'lib.pushInto': pushInto(); break;
        case 'lib.popUp': popUp(); break;
        case 'lib.expand': expandSelected(); break;
        case 'lib.detach': detachSelected(); break;
        case 'lib.symbol': editSymbol(); break;
        case 'file.close': void closeDoc(); break;
        case 'file.save': void save(); break;
        case 'file.saveAs': void saveAs(); break;
        case 'file.revert': {
          const p = projectPathRef.current;
          if (!p) { notify('Nothing to revert: the document has not been saved.'); break; }
          void (async () => {
            if (doc.dirty && !(await confirmDiscard(t('Discard unsaved changes?')))) return;
            try {
              const f = await readFileAt(p);
              doc.reset(parseProject(new TextDecoder('utf-8').decode(f.bytes)));
              setSelection(new Set());
            } catch (e) { notify(e instanceof Error ? e.message : 'Revert failed', true); }
          })();
          break;
        }
        case 'file.exportSvg': void withBusy(exportSvg); break;
        case 'file.exportPng': void withBusy(exportPng); break;
        case 'file.exportCct': void withBusy(exportCctFile); break;
        case 'text.reference': setCodeWin((w) => ({ text: circuitTextRef.current || (sheet.parts.length ? sheetToText(sheet, defs, project.name).text : ''), tab: 'ref', n: (w?.n ?? 0) + 1 })); break;
        case 'file.circuitText': setCodeWin((w) => w ?? { text: circuitTextRef.current || (sheet.parts.length ? sheetToText(sheet, defs, project.name).text : ''), n: 1 }); break;
        case 'file.exportMinecraft': void withBusy(exportMinecraftFile).then((show) => show?.()); break;
        case 'file.print':
          try { printSheet(project, sheet, defs); } catch (e) { notify(e instanceof Error ? e.message : 'Print failed', true); }
          break;
        case 'file.printSetup': setDialog({ kind: 'message', title: 'Print Setup', lines: ['Use the system print dialog from File > Print.'] }); break;
        case 'file.exit': if (isTauri) import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().close()); break;
        case 'file.libraries': setDialog({ kind: 'libraries' }); break;
        case 'edit.undo': if (!editBlocked()) doc.undo(); break;
        case 'edit.redo': if (!editBlocked()) doc.redo(); break;
        case 'edit.cut': copySelection(); deleteSelection(); break;
        case 'edit.copy': copySelection(); break;
        case 'edit.paste': pasteClipboard(); break;
        case 'edit.delete': deleteSelection(); break;
        case 'edit.duplicate': duplicateSelection(); break;
        case 'edit.selectAll': selectAll(); break;
        case 'edit.text': setTool('text'); break;
        case 'edit.signal': setTool('wire'); break;
        case 'view.drawToolbar': setShowDrawBar((v) => !v); break;
        case 'view.simToolbar': setShowSimBar((v) => !v); break;
        case 'view.statusbar': setShowStatus((v) => !v); break;
        case 'sim.addAuto': setAutoAdd((v) => !v); break;
        case 'schematic.orientation': setDialog({ kind: 'orientation' }); break;
        case 'schematic.goto': {
          const picked = sheet.parts.filter((p) => selection.has(p.id));
          if (!picked.length) { notify('Select something first', true); break; }
          let b: BBox | null = null;
          for (const p of picked) {
            const d = defs.get(p.defId);
            if (!d) continue;
            const pb = partBBox(p, d);
            b = b ? { x1: Math.min(b.x1, pb.x1), y1: Math.min(b.y1, pb.y1), x2: Math.max(b.x2, pb.x2), y2: Math.max(b.y2, pb.y2) } : pb;
          }
          if (b) requestFit({ x1: b.x1 - 400, y1: b.y1 - 300, x2: b.x2 + 400, y2: b.y2 + 300 });
          break;
        }
        case 'sim.addToTiming': {
          const w = sheet.wires.find((x) => selection.has(x.id));
          const nid = w ? netlist.pointToNet.get(pointKey(w.points[0])) : undefined;
          if (nid != null) addSignal(nid);
          else notify('Select a wire first', true);
          break;
        }
        case 'options.levelColors': setLevelColors((v) => !v); break;
        case 'options.lang.en': setLang('en'); break;
        case 'options.lang.ru': setLang('ru'); break;
        case 'edit.bus': notify('Bus drawing: use separate wires for each bit (bus support is next).'); break;
        case 'edit.zap': onTool('zap'); break;
        case 'sim.clearUnknowns': sim.clearUnknowns(); notify('Unknown values cleared where possible'); break;
        case 'edit.point': setTool('select'); break;
        case 'view.toolbar': break;
        case 'view.library': case 'window.library': setShowLibrary((v) => !v); break;
        case 'view.browser': setDialog({ kind: 'libraries' }); break;
        case 'view.normal': setView((v) => ({ ...v, zoom: 0.35 })); break;
        case 'view.fit': fitContent(); break;
        case 'view.zoomIn': setView((v) => ({ ...v, zoom: Math.min(4, v.zoom * 1.25) })); break;
        case 'view.zoomOut': setView((v) => ({ ...v, zoom: Math.max(0.02, v.zoom / 1.25) })); break;
        case 'view.magnify': setTool('select'); break;
        case 'view.goto': case 'view.find': setDialog({ kind: 'shortcuts' }); break;
        case 'view.center': fitContent(); break;
        case 'view.pages': case 'view.sheetSize': case 'view.borderWizard': case 'view.hierarchyWizard': case 'view.importSheet':
          setDialog({ kind: 'message', title: 'Page', lines: ['Page size is 11 × 8.5 in.'] }); break;
        case 'view.prefs': case 'options.designAttributes': setDialog({ kind: 'attributes' }); break;
        case 'options.orientation': setDialog({ kind: 'message', title: 'Orientation', lines: ['Landscape.'] }); break;
        case 'options.info': {
          const p = sheet.parts.find((x) => selection.has(x.id));
          if (p) setDialog({ kind: 'partInfo', id: p.id });
          else setDialog({ kind: 'message', title: 'Get Info', lines: ['Select a part first.'] });
          break;
        }
        case 'options.breakout': case 'options.attributeFields': case 'options.pushInto': case 'options.popUp': case 'options.naming': case 'options.partType': case 'options.subcircuit':
          setDialog({ kind: 'message', title: 'Options', lines: ['This option is available for sub-circuits.'] }); break;
        case 'options.grid': updateProject((d) => void (d.settings.showGrid = !d.settings.showGrid)); break;
        case 'options.pinNames': updateProject((d) => void (d.settings.showPinNames = !d.settings.showPinNames)); break;
        case 'window.cascade': case 'window.tile': notify('Window arrangement is not needed for a single document.'); break;
        case 'window.timing': setTimingOpen((v) => !v); break;
        case 'help.about': setDialog({ kind: 'about' }); break;
        case 'help.website': void openRepoUrl(SITE_URL); break;
        case 'help.github': void openRepoUrl(REPO_URL); break;
        case 'help.issues': void openRepoUrl(`${REPO_URL}/issues/new`); break;
        case 'help.shortcuts': setDialog({ kind: 'shortcuts' }); break;
        case 'help.libraries': setDialog({ kind: 'libraries' }); break;
        case 'sim.mode': setStatusMsg('Simulation tools'); break;
        case 'sim.run': sim.start(); break;
        case 'sim.halt': sim.halt(); break;
        case 'timing.zoomIn': zoomTiming(0.5); break;
        case 'timing.zoomOut': zoomTiming(2); break;
        case 'timing.fit': setTimingWin(Math.max(1e3, sim.time * 1.05)); break;
        case 'sim.stop': if (sim.status === 'running') sim.pause(); else if (sim.status === 'paused') sim.start(); break;
        case 'sim.step': sim.step(); break;
        case 'sim.reset': sim.restart(); setSignalIds(new Set()); break;
        case 'sim.faster': sim.setSpeed(Math.min(4, sim.speed * 2)); break;
        case 'sim.slower': sim.setSpeed(Math.max(0.25, sim.speed / 2)); break;
        case 'sim.runStop': if (sim.status === 'running') sim.halt(); else sim.start(); break;
        default:
          if (id === 'file.recentClear') { recent.forEach((r) => removeRecent(r.path)); setRecent([]); }
          else if (id.startsWith('file.recent.')) void withBusy(() => openRecent(Number(id.slice('file.recent.'.length))));
          else if (id.startsWith('window.doc.')) switchDoc(id.slice('window.doc.'.length));
          else if (id.startsWith('stub:')) {
            const [, task, label] = id.split(':');
            setDialog({ kind: 'message', title: label || 'Not implemented', lines: ['Not implemented yet (see docs/TASKS.md).', `Task ${task}`] });
          } else notify(`Not implemented: ${id}`);
      }
    },
    [newProject, openFile, importFile, save, saveAs, exportSvg, exportPng, exportCctFile, exportMinecraftFile, notify, doc, project, sheet, defs, copySelection, deleteSelection, pasteClipboard, duplicateSelection, selectAll, fitContent, updateProject, sim, closeDoc, openRecent, switchDoc, recent, withBusy, exportSvg, exportPng, exportCctFile, pushInto, popUp, expandSelected, detachSelected, editSymbol],
  );

  const onTool = useCallback((t: Tool) => {
    setTool(t);
    setPending(null);
    setStatusMsg(t === 'wire' ? 'Click a pin to start a wire; click corners, Enter to finish' : t === 'text' ? 'Click the page to place text' : 'Ready');
  }, []);

  // keyboard
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (dialog) return; // dialogs own the keyboard
      // letters are taken from the physical key, so shortcuts also work on a Russian layout
      const letter = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (mod) {
        const key = letter;
        const combo = `Ctrl+${e.shiftKey ? 'Shift+' : ''}${letter.length === 1 ? letter.toUpperCase() : e.key}`;
        const menuId = shortcutMap.get(combo);
        const builtin = ['n', 'o', 's', 'z', 'c', 'v', 'x', 'd', 'a'];
        if (menuId && !(builtin.includes(key) && !e.shiftKey)) { e.preventDefault(); handleAction(menuId); return; }
        if (key === 'n') { e.preventDefault(); void newProject(); }
        else if (key === 'o') { e.preventDefault(); void openFile(); }
        else if (key === 's') { e.preventDefault(); void save(); }
        else if (key === 'z') { e.preventDefault(); if (!editBlocked()) { if (e.shiftKey) doc.redo(); else doc.undo(); } }
        else if (key === 'c') { e.preventDefault(); copySelection(); }
        else if (key === 'v') { e.preventDefault(); pasteClipboard(); }
        else if (key === 'x') { e.preventDefault(); copySelection(); deleteSelection(); }
        else if (key === 'd') { e.preventDefault(); duplicateSelection(); }
        else if (key === 'a') { e.preventDefault(); selectAll(); }
        return;
      }
      if (e.key === 'Escape') {
        // first Esc cancels placement / tool, the next one clears the selection
        if (pending || tool !== 'select') { setPending(null); setTool('select'); } else setSelection(new Set());
        setStatusMsg('Ready');
      }
      else if (e.key === 'Delete' || e.key === 'Backspace') { if (selection.size) { e.preventDefault(); deleteSelection(); } }
      else if (letter === 'v') onTool('select');
      else if (letter === 'w') onTool('wire');
      else if (letter === 't') onTool('text');
      else if (letter === 'r') rotateSelection();
      else if (letter === 'm') mirrorSelection();
      else if (letter === 'f') fitContent();
      else if (e.key === ' ') { e.preventDefault(); if (sim.status === 'running') sim.halt(); else sim.start(); }
      else if (letter === 's') { if (e.shiftKey) { sim.restart(); setSignalIds(new Set()); } else sim.step(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [dialog, pending, tool, shortcutMap, handleAction, newProject, openFile, save, doc, copySelection, pasteClipboard, deleteSelection, duplicateSelection, selectAll, selection, onTool, rotateSelection, mirrorSelection, fitContent, sim]);

  const selectedPart = sheet.parts.find((p) => selection.size === 1 && selection.has(p.id));
  const selectedDef = selectedPart ? defs.get(selectedPart.defId) : undefined;

  const inInner = !!docsRef.current.find((d) => d.id === activeDocRef.current)?.inner;
  const menuDisabled: string[] = [
    ...(selectedDef?.inner ? [] : ['lib.pushInto', 'lib.expand', 'lib.detach']),
    ...(inInner ? [] : ['lib.popUp']),
  ];
  const menuStates = { canUndo: doc.past.length > 0, canRedo: doc.future.length > 0 };

  return (
    <div className="app">
      <ClassicMenu right={<TopBar />} menus={menus} onAction={handleAction} onItemContext={(id) => { const r = recent[Number(id.slice('file.recent.'.length))]; if (r) setRecent(removeRecent(r.path)); }} canUndo={menuStates.canUndo} canRedo={menuStates.canRedo} disabledIds={new Set([...(sim.status === 'running' ? ['sim.step'] : []), ...menuDisabled])} checks={{ 'options.lang.en': getLang() === 'en', 'options.lang.ru': getLang() === 'ru', 'options.grid': project.settings.showGrid, 'file.embedLibs': project.settings.embedLibs !== false, 'options.pinNames': project.settings.showPinNames, 'options.levelColors': levelColors, 'view.drawToolbar': showDrawBar, 'view.simToolbar': showSimBar, 'view.statusbar': showStatus, 'window.timing': timingOpen, 'window.library': showLibrary, 'sim.runStop': sim.status === 'running', 'sim.addAuto': autoAdd, [`window.doc.${activeDocRef.current}`]: true }} />
      <Toolbars tool={tool} onTool={onTool} onAction={handleAction} timeNs={sim.time} running={sim.status === 'running'} paused={sim.status === 'paused'} speed={sim.speed} onSpeed={sim.setSpeed} autoAdd={autoAdd} showDraw={showDrawBar} showSim={showSimBar} />
      <div className="main">
        <div className="workspace-col">
          <div className="canvas-frame">
            <Canvas
              project={project}
              sheet={sheet}
              defs={defs}
              netlist={netlist}
              view={view}
              onView={setView}
              tool={tool}
              pendingDef={pending?.def ?? null}
              pendingRotation={pendingRot}
              pendingMirror={pendingMirror}
              selection={selection}
              onSelection={setSelection}
              onPlace={placePart}
              onAddWire={addWire}
              onUpdateSheet={updateSheet}
              onBeginDrag={() => JSON.parse(JSON.stringify(project)) as Project}
              onEndDrag={(snapshot) => doc.pushHistory(snapshot)}
              onInteract={interact}
              onEditPart={(id) => { setSelection(new Set([id])); setDialog({ kind: 'partInfo', id }); }}
              onAddSignal={addSignal}
              onDeleteSelection={deleteSelection}
              onRotateSelection={rotateSelection}
              onMirrorSelection={mirrorSelection}
              onPaste={pasteClipboard}
              onSelectAll={selectAll}
              onFit={fitContent}
              onTextRequest={(x, y) => setDialog({ kind: 'textLabel', x, y })}
              levelColors={levelColors}
              onProbe={(netId, name) => {
                if (netId == null) { notify('No signal there', true); return; }
                const v = sim.display.netValues?.get(netId);
                notify(`Signal ${name || 'N' + netId}: ${v === 0 ? '0' : v === 1 ? '1' : v === 2 ? 'X' : 'Z'}`);
                addSignal(netId);
              }}
              onWirePicked={(id, p, segment) => { lastWirePick.current = segment ? { id, p } : null; }}
              onPushInto={pushInto}
              onExpand={expandSelected}
              onDeleteBranch={deleteBranchAt}
              onSetWireColor={setColorOnWires}
              onRenameWire={(id) => setDialog({ kind: 'renameWire', id, value: sheet.wires.find((w) => w.id === id)?.netName ?? '' })}
              sim={sim.display}
              fitRequest={fitRequest}
              fitBox={fitBox}
              onCursor={setCursor}
              onStatus={setStatusMsg}
            />
          </div>
          <div className="sheet-tab-row">
            <div className="sheet-tab active"><span className="tab-icon" />{projectPath ? projectPath.split(/[\\/]/).pop() : sheet.name}</div>
          </div>
          {timingOpen && (
            <div
              className="timing-splitter"
              title="Drag to resize"
              onPointerDown={(e) => {
                e.preventDefault();
                const startY = e.clientY;
                const startH = timingH;
                const move = (ev: PointerEvent) => setTimingH(Math.min(600, Math.max(80, startH + (startY - ev.clientY))));
                const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
                window.addEventListener('pointermove', move);
                window.addEventListener('pointerup', up);
              }}
            />
          )}
          <TimingPanel
            height={timingH}
            winNs={timingWin}
            onWinNs={setTimingWin}
            open={timingOpen}
            onToggle={() => setTimingOpen((v) => !v)}
            traces={sim.traces}
            selected={signalIds}
            onToggleSignal={(id) => setSignalIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
            onSelectSignals={(ids) => setSignalIds(new Set(ids))}
            time={sim.time}
            status={sim.status}
            onClear={() => { sim.restart(); setSignalIds(new Set()); }}
          />
        </div>
        {showLibrary && (
          <LibraryPanel
            project={project}
            extras={[
              { label: `＋ ${t('Import library…')}`, onClick: () => void importLib() },
              { label: `⚙ ${t('Libraries…')}`, onClick: () => setDialog({ kind: 'userLibs' }) },
            ]}
            catalog={catalogAll}
            selectedLib={selectedLib}
            setSelectedLib={setSelectedLib}
            filter={filter}
            setFilter={setFilter}
            preview={preview}
            setPreview={setPreview}
            selected={pending}
            onSelect={(p) => { setPending(p); setStatusMsg(`Click the page to place ${p.part.name}`); }}
            onPlaceSelected={() => { if (pending) setStatusMsg(`Click the page to place ${pending.part.name}`); }}
          />
        )}
      </div>
      {showStatus && <StatusBar message={statusMsg} cursor={cursor} zoom={view.zoom} time={sim.time} status={sim.status} sheetName={sheet.name} unstable={sim.unstable} />}

      {dialog?.kind === 'popUp' && (
        <ClassicDialog
          title={t('Leave the part')}
          width={480}
          onClose={() => setDialog(null)}
          buttons={
            <>
              <button className="win-btn" onClick={() => setDialog(null)}>{t('Cancel')}</button>
              <button className="win-btn" onClick={() => popUp('discard')}>{t('Discard changes')}</button>
              <button className="win-btn" onClick={() => popUp('detach')}>{t('Copy for this instance')}</button>
              <button className="win-btn default" onClick={() => popUp('everywhere')}>{t('Update everywhere')}</button>
            </>
          }
        >
          <p>{t('The circuit inside the part was changed.')}</p>
          <p>{t('Update the part everywhere (all copies and the library), or keep the change only for this instance as a separate copy?')}</p>
        </ClassicDialog>
      )}
      {dialog?.kind === 'missingLibs' && (
        <ClassicDialog
          title={t('Libraries needed')}
          width={480}
          onClose={() => setDialog(null)}
          buttons={
            <>
              <button className="win-btn" onClick={() => setDialog(null)}>{t('Open anyway')}</button>
              <button className="win-btn default" onClick={() => void importLib()}>{t('Import library…')}</button>
            </>
          }
        >
          <p>{t('This project uses libraries that are not installed. Add them first (File with the .lclib extension), otherwise the parts from them are drawn but do nothing:')}</p>
          <ul>{dialog.refs.map((r) => <li key={r.libId}><b>{r.name}</b></li>)}</ul>
        </ClassicDialog>
      )}
      {codeWin && (
        <TextCircuitDialog
          key={codeWin.n}
          initial={codeWin.text}
          initialTab={codeWin.tab}
          fromSheet={() => sheetToText(sheet, defs, project.name)}
          onClose={() => setCodeWin(null)}
          onSave={(text) => void saveTextAs('circuit.lctext', text)}
          onOpen={() => openTextFile()}
          onText={(text) => { circuitTextRef.current = text; }}
          onExport={(kind, p) => {
            void (async () => {
              if (kind === 'lcraft') {
                const path = await saveTextAs(safeFileName(p.name, '.lcraft'), serializeProject(p, userLibs));
                if (path) notify(t('Saved') + ' ' + path.split(/[\\/]/).pop());
              } else if (kind === 'cct') await exportCctFile(p);
              else await withBusy(() => exportMinecraftFile(p)).then((show) => show?.());
            })();
          }}
          onDrawHere={(p) => {
            updateProject((d) => {
              const target = d.sheets[Math.min(sheetIdx, d.sheets.length - 1)];
              const src = p.sheets[0];
              target.parts = src.parts;
              target.wires = src.wires;
              target.labels = [];
            });
            setSelection(new Set());
            window.setTimeout(() => fitContent(), 50);
          }}
          onDrawNew={(p) => {
            void (async () => {
              await newProject();
              doc.reset(p);
              setSheetIdx(0);
              window.setTimeout(() => fitContent(), 50);
            })();
          }}
        />
      )}
      {dialog?.kind === 'userLibs' && (
        <LibrariesDialog
          libs={userLibs}
          onChange={setUserLibs}
          onImport={() => void importLib()}
          onExport={(l) => void exportLib(l)}
          onOpenInside={(lib, d) => openLibPartInside(lib, d)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'makePart' && (
        <MakePartDialog
          ports={listPorts(sheet, defs)}
          libs={userLibs}
          error={dialog.error}
          ioCount={sheet.parts.filter((p) => ['switch', 'pushbutton', 'clock', 'probe', 'led'].includes(defs.get(p.defId)?.behavior.kind ?? '')).length}
          onConvert={() => {
            let n = 0;
            updateProject((d) => {
              n = convertIOToPorts(d.sheets[Math.min(sheetIdx, d.sheets.length - 1)], defs);
            });
            notify(`${n} ports created`);
          }}
          onCreate={createPart}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'about' && (
        <ClassicDialog title={t("About LogicCraft")} onClose={() => setDialog(null)} buttons={<button className="win-btn default" onClick={() => setDialog(null)}>{t('OK')}</button>}>
          <p><b>LogicCraft</b> — native schematic editor and simulator.</p>
          <p>Native project: Rust + Tauri + React. Libraries are loaded from the <b>LIBS</b> folder (LogicCraft .clf).</p>
          <p>{t('Version')} {__APP_VERSION__}</p>
          <p>GitHub: <a href={REPO_URL} onClick={(e) => { e.preventDefault(); void openRepoUrl(REPO_URL); }} style={{ color: '#0000c0' }}>{REPO_URL}</a></p>
          {latest && isNewerVersion(latest.tag, __APP_VERSION__) && (
            <p><b>{t('New version available')}: {latest.tag}</b>{' '}
              <a href={latest.url} onClick={(e) => { e.preventDefault(); void openRepoUrl(`${REPO_URL}/releases/latest`); }} style={{ color: '#0000c0' }}>{t('Download')}</a>
            </p>
          )}
          {latest && !isNewerVersion(latest.tag, __APP_VERSION__) && <p style={{ opacity: 0.7 }}>{t('You have the latest version')}</p>}
        </ClassicDialog>
      )}
      {dialog?.kind === 'shortcuts' && (
        <ClassicDialog title={t("Keyboard Shortcuts")} width={440} onClose={() => setDialog(null)} buttons={<button className="win-btn" onClick={() => setDialog(null)}>{t('OK')}</button>}>
          <table className="shortcut-table">
            <tbody>
              <tr><td>V</td><td>Select</td></tr>
              <tr><td>W</td><td>Draw wire</td></tr>
              <tr><td>T</td><td>Text</td></tr>
              <tr><td>R</td><td>Rotate</td></tr>
              <tr><td>M</td><td>Mirror</td></tr>
              <tr><td>Space</td><td>Run / stop simulation</td></tr>
              <tr><td>S</td><td>Single step</td></tr>
              <tr><td>F</td><td>Reduce to fit</td></tr>
              <tr><td>Ctrl+Z / Ctrl+Shift+Z</td><td>Undo / redo</td></tr>
              <tr><td>Ctrl+C / V / X / D</td><td>Copy / paste / cut / duplicate</td></tr>
              <tr><td>Delete</td><td>Delete selection</td></tr>
            </tbody>
          </table>
        </ClassicDialog>
      )}
      {dialog?.kind === 'message' && (
        <ClassicDialog title={t(dialog.title)} width={480} onClose={() => setDialog(null)} buttons={<button className="win-btn" onClick={() => setDialog(null)}>{t('OK')}</button>}>
          {dialog.lines.map((l, i) => <p key={i}>{t(l)}</p>)}
        </ClassicDialog>
      )}
      {dialog?.kind === 'libraries' && (
        <ClassicDialog title={t("Library Folder")} width={560} onClose={() => setDialog(null)} buttons={<button className="win-btn" onClick={() => setDialog(null)}>{t('OK')}</button>}>
          <p>Folder: {catalog.dir ?? 'not found'}</p>
          {catalog.warnings.map((w, i) => <p key={i}>{w}</p>)}
          <div className="library-dialog-list">
            {catalog.libraries.map((l) => <div key={l.name}><b>{l.name}</b> — {l.parts.length} parts</div>)}
          </div>
        </ClassicDialog>
      )}
      {dialog?.kind === 'attributes' && (
        <ClassicDialog title={t("Design Attributes")} width={460} onClose={() => setDialog(null)} buttons={<button className="win-btn" onClick={() => setDialog(null)}>{t('OK')}</button>}>
          <fieldset className="groupbox">
            <legend>Design</legend>
            <div className="form-row"><label>{t('Name')}</label><input className="classic-input" defaultValue={project.name} onChange={(e) => updateProject((d) => void (d.name = e.target.value))} /></div>
            <div className="form-row"><label>{t('Designer')}</label><input className="classic-input" defaultValue="Student" /></div>
            <div className="form-row"><label>{t('Description')}</label><input className="classic-input" defaultValue="Digital logic laboratory" /></div>
          </fieldset>
        </ClassicDialog>
      )}
      {dialog?.kind === 'textLabel' && (
        <ClassicDialog title={t("Add Text")} onClose={() => setDialog(null)} buttons={<><button className="win-btn" onClick={() => setDialog(null)}>{t('Cancel')}</button><button className="win-btn default" onClick={(e) => { const v = (document.getElementById('text-label-input') as HTMLInputElement)?.value ?? 'Text'; if (v.trim()) updateSheet((d) => void newLabel(d, dialog.x, dialog.y, v, 'text')); setDialog(null); }}>{t('OK')}</button></>}>
          <div className="form-row"><label>{t('Text')}</label><input id="text-label-input" className="classic-input" defaultValue="Text" autoFocus /></div>
        </ClassicDialog>
      )}
      {dialog?.kind === 'orientation' && (
        <ClassicDialog title={t('Orientation')} onClose={() => setDialog(null)} buttons={<button className="win-btn" onClick={() => setDialog(null)}>{t('Close')}</button>}>
          <div className="form-row"><button className="win-btn" onClick={() => rotateSelection()}>{t('Rotate 90°')}</button><button className="win-btn" onClick={() => mirrorSelection()}>{t('Mirror')}</button></div>
          <p className="muted">{t('Applies to the selected parts.')}</p>
        </ClassicDialog>
      )}
      {dialog?.kind === 'renameWire' && (
        <ClassicDialog title={t("Signal Name")} onClose={() => setDialog(null)} buttons={<><button className="win-btn" onClick={() => setDialog(null)}>{t('Cancel')}</button><button className="win-btn default" onClick={() => { const v = (document.getElementById('net-name-input') as HTMLInputElement)?.value ?? ''; const net = netlist.nets.find((n) => n.wires.includes(dialog.id)); const ids = new Set(net ? net.wires : [dialog.id]); updateSheet((d) => { for (const w of d.wires) if (ids.has(w.id)) w.netName = v.trim() || undefined; }); setDialog(null); }}>{t('OK')}</button></>}>
          <div className="form-row"><label>{t('Name')}</label><input id="net-name-input" className="classic-input" defaultValue={dialog.value} autoFocus /></div>
        </ClassicDialog>
      )}
      {dialog?.kind === 'partInfo' && selectedPart && selectedDef && (
        <PartInfoDialog
          part={selectedPart}
          def={selectedDef}
          onClose={() => setDialog(null)}
          onApply={(patch) => updateSheet((d) => patchPart(d, defs, selectedPart.id, patch))}
          onPushInto={() => pushInto(selectedPart.id)}
          onExpand={() => expandSelected(selectedPart.id)}
          onEditSymbol={() => { setDialog(null); editSymbol(); }}
        />
      )}
      {dialog?.kind === 'symbolEdit' && (() => {
        const sp = sheet.parts.find((p) => p.id === dialog.id);
        const sd = sp ? defs.get(sp.defId) : undefined;
        return sp && sd ? <SymbolEditor def={sd} onClose={() => setDialog(null)} onSave={(nd) => { saveSymbol(sp.id, nd); setDialog(null); }} /> : null;
      })()}
      {toast && <div className={`toast ${toast.error ? 'error' : ''}`}>{toast.text}</div>}
    </div>
  );
}
