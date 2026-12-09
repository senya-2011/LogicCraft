import React, { useEffect, useState } from 'react';

export function ClassicDialog({ title, children, onClose, width = 420, buttons, resizable }: { title: string; children: React.ReactNode; onClose: () => void; width?: number; buttons?: React.ReactNode; resizable?: { height: number; minWidth: number; minHeight: number } }) {
  const [max, setMax] = useState(false);
  const [size, setSize] = useState({ w: width, h: resizable?.height ?? 0 });
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="dialog-shade">
      <div className="win-dialog" style={resizable ? (max ? { width: 'calc(100vw - 8px)', height: 'calc(100vh - 8px)', maxHeight: 'none', position: 'relative' } : { width: size.w, height: size.h, maxWidth: '98vw', position: 'relative' }) : { width }}>
        <div className="win-title">
          <span>{title}</span>
          {resizable && <button className="win-close" style={{ marginRight: 2 }} title={max ? 'Restore' : 'Maximize'} onClick={() => setMax((m) => !m)}>{max ? '❐' : '□'}</button>}
          <button className="win-close" onClick={onClose}>×</button>
        </div>
        <div className="win-body" style={resizable ? { flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' } : undefined}>{children}</div>
        {buttons && <div className="win-buttons">{buttons}</div>}
        {resizable && !max && (
          <div
            title="⇲"
            style={{ position: 'absolute', right: 0, bottom: 0, width: 16, height: 16, cursor: 'nwse-resize', background: 'linear-gradient(135deg, transparent 50%, #808080 50%, #808080 58%, transparent 58%, transparent 70%, #808080 70%, #808080 78%, transparent 78%)' }}
            onPointerDown={(e) => {
              e.preventDefault();
              const x0 = e.clientX, y0 = e.clientY, w0 = size.w, h0 = size.h;
              const move = (m: PointerEvent) => setSize({
                w: Math.min(window.innerWidth - 8, Math.max(resizable.minWidth, w0 + (m.clientX - x0) * 2)),
                h: Math.min(window.innerHeight - 8, Math.max(resizable.minHeight, h0 + (m.clientY - y0) * 2)),
              });
              const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
              window.addEventListener('pointermove', move);
              window.addEventListener('pointerup', up);
            }}
          />
        )}
      </div>
    </div>
  );
}
