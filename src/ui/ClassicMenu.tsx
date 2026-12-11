import React, { useEffect, useRef, useState } from 'react';
import type { MenuDef, MenuEntry } from './menuData';
import { t, useLang } from '../i18n';

function Label({ text }: { text: string }) {
  const i = text.indexOf('&');
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <u>{text[i + 1]}</u>
      {text.slice(i + 2)}
    </>
  );
}

function splitShortcut(text: string): { label: string; shortcut?: string } {
  const [a, b] = text.split('\t');
  return { label: a, shortcut: b };
}

export function ClassicMenu({ menus, onAction, canUndo, canRedo, checks = {}, disabledIds, onItemContext, right }: { right?: React.ReactNode; onItemContext?: (id: string) => void; menus: MenuDef[]; onAction: (id: string) => void; canUndo: boolean; canRedo: boolean; checks?: Record<string, boolean>; disabledIds?: Set<string> }) {
  useLang();
  const [open, setOpen] = useState<number | null>(null);
  const [ctx, setCtx] = useState<{ id: string; x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open === null) return;
    const close = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest?.('.recent-ctx')) return;
      if (!ref.current?.contains(e.target as Node)) setOpen(null);
      setCtx(null);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  const disabled = (id: string) => (id === 'edit.undo' && !canUndo) || (id === 'edit.redo' && !canRedo) || !!disabledIds?.has(id) || id.startsWith('stub:T-002');

  return (
    <div className="menubar" ref={ref}>
      {menus.map((m, i) => (
        <div
          className={`menu ${open === i ? 'open' : ''}`}
          key={m.label}
          onMouseEnter={() => open !== null && setOpen(i)}
        >
          <button className="menu-title" onClick={() => setOpen(open === i ? null : i)}>
            <Label text={t(m.label)} />
          </button>
          {open === i && (
            <div className="dropdown">
              {m.entries.map((e, j) =>
                (e as { sep?: true }).sep ? (
                  <div className="menu-sep" key={`s${j}`} />
                ) : (
                  <button
                    key={(e as { id: string }).id}
                    className="menu-item"
                    onContextMenu={(ev) => { ev.preventDefault(); const id = (e as { id: string }).id; if (onItemContext && /^file\.recent\.\d+$/.test(id)) setCtx({ id, x: ev.clientX, y: ev.clientY }); }}
                    title={(e as { id: string }).id.startsWith('file.recent.') && !(e as { id: string }).id.endsWith('none') ? t('Right-click: remove from recent') : undefined}
                    disabled={disabled((e as { id: string }).id) || !!(e as { disabled?: boolean }).disabled}
                    onClick={() => {
                      setOpen(null);
                      onAction((e as { id: string }).id);
                    }}
                  >
                    <span className="menu-check">{(e as { icon?: string }).icon ? <img className="menu-icon" src={(e as { icon?: string }).icon} alt="" /> : checks[(e as { id: string }).id] ? '✓' : ''}</span>
                    <span className="menu-label">
                      <Label text={t(splitShortcut((e as { label: string }).label).label)} />
                    </span>
                    <span className="menu-shortcut">{splitShortcut((e as { label: string }).label).shortcut ?? (e as { shortcut?: string }).shortcut ?? ''}</span>
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
      {right && <div className="menubar-right">{right}</div>}
      {ctx && (
        <div className="context-menu recent-ctx" style={{ position: 'fixed', left: ctx.x, top: ctx.y, zIndex: 900 }}>
          <button onClick={() => { onItemContext?.(ctx.id); setCtx(null); setOpen(null); }}>{t('Remove from recent')}</button>
        </div>
      )}
    </div>
  );
}
