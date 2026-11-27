import React, { useState } from 'react';
import type { PartDef, PartInstance } from '../core/model';
import { t } from '../i18n';
import { ClassicDialog } from './ClassicDialog';

export function PartInfoDialog({ part, def, onClose, onApply }: { part: PartInstance; def?: PartDef; onClose: () => void; onApply: (patch: Partial<PartInstance>) => void }) {
  const [refName, setRef] = useState(part.ref);
  const [label, setLabel] = useState(part.label ?? '');
  const [value, setValue] = useState(part.props.value ?? '');
  const [freq, setFreq] = useState(part.props.freq ?? '');

  return (
    <ClassicDialog
      title={t("Part Info")}
      width={440}
      onClose={onClose}
      buttons={
        <>
          <button className="win-btn" onClick={onClose}>{t('Cancel')}</button>
          <button className="win-btn default" onClick={() => { onApply({ ref: refName, label: label || undefined, props: { ...part.props, value, freq } }); onClose(); }}>{t('OK')}</button>
        </>
      }
    >
      <fieldset className="groupbox">
        <legend>Part</legend>
        <div className="form-row"><label>{t('Type')}</label><div className="form-value">{def?.name ?? part.defId}</div></div>
        <div className="form-row"><label>{t('Reference')}</label><input className="classic-input" value={refName} onChange={(e) => setRef(e.target.value)} /></div>
        <div className="form-row"><label>{t('Value / label')}</label><input className="classic-input" value={label} onChange={(e) => setLabel(e.target.value)} /></div>
      </fieldset>
      <fieldset className="groupbox">
        <legend>Position</legend>
        <div className="form-row"><label>{t('X')}</label><input className="classic-input" value={part.x} readOnly /></div>
        <div className="form-row"><label>{t('Y')}</label><input className="classic-input" value={part.y} readOnly /></div>
        <div className="form-row"><label>{t('Orientation')}</label><div className="form-value">{part.rotation}°{part.mirror ? ' mirrored' : ''}</div></div>
      </fieldset>
      {(def?.behavior.kind === 'clock' || def?.behavior.kind === 'switch' || def?.behavior.kind === 'keyboard' || def?.behavior.kind === 'const') && (
        <fieldset className="groupbox">
          <legend>Simulation</legend>
          {def.behavior.kind === 'clock' && <div className="form-row"><label>{t('Frequency Hz')}</label><input className="classic-input" value={freq} onChange={(e) => setFreq(e.target.value)} /></div>}
          <div className="form-row"><label>{t('Value')}</label><input className="classic-input" value={value} onChange={(e) => setValue(e.target.value)} /></div>
        </fieldset>
      )}
      <fieldset className="groupbox">
        <legend>Pins</legend>
        <div className="pin-list-classic">
          {(def?.pins ?? []).map((p) => <div key={p.name}><span>{p.name}</span><em>{p.dir}</em></div>)}
        </div>
      </fieldset>
    </ClassicDialog>
  );
}
