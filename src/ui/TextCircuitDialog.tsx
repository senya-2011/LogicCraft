import React, { useMemo, useState } from 'react';
import { ClassicDialog } from './ClassicDialog';
import { CodeEditor } from './CodeEditor';
import { getLang, t } from '../i18n';
import { trText } from '../core/text/messages';
import { trMc } from '../core/mc/messages';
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

const HELP_RU = `circuit полный сумматор
in a, b, cin            # переключатели (in a = 1: сразу включён), button x: кнопка
out sum, cout           # пробы (лампы)
sum  = a ^ b ^ cin      # ~ не   & и   ^ xor   | или
cout = (a & b) | (cin & (a ^ b))
# функции: and or xor nand nor xnor not buf (сколько угодно аргументов)
# сигнал можно использовать до определения: q = nor(r, qn)  qn = nor(s, q) - защёлка`;

const REF: [string, string][] = [
  ['circuit full adder', 'Title of the circuit (optional).'],
  ['in a, b, c', 'Switches: the inputs. "in a = 1" starts on.'],
  ['button go', 'A push button (on only while pressed).'],
  ['out sum, cout', 'Probes (lamps): the outputs. Every output must be defined.'],
  ['y = a & b', 'Defines the signal y. Any name: letters, digits, _ . [ ].'],
  ['out y = a | b', 'Declares the output y and defines it at once.'],
  ['~a   a & b   a ^ b   a | b', 'NOT, AND, XOR, OR. Strongest first: ~  &  ^  |. Use ( ) to group.'],
  ['and(a, b, c)  or(..)  xor(..)', 'Functions with any number of arguments.'],
  ['nand(..)  nor(..)  xnor(..)', 'The same gates with an inverted output.'],
  ['not(a)   buf(a)', 'Inverter and buffer (one argument).'],
  ['0   1', 'Constants: ground and +5V.'],
  ['q = nor(r, qn)', 'A signal may be used before it is defined: this is how latches (loops) are written.'],
  ['# comment   // comment', 'Comment to the end of the line. A statement may continue on the next line while ( is open.'],
];

export function TextCircuitDialog({
  initial,
  initialTab,
  fromSheet,
  onDrawHere,
  onDrawNew,
  onSave,
  onOpen,
  onExport,
  onText,
  onClose,
}: {
  initial: string;
  initialTab?: 'sim' | 'ref';
  fromSheet: () => { text: string; warnings: string[] };
  onDrawHere: (p: Project, text: string) => void;
  onDrawNew: (p: Project, text: string) => void;
  onSave: (text: string) => void;
  onOpen: () => Promise<string | null>;
  onExport: (kind: 'lcraft' | 'cct' | 'minecraft', p: Project) => void;
  onText: (text: string) => void;
  onClose: () => void;
}) {
  const example = getLang() === 'ru' ? HELP_RU : HELP;
  const [text, setText] = useState(initial || example);
  const [msg, setMsg] = useState('');
  const [tab, setTab] = useState<'sim' | 'ref'>(initialTab ?? 'sim');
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
      title={t('Circuit code')}
      width={920}
      resizable={{ height: 600, minWidth: 640, minHeight: 440 }}
      onClose={onClose}
      buttons={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ width: 90 }}>{t('Schematic')}:</span>
            <button className="win-btn" onClick={() => { const r = fromSheet(); setText(r.text); onText(r.text); setToggled({}); setMsg(r.warnings.map(trText).join(' ')); }}>{t('From this sheet')}</button>
            <button className="win-btn" disabled={!ok} onClick={() => ok && onDrawHere(compiled.project!, text)}>{t('Draw on this sheet')}</button>
            <button className="win-btn default" disabled={!ok} onClick={() => ok && onDrawNew(compiled.project!, text)}>{t('Draw in a new tab')}</button>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ width: 90 }}>{t('Export')}:</span>
            <button className="win-btn" onClick={() => void onOpen().then((v) => { if (v != null) { setText(v); onText(v); setToggled({}); setMsg(''); } })}>{t('Open text...')}</button>
            <button className="win-btn" onClick={() => onSave(text)}>{t('Save text...')}</button>
            <button className="win-btn" disabled={!ok} onClick={() => ok && onExport('lcraft', compiled.project!)}>{t('Export .lcraft')}</button>
            <button className="win-btn" disabled={!ok} onClick={() => ok && onExport('cct', compiled.project!)}>{t('Export .cct')}</button>
            <button className="win-btn" disabled={!ok} onClick={() => ok && onExport('minecraft', compiled.project!)}>{t('Export to Minecraft')}</button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button className="win-btn" onClick={onClose}>{t('Close')}</button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <CodeEditor value={text} onChange={(v) => { setText(v); onText(v); }} errorLines={compiled.errors.map((e) => e.line)} />
          <div style={{ marginTop: 6, height: 62, overflow: 'auto', flexShrink: 0, fontSize: 12, color: '#a00' }}>
            {compiled.errors.slice(0, 4).map((e, k) => (
              <div key={k}>{t('Line')} {e.line}: {trText(e.message)}</div>
            ))}
            {sim?.errors.map((e, k) => <div key={`s${k}`}>{trMc(e)}</div>)}
            {msg && <div style={{ color: '#664' }}>{msg}</div>}
          </div>
        </div>
        <div style={{ width: 290, fontSize: 13, overflowY: 'auto', flexShrink: 0 }}>
          <div style={{ marginBottom: 6 }}>
            <button className="win-btn" style={{ fontWeight: tab === 'sim' ? 700 : 400 }} onClick={() => setTab('sim')}>{t('Simulation')}</button>{' '}
            <button className="win-btn" style={{ fontWeight: tab === 'ref' ? 700 : 400 }} onClick={() => setTab('ref')}>{t('Reference')}</button>
          </div>
          {tab === 'ref' ? (
            <div>
              {REF.map(([code, en]) => (
                <div key={code} style={{ margin: '0 0 7px' }}>
                  <code style={{ background: '#fff', padding: '0 3px', fontSize: 12, whiteSpace: 'pre-wrap' }}>{code}</code>
                  <div style={{ color: '#333' }}>{t(en)}</div>
                </div>
              ))}
              <button className="win-btn" style={{ minWidth: 0, padding: '0 8px' }} onClick={() => { setText(example); onText(example); setToggled({}); }}>{t('Insert the example')}</button>
            </div>
          ) : ok && sim ? (
            <>
              <div style={{ margin: '4px 0' }}>{t('Inputs (click to switch)')}</div>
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
              {!sim.stable && <div style={{ marginTop: 10, color: '#a00' }}>{t('The circuit does not settle (it oscillates).')}</div>}
            </>
          ) : (
            <div style={{ color: '#777', marginTop: 8 }}>{t('Fix the errors to simulate.')}</div>
          )}
        </div>
      </div>
    </ClassicDialog>
  );
}
