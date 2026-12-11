import React, { useState } from 'react';
import { t } from '../i18n';

interface Box { x: number; y: number; w: number; h: number }
interface WinState { box: Box; max: boolean; prev?: Box }
const memo = new Map<string, WinState>();
type Snap = 'left' | 'right' | 'top' | null;

/**
 * A window that floats above the application without blocking it: drag by the title (it snaps to the screen edges
 * like in Windows: a preview shows where it will stick), resize from any edge or corner, maximize with the button or a double click.
 */
export function FloatingWindow({ title, children, buttons, onClose, memoKey, minWidth = 520, minHeight = 380 }: { title: string; children: React.ReactNode; buttons?: React.ReactNode; onClose: () => void; memoKey: string; minWidth?: number; minHeight?: number }) {
  const vw = () => window.innerWidth;
  const vh = () => window.innerHeight;
  const [state, setState] = useState<WinState>(() => memo.get(memoKey) ?? (() => {
    const w = Math.min(920, vw() - 16);
    const h = Math.min(620, vh() - 60);
    return { box: { x: Math.round((vw() - w) / 2), y: 36, w, h }, max: false };
  })());
  const [snap, setSnap] = useState<Snap>(null);
  const set = (s: WinState) => { memo.set(memoKey, s); setState(s); };
  const { box, max } = state;
  const snapBox = (s: Exclude<Snap, null>): Box => s === 'top' ? { x: 0, y: 0, w: vw(), h: vh() } : { x: s === 'left' ? 0 : Math.ceil(vw() / 2), y: 0, w: Math.floor(vw() / 2), h: vh() };
  /** the size a docked or maximized window goes back to when it is pulled away */
  const normal = (): Box => state.prev ?? { x: box.x, y: box.y, w: Math.min(box.w, 920), h: Math.min(box.h, 620) };

  const drag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const docked = max || state.prev;
    const n = normal();
    const x0 = e.clientX, y0 = e.clientY;
    let b0: Box = box;
    if (docked) b0 = { ...n, x: Math.round(e.clientX - n.w * ((e.clientX - box.x) / Math.max(1, box.w))), y: Math.min(box.y, 8) };
    let last = b0;
    let pending: Snap = null;
    let started = !docked;
    const move = (m: PointerEvent) => {
      if (!started && Math.abs(m.clientX - x0) + Math.abs(m.clientY - y0) < 4) return;
      started = true;
      const base = docked ? { ...b0, x: b0.x + (m.clientX - x0), y: b0.y + (m.clientY - y0) } : { ...b0, x: b0.x + m.clientX - x0, y: b0.y + m.clientY - y0 };
      last = { ...base, x: Math.min(vw() - 80, Math.max(80 - base.w, base.x)), y: Math.min(vh() - 24, Math.max(0, base.y)) };
      pending = m.clientX <= 6 ? 'left' : m.clientX >= vw() - 6 ? 'right' : m.clientY <= 6 ? 'top' : null;
      setSnap(pending);
      setState({ box: last, max: false });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setSnap(null);
      if (!started) return;
      if (pending === 'top') set({ box: last, max: true, prev: undefined });
      else if (pending) set({ box: snapBox(pending), max: false, prev: last });
      else set({ box: last, max: false });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /** resize from an edge or a corner; l/r/t/b say which sides move */
  const resize = (sides: { l?: boolean; r?: boolean; t?: boolean; b?: boolean }) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY, b0 = box;
    let last = b0;
    const move = (m: PointerEvent) => {
      const dx = m.clientX - x0, dy = m.clientY - y0;
      let { x, y, w, h } = b0;
      if (sides.r) w = Math.max(minWidth, Math.min(vw() - b0.x, b0.w + dx));
      if (sides.l) { w = Math.max(minWidth, Math.min(b0.x + b0.w, b0.w - dx)); x = b0.x + b0.w - w; }
      if (sides.b) h = Math.max(minHeight, Math.min(vh() - b0.y, b0.h + dy));
      if (sides.t) { h = Math.max(minHeight, Math.min(b0.y + b0.h, b0.h - dy)); y = b0.y + b0.h - h; }
      last = { x, y, w, h };
      setState({ box: last, max: false });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); set({ box: last, max: false }); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const toggleMax = () => (max ? set({ box: normal(), max: false }) : set({ box, max: true, prev: state.prev ?? box }));
  const full = max ? { x: 0, y: 0, w: vw(), h: vh() } : box;
  const style: React.CSSProperties = { position: 'fixed', left: full.x, top: full.y, width: full.w, height: full.h, maxHeight: 'none', zIndex: 400 };
  const edge = (cursor: string, pos: React.CSSProperties, sides: Parameters<typeof resize>[0]) => (
    <div style={{ position: 'absolute', cursor, zIndex: 3, ...pos }} onPointerDown={resize(sides)} />
  );
  const sb = snap ? snapBox(snap) : null;
  return (
    <>
      {sb && <div style={{ position: 'fixed', left: sb.x + 4, top: sb.y + 4, width: sb.w - 8, height: sb.h - 8, zIndex: 399, background: 'rgba(0, 80, 200, 0.18)', border: '2px solid rgba(0, 80, 200, 0.7)', pointerEvents: 'none' }} />}
      <div className="win-dialog" data-floating style={style}>
        <div className="win-title" onPointerDown={drag} onDoubleClick={toggleMax} style={{ cursor: 'move', userSelect: 'none' }}>
          <span>{title}</span>
          <button className="win-close" style={{ marginRight: 2 }} title={max ? t('Restore') : t('Maximize')} onClick={toggleMax}>{max ? '❐' : '□'}</button>
          <button className="win-close" title={t('Close')} onClick={onClose}>×</button>
        </div>
        <div className="win-body" style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>{children}</div>
        {buttons && <div className="win-buttons">{buttons}</div>}
        {!max && (
          <>
            {edge('ew-resize', { left: 0, top: 8, bottom: 8, width: 6 }, { l: true })}
            {edge('ew-resize', { right: 0, top: 8, bottom: 8, width: 6 }, { r: true })}
            {edge('ns-resize', { top: 0, left: 8, right: 8, height: 6 }, { t: true })}
            {edge('ns-resize', { bottom: 0, left: 8, right: 8, height: 6 }, { b: true })}
            {edge('nwse-resize', { left: 0, top: 0, width: 12, height: 12 }, { l: true, t: true })}
            {edge('nesw-resize', { right: 0, top: 0, width: 12, height: 12 }, { r: true, t: true })}
            {edge('nesw-resize', { left: 0, bottom: 0, width: 12, height: 12 }, { l: true, b: true })}
            {edge('nwse-resize', { right: 0, bottom: 0, width: 12, height: 12 }, { r: true, b: true })}
          </>
        )}
      </div>
    </>
  );
}
