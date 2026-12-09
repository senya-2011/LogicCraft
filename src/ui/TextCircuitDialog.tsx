import React, { useMemo, useState } from 'react';
import { ClassicDialog } from './ClassicDialog';
import { t } from '../i18n';
import { compileCircuit } from '../core/text/lang';
import { evalNetlist, lowerSheet } from '../core/mc/lower';
import { BUILTIN_MAP } from '../core/parts/library';
import type { Project } from '../core/model';

const HELP = `circuit full adder
in a, b, cin            # switches (in a = 1: starts on), button x: push button
out sum, cout           # probes
sum  = a ^ b ^ cin      # ~ not   & and   ^ xor   | or
cout = (a & b) | (cin & (a ^ b))
# functions: and or xor nand nor xnor not buf (any number of arguments)
# a signal may be used before it is defined: q = nor(r, qn)  qn = nor(s, q)  is a latch`;

export function TextCircuitDialog({
  initial,
  fromSheet,
  onDrawHere,
  onDrawNew,
  onSave,
  onClose,
}: {
  initial: string;
  fromSheet: () => { text: string; warnings: string[] };
  onDrawHere: (p: Project, text: string) => void;
  onDrawNew: (p: Project, text: string) => void;
  onSave: (text: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial || HELP);
  const [msg, setMsg] = useState('');
  const [toggled, setToggled] = useState<Record<string, 0 | 1>>({});
  const compiled = useMemo(() => compileCircuit(text), [text]);
  const sim = useMemo(() => {
    if (!compiled.project || compiled.errors.length) return null;
    const nl = lowerSheet(compiled.project.sheets[0], BUILTIN_MAP, { tiles: false });
    if (nl.errors.length) return { errors: nl.errors, outs: [] as { name: string; v: number }[], cells: 0, stable: true };
    const init = new Map(nl.inputs.map((i) => [i.id, (i.kind === 'block' ? i.initial : (toggled[i.name] ?? i.initial)) as 0 | 1]));
    const ev = evalNetlist(nl, init);
    return { errors: [] as string[], outs: nl.outputs.map((o) => ({ name: o.name, v: ev.v[o.net] })), cells: nl.gates.length, stable: ev.stable };
  }, [compiled, toggled]);
  const ins = compiled.inputs;
  const val = (name: string, initial: 0 | 1) => toggled[name] ?? initial;
  const lamp = (on: boolean): React.CSSProperties => ({ display: 'inline-block', width: 14, height: 14, borderRadius: 7, border: '1px solid #000', background: on ? '#ffd23a' : '#555', marginRight: 6, verticalAlign: 'middle' });
  const ok = !!compiled.project && !compiled.errors.length;
  return (
    <ClassicDialog
      title={t('Circuit text')}
      width={920}
      onClose={onClose}
      buttons={
        <>
          <button className="win-btn" onClick={() => { const r = fromSheet(); setText(r.text); setToggled({}); setMsg(r.warnings.join(' ')); }}>{t('From this sheet')}</button>
          <button className="win-btn" onClick={() => onSave(text)}>{t('Save text...')}</button>
          <button className="win-btn" disabled={!ok} onClick={() => ok && onDrawHere(compiled.project!, text)}>{t('Draw on this sheet')}</button>
          <button className="win-btn default" disabled={!ok} onClick={() => ok && onDrawNew(compiled.project!, text)}>{t('Draw in a new tab')}</button>
          <button className="win-btn" onClick={onClose}>{t('Close')}</button>
        </>
      }
    >
      <div style={{ display: 'flex', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <textarea
            value={text}
            spellCheck={false}
            onChange={(e) => setText(e.target.value)}
            style={{ width: '100%', height: 360, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 13, resize: 'none', boxSizing: 'border-box', tabSize: 2 }}
          />
          <div style={{ marginTop: 6, minHeight: 54, fontSize: 12, color: '#a00' }}>
            {compiled.errors.slice(0, 4).map((e, k) => (
              <div key={k}>{t('Line')} {e.line}: {e.message}</div>
            ))}
            {sim?.errors.map((e, k) => <div key={`s${k}`}>{e}</div>)}
            {msg && <div style={{ color: '#664' }}>{msg}</div>}
          </div>
        </div>
        <div style={{ width: 250, fontSize: 13 }}>
          <b>{t('Simulation')}</b>
          {ok && sim ? (
            <>
              <div style={{ margin: '8px 0 4px' }}>{t('Inputs (click to switch)')}</div>
              {ins.map((i) => (
                <div key={i.name}>
                  <button className="win-btn" style={{ minWidth: 56, background: val(i.name, i.initial) ? '#cfe8c8' : undefined }} onClick={() => setToggled((m) => ({ ...m, [i.name]: val(i.name, i.initial) ? 0 : 1 }))}>
                    {i.name} = {val(i.name, i.initial)}
                  </button>
                </div>
              ))}
              <div style={{ margin: '10px 0 4px' }}>{t('Outputs')}</div>
              {sim.outs.map((o) => (
                <div key={o.name}>
                  <span style={lamp(!!o.v)} />
                  {o.name} = {o.v}
                </div>
              ))}
              <div style={{ marginTop: 10, color: '#555' }}>
                {t('NOR cells for Minecraft (before optimising)')}: {sim.cells}
                {!sim.stable && <div>{t('The circuit does not settle (it oscillates).')}</div>}
              </div>
            </>
          ) : (
            <div style={{ color: '#777', marginTop: 8 }}>{t('Fix the errors to simulate.')}</div>
          )}
        </div>
      </div>
    </ClassicDialog>
  );
}
