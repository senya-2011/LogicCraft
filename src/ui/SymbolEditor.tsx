import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DrawPrim, PartDef, PinDef } from '../core/model';
import { t } from '../i18n';
import { autoSymbol, movePrim, normalizeShapeDef, pickPrim, primBox, renamePin, snap, symbolBounds, toShapeDef, uniquePinName, validatePins, arcPath } from '../core/parts/symbolEdit';
import { ClassicDialog } from './ClassicDialog';

type Tool = 'select' | 'line' | 'rect' | 'ellipse' | 'arc' | 'poly' | 'text' | 'pin';
type Sel = { k: 'prim'; i: number } | { k: 'pin'; name: string } | null;
interface Snap {
  prims: DrawPrim[];
  pins: PinDef[];
  name: string;
  bd: PartDef;
}

const TOOLS: { id: Tool; label: string; key: string; tip: string }[] = [
  { id: 'select', label: '↖', key: 'V', tip: 'Select / move' },
  { id: 'line', label: '╱', key: 'L', tip: 'Line' },
  { id: 'rect', label: '▭', key: 'R', tip: 'Rectangle' },
  { id: 'ellipse', label: '◯', key: 'E', tip: 'Ellipse / circle' },
  { id: 'arc', label: '◠', key: 'A', tip: 'Arc (drag from the centre, set the angles on the right)' },
  { id: 'poly', label: '⬠', key: 'P', tip: 'Polygon / polyline (click points, double-click or Enter to finish)' },
  { id: 'text', label: 'T', key: 'T', tip: 'Text' },
  { id: 'pin', label: '●', key: 'N', tip: 'Pin (click where the wire attaches)' },
];

const SWATCHES = ['#20262e', '#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#fffdf7', '#e0f2fe'];
const FONTS = ['', 'Arial, sans-serif', 'Georgia, serif', '"Courier New", monospace', 'Impact, sans-serif'];
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

/**
 * Editor for the symbol (drawing + pins) of a part. Works on a copy; "OK" returns the edited definition.
 * Pure geometry lives in src/core/parts/symbolEdit.ts.
 */
export function SymbolEditor({ def, onSave, onClose }: { def: PartDef; onSave: (d: PartDef) => void; onClose: () => void }) {
  const start = useMemo(() => toShapeDef(def), [def]);
  const [name, setName] = useState(start.name);
  const [prims, setPrims] = useState<DrawPrim[]>(() => (start.body.kind === 'shape' ? start.body.prims : []));
  const [pins, setPins] = useState<PinDef[]>(start.pins);
  const [behaviorDef, setBehaviorDef] = useState<PartDef>(start);
  const [tool, setTool] = useState<Tool>('select');
  const [sel, setSel] = useState<Sel>(null);
  const [error, setError] = useState('');
  /** the pins of a part with a circuit inside are tied to its ports by name: they can be moved but not added, removed or renamed */
  const locked = !!def.inner || def.behavior.kind === 'subcircuit';
  const [draft, setDraft] = useState<DrawPrim | null>(null);
  const [polyPts, setPolyPts] = useState<[number, number][]>([]);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const undo = useRef<Snap[]>([]);
  const redo = useRef<Snap[]>([]);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean; base: Snap } | null>(null);
  const [, bump] = useState(0);
  const typing = useRef(false);
  const typed = (fn: () => void) => { if (!typing.current) { commit(); typing.current = true; } fn(); };

  const current = (): Snap => ({ prims: clone(prims), pins: clone(pins), name, bd: behaviorDef });
  const commit = useCallback(() => {
    undo.current.push(current());
    if (undo.current.length > 100) undo.current.shift();
    redo.current = [];
    bump((n) => n + 1);
  }, [prims, pins, name, behaviorDef]);
  const apply = (s: Snap) => {
    setPrims(s.prims);
    setPins(s.pins);
    setName(s.name);
    setBehaviorDef(s.bd);
    setSel(null);
  };
  const doUndo = () => {
    const s = undo.current.pop();
    if (!s) return;
    redo.current.push(current());
    apply(s);
    bump((n) => n + 1);
  };
  const doRedo = () => {
    const s = redo.current.pop();
    if (!s) return;
    undo.current.push(current());
    apply(s);
    bump((n) => n + 1);
  };

  /** a change made through the side panel: remember the previous state, then change */
  const edit = (fn: () => void) => {
    commit();
    fn();
  };
  const setPrim = (i: number, patch: Partial<DrawPrim>) => setPrims((ps) => ps.map((p, k) => (k === i ? ({ ...p, ...patch } as DrawPrim) : p)));
  const setPin = (n: string, patch: Partial<PinDef>) => setPins((ps) => ps.map((p) => (p.name === n ? { ...p, ...patch } : p)));

  /** the visible area is fixed while editing (it only changes with zoom, scroll and "Fit"), so shapes do not jump */
  const fitView = (ps: DrawPrim[], pn: PinDef[]) => {
    const b = symbolBounds(ps, pn);
    const w = Math.max(b.x2 - b.x1 + 220, 640);
    const h = w * 0.75;
    return { x: (b.x1 + b.x2) / 2 - w / 2, y: (b.y1 + b.y2) / 2 - h / 2, w, h };
  };
  const [view, setView] = useState(() => fitView(start.body.kind === 'shape' ? start.body.prims : [], start.pins));
  const zoomBy = (k: number) => setView((v) => ({ x: v.x + (v.w - v.w / k) / 2, y: v.y + (v.h - v.h / k) / 2, w: v.w / k, h: v.h / k }));
  const vb = view;

  const pt = (e: { clientX: number; clientY: number }): [number, number] => {
    const svg = svgRef.current!;
    const m = svg.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [snap(p.x), snap(p.y)];
  };
  const raw = (e: { clientX: number; clientY: number }): [number, number] => {
    const m = svgRef.current!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [p.x, p.y];
  };

  const pickPin = (x: number, y: number) => pins.find((p) => Math.hypot(p.x - x, p.y - y) <= 14);

  const finishPoly = (close: boolean) => {
    if (polyPts.length >= 2) {
      commit();
      setPrims((ps) => [...ps, { t: 'poly', pts: polyPts, close, fill: close ? '#fffdf7' : undefined }]);
      setSel({ k: 'prim', i: prims.length });
    }
    setPolyPts([]);
    setTool('select');
  };

  const onDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const [x, y] = pt(e);
    const [rx, ry] = raw(e);
    if (tool === 'select') {
      const pin = pickPin(rx, ry);
      if (pin) {
        setSel({ k: 'pin', name: pin.name });
        drag.current = { x, y, moved: false, base: current() };
        return;
      }
      const i = pickPrim(prims, rx, ry, 8);
      setSel(i >= 0 ? { k: 'prim', i } : null);
      if (i >= 0) drag.current = { x, y, moved: false, base: current() };
    } else if (tool === 'text') {
      commit();
      setPrims((ps) => [...ps, { t: 'text', x, y, text: 'Text', size: 20 }]);
      setSel({ k: 'prim', i: prims.length });
      setTool('select');
    } else if (tool === 'pin') {
      if (locked) { setError(t('Pins of a part with a circuit inside cannot be added or removed')); setTool('select'); return; }
      setError('');
      commit();
      const cx = (symbolBounds(prims, []).x1 + symbolBounds(prims, []).x2) / 2;
      const pin: PinDef = { name: uniquePinName(pins), x, y, dir: x < cx ? 'in' : 'out' };
      setPins((ps) => [...ps, pin]);
      setSel({ k: 'pin', name: pin.name });
      setTool('select');
    } else if (tool === 'poly') {
      setPolyPts((ps) => (ps.length && ps[ps.length - 1][0] === x && ps[ps.length - 1][1] === y ? ps : [...ps, [x, y]]));
    } else {
      drag.current = { x, y, moved: false, base: current() };
      if (tool === 'line') setDraft({ t: 'line', x1: x, y1: y, x2: x, y2: y });
      if (tool === 'rect') setDraft({ t: 'rect', x, y, w: 0, h: 0, fill: '#fffdf7' });
      if (tool === 'ellipse') setDraft({ t: 'ellipse', cx: x, cy: y, rx: 0, ry: 0, fill: '#fffdf7' });
      if (tool === 'arc') setDraft({ t: 'arc', cx: x, cy: y, r: 0, a1: -90, a2: 90 });
    }
  };

  const onMove = (e: React.MouseEvent) => {
    const [x, y] = pt(e);
    setHover([x, y]);
    const d = drag.current;
    if (!d) return;
    if (e.buttons === 0) { onUp(); return; }
    if (tool === 'select') {
      const dx = x - d.x;
      const dy = y - d.y;
      if (!dx && !dy) return;
      if (!d.moved) {
        undo.current.push(d.base);
        redo.current = [];
        d.moved = true;
        bump((n) => n + 1);
      }
      if (sel?.k === 'prim') setPrims(d.base.prims.map((p, i) => (i === sel.i ? movePrim(p, dx, dy) : p)));
      if (sel?.k === 'pin') setPins(d.base.pins.map((p) => (p.name === sel.name ? { ...p, x: p.x + dx, y: p.y + dy } : p)));
      return;
    }
    if (!draft) return;
    if (draft.t === 'line') setDraft({ ...draft, x2: x, y2: y });
    if (draft.t === 'rect') setDraft({ ...draft, x: Math.min(d.x, x), y: Math.min(d.y, y), w: Math.abs(x - d.x), h: Math.abs(y - d.y) });
    if (draft.t === 'ellipse') setDraft({ ...draft, rx: Math.abs(x - d.x), ry: Math.abs(y - d.y) });
    if (draft.t === 'arc') setDraft({ ...draft, r: Math.round(Math.hypot(x - d.x, y - d.y)) });
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!draft || !d) return;
    const tiny =
      (draft.t === 'line' && draft.x1 === draft.x2 && draft.y1 === draft.y2) ||
      (draft.t === 'rect' && (!draft.w || !draft.h)) ||
      (draft.t === 'ellipse' && (!draft.rx || !draft.ry)) ||
      (draft.t === 'arc' && !draft.r);
    setDraft(null);
    if (tiny) return;
    // a circle is stored as a circle when both radii are equal
    const prim: DrawPrim = draft.t === 'ellipse' && draft.rx === draft.ry ? { t: 'circle', cx: draft.cx, cy: draft.cy, r: draft.rx, fill: draft.fill } : draft;
    undo.current.push(d.base);
    redo.current = [];
    setPrims((ps) => [...ps, prim]);
    setSel({ k: 'prim', i: prims.length });
    setTool('select');
  };

  const remove = () => {
    if (!sel) return;
    if (sel.k === 'pin' && locked) { setError(t('Pins of a part with a circuit inside cannot be added or removed')); return; }
    commit();
    if (sel.k === 'prim') setPrims((ps) => ps.filter((_, i) => i !== sel.i));
    else setPins((ps) => ps.filter((p) => p.name !== sel.name));
    setSel(null);
  };
  const duplicate = () => {
    if (sel?.k !== 'prim') return;
    commit();
    setPrims((ps) => [...ps, movePrim(ps[sel.i], 20, 20)]);
    setSel({ k: 'prim', i: prims.length });
  };
  const reorder = (dir: 1 | -1) => {
    if (sel?.k !== 'prim') return;
    const j = sel.i + dir;
    if (j < 0 || j >= prims.length) return;
    commit();
    setPrims((ps) => {
      const a = [...ps];
      [a[sel.i], a[j]] = [a[j], a[sel.i]];
      return a;
    });
    setSel({ k: 'prim', i: j });
  };
  const nudge = (dx: number, dy: number) => {
    if (!sel) return;
    commit();
    if (sel.k === 'prim') setPrims((ps) => ps.map((p, i) => (i === sel.i ? movePrim(p, dx, dy) : p)));
    else setPins((ps) => ps.map((p) => (p.name === sel.name ? { ...p, x: p.x + dx, y: p.y + dy } : p)));
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.toLowerCase();
    let used = true;
    if (mod && key === 'z') (e.shiftKey ? doRedo : doUndo)();
    else if (mod && key === 'y') doRedo();
    else if (mod && key === 'd') duplicate();
    else if (e.key === 'Delete' || e.key === 'Backspace') remove();
    else if (e.key === 'Enter' && tool === 'poly') finishPoly(true);
    else if (e.key === 'Escape') {
      if (polyPts.length || draft) {
        setPolyPts([]);
        setDraft(null);
        drag.current = null;
      } else if (tool !== 'select') setTool('select');
      else used = false;
    } else if (e.key.startsWith('Arrow')) nudge(e.key === 'ArrowLeft' ? -10 : e.key === 'ArrowRight' ? 10 : 0, e.key === 'ArrowUp' ? -10 : e.key === 'ArrowDown' ? 10 : 0);
    else if (!mod) {
      const tl = TOOLS.find((x) => x.key.toLowerCase() === key);
      if (tl) setTool(tl.id);
      else used = false;
    } else used = false;
    if (used) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, []);

  const save = () => {
    const bad = validatePins(pins);
    if (bad) return setError(bad);
    const out = normalizeShapeDef({ ...behaviorDef, name: name.trim() || behaviorDef.name, pins, body: { kind: 'shape', width: 0, height: 0, prims } });
    onSave(out);
  };

  const resetAuto = () => {
    edit(() => {
      const auto = autoSymbol({ ...behaviorDef, name, pins });
      const shaped = toShapeDef(auto);
      setPrims(shaped.body.kind === 'shape' ? shaped.body.prims : []);
      setPins(auto.pins);
      setSel(null);
    });
  };

  const selPrim = sel?.k === 'prim' ? prims[sel.i] : undefined;
  const selPin = sel?.k === 'pin' ? pins.find((p) => p.name === sel.name) : undefined;
  const sb = selPrim ? primBox(selPrim) : undefined;

  const stroke = (p: DrawPrim) => ('stroke' in p || p.t !== 'text' ? { stroke: (p as { stroke?: string }).stroke ?? '#20262e', strokeWidth: (p as { sw?: number }).sw ?? 2.2 } : {});
  const renderPrim = (p: DrawPrim, key: string | number, ghost = false) => {
    const op = ghost ? 0.6 : 1;
    if (p.t === 'text')
      return (
        <text key={key} x={p.x} y={p.y} textAnchor={p.anchor ?? 'start'} fontSize={p.size ?? 20} fill={p.color ?? '#334155'} fontFamily={p.font || undefined} fontWeight={p.bold ? 700 : undefined} fontStyle={p.italic ? 'italic' : undefined} opacity={op}>
          {p.text}
        </text>
      );
    const f = (v?: string) => (v === 'none' ? 'none' : v ?? '#fffdf7');
    const st = { ...stroke(p), opacity: op };
    if (p.t === 'line') return <line key={key} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} strokeLinecap="round" {...st} />;
    if (p.t === 'poly')
      return p.close === false ? <polyline key={key} points={p.pts.join(' ')} fill="none" {...st} /> : <polygon key={key} points={p.pts.join(' ')} fill={f(p.fill)} strokeLinejoin="round" {...st} />;
    if (p.t === 'rect') return <rect key={key} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r ?? 0} fill={f(p.fill)} {...st} />;
    if (p.t === 'circle') return <circle key={key} cx={p.cx} cy={p.cy} r={p.r} fill={f(p.fill)} {...st} />;
    if (p.t === 'ellipse') return <ellipse key={key} cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} fill={f(p.fill)} {...st} />;
    return <path key={key} d={arcPath(p)} fill="none" strokeLinecap="round" {...st} />;
  };

  const num = (v: number, on: (n: number) => void, step = 10, min?: number) => (
    <input className="classic-input" type="number" step={step} min={min} style={{ width: 70 }} value={Math.round(v * 100) / 100} onChange={(e) => { if (e.target.value.trim() !== '' && Number.isFinite(Number(e.target.value))) edit(() => on(Number(e.target.value))); }} />
  );
  const colorRow = (label: string, value: string | undefined, fallback: string, on: (v: string | undefined) => void, allowNone = false) => (
    <div className="form-row">
      <label>{label}</label>
      <input type="color" aria-label={label} value={value && value !== 'none' ? value : fallback} onChange={(e) => edit(() => on(e.target.value))} style={{ width: 34, height: 22, padding: 0 }} />
      {SWATCHES.map((c) => <button key={c} type="button" className="color-swatch" style={{ background: c }} onClick={() => edit(() => on(c))} />)}
      {allowNone && <button type="button" className="win-btn" style={{ minWidth: 44 }} onClick={() => edit(() => on('none'))}>{t('None')}</button>}
      <button type="button" className="win-btn" style={{ minWidth: 52 }} onClick={() => edit(() => on(undefined))}>{t('Default')}</button>
    </div>
  );

  const i = sel?.k === 'prim' ? sel.i : -1;
  const p = selPrim;

  return (
    <ClassicDialog
      title={`${t('Symbol Editor')} — ${name}`}
      width={980}
      onClose={onClose}
      buttons={
        <>
          {error && <span className="se-error" role="alert" style={{ color: '#b91c1c', marginRight: 'auto' }}>{error}</span>}
          <button className="win-btn" onClick={onClose}>{t('Cancel')}</button>
          <button className="win-btn default" data-testid="se-save" onClick={save}>{t('OK')}</button>
        </>
      }
    >
      <div className="symbol-editor" style={{ display: 'flex', gap: 8 }} data-testid="symbol-editor">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {TOOLS.map((x) => (
            <button key={x.id} className={`win-btn se-tool ${tool === x.id ? 'active' : ''}`} style={{ minWidth: 34, fontWeight: tool === x.id ? 700 : 400, outline: tool === x.id ? '2px solid #1e3a8a' : undefined }} title={`${t(x.tip)} (${x.key})`} data-tool={x.id} onClick={() => { setTool(x.id); setPolyPts([]); }}>{x.label}</button>
          ))}
          <hr />
          <button className="win-btn" style={{ minWidth: 34 }} title={t('Undo')} onClick={doUndo} disabled={!undo.current.length}>↶</button>
          <button className="win-btn" style={{ minWidth: 34 }} title={t('Redo')} onClick={doRedo} disabled={!redo.current.length}>↷</button>
          <button className="win-btn" style={{ minWidth: 34 }} title={t('Zoom in')} onClick={() => zoomBy(1.25)}>＋</button>
          <button className="win-btn" style={{ minWidth: 34 }} title={t('Fit')} data-testid="se-fit" onClick={() => setView(fitView(prims, pins))}>⛶</button>
          <button className="win-btn" style={{ minWidth: 34 }} title={t('Zoom out')} onClick={() => zoomBy(0.8)}>－</button>
        </div>
        <svg
          ref={svgRef}
          data-testid="se-canvas"
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          width={560}
          height={420}
          style={{ background: '#fff', border: '1px solid #888', cursor: tool === 'select' ? 'default' : 'crosshair', userSelect: 'none' }}
          onMouseDown={onDown}
          onMouseMove={onMove}
          onMouseUp={onUp}
          onMouseLeave={() => { setHover(null); if (drag.current && tool !== 'select') { drag.current = null; setDraft(null); } }}
          onDoubleClick={() => tool === 'poly' && finishPoly(true)}
          onWheel={(e) => setView((v) => (e.ctrlKey || e.metaKey ? { x: v.x + (v.w - v.w * (e.deltaY < 0 ? 0.9 : 1.1)) / 2, y: v.y + (v.h - v.h * (e.deltaY < 0 ? 0.9 : 1.1)) / 2, w: v.w * (e.deltaY < 0 ? 0.9 : 1.1), h: v.h * (e.deltaY < 0 ? 0.9 : 1.1) } : { ...v, x: v.x + (e.deltaX * v.w) / 560, y: v.y + (e.deltaY * v.h) / 420 }))}
        >
          <defs>
            <pattern id="se-grid" width={10} height={10} patternUnits="userSpaceOnUse"><circle cx={0} cy={0} r={0.8} fill="#cbd5e1" /></pattern>
          </defs>
          <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="url(#se-grid)" />
          <line x1={0} y1={vb.y} x2={0} y2={vb.y + vb.h} stroke="#e2e8f0" />
          <line x1={vb.x} y1={0} x2={vb.x + vb.w} y2={0} stroke="#e2e8f0" />
          {prims.map((q, k) => renderPrim(q, k))}
          {draft && renderPrim(draft, 'draft', true)}
          {polyPts.length > 0 && <polyline points={[...polyPts, ...(hover ? [hover] : [])].join(' ')} fill="none" stroke="#3b82f6" strokeDasharray="4 3" />}
          {sb && <rect x={sb.x1 - 4} y={sb.y1 - 4} width={sb.x2 - sb.x1 + 8} height={sb.y2 - sb.y1 + 8} fill="none" stroke="#3b82f6" strokeDasharray="5 3" pointerEvents="none" />}
          {pins.map((pn) => (
            <g key={pn.name} data-pin={pn.name}>
              <circle cx={pn.x} cy={pn.y} r={7} fill={pn.dir === 'in' ? '#22c55e' : pn.dir === 'out' ? '#ef4444' : '#f59e0b'} stroke={sel?.k === 'pin' && sel.name === pn.name ? '#1d4ed8' : '#111'} strokeWidth={sel?.k === 'pin' && sel.name === pn.name ? 3 : 1.5} />
              <text x={pn.x} y={pn.y - 12} fontSize={16} textAnchor="middle" fill="#0f172a">{pn.name}{pn.inverted ? ' ○' : ''}</text>
            </g>
          ))}
        </svg>
        <div style={{ flex: 1, minWidth: 280, maxHeight: 440, overflow: 'auto' }}>
          <fieldset className="groupbox">
            <legend>{t('Part')}</legend>
            <div className="form-row"><label>{t('Name')}</label><input className="classic-input" value={name} onChange={(e) => typed(() => setName(e.target.value))} onBlur={() => { typing.current = false; }} /></div>
            <div className="form-row">
              <button className="win-btn" onClick={resetAuto} title={t('Redraw as a plain box with the pins on the sides')}>{t('Auto symbol')}</button>
              <button className="win-btn" onClick={remove} disabled={!sel}>{t('Delete')}</button>
              <button className="win-btn" onClick={duplicate} disabled={sel?.k !== 'prim'}>{t('Duplicate')}</button>
            </div>
            <div className="form-row">
              <button className="win-btn" onClick={() => reorder(1)} disabled={sel?.k !== 'prim'}>{t('Bring forward')}</button>
              <button className="win-btn" onClick={() => reorder(-1)} disabled={sel?.k !== 'prim'}>{t('Send back')}</button>
            </div>
          </fieldset>
          {selPin && (
            <fieldset className="groupbox" data-testid="se-pin-props">
              <legend>{t('Pin')}</legend>
              <div className="form-row">
                <label>{t('Name')}</label>
                <input className="classic-input" data-testid="se-pin-name" defaultValue={selPin.name} key={selPin.name} onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (!v) { setError(t('A pin has no name')); e.target.value = selPin.name; return; }
                  if (v === selPin.name) return;
                  if (locked) { setError(t('Pins of a part with a circuit inside cannot be renamed')); e.target.value = selPin.name; return; }
                  if (pins.some((q) => q.name === v)) { setError(`Pin name “${v}” is used twice`); e.target.value = selPin.name; return; }
                  setError('');
                  edit(() => { const nd = renamePin({ ...behaviorDef, pins }, selPin.name, v); setBehaviorDef(nd); setPins(nd.pins); setSel({ k: 'pin', name: v }); });
                }} />
              </div>
              <div className="form-row">
                <label>{t('Direction')}</label>
                <select className="classic-input" value={selPin.dir} onChange={(e) => edit(() => setPin(selPin.name, { dir: e.target.value as PinDef['dir'] }))}>
                  {['in', 'out', 'inout'].map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div className="form-row"><label /><label style={{ width: 'auto' }}><input type="checkbox" checked={!!selPin.inverted} onChange={(e) => edit(() => setPin(selPin.name, { inverted: e.target.checked }))} /> {t('Inverted (bubble)')}</label></div>
              <div className="form-row"><label /><label style={{ width: 'auto' }}><input type="checkbox" checked={!!selPin.clock} onChange={(e) => edit(() => setPin(selPin.name, { clock: e.target.checked }))} /> {t('Clock (triangle)')}</label></div>
              <div className="form-row"><label /><label style={{ width: 'auto' }}><input type="checkbox" checked={!!selPin.hideName} onChange={(e) => edit(() => setPin(selPin.name, { hideName: e.target.checked }))} /> {t('Hide the name')}</label></div>
              <div className="form-row"><label>X</label>{num(selPin.x, (v) => setPin(selPin.name, { x: v }))}<label>Y</label>{num(selPin.y, (v) => setPin(selPin.name, { y: v }))}</div>
            </fieldset>
          )}
          {p && (
            <fieldset className="groupbox" data-testid="se-prim-props">
              <legend>{t(p.t === 'text' ? 'Text' : 'Shape')}: {p.t}</legend>
              {p.t === 'text' ? (
                <>
                  <div className="form-row"><label>{t('Text')}</label><input className="classic-input" data-testid="se-text" value={p.text} onBlur={() => { typing.current = false; }} onChange={(e) => typed(() => setPrim(i, { text: e.target.value }))} /></div>
                  <div className="form-row"><label>{t('Size')}</label>{num(p.size ?? 20, (v) => setPrim(i, { size: Math.max(6, v) }), 2, 6)}
                    <select className="classic-input" value={p.anchor ?? 'start'} onChange={(e) => edit(() => setPrim(i, { anchor: e.target.value as 'start' | 'middle' | 'end' }))}>
                      <option value="start">{t('Left')}</option><option value="middle">{t('Centre')}</option><option value="end">{t('Right')}</option>
                    </select></div>
                  <div className="form-row"><label>{t('Font')}</label>
                    <select className="classic-input" value={p.font ?? ''} onChange={(e) => edit(() => setPrim(i, { font: e.target.value || undefined }))}>
                      {FONTS.map((f) => <option key={f} value={f}>{f || t('Default')}</option>)}
                    </select>
                    <label style={{ width: 'auto' }}><input type="checkbox" checked={!!p.bold} onChange={(e) => edit(() => setPrim(i, { bold: e.target.checked }))} /> B</label>
                    <label style={{ width: 'auto' }}><input type="checkbox" checked={!!p.italic} onChange={(e) => edit(() => setPrim(i, { italic: e.target.checked }))} /> I</label></div>
                  {colorRow(t('Colour'), p.color, '#334155', (v) => setPrim(i, { color: v }))}
                </>
              ) : (
                <>
                  {colorRow(t('Outline'), p.stroke, '#20262e', (v) => setPrim(i, { stroke: v }))}
                  <div className="form-row"><label>{t('Width')}</label>{num(p.sw ?? 2.2, (v) => setPrim(i, { sw: Math.max(0.5, v) }), 0.5, 0.5)}</div>
                  {(p.t === 'rect' || p.t === 'circle' || p.t === 'ellipse' || (p.t === 'poly' && p.close !== false)) && colorRow(t('Fill'), p.fill, '#fffdf7', (v) => setPrim(i, { fill: v }), true)}
                  {p.t === 'rect' && <div className="form-row"><label>{t('Corner radius')}</label>{num(p.r ?? 0, (v) => setPrim(i, { r: Math.max(0, v) }), 2, 0)}</div>}
                  {p.t === 'arc' && (
                    <>
                      <div className="form-row"><label>{t('Radius')}</label>{num(p.r, (v) => setPrim(i, { r: Math.max(1, v) }), 5, 1)}</div>
                      <div className="form-row"><label>{t('From °')}</label>{num(p.a1, (v) => setPrim(i, { a1: v }), 15)}<label>{t('To °')}</label>{num(p.a2, (v) => setPrim(i, { a2: v }), 15)}</div>
                    </>
                  )}
                  {p.t === 'poly' && <div className="form-row"><label /><label style={{ width: 'auto' }}><input type="checkbox" checked={p.close !== false} onChange={(e) => edit(() => setPrim(i, { close: e.target.checked, fill: e.target.checked ? p.fill ?? '#fffdf7' : p.fill }))} /> {t('Closed')}</label></div>}
                </>
              )}
            </fieldset>
          )}
          <fieldset className="groupbox">
            <legend>{t('Pins')} ({pins.length})</legend>
            <div className="pin-list-classic">
              {pins.map((pn) => <div key={pn.name} style={{ cursor: 'pointer', fontWeight: sel?.k === 'pin' && sel.name === pn.name ? 700 : 400 }} onClick={() => setSel({ k: 'pin', name: pn.name })}><span>{pn.name}</span><em>{pn.dir}</em></div>)}
            </div>
          </fieldset>
          <p className="muted" style={{ fontSize: 11 }}>{t('Tools: V select, L line, R rectangle, E ellipse, A arc, P polygon, T text, N pin. Delete removes, arrows move, Ctrl+Z undo.')}</p>
        </div>
      </div>
    </ClassicDialog>
  );
}
