import React, { useState } from 'react';
import { t } from '../i18n';

interface Box { x: number; y: number; w: number; h: number }
const memo = new Map<string, { box: Box; max: boolean }>();

/** a window that floats above the application without blocking it: drag by the title, resize by the corner, maximize, dock to a side */
export function FloatingWindow({ title, children, buttons, onClose, memoKey, minWidth = 560, minHeight = 380 }: { title: string; children: React.ReactNode; buttons?: React.ReactNode; onClose: () => void; memoKey: string; minWidth?: number; minHeight?: number }) {
  const vw = () => window.innerWidth;
  const vh = () => window.innerHeight;
  const [state, setState] = useState(() => memo.get(memoKey) ?? (() => {
    const w = Math.min(920, vw() - 16);
    const h = Math.min(620, vh() - 60);
    return { box: { x: Math.round((vw() - w) / 2), y: 36, w, h }, max: false };
  })());
  const set = (s: { box: Box; max: boolean }) => { memo.set(memoKey, s); setState(s); };
  const { box, max } = state;

  const drag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button') || max) return;
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, b0 = box;
    let last = b0;
    const move = (m: PointerEvent) => {
      last = { ...b0, x: Math.min(vw() - 80, Math.max(80 - b0.w, b0.x + m.clientX - x0)), y: Math.min(vh() - 24, Math.max(0, b0.y + m.clientY - y0)) };
      setState({ box: last, max: false });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const s = { ...last };
      if (Math.abs(s.x) < 16) s.x = 0; // stick to the edges
      if (Math.abs(s.x + s.w - vw()) < 16) s.x = vw() - s.w;
      if (s.y < 16) s.y = 0;
      set({ box: s, max: false });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const resize = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, b0 = box;
    let last = b0;
    const move = (m: PointerEvent) => {
      last = { ...b0, w: Math.min(vw() - b0.x, Math.max(minWidth, b0.w + m.clientX - x0)), h: Math.min(vh() - b0.y, Math.max(minHeight, b0.h + m.clientY - y0)) };
      setState({ box: last, max: false });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); set({ box: last, max: false }); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const dock = (side: 'left' | 'right') => {
    const w = Math.max(minWidth, Math.round(vw() * 0.42));
    set({ box: { x: side === 'left' ? 0 : vw() - w, y: 0, w, h: vh() }, max: false });
  };
  const style: React.CSSProperties = max
    ? { position: 'fixed', left: 0, top: 0, width: '100vw', height: '100vh', maxHeight: 'none', zIndex: 400 }
    : { position: 'fixed', left: box.x, top: box.y, width: box.w, height: box.h, maxHeight: 'none', zIndex: 400 };
  return (
    <div className="win-dialog" data-floating style={style}>
      <div className="win-title" onPointerDown={drag} onDoubleClick={() => set({ box, max: !max })} style={{ cursor: 'move', userSelect: 'none' }}>
        <span>{title}</span>
        <button className="win-close" style={{ marginRight: 2 }} title={t('Dock left')} onClick={() => dock('left')}>◧</button>
        <button className="win-close" style={{ marginRight: 2 }} title={t('Dock right')} onClick={() => dock('right')}>◨</button>
        <button className="win-close" style={{ marginRight: 2 }} title={max ? t('Restore') : t('Maximize')} onClick={() => set({ box, max: !max })}>{max ? '❐' : '□'}</button>
        <button className="win-close" title={t('Close')} onClick={onClose}>×</button>
      </div>
      <div className="win-body" style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>{children}</div>
      {buttons && <div className="win-buttons">{buttons}</div>}
      {!max && (
        <div
          style={{ position: 'absolute', right: 0, bottom: 0, width: 16, height: 16, cursor: 'nwse-resize', background: 'linear-gradient(135deg, transparent 50%, #808080 50%, #808080 58%, transparent 58%, transparent 70%, #808080 70%, #808080 78%, transparent 78%)' }}
          onPointerDown={resize}
        />
      )}
    </div>
  );
}
