import React, { useEffect } from 'react';

export function ClassicDialog({ title, children, onClose, width = 420, buttons }: { title: string; children: React.ReactNode; onClose: () => void; width?: number; buttons?: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="dialog-shade">
      <div className="win-dialog" style={{ width }}>
        <div className="win-title">
          <span>{title}</span>
          <button className="win-close" onClick={onClose}>×</button>
        </div>
        <div className="win-body">{children}</div>
        {buttons && <div className="win-buttons">{buttons}</div>}
      </div>
    </div>
  );
}
