import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  partBBox,
  pinWorld,
  type PartDef,
  type PartInstance,
  type Point,
  type Project,
  type Sheet,
  type Wire,
} from '../core/model';
import { buildNetlist, pointKey, type Netlist } from '../core/connectivity';
import { bboxContains, bboxIntersects, distToSegment, orthoPath, pathLength, pointOnSegment, samePoint, simplifyPath, snapPoint } from '../core/geometry';
import { attachedWireVertices, patchPart, sheetBBox, translateItems } from '../core/edit';
import { PAGE, partScale, worldToLocal } from '../core/model';
import { labelOffset, refLabelBox } from '../core/labels';
import { PartSymbol, hexKeyAt } from './PartSymbol';
import type { Bit } from '../core/values';
import { t } from '../i18n';
import { jogSegment, moveSegment, moveVertex, trimOverlap } from '../core/wireEdit';
import { deleteItems } from '../core/edit';
import type { SimDisplay, Tool, View } from './types';

interface CanvasProps {
  project: Project;
  sheet: Sheet;
  defs: Map<string, PartDef>;
  netlist: Netlist;
  view: View;
  onView: (v: View) => void;
  tool: Tool;
  pendingDef: PartDef | null;
  pendingRotation: number;
  pendingMirror: boolean;
  selection: Set<string>;
  onSelection: (s: Set<string>) => void;
  onPlace: (x: number, y: number) => void;
  onAddWire: (points: Point[]) => void;
  onUpdateSheet: (fn: (draft: Sheet) => void, history?: boolean) => void;
  onBeginDrag: () => Project;
  onEndDrag: (snapshot: Project) => void;
  onInteract: (partId: string, down: boolean, value?: number) => void;
  onEditPart: (id: string) => void;
  onAddSignal: (netId: number) => void;
  onDeleteSelection: () => void;
  onRotateSelection: () => void;
  onMirrorSelection: () => void;
  onPaste: () => void;
  onSelectAll: () => void;
  onFit: () => void;
  onTextRequest: (x: number, y: number) => void;
  onRenameWire: (id: string) => void;
  levelColors?: boolean;
  onProbe?: (netId: number | null, name: string) => void;
  onWirePicked: (id: string, p: Point, segment: boolean) => void;
  onPushInto?: (partId: string) => void;
  onExpand?: (partId: string) => void;
  onDeleteBranch: (id: string, p: Point) => void;
  onSetWireColor: (ids: string[], color: string | undefined, wholeNet: boolean) => void;
  sim: SimDisplay;
  fitRequest: number;
  fitBox?: import('../core/model').BBox | null;
  onCursor: (p: Point | null) => void;
  onStatus: (msg: string) => void;
}

type Hit =
  | { kind: 'part'; part: PartInstance; point: Point }
  | { kind: 'pin'; part: PartInstance; pinName: string; point: Point }
  | { kind: 'wire'; wire: Wire; point: Point; netId: number | null; seg: number }
  | { kind: 'label'; id: string; point: Point }
  | null;

interface MoveDrag {
  kind: 'move';
  start: Point;
  snapshot: Project;
  origins: Map<string, { x: number; y: number }>;
  wireOrigins: Map<string, { points: Point[]; attached: Set<number> }>;
  labelOrigins: Map<string, { x: number; y: number }>;
  moved: boolean;
  part?: PartInstance;
}

interface WireDrag {
  kind: 'wire';
  wireId: string;
  seg: number;
  vertex?: number;
  start: Point;
  snapshot: Project;
  orig: Point[];
  alt: boolean;
  moved: boolean;
}

interface LabelDrag {
  kind: 'label';
  partId: string;
  start: Point;
  dx0: number;
  dy0: number;
  snapshot: Project;
  moved: boolean;
}

interface ResizeDrag {
  kind: 'resize';
  partId: string;
  origin: Point;
  d0: number;
  s0: number;
  snapshot: Project;
  moved: boolean;
}

type Drag =
  | ResizeDrag
  | LabelDrag
  | WireDrag
  | { kind: 'pan'; sx: number; sy: number; view: View }
  | { kind: 'marquee'; start: Point; current: Point; additive: boolean }
  | MoveDrag;

interface MenuState {
  sx: number;
  sy: number;
  hit: Hit;
}

const COLORS: Record<number, string> = { 0: '#0000d0', 1: '#e0301e', 2: '#808000', 3: '#707070' };
const WIRE = '#e0301e';
const WIRE_COLORS = ['#000000', '#e0301e', '#e8830c', '#d4b200', '#2e9b3a', '#0aa0a0', '#1f4fd8', '#7a2fc9', '#d6339a', '#7a5230'];

function manhattan(points: Point[]): Point[] {
  if (points.length < 2) return points;
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const last = out[out.length - 1];
    const prev = out.length > 1 ? out[out.length - 2] : null;
    const lastAxis: 'h' | 'v' = prev ? (Math.abs(prev.y - last.y) < 0.01 ? 'h' : 'v') : 'h';
    const extra = orthoPath(last, points[i], 'auto', lastAxis);
    for (let j = 1; j < extra.length; j++) out.push(extra[j]);
  }
  return out;
}

export function Canvas(props: CanvasProps) {
  const {
    project,
    sheet,
    defs,
    netlist,
    view,
    onView,
    tool,
    pendingDef,
    pendingRotation,
    pendingMirror,
    selection,
    onSelection,
    onPlace,
    onAddWire,
    onUpdateSheet,
    onBeginDrag,
    onEndDrag,
    onInteract,
    onEditPart,
    onAddSignal,
    onDeleteSelection,
    onRotateSelection,
    onMirrorSelection,
    onPaste,
    onSelectAll,
    onFit,
    onTextRequest,
    onRenameWire,
    onWirePicked,
    onPushInto,
    onExpand,
    onProbe,
    levelColors,
    onDeleteBranch,
    onSetWireColor,
    sim,
    fitRequest,
    fitBox,
    onCursor,
    onStatus,
  } = props;

  const [wholeNet, setWholeNet] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const onViewRef = useRef(onView);
  onViewRef.current = onView;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      if (e.ctrlKey || e.metaKey) {
        const svg = svgRef.current;
        if (!svg) return;
        const r = svg.getBoundingClientRect();
        const sx = e.clientX - r.left;
        const sy = e.clientY - r.top;
        const wx = (sx - v.x) / v.zoom;
        const wy = (sy - v.y) / v.zoom;
        const z = Math.min(4, Math.max(0.02, v.zoom * Math.exp(-e.deltaY * 0.01)));
        // keep the ref current: trackpad pinch fires many events before React re-renders
        const nv = { zoom: z, x: sx - wx * z, y: sy - wy * z };
        viewRef.current = nv;
        onViewRef.current(nv);
      } else {
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
        const dy = e.shiftKey ? 0 : e.deltaY;
        const nv = { ...v, x: v.x - dx, y: v.y - dy };
        viewRef.current = nv;
        onViewRef.current(nv);
      }
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, []);
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<Point | null>(null);
  const [wireDraft, setWireDraft] = useState<Point[] | null>(null);
  const wireDraftRef = useRef<Point[] | null>(null);
  const downClient = useRef({ x: 0, y: 0 });
  /** true once the pointer has travelled far enough (screen px) to count as a drag, not a click */
  const pastSlop = (e: { clientX: number; clientY: number }) => Math.hypot(e.clientX - downClient.current.x, e.clientY - downClient.current.y) > 4;
  const wireDragRef = useRef<{ x: number; y: number } | null>(null);
  const [hoverPin, setHoverPin] = useState<{ partId: string; pinName: string; point: Point } | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [size, setSize] = useState({ w: 900, h: 500 });
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  wireDraftRef.current = wireDraft;
  dragRef.current = drag;

  const grid = project.settings.grid || 10;
  const snap = project.settings.snap;
  const zoom = view.zoom;

  const toWorld = (clientX: number, clientY: number): Point => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const r = svg.getBoundingClientRect();
    return { x: (clientX - r.left - view.x) / view.zoom, y: (clientY - r.top - view.y) / view.zoom };
  };

  const selectedForResize = useMemo(() => {
    if (selection.size !== 1) return null;
    const part = sheet.parts.find((p) => selection.has(p.id));
    const def = part ? defs.get(part.defId) : undefined;
    if (!part || !def) return null;
    const b = partBBox(part, def);
    return { part, corner: { x: b.x2 + 14, y: b.y2 + 14 } };
  }, [selection, sheet.parts, defs]);

  const partHits = useMemo(() => {
    return sheet.parts
      .map((p) => ({ part: p, def: defs.get(p.defId) }))
      .filter((x): x is { part: PartInstance; def: PartDef } => !!x.def)
      .reverse();
  }, [sheet.parts, defs]);

  function hitTest(world: Point, opts: { pins?: boolean; wires?: boolean } = {}): Hit {
    const pinRadius = Math.min(7 / zoom, 30);
    if (opts.pins !== false) {
      for (const { part, def } of partHits) {
        for (const pin of def.pins) {
          const p = pinWorld(part, pin);
          if (Math.hypot(p.x - world.x, p.y - world.y) <= pinRadius) return { kind: 'pin', part, pinName: pin.name, point: p };
        }
      }
    }
    for (const { part, def } of partHits) {
      const b = partBBox(part, def);
      if (bboxContains(b, world, 2 / zoom)) return { kind: 'part', part, point: world };
    }
    if (opts.wires !== false) {
      const wr = 7 / zoom;
      for (let i = sheet.wires.length - 1; i >= 0; i--) {
        const w = sheet.wires[i];
        for (let j = 0; j + 1 < w.points.length; j++) {
          if (distToSegment(world, w.points[j], w.points[j + 1]) <= wr) {
            const netId = netlist.pointToNet.get(pointKey(w.points[0])) ?? null;
            return { kind: 'wire', wire: w, point: world, netId, seg: j };
          }
        }
      }
    }
    for (let i = sheet.labels.length - 1; i >= 0; i--) {
      const l = sheet.labels[i];
      const size = l.size ?? 22;
      const w = Math.max(20, l.text.length * size * 0.6);
      if (world.x >= l.x - 4 && world.x <= l.x + w && world.y >= l.y - size && world.y <= l.y + 8) {
        return { kind: 'label', id: l.id, point: world };
      }
    }
    return null;
  }

  /** Closest point on an existing wire (snapped along it), so new wires join mid-wire exactly. */
  function snapToWire(world: Point): Point | null {
    const r = 10 / zoom;
    let best: { p: Point; d: number } | null = null;
    for (const w of sheet.wires) {
      for (let j = 0; j + 1 < w.points.length; j++) {
        const a = w.points[j];
        const b = w.points[j + 1];
        const d = distToSegment(world, a, b);
        if (d > r || (best && d >= best.d)) continue;
        let p: Point;
        if (Math.abs(a.y - b.y) < 0.01) p = { x: Math.min(Math.max(snapPoint(world, grid, snap).x, Math.min(a.x, b.x)), Math.max(a.x, b.x)), y: a.y };
        else if (Math.abs(a.x - b.x) < 0.01) p = { x: a.x, y: Math.min(Math.max(snapPoint(world, grid, snap).y, Math.min(a.y, b.y)), Math.max(a.y, b.y)) };
        else continue;
        best = { p, d };
      }
    }
    return best ? best.p : null;
  }

  function endPoint(world: Point): Point {
    const pin = pinUnder(world);
    if (pin) return pin.point;
    return snapToWire(world) ?? snapPoint(world, grid, snap);
  }

  function startDraftAt(point: Point, e: React.PointerEvent): void {
    const pts = [{ ...point }];
    setWireDraft(pts);
    wireDraftRef.current = pts;
    wireDragRef.current = { x: e.clientX, y: e.clientY };
    onStatus(t('Wire: drag to a pin or click to add bends; double-click or Enter to finish'));
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }

  function pinUnder(world: Point) {
    for (const { part, def } of partHits) {
      for (const pin of def.pins) {
        const p = pinWorld(part, pin);
        if (Math.hypot(p.x - world.x, p.y - world.y) <= Math.min(8 / zoom, 34)) return { part, pin, point: p };
      }
    }
    return null;
  }

  /** ids of every wire in the same net as `w` (the "whole wire") */
  function wireNetIds(w: Wire): string[] {
    const id = netlist.pointToNet.get(pointKey(w.points[0]));
    if (id == null) return [w.id];
    const net = netlist.nets.find((n) => n.id === id);
    return net && net.wires.includes(w.id) ? [...net.wires] : [w.id];
  }

  /** where a pin-to-pin link (circuit of a library part) is drawn */
  function linkPoint(ref: { part: string; pin: string }): Point | null {
    const part = sheet.parts.find((p) => p.id === ref.part);
    const def = part ? defs.get(part.defId) : undefined;
    const pin = def?.pins.find((q) => q.name === ref.pin);
    return part && pin ? pinWorld(part, pin) : null;
  }

  function pointInBox(p: Point, b: { x1: number; y1: number; x2: number; y2: number }): boolean {
    return p.x >= b.x1 && p.x <= b.x2 && p.y >= b.y1 && p.y <= b.y2;
  }

  function itemIdsOf(hit: Hit): string[] {
    if (!hit) return [];
    if (hit.kind === 'part') return [hit.part.id];
    if (hit.kind === 'pin') return [hit.part.id];
    if (hit.kind === 'wire') return [hit.wire.id];
    if (hit.kind === 'label') return [hit.id];
    return [];
  }

  function beginMove(hit: Hit, world: Point, additive: boolean): void {
    const ids = new Set(selection);
    const clicked = itemIdsOf(hit);
    if (!additive) {
      if (!clicked.length || !clicked.every((id) => ids.has(id))) {
        ids.clear();
        clicked.forEach((id) => ids.add(id));
      }
    } else {
      clicked.forEach((id) => (ids.has(id) ? ids.delete(id) : ids.add(id)));
    }
    onSelection(new Set(ids));
    if (!ids.size) {
      setDrag(null);
      return;
    }
    const snapshot = onBeginDrag();
    const origins = new Map<string, { x: number; y: number }>();
    const wireOrigins = new Map<string, { points: Point[]; attached: Set<number> }>();
    const labelOrigins = new Map<string, { x: number; y: number }>();
    const movingParts = sheet.parts.filter((p) => ids.has(p.id));
    for (const p of movingParts) origins.set(p.id, { x: p.x, y: p.y });
    const attached = attachedWireVertices(sheet, movingParts, defs);
    for (const w of sheet.wires) {
      if (ids.has(w.id)) {
        wireOrigins.set(w.id, { points: w.points.map((p) => ({ ...p })), attached: new Set(w.points.map((_, i) => i)) });
      } else if (attached.has(w.id)) {
        wireOrigins.set(w.id, { points: w.points.map((p) => ({ ...p })), attached: attached.get(w.id)! });
      }
    }
    for (const l of sheet.labels) if (ids.has(l.id)) labelOrigins.set(l.id, { x: l.x, y: l.y });
    const d: MoveDrag = {
      kind: 'move',
      start: world,
      snapshot,
      origins,
      wireOrigins,
      labelOrigins,
      moved: false,
      part: hit?.kind === 'part' ? hit.part : undefined,
    };
    setDrag(d);
    dragRef.current = d;
  }

  function applyMove(world: Point): void {
    const d = dragRef.current;
    if (!d || d.kind !== 'move') return;
    const g = project.settings.snap ? grid : 1;
    const dx = Math.round((world.x - d.start.x) / g) * g;
    const dy = Math.round((world.y - d.start.y) / g) * g;
    if (!dx && !dy) return;
    d.moved = true;
    onUpdateSheet((draft) => {
      for (const p of draft.parts) {
        const o = d.origins.get(p.id);
        if (o) {
          p.x = o.x + dx;
          p.y = o.y + dy;
        }
      }
      for (const w of draft.wires) {
        const o = d.wireOrigins.get(w.id);
        if (!o) continue;
        // rebuild from the original points so repeated moves never accumulate; keep wires orthogonal
        const base = o.points.map((p, i) => (o.attached.has(i) ? { x: p.x + dx, y: p.y + dy } : { x: p.x, y: p.y }));
        w.points = o.attached.size < o.points.length ? simplifyPath(manhattan(base)) : base;
      }
      for (const l of draft.labels) {
        const o = d.labelOrigins.get(l.id);
        if (o) {
          l.x = o.x + dx;
          l.y = o.y + dy;
        }
      }
    }, false);
  }

  function onPointerDown(e: React.PointerEvent): void {
    downClient.current = { x: e.clientX, y: e.clientY };
    setMenu(null);
    if (e.button === 2) return;
    if (e.button === 1 || tool === 'pan') {
      e.preventDefault();
      (e.target as Element).setPointerCapture?.(e.pointerId);
      setDrag({ kind: 'pan', sx: e.clientX, sy: e.clientY, view: { ...view } });
      return;
    }
    const world = toWorld(e.clientX, e.clientY);
    const snapped = snapPoint(world, grid, snap);

    if (pendingDef) {
      onPlace(snapped.x, snapped.y);
      return;
    }

    if (tool === 'zap') {
      // Zap cursor: whatever is clicked is erased
      const z = hitTest(world);
      if (z) {
        const ids = new Set(itemIdsOf(z));
        onUpdateSheet((d) => deleteItems(d, ids));
      }
      return;
    }

    if (tool === 'probe') {
      // signal probe: report the signal under the cursor
      const z = hitTest(world);
      if (z?.kind === 'wire') onProbe?.(z.netId, z.wire.netName ?? '');
      else if (z?.kind === 'pin') onProbe?.(netlist.pinToNet.get(`${z.part.id}.${z.pinName}`) ?? null, '');
      return;
    }

    if (tool === 'text') {
      onTextRequest(snapped.x, snapped.y);
      return;
    }

    // corner handle of the selected part: drag to change its size
    if (tool === 'select' && !wireDraftRef.current && e.button === 0 && selectedForResize) {
      const c = selectedForResize.corner;
      if (Math.hypot(world.x - c.x, world.y - c.y) <= 10 / zoom + 8) {
        const o = { x: selectedForResize.part.x, y: selectedForResize.part.y };
        const d0 = Math.hypot(c.x - o.x, c.y - o.y);
        if (d0 > 1) {
          const d: ResizeDrag = { kind: 'resize', partId: selectedForResize.part.id, origin: o, d0, s0: partScale(selectedForResize.part), snapshot: onBeginDrag(), moved: false };
          setDrag(d);
          dragRef.current = d;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          return;
        }
      }
    }
    // drag a part's name label (also onto the part itself)
    if (tool === 'select' && !wireDraftRef.current && e.button === 0) {
      for (const { part, def } of partHits) {
        if (!pointInBox(world, refLabelBox(part, def))) continue;
        const o = labelOffset(part);
        onSelection(new Set([part.id]));
        const d: LabelDrag = { kind: 'label', partId: part.id, start: world, dx0: o.x, dy0: o.y, snapshot: onBeginDrag(), moved: false };
        setDrag(d);
        dragRef.current = d;
        (e.target as Element).setPointerCapture?.(e.pointerId);
        return;
      }
    }
    if (tool === 'wire' || wireDraftRef.current) {
      const pin = pinUnder(world);
      const target = pin ? pin.point : snapToWire(world) ?? snapped;
      const draft = wireDraftRef.current;
      if (!draft) {
        const pts = [target];
        setWireDraft(pts);
        wireDraftRef.current = pts;
        onStatus(t('Click a pin to start a wire; click corners, Enter to finish'));
      } else {
        const pts = [...draft, target];
        if (pin) {
          finishWire(pts);
        } else {
          setWireDraft(pts);
          wireDraftRef.current = pts;
        }
      }
      return;
    }

    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    // drag out of a junction dot (or Alt+corner/end of any wire) to start a new wire there
    if (!additive || e.altKey) {
      for (const j of junctionDots) {
        if (Math.hypot(j.p.x - world.x, j.p.y - world.y) <= 10 / zoom) { startDraftAt(j.p, e); return; }
      }
      if (e.altKey) {
        for (const w of sheet.wires) for (const q of w.points) {
          if (Math.hypot(q.x - world.x, q.y - world.y) <= 10 / zoom) { startDraftAt(q, e); return; }
        }
      }
    }
    // vertex handles of a selected wire
    if (!additive) {
      for (const w of sheet.wires) {
        if (!selection.has(w.id) || selection.size > 1) continue;
        for (let vi = 0; vi < w.points.length; vi++) {
          if (Math.hypot(w.points[vi].x - world.x, w.points[vi].y - world.y) <= 9 / zoom) {
            const d: WireDrag = { kind: 'wire', wireId: w.id, seg: -1, vertex: vi, start: world, snapshot: onBeginDrag(), orig: w.points.map((p) => ({ ...p })), alt: false, moved: false };
            setDrag(d);
            dragRef.current = d;
            (e.target as Element).setPointerCapture?.(e.pointerId);
            return;
          }
        }
      }
    }
    const hit = hitTest(world);
    if (hit?.kind === 'wire') {
      // plain click: the whole wire (its net); Ctrl/Cmd-click: just this piece, up to the junctions
      const segOnly = e.ctrlKey || e.metaKey;
      const ids = segOnly ? [hit.wire.id] : wireNetIds(hit.wire);
      onWirePicked(hit.wire.id, world, segOnly);
      const inBigger = selection.has(hit.wire.id) && selection.size > ids.length && !segOnly;
      if (!e.shiftKey && !inBigger) {
        if (!(ids.length === selection.size && ids.every((id) => selection.has(id)))) onSelection(new Set(ids));
        const d: WireDrag = { kind: 'wire', wireId: hit.wire.id, seg: hit.seg, start: world, snapshot: onBeginDrag(), orig: hit.wire.points.map((p) => ({ ...p })), alt: e.altKey, moved: false };
        setDrag(d);
        dragRef.current = d;
        (e.target as Element).setPointerCapture?.(e.pointerId);
        return;
      }
    }
    if (!hit) {
      const d: Drag = { kind: 'marquee', start: snapped, current: snapped, additive };
      setDrag(d);
      dragRef.current = d;
      if (!additive) onSelection(new Set());
      return;
    }
    if (hit.kind === 'pin' && !additive) {
      startDraftAt(hit.point, e);
      return;
    }
    beginMove(hit, world, additive);
    // push-button is active while held
    if (hit.kind === 'part' && defs.get(hit.part.defId)?.behavior.kind === 'pushbutton' ) {
      onInteract(hit.part.id, true);
    }
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent): void {
    const world = toWorld(e.clientX, e.clientY);
    onCursor(world);
    const d = dragRef.current;
    if (d?.kind === 'pan') {
      onView({ ...d.view, x: d.view.x + (e.clientX - d.sx), y: d.view.y + (e.clientY - d.sy) });
      return;
    }
    if (d?.kind === 'move') {
      if (!d.moved && !pastSlop(e)) return;
      applyMove(world);
      return;
    }
    if (d?.kind === 'resize') {
      if (!d.moved && !pastSlop(e)) return;
      d.moved = true;
      let k = Math.round(((d.s0 * Math.hypot(world.x - d.origin.x, world.y - d.origin.y)) / d.d0) / 0.05) * 0.05;
      k = Math.min(6, Math.max(0.2, k));
      if (Math.abs(k - 1) < 0.04) k = 1;
      onUpdateSheet((draft) => {
        const p = draft.parts.find((x) => x.id === d.partId);
        if (!p) return;
        const props = { ...p.props };
        if (k === 1) delete props.scale;
        else props.scale = String(Math.round(k * 100) / 100);
        patchPart(draft, defs, d.partId, { props });
      }, false);
      return;
    }
    if (d?.kind === 'label') {
      if (!d.moved && !pastSlop(e)) return;
      d.moved = true;
      const dx = Math.round(d.dx0 + (world.x - d.start.x));
      const dy = Math.round(d.dy0 + (world.y - d.start.y));
      onUpdateSheet((draft) => {
        const p = draft.parts.find((x) => x.id === d.partId);
        if (!p) return;
        p.props = { ...p.props, labelDx: String(dx), labelDy: String(dy) };
      }, false);
      return;
    }
    if (d?.kind === 'wire') {
      if (!d.moved && !pastSlop(e)) return;
      const g = project.settings.snap ? grid : 1;
      const dx = Math.round((world.x - d.start.x) / g) * g;
      const dy = Math.round((world.y - d.start.y) / g) * g;
      if (!dx && !dy && !d.moved) return;
      d.moved = true;
      const next =
        d.vertex != null
          ? moveVertex(d.orig, d.vertex, dx, dy)
          : d.alt
            ? jogSegment(d.orig, d.seg, d.start, dx, dy)
            : moveSegment(d.orig, d.seg, dx, dy);
      onUpdateSheet((draft) => {
        const w = draft.wires.find((x) => x.id === d.wireId);
        if (w) w.points = next.map((p) => ({ ...p }));
      }, false);
      return;
    }
    if (d?.kind === 'marquee') {
      const snapped = snapPoint(world, grid, snap);
      const next: Drag = { ...d, current: snapped };
      setDrag(next);
      dragRef.current = next;
      return;
    }
    if (tool === 'wire' || wireDraftRef.current) {
      const pin = pinUnder(world);
      setHoverPin(pin ? { partId: pin.part.id, pinName: pin.pin.name, point: pin.point } : null);
      setPreview(pin ? pin.point : snapToWire(world) ?? snapPoint(world, grid, snap));
    } else {
      const pin = pinUnder(world);
      setHoverPin(pin ? { partId: pin.part.id, pinName: pin.pin.name, point: pin.point } : null);
      if (pendingDef) setPreview(snapPoint(world, grid, snap));
    }
  }

  async function onPointerUp(e: React.PointerEvent): Promise<void> {
    const wd = wireDragRef.current;
    if (wd) {
      wireDragRef.current = null;
      if (wireDraftRef.current && Math.hypot(e.clientX - wd.x, e.clientY - wd.y) > 6) {
        const world = toWorld(e.clientX, e.clientY);
        const pin = pinUnder(world);
        finishWire([...wireDraftRef.current, pin ? pin.point : snapToWire(world) ?? snapPoint(world, grid, snap)]);
      } else {
        // a plain click on a pin is not a wire: drop the draft and just select the part
        const pin = pinUnder(toWorld(e.clientX, e.clientY));
        setWireDraft(null);
        wireDraftRef.current = null;
        setPreview(null);
        onStatus('');
        if (pin) onSelection(new Set([pin.part.id]));
      }
      return;
    }
    const d = dragRef.current;
    setDrag(null);
    dragRef.current = null;
    if (!d) return;
    if (d.kind === 'pan') return;
    if (d.kind === 'resize') {
      if (d.moved) onEndDrag(d.snapshot);
      return;
    }
    if (d.kind === 'label') {
      if (d.moved) onEndDrag(d.snapshot);
      return;
    }
    if (d.kind === 'wire') {
      if (d.moved) onEndDrag(d.snapshot);
      return;
    }
    if (d.kind === 'marquee') {
      const a = d.start;
      const b = d.current;
      const box = { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) };
      if (Math.abs(b.x - a.x) > 4 || Math.abs(b.y - a.y) > 4) {
        const ids = new Set(d.additive ? selection : []);
        for (const part of sheet.parts) {
          const def = defs.get(part.defId);
          if (def && bboxIntersects(box, partBBox(part, def))) ids.add(part.id);
        }
        for (const w of sheet.wires) {
          if (w.points.every((p) => p.x >= box.x1 && p.x <= box.x2 && p.y >= box.y1 && p.y <= box.y2)) ids.add(w.id);
        }
        for (const l of sheet.labels) {
          if (l.x >= box.x1 && l.x <= box.x2 && l.y >= box.y1 && l.y <= box.y2) ids.add(l.id);
        }
        onSelection(ids);
      }
      return;
    }
    if (d.kind === 'move') {
      const moved = d.moved;
      // stop pushbutton
      if (d.part && defs.get(d.part.defId)?.behavior.kind === 'pushbutton') onInteract(d.part.id, false);
      if (moved) {
        onEndDrag(d.snapshot);
      } else if (d.part) {
        const beh = defs.get(d.part.defId)?.behavior.kind;
        if (beh === 'switch' || beh === 'keyboard' || beh === 'pushbutton') {
          if (beh === 'keyboard') {
            const def = defs.get(d.part.defId)!;
            const key = hexKeyAt(def, worldToLocal(d.part, toWorld(e.clientX, e.clientY)));
            if (key != null) onInteract(d.part.id, true, key);
          } else if (beh !== 'pushbutton') onInteract(d.part.id, true);
        }
      }
    }
  }

  function onDoubleClick(e: React.MouseEvent): void {
    const world = toWorld(e.clientX, e.clientY);
    if (wireDraftRef.current) {
      const pts = [...wireDraftRef.current];
      const pin = pinUnder(world);
      pts.push(pin ? pin.point : snapToWire(world) ?? snapPoint(world, grid, snap));
      finishWire(pts);
      return;
    }
    const hit = hitTest(world);
    if (!hit) return;
    if (hit.kind === 'part' || hit.kind === 'pin') {
      if (!['switch', 'pushbutton', 'keyboard'].includes(defs.get(hit.part.defId)?.behavior.kind ?? '')) onEditPart(hit.part.id);
    } else if (hit.kind === 'wire') onRenameWire(hit.wire.id);
  }

  function onContextMenu(e: React.MouseEvent): void {
    e.preventDefault();
    if (wireDraftRef.current) {
      // right click cancels a wire in progress
      setWireDraft(null);
      wireDraftRef.current = null;
      setPreview(null);
      onStatus('');
      return;
    }
    const world = toWorld(e.clientX, e.clientY);
    const hit = hitTest(world);
    if (hit) {
      const ids = itemIdsOf(hit);
      if (!ids.every((id) => selection.has(id))) onSelection(new Set(ids));
      if (hit.kind === 'wire') {
        const net = wireNetIds(hit.wire);
        const sel = ids.every((id) => selection.has(id)) ? selection : new Set(ids);
        // right-click on a fully selected wire: recolouring applies to the whole wire by default
        setWholeNet(net.every((id) => sel.has(id)));
        onWirePicked(hit.wire.id, world, true);
      }
    }
    const r = wrapRef.current?.getBoundingClientRect();
    setMenu({ sx: e.clientX - (r?.left ?? 0), sy: e.clientY - (r?.top ?? 0), hit });
  }

  function finishWire(points: Point[]): void {
    const pins: Point[] = [];
    for (const { part, def } of partHits) for (const pin of def.pins) pins.push(pinWorld(part, pin));
    const pts = trimOverlap(simplifyPath(manhattan(points)), sheet.wires, pins);
    if (pts.length >= 2 && pathLength(pts) > 0.5) onAddWire(pts);
    setWireDraft(null);
    wireDraftRef.current = null;
    setPreview(null);
    onStatus('');
  }

  // external commands for the wire draft
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!wireDraftRef.current) return;
      if (e.key === 'Escape') {
        setWireDraft(null);
        wireDraftRef.current = null;
        setPreview(null);
        onStatus('');
        e.preventDefault();
      } else if (e.key === 'Enter') {
        const pts = [...wireDraftRef.current];
        if (preview) pts.push(preview);
        finishWire(pts);
        e.preventDefault();
      } else if (e.key === 'Backspace') {
        const pts = [...wireDraftRef.current];
        if (pts.length > 1) { setWireDraft(pts.slice(0, -1)); wireDraftRef.current = pts.slice(0, -1); }
        else { setWireDraft(null); wireDraftRef.current = null; }
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview]);

  // fit to content on request
  useEffect(() => {
    if (!fitRequest) return;
    const el = wrapRef.current;
    const svg = svgRef.current;
    if (!el || !svg) return;
    const r = svg.getBoundingClientRect();
    const box = fitBox ?? sheetBBox(sheet, defs) ?? { x1: pageBox.x1, y1: pageBox.y1, x2: pageBox.x2, y2: pageBox.y2 };
    if (!box || r.width < 10) return;
    const bw = Math.max(200, box.x2 - box.x1);
    const bh = Math.max(200, box.y2 - box.y1);
    // floating windows (the code editor) docked to a side cover part of the sheet: fit into the visible part
    let vx0 = 0;
    let vx1 = r.width;
    document.querySelectorAll<HTMLElement>('[data-floating]').forEach((f) => {
      const fr = f.getBoundingClientRect();
      if (fr.bottom < r.top || fr.top > r.bottom || fr.right < r.left || fr.left > r.right) return;
      // the side it is docked to is the one where less than a usable strip of sheet is left beside it
      const leftGap = fr.left - r.left;
      const rightGap = r.right - fr.right;
      if (leftGap < 40 && rightGap > 240) vx0 = Math.max(vx0, fr.right - r.left);
      else if (rightGap < 40 && leftGap > 240) vx1 = Math.min(vx1, fr.left - r.left);
    });
    const z = Math.min(1.4, Math.max(0.02, Math.min((vx1 - vx0 - 120) / bw, (r.height - 120) / bh)));
    onView({
      zoom: z,
      x: (vx0 + vx1) / 2 - ((box.x1 + box.x2) / 2) * z,
      y: r.height / 2 - ((box.y1 + box.y2) / 2) * z,
    });
  }, [fitRequest]);

  const junctionDots = useMemo(() => {
    const counts = new Map<string, { p: Point; n: number }>();
    const add = (p: Point, n = 1) => {
      const k = pointKey(p);
      const cur = counts.get(k);
      if (cur) cur.n += n;
      else counts.set(k, { p: { ...p }, n });
    };
    for (const w of sheet.wires) {
      if (!w.points.length) continue;
      add(w.points[0]);
      add(w.points[w.points.length - 1]);
      for (let i = 1; i + 1 < w.points.length; i++) add(w.points[i], 2);
    }
    for (const part of sheet.parts) {
      const def = defs.get(part.defId);
      if (!def) continue;
      for (const pin of def.pins) add(pinWorld(part, pin));
    }
    // vertices lying in the middle of other segments
    for (const w of sheet.wires) {
      for (const p of w.points) {
        for (const other of sheet.wires) {
          if (other.id === w.id) continue;
          for (let j = 0; j + 1 < other.points.length; j++) {
            if (samePoint(p, other.points[j]) || samePoint(p, other.points[j + 1])) continue;
            if (pointOnSegment(p, other.points[j], other.points[j + 1])) add(p, 1);
          }
        }
      }
    }
    return [...counts.values()].filter((x) => x.n >= 3);
  }, [sheet.wires, sheet.parts, defs]);

  const wireColor = (w: Wire): string => {
    if (w.color) return w.color;
    if (levelColors && sim.active) {
      const id = netlist.pointToNet.get(pointKey(w.points[0]));
      if (id != null && sim.netValues?.has(id)) return COLORS[sim.netValues.get(id) as number] ?? WIRE;
    }
    return WIRE;
  };

  // one name label per net: on the longest named wire of the net
  const nameOwner = useMemo(() => {
    const best = new Map<number | string, { id: string; len: number }>();
    for (const w of sheet.wires) {
      if (!w.netName) continue;
      const nid = netlist.pointToNet.get(pointKey(w.points[0])) ?? w.id;
      const len = pathLength(w.points);
      const cur = best.get(nid);
      if (!cur || len > cur.len) best.set(nid, { id: w.id, len });
    }
    return new Set([...best.values()].map((b) => b.id));
  }, [sheet.wires, netlist]);

  const draftPath = useMemo(() => {
    const d = wireDraft;
    if (!d || !d.length) return null;
    const segs: Point[] = [...d];
    if (preview) {
      const last = d[d.length - 1];
      const lastAxis = d.length > 1 && Math.abs(d[d.length - 1].x - d[d.length - 2].x) < 0.01 ? 'v' : 'h';
      const extra = orthoPath(last, preview, 'auto', lastAxis === 'h' ? 'h' : 'v');
      for (let i = 1; i < extra.length; i++) segs.push(extra[i]);
    }
    return simplifyPath(segs);
  }, [wireDraft, preview]);

  const pageBox = useMemo(() => {
    const b = sheetBBox(sheet, defs);
    if (!b) return { x1: PAGE.x, y1: PAGE.y, x2: PAGE.x + PAGE.w, y2: PAGE.y + PAGE.h };
    return {
      x1: Math.min(PAGE.x, b.x1 - 500),
      y1: Math.min(PAGE.y, b.y1 - 500),
      x2: Math.max(PAGE.x + PAGE.w, b.x2 + 500),
      y2: Math.max(PAGE.y + PAGE.h, b.y2 + 500),
    };
  }, [sheet, defs]);

  const pathD = (pts: Point[]) => pts.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ');
  const scrollBox = pageBox;
  const trackW = Math.max(20, size.w - 32);
  const trackH = Math.max(20, size.h - 32);
  const viewW = trackW / zoom;
  const viewH = trackH / zoom;
  const contentW = Math.max(1, scrollBox.x2 - scrollBox.x1);
  const contentH = Math.max(1, scrollBox.y2 - scrollBox.y1);
  const hFrac = Math.min(1, viewW / contentW);
  const vFrac = Math.min(1, viewH / contentH);
  const hPos = Math.min(1 - hFrac, Math.max(0, (-view.x / zoom - scrollBox.x1) / contentW));
  const vPos = Math.min(1 - vFrac, Math.max(0, (-view.y / zoom - scrollBox.y1) / contentH));
  const scrollTo = (nx: number, ny: number) => {
    onView({
      ...view,
      x: -(scrollBox.x1 + nx * contentW) * zoom,
      y: -(scrollBox.y1 + ny * contentH) * zoom,
    });
  };
  const dragThumb = (axis: 'h' | 'v') => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const track = e.currentTarget.parentElement!.getBoundingClientRect();
    const startPos = axis === 'h' ? hPos : vPos;
    const start = axis === 'h' ? e.clientX : e.clientY;
    const len = axis === 'h' ? track.width : track.height;
    const move = (ev: PointerEvent) => {
      const d = ((axis === 'h' ? ev.clientX : ev.clientY) - start) / len;
      const np = Math.max(0, Math.min(1 - (axis === 'h' ? hFrac : vFrac), startPos + d));
      if (axis === 'h') scrollTo(np, vPos);
      else scrollTo(hPos, np);
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const scrollBy = (dx: number, dy: number) => {
    onView({ ...view, x: view.x - dx, y: view.y - dy });
  };


  return (
    <div
      ref={wrapRef}
      className="canvas-wrap"
    >
      <svg
        ref={svgRef}
        className="canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => {
          setHoverPin(null);
          onCursor(null);
          if (dragRef.current?.kind === 'marquee') {
            setDrag(null);
            dragRef.current = null;
          }
        }}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
        style={{ cursor: pendingDef ? 'copy' : tool === 'wire' ? 'crosshair' : tool === 'pan' ? 'grab' : 'default' }}
      >
        <rect x={-100000} y={-100000} width={200000} height={200000} fill="#808080" />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          <rect x={pageBox.x1} y={pageBox.y1} width={pageBox.x2 - pageBox.x1} height={pageBox.y2 - pageBox.y1} fill="#ffffff" stroke="#000080" strokeWidth={1} />
          {project.settings.showGrid && (
            <path
              d={(() => {
                const step = 500;
                let d = '';
                for (let x = pageBox.x1; x <= pageBox.x2; x += step) d += `M ${x} ${pageBox.y1} L ${x} ${pageBox.y2} `;
                for (let y = pageBox.y1; y <= pageBox.y2; y += step) d += `M ${pageBox.x1} ${y} L ${pageBox.x2} ${y} `;
                return d;
              })()}
              stroke="#e0e0e0"
              strokeWidth={1}
              fill="none"
            />
          )}
          {project.settings.showGrid && (
            <path
              d={(() => {
                const step = 1000;
                let d = '';
                for (let x = pageBox.x1; x <= pageBox.x2; x += step) d += `M ${x} ${pageBox.y1} L ${x} ${pageBox.y2} `;
                for (let y = pageBox.y1; y <= pageBox.y2; y += step) d += `M ${pageBox.x1} ${y} L ${pageBox.x2} ${y} `;
                return d;
              })()}
              stroke="#c8c8c8"
              strokeWidth={1}
              fill="none"
            />
          )}
          {sheet.wires.map((w) => {
            const selected = selection.has(w.id);
            return (
              <g key={w.id}>
                {selected && <path d={pathD(w.points)} fill="none" stroke="#3b82f6" strokeOpacity={0.18} strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" />}
                {selected && <path d={pathD(w.points)} fill="none" stroke="#60a5fa" strokeOpacity={0.55} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />}
                <path d={pathD(w.points)} fill="none" stroke={wireColor(w)} strokeWidth={w.color ? 2.4 : 1.6} strokeLinecap="round" strokeLinejoin="round" />
                {selected && selection.size === 1 && w.points.map((p, vi) => (
                  <rect key={vi} x={p.x - Math.min(5 / zoom, 20)} y={p.y - Math.min(5 / zoom, 20)} width={Math.min(10 / zoom, 40)} height={Math.min(10 / zoom, 40)} fill="#fff" stroke="#0000c0" strokeWidth={1.2} style={{ cursor: 'move' }} />
                ))}
              </g>
            );
          })}
          {sheet.links?.map((l, i) => {
            const pa = linkPoint(l.a);
            const pb = linkPoint(l.b);
            if (!pa || !pb) return null;
            return <line key={`lk${i}`} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke="#6b7280" strokeWidth={Math.min(1.1 / zoom, 12)} strokeDasharray={`${Math.min(7 / zoom, 60)} ${Math.min(5 / zoom, 40)}`} opacity={0.75} />;
          })}
          {junctionDots.map((j, i) => (
            <circle key={i} cx={j.p.x} cy={j.p.y} r={Math.min(3 / zoom, 14)} fill="#b00000" />
          ))}
          {sheet.wires.map((w) => {
            if (!w.netName || !nameOwner.has(w.id)) return null;
            if (view.zoom < 0.2) return null;
            // put the name on the longest segment, centred, with a white halo for legibility
            let bi = 0;
            let bl = -1;
            for (let i = 0; i + 1 < w.points.length; i++) {
              const l = Math.hypot(w.points[i + 1].x - w.points[i].x, w.points[i + 1].y - w.points[i].y);
              if (l > bl) { bl = l; bi = i; }
            }
            const a = w.points[bi];
            const b = w.points[bi + 1] ?? a;
            const horizontal = Math.abs(a.y - b.y) < 0.01;
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            return (
              <text
                key={`n${w.id}`}
                x={horizontal ? mx : mx + 14}
                y={horizontal ? my - 14 : my}
                textAnchor={horizontal ? 'middle' : 'start'}
                fontSize={Math.min(60, Math.max(30, bl / (w.netName.length * 0.75)))}
                fill="#000080"
                stroke="#fff"
                strokeWidth={8}
                paintOrder="stroke"
                fontFamily="'MS Sans Serif', Tahoma, sans-serif"
              >
                {w.netName}
              </text>
            );
          })}
          {sheet.wires.map((w) => {
            if (!w.netName && sim.active) return null;
            return null;
          })}
          {sheet.parts.map((part) => {
            const def = defs.get(part.defId);
            if (!def) return null;
            return <PartSymbol key={part.id} part={part} def={def} pinValues={sim.pinValues} showPinNames={project.settings.showPinNames} selected={selection.has(part.id)} zoom={zoom} />;
          })}
          {tool === 'select' && selectedForResize && (
            <rect
              x={selectedForResize.corner.x - Math.min(6 / zoom, 25)}
              y={selectedForResize.corner.y - Math.min(6 / zoom, 25)}
              width={Math.min(12 / zoom, 50)}
              height={Math.min(12 / zoom, 50)}
              fill="#fff"
              stroke="#d97706"
              strokeWidth={Math.min(1.6 / zoom, 6)}
              style={{ cursor: 'nwse-resize' }}
            >
              <title>{t('Drag to resize')}</title>
            </rect>
          )}
          {sheet.labels.map((l) => {
            const selected = selection.has(l.id);
            return (
              <text
                key={l.id}
                x={l.x}
                y={l.y}
                fontSize={(l.size ?? 80) * 1}
                fill={selected ? '#0000ff' : '#000000'}
                fontFamily="'MS Sans Serif', Tahoma, sans-serif"
                style={{ userSelect: 'none' }}
              >
                {l.text}
              </text>
            );
          })}

          {hoverPin && (
            <circle cx={hoverPin.point.x} cy={hoverPin.point.y} r={Math.min(4 / zoom, 20)} fill="none" stroke="#0000ff" strokeWidth={1.5} />
          )}

          {draftPath && (
            <g pointerEvents="none">
              <path d={pathD(draftPath)} fill="none" stroke="#000080" strokeWidth={2} strokeDasharray="8 4" strokeLinecap="round" />
              {draftPath.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={Math.min(3 / zoom, 14)} fill="#000080" />
              ))}
            </g>
          )}

          {drag?.kind === 'marquee' && (
            <rect
              x={Math.min(drag.start.x, drag.current.x)}
              y={Math.min(drag.start.y, drag.current.y)}
              width={Math.abs(drag.current.x - drag.start.x)}
              height={Math.abs(drag.current.y - drag.start.y)}
              fill="rgba(14,165,233,0.08)"
              stroke="#0ea5e9"
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
          )}

          {pendingDef && preview && (
            <g opacity={0.5} pointerEvents="none">
              <PartSymbol
                part={{
                  id: 'ghost',
                  defId: pendingDef.id,
                  x: preview.x,
                  y: preview.y,
                  rotation: pendingRotation as 0 | 90 | 180 | 270,
                  mirror: pendingMirror,
                  ref: '',
                  props: {},
                }}
                def={pendingDef}
                pinValues={null}
                showPinNames={false}
                zoom={zoom}
              />
            </g>
          )}
        </g>
      </svg>

      <div className="classic-scrollbar h" onPointerDown={(e) => e.stopPropagation()}>
        <button className="sb-arrow" onClick={() => scrollBy(-60, 0)}>◄</button>
        <div className="sb-track" onClick={(e) => { const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect(); scrollTo((e.clientX - r.left) / r.width, vPos); }}>
          <div className="sb-thumb" onPointerDown={dragThumb('h')} onClick={(e) => e.stopPropagation()} style={{ left: `${hPos * 100}%`, width: `${hFrac * 100}%` }} />
        </div>
        <button className="sb-arrow" onClick={() => scrollBy(60, 0)}>►</button>
      </div>
      <div className="classic-scrollbar v" onPointerDown={(e) => e.stopPropagation()}>
        <button className="sb-arrow" onClick={() => scrollBy(0, -60)}>▲</button>
        <div className="sb-track" onClick={(e) => { const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect(); scrollTo(hPos, (e.clientY - r.top) / r.height); }}>
          <div className="sb-thumb" onPointerDown={dragThumb('v')} onClick={(e) => e.stopPropagation()} style={{ top: `${vPos * 100}%`, height: `${vFrac * 100}%` }} />
        </div>
        <button className="sb-arrow" onClick={() => scrollBy(0, 60)}>▼</button>
      </div>
      <div className="sb-corner" />

      {menu && (
        <div className="context-menu" style={{ left: menu.sx, top: menu.sy }}>
          {menu.hit?.kind === 'part' && (
            <>
              <button onClick={() => { onEditPart(menu.hit!.kind === 'part' ? menu.hit!.part.id : ''); setMenu(null); }}>{t('Properties')}</button>
              {defs.get(menu.hit.part.defId)?.inner && (
                <>
                  <button onClick={() => { onPushInto?.(menu.hit!.kind === 'part' ? menu.hit!.part.id : ''); setMenu(null); }}>{t('Push Into')}</button>
                  <button onClick={() => { onExpand?.(menu.hit!.kind === 'part' ? menu.hit!.part.id : ''); setMenu(null); }}>{t('Expand into circuit')}</button>
                  <hr />
                </>
              )}
              <button onClick={() => { onRotateSelection(); setMenu(null); }}>{t('Rotate (R)')}</button>
              <button onClick={() => { onMirrorSelection(); setMenu(null); }}>{t('Mirror (M)')}</button>
              <hr />
              <button className="danger" onClick={() => { onDeleteSelection(); setMenu(null); }}>{t('Delete')}</button>
            </>
          )}
          {menu.hit?.kind === 'wire' && (
            <>
              <button onClick={() => { onRenameWire(menu.hit!.kind === 'wire' ? menu.hit!.wire.id : ''); setMenu(null); }}>{t('Net name...')}</button>
              <button
                onClick={() => {
                  if (menu.hit?.kind === 'wire') {
                    const id = netlist.pointToNet.get(pointKey(menu.hit.wire.points[0]));
                    if (id != null) onAddSignal(id);
                  }
                  setMenu(null);
                }}
              >
                {t('Add to timing')}
              </button>
              <hr />
              <button onClick={() => { if (menu.hit?.kind === 'wire') onDeleteBranch(menu.hit.wire.id, menu.hit.point); setMenu(null); }}>{t('Delete branch to junction')}</button>
              <button className="danger" onClick={() => { if (menu.hit?.kind === 'wire') { const ids = new Set(wireNetIds(menu.hit.wire)); onUpdateSheet((d) => deleteItems(d, ids)); onSelection(new Set()); } setMenu(null); }}>{t('Delete entire wire')}</button>
              <hr />
              <div className="color-row" title={t('Wire color')}>
                {WIRE_COLORS.map((c) => (
                  <button
                    key={c}
                    className="color-swatch"
                    style={{ background: c }}
                    onClick={() => {
                      if (menu.hit?.kind === 'wire') onSetWireColor(wholeNet ? [menu.hit.wire.id, ...selection] : [menu.hit.wire.id], c, wholeNet);
                      setMenu(null);
                    }}
                  />
                ))}
                <button className="color-swatch auto" title={t('Automatic color')} onClick={() => { if (menu.hit?.kind === 'wire') onSetWireColor(wholeNet ? [menu.hit.wire.id, ...selection] : [menu.hit.wire.id], undefined, wholeNet); setMenu(null); }}>A</button>
              </div>
              <label className="menu-check-row">
                <input type="checkbox" checked={wholeNet} onChange={(e) => setWholeNet(e.target.checked)} /> {t('Whole net')}
              </label>
            </>
          )}
          {!menu.hit && (
            <>
              <button onClick={() => { onPaste(); setMenu(null); }}>{t('Paste')}</button>
              <button onClick={() => { onSelectAll(); setMenu(null); }}>{t('Select all')}</button>
              <button onClick={() => { onFit(); setMenu(null); }}>{t('Fit to window')}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
