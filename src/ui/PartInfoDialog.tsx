import React, { useState } from 'react';
import type { PartDef, PartInstance } from '../core/model';
import { t } from '../i18n';
import { ClassicDialog } from './ClassicDialog';

export function PartInfoDialog({ part, def, onClose, onApply, onPushInto, onExpand, onEditSymbol }: { part: PartInstance; def?: PartDef; onClose: () => void; onApply: (patch: Partial<PartInstance>) => void; onPushInto?: () => void; onExpand?: () => void; onEditSymbol?: () => void }) {
  const [refName, setRef] = useState(part.ref);
  const [label, setLabel] = useState(part.label ?? '');
  const [value, setValue] = useState(part.props.value ?? '');
  const [portName, setPortName] = useState(part.props.name ?? '');
  const [showName, setShowName] = useState(part.props.showRef === '1');
  const [hideAfterRename, setHideAfterRename] = useState(false);
  const [freq, setFreq] = useState(part.props.freq ?? '');
  const [fill, setFill] = useState(part.props.fill ?? '');
  const [stroke, setStroke] = useState(part.props.stroke ?? '');
  const [color, setColor] = useState(part.props.color ?? '');
  const [scale, setScale] = useState(String(Math.round(Number(part.props.scale || 1) * 100)));
  const kind = def?.behavior.kind;
  const lit = kind === 'led' || kind === 'sevenseg' || kind === 'hexdisplay' || kind === 'ascii';

  return (
    <ClassicDialog
      title={t("Part Info")}
      width={440}
      onClose={onClose}
      buttons={
        <>
          <button className="win-btn" onClick={onClose}>{t('Cancel')}</button>
          <button className="win-btn default" onClick={() => { 
            const props: Record<string, string> = { ...part.props, value, freq };
            if (def?.behavior.kind === 'port') props.name = portName.trim();
            // naming a part (changing its name) makes the name visible; the checkbox can hide it again
            if (showName || (refName !== part.ref && !hideAfterRename)) props.showRef = '1';
            else delete props.showRef;
            const put = (k: string, v: string) => { if (v) props[k] = v; else delete props[k]; };
            put('fill', fill); put('stroke', stroke); put('color', color);
            const pct = Math.min(600, Math.max(20, Number(scale) || 100));
            put('scale', pct === 100 ? '' : String(pct / 100));
            if (!props.value && kind !== 'clock' && kind !== 'switch' && kind !== 'keyboard' && kind !== 'const') delete props.value;
            if (!props.freq) delete props.freq;
            onApply({ ref: refName, label: label || undefined, props }); onClose();
          }}>{t('OK')}</button>
        </>
      }
    >
      <fieldset className="groupbox">
        <legend>Part</legend>
        <div className="form-row"><label>{t('Type')}</label><div className="form-value">{def?.name ?? part.defId}</div></div>
        {def?.inner && (
          <div className="form-row">
            <label>{t('Inside')}</label>
            <button type="button" className="win-btn" onClick={() => { onClose(); onPushInto?.(); }}>{t('Open inside')}</button>
            <button type="button" className="win-btn" onClick={() => { onClose(); onExpand?.(); }}>{t('Expand into circuit')}</button>
          </div>
        )}
        {def && onEditSymbol && <div className="form-row"><label>{t('Symbol')}</label><button type="button" className="win-btn" data-testid="edit-symbol" onClick={() => { onClose(); onEditSymbol(); }}>{t('Edit symbol…')}</button></div>}
        {def?.behavior.kind === 'port' && (
          <div className="form-row"><label>{t('Port name')}</label><input className="classic-input" autoFocus value={portName} onChange={(e) => setPortName(e.target.value)} /></div>
        )}
        <div className="form-row"><label>{t('Reference')}</label><input className="classic-input" value={refName} onChange={(e) => { setRef(e.target.value); if (e.target.value !== part.ref) setShowName(true); }} /></div>
        <div className="form-row"><label /><label style={{ width: 'auto', flex: 1 }}><input type="checkbox" checked={showName} onChange={(e) => { setShowName(e.target.checked); setHideAfterRename(!e.target.checked); }} /> {t('Show the name next to the part')}</label></div>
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
        <legend>{t('Appearance')}</legend>
        <div className="form-row"><label>{t('Size, %')}</label>
          <input className="classic-input" type="number" min={20} max={600} step={10} value={scale} onChange={(e) => setScale(e.target.value)} />
          {[50, 100, 150, 200, 300].map((n) => <button key={n} type="button" className="win-btn" style={{ minWidth: 36 }} onClick={() => setScale(String(n))}>{n}</button>)}
        </div>
        <ColorRow label={t('Fill')} value={fill} fallback="#fffdf7" onChange={setFill} />
        <ColorRow label={t('Outline')} value={stroke} fallback="#20262e" onChange={setStroke} />
        {lit && <ColorRow label={t('Display color')} value={color} fallback="#ef4444" onChange={setColor} />}
        <div className="form-row"><label /><div className="form-value" style={{ opacity: 0.7 }}>{t('Defaults are used in exported .cct files')}</div></div>
      </fieldset>
      <fieldset className="groupbox">
        <legend>Pins</legend>
        <div className="pin-list-classic">
          {(def?.pins ?? []).map((p) => <div key={p.name}><span>{p.name}</span><em>{p.dir}</em></div>)}
        </div>
      </fieldset>
    </ClassicDialog>
  );
}

const SWATCHES = ['#ef4444', '#f59e0b', '#facc15', '#22c55e', '#22d3ee', '#3b82f6', '#a855f7', '#e5e7eb', '#111827'];

function ColorRow({ label, value, fallback, onChange }: { label: string; value: string; fallback: string; onChange: (v: string) => void }) {
  return (
    <div className="form-row">
      <label>{label}</label>
      <input type="color" value={value || fallback} onChange={(e) => onChange(e.target.value)} style={{ width: 34, height: 22, padding: 0 }} />
      {SWATCHES.map((c) => <button key={c} type="button" className="color-swatch" style={{ background: c }} onClick={() => onChange(c)} />)}
      <button type="button" className="win-btn" style={{ minWidth: 52 }} onClick={() => onChange('')}>{t('Default')}</button>
    </div>
  );
}
