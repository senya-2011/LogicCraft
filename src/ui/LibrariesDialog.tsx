import { useState } from 'react';
import { t } from '../i18n';
import type { PartLibrary } from '../core/libraries';
import type { PartDef } from '../core/model';
import { ClassicDialog } from './ClassicDialog';
import { PartThumb } from './PartThumb';

/** User libraries: create, import, export, rename, delete, edit the parts' names and descriptions */
export function LibrariesDialog({
  libs,
  onChange,
  onImport,
  onExport,
  onOpenInside,
  onClose,
}: {
  libs: PartLibrary[];
  onChange: (libs: PartLibrary[]) => void;
  onImport: () => void;
  onExport: (lib: PartLibrary) => void;
  onOpenInside: (lib: PartLibrary, def: PartDef) => void;
  onClose: () => void;
}) {
  const [sel, setSel] = useState<string | null>(libs[0]?.id ?? null);
  const lib = libs.find((l) => l.id === sel) ?? null;
  const patchLib = (id: string, f: (l: PartLibrary) => PartLibrary) => onChange(libs.map((l) => (l.id === id ? f(l) : l)));
  const patchPart = (id: string, partId: string, f: (d: PartDef) => PartDef) => patchLib(id, (l) => ({ ...l, parts: l.parts.map((p) => (p.id === partId ? f(p) : p)), updatedAt: new Date().toISOString() }));
  const [creating, setCreating] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const make = () => {
    const name = (creating ?? '').trim();
    if (!name) return;
    const id = `lib_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const ts = new Date().toISOString();
    onChange([...libs, { format: 'logiccraft-lib', version: 1, id, name, parts: [], createdAt: ts, updatedAt: ts }]);
    setSel(id);
    setCreating(null);
  };
  const del = () => {
    if (!lib) return;
    onChange(libs.filter((l) => l.id !== lib.id));
    setSel(libs.find((l) => l.id !== lib.id)?.id ?? null);
    setConfirmDel(false);
  };
  return (
    <ClassicDialog title={t('Libraries')} width={720} onClose={onClose} buttons={<button className="win-btn default" onClick={onClose}>{t('Close')}</button>}>
      <div className="libmgr">
        <div className="libmgr-left">
          <div className="libmgr-list">
            {libs.map((l) => (
              <button key={l.id} className={`lib-item ${l.id === sel ? 'active' : ''}`} onClick={() => setSel(l.id)}>
                {l.name} <small>({l.parts.length})</small>
              </button>
            ))}
            {!libs.length && <div className="lib-empty">{t('No libraries yet')}</div>}
          </div>
          {creating !== null ? (
            <div className="libmgr-new">
              <input className="classic-input" autoFocus onFocus={(e) => e.target.select()} placeholder={t('Library name')} value={creating} onChange={(e) => setCreating(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') make(); if (e.key === 'Escape') { e.stopPropagation(); setCreating(null); } }} />
              <button className="win-btn" disabled={!creating.trim()} onClick={make}>{t('Create')}</button>
              <button className="win-btn" onClick={() => setCreating(null)}>{t('Cancel')}</button>
            </div>
          ) : (
            <div className="libmgr-btns">
              <button className="win-btn" onClick={() => setCreating('My library')}>{t('New…')}</button>
              <button className="win-btn" onClick={onImport}>{t('Import…')}</button>
            </div>
          )}
        </div>
        <div className="libmgr-right">
          {lib ? (
            <>
              <div className="form-row"><label>{t('Name')}</label><input className="classic-input" value={lib.name} onChange={(e) => patchLib(lib.id, (l) => ({ ...l, name: e.target.value }))} /></div>
              <div className="form-row"><label>{t('Description')}</label><input className="classic-input" value={lib.description ?? ''} onChange={(e) => patchLib(lib.id, (l) => ({ ...l, description: e.target.value }))} /></div>
              <div className="libmgr-parts">
                {lib.parts.map((p) => (
                  <div className="libmgr-part" key={p.id}>
                    <PartThumb def={p} width={64} height={44} />
                    <div className="libmgr-part-fields">
                      <input className="classic-input" value={p.name} onChange={(e) => patchPart(lib.id, p.id, (d) => ({ ...d, name: e.target.value, body: d.body.kind === 'rect' ? { ...d.body, label: e.target.value } : d.body }))} />
                      <input className="classic-input" placeholder={t('Description')} value={p.description ?? ''} onChange={(e) => patchPart(lib.id, p.id, (d) => ({ ...d, description: e.target.value }))} />
                    </div>
                    <div className="libmgr-part-btns">
                      <button className="win-btn" onClick={() => onOpenInside(lib, p)}>{t('Open inside')}</button>
                      <button className="win-btn" onClick={() => patchLib(lib.id, (l) => ({ ...l, parts: l.parts.filter((x) => x.id !== p.id) }))}>{t('Delete')}</button>
                    </div>
                  </div>
                ))}
                {!lib.parts.length && <div className="lib-empty">{t('No parts. Draw a circuit with Port parts and use Schematic → New Part from Circuit.')}</div>}
              </div>
              <div className="libmgr-btns">
                <button className="win-btn" onClick={() => onExport(lib)}>{t('Export .lclib…')}</button>
                {confirmDel ? (
                  <>
                    <span className="libmgr-confirm">{t('Delete library')} “{lib.name}”? {t('Projects that already use its parts keep working.')}</span>
                    <button className="win-btn" onClick={del}>{t('Delete')}</button>
                    <button className="win-btn" onClick={() => setConfirmDel(false)}>{t('Cancel')}</button>
                  </>
                ) : (
                  <button className="win-btn" onClick={() => setConfirmDel(true)}>{t('Delete library')}</button>
                )}
              </div>
            </>
          ) : (
            <div className="lib-empty">
              {t('Create a library or import a .lclib file.')}
              <br />
              {t('To make a part: draw a circuit with Port In / Port Out parts, then Schematic → New Part from Circuit… (it can create the library for you).')}
            </div>
          )}
        </div>
      </div>
    </ClassicDialog>
  );
}
