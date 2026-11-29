import { useState } from 'react';
import { t } from '../i18n';
import type { PartLibrary } from '../core/libraries';
import type { PortInfo } from '../core/parts/subcircuit';
import { ClassicDialog } from './ClassicDialog';

const NEW = '__new__';

/** "New Part from Circuit": name, description and the library the part is saved to */
export function MakePartDialog({
  ports,
  libs,
  error,
  ioCount,
  onConvert,
  onCreate,
  onClose,
}: {
  ports: PortInfo[];
  libs: PartLibrary[];
  error?: string;
  /** switches + probes + LEDs on the sheet that could become ports */
  ioCount: number;
  onConvert: () => void;
  onCreate: (o: { name: string; description: string; libId: string | null; newLibName: string }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [libId, setLibId] = useState(libs[0]?.id ?? NEW);
  const [newLib, setNewLib] = useState('My library');
  const ok = name.trim().length > 0 && (libId !== NEW || newLib.trim().length > 0) && ports.length > 0;
  const go = () => ok && onCreate({ name: name.trim(), description: desc.trim(), libId: libId === NEW ? null : libId, newLibName: newLib.trim() });
  return (
    <ClassicDialog
      title={t('New Part from Circuit')}
      width={460}
      onClose={onClose}
      buttons={
        <>
          <button className="win-btn" onClick={onClose}>{t('Cancel')}</button>
          <button className="win-btn default" disabled={!ok} onClick={go}>{t('OK')}</button>
        </>
      }
    >
      {error && ports.length > 0 && <p style={{ color: '#800000', whiteSpace: 'pre-wrap' }}>{error}</p>}
      {ports.length === 0 && (
        <div className="makepart-help">
          <p><b>{t('The circuit has no ports yet.')}</b> {t('Ports are the inputs and outputs of the new part.')}</p>
          {ioCount > 0 && (
            <p>
              <button type="button" className="win-btn" style={{ minWidth: 0, padding: '0 10px' }} onClick={onConvert}>
                {t('Make ports from switches, probes and LEDs')} ({ioCount})
              </button>
              <br />
              <small>{t('Switches become inputs, probes and LEDs become outputs (named after their wires). You can rename them afterwards.')}</small>
            </p>
          )}
          <p><small>{t('Or add them by hand: palette → library "Ports" → Port In / Port Out; double-click a port and set its name.')}</small></p>
        </div>
      )}
      <fieldset className="groupbox">
        <legend>{t('Part')}</legend>
        <div className="form-row"><label>{t('Name')}</label><input className="classic-input" value={name} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} /></div>
        <div className="form-row"><label>{t('Description')}</label><input className="classic-input" value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
        <div className="form-row">
          <label>{t('Library')}</label>
          <select className="classic-input" value={libId} onChange={(e) => setLibId(e.target.value)}>
            {libs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            <option value={NEW}>{t('New library…')}</option>
          </select>
        </div>
        {libId === NEW && <div className="form-row"><label>{t('Library name')}</label><input className="classic-input" value={newLib} onChange={(e) => setNewLib(e.target.value)} /></div>}
      </fieldset>
      <fieldset className="groupbox">
        <legend>{t('Pins (from the Port parts)')}</legend>
        <div className="pin-list-classic">
          {ports.length ? ports.map((p) => <div key={p.name + p.y}><span>{p.name || '?'}</span><em>{p.dir === 'in' ? t('input (left)') : p.dir === 'out' ? t('output (right)') : t('bidirectional (right)')}</em></div>) : <div><em>{t('No ports yet')}</em></div>}
        </div>
      </fieldset>
    </ClassicDialog>
  );
}
