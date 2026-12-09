import React, { useEffect, useRef, useState } from 'react';
import { FloatingWindow } from './FloatingWindow';
import { CodeEditor } from './CodeEditor';
import { getLang, t } from '../i18n';
import { trText } from '../core/text/messages';
import { trMc } from '../core/mc/messages';
import { compileCircuit } from '../core/text/lang';
import { CircuitSim, type RunResult } from '../core/text/sim';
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

let panelMemo = 290;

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
  const [panelW, setPanelW] = useState(panelMemo);
  const row = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<'sim' | 'ref'>(initialTab ?? 'sim');
  const [toggled, setToggled] = useState<Record<string, 0 | 1>>({});
  const [result, setResult] = useState<RunResult | null>(null);
  const [stale, setStale] = useState(false);
  const [running, setRunning] = useState(false);
  const worker = useRef<Worker | null>(null);
  const local = useRef<CircuitSim | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; worker.current?.terminate(); };
  }, []);

  /** simulate in a worker so a big circuit never freezes the window and can be stopped; the page itself is the fallback */
  const start = () => {
    worker.current?.terminate();
    worker.current = null;
    local.current = null;
    setRunning(true);
    const done = (r: RunResult) => { if (alive.current) { setResult(r); setStale(false); setRunning(false); } };
    const fallback = () => {
      worker.current = null;
      setTimeout(() => { local.current = new CircuitSim(); done(local.current.run(text, toggled)); }, 20);
    };
    try {
      const w = new Worker(new URL('../core/text/sim.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<RunResult>) => done(e.data);
      w.onerror = () => { w.terminate(); fallback(); };
      worker.current = w;
      w.postMessage({ type: 'run', text, toggled });
    } catch {
      fallback();
    }
  };
  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    setRunning(false);
  };
  /** the inputs are always available (read from the text without compiling); they only matter when the simulation runs */
  const ins = React.useMemo(() => {
    const list: { name: string; initial: 0 | 1; button: boolean }[] = [];
    for (const raw of text.split('\n')) {
      const m = /^\s*(in|button)\b(.*)$/i.exec(raw.replace(/(#|\/\/).*/, ''));
      if (!m) continue;
      for (const part of m[2].split(',')) {
        const d = /^\s*([A-Za-z_][A-Za-z0-9_.[\]]*)\s*(?:=\s*([01]))?\s*$/.exec(part);
        if (d) list.push({ name: d[1], initial: d[2] === '1' ? 1 : 0, button: m[1].toLowerCase() === 'button' });
      }
    }
    return list;
  }, [text]);
  const toggle = (name: string, now: 0 | 1) => { setToggled((m) => ({ ...m, [name]: (now ? 0 : 1) as 0 | 1 })); if (result) setStale(true); };
  const edit = (v: string) => { setText(v); onText(v); if (result) setStale(true); };
  /** compile on demand for drawing / exporting; errors are shown like after a run */
  const withProject = (fn: (p: Project) => void) => {
    const c = compileCircuit(text);
    if (!c.project || c.errors.length) {
      setResult({ errors: c.errors, simErrors: [], inputs: [], outs: [], stable: true, cells: 0 });
      setStale(false);
      return;
    }
    fn(c.project);
  };
  const shown = result && !stale ? result : null;
  const val = (name: string, initial: 0 | 1) => toggled[name] ?? initial;
  const lamp = (on: boolean): React.CSSProperties => ({ display: 'inline-block', width: 14, height: 14, borderRadius: 7, border: '1px solid #000', background: on ? '#ffd23a' : '#555', marginRight: 6, verticalAlign: 'middle' });
  return (
    <FloatingWindow
      title={t('Circuit code')}
      memoKey="circuit-code"
      onClose={onClose}
      buttons={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ width: 90 }}>{t('Schematic')}:</span>
            <button className="win-btn" onClick={() => { const r = fromSheet(); edit(r.text); setToggled({}); setMsg(r.warnings.map(trText).join(' ')); }}>{t('From this sheet')}</button>
            <button className="win-btn" onClick={() => withProject((p) => onDrawHere(p, text))}>{t('Draw on this sheet')}</button>
            <button className="win-btn default" onClick={() => withProject((p) => onDrawNew(p, text))}>{t('Draw in a new tab')}</button>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ width: 90 }}>{t('Export')}:</span>
            <button className="win-btn" onClick={() => void onOpen().then((v) => { if (v != null) { edit(v); setToggled({}); setMsg(''); } })}>{t('Open text...')}</button>
            <button className="win-btn" onClick={() => onSave(text)}>{t('Save text...')}</button>
            <button className="win-btn" onClick={() => withProject((p) => onExport('lcraft', p))}>{t('Export .lcraft')}</button>
            <button className="win-btn" onClick={() => withProject((p) => onExport('cct', p))}>{t('Export .cct')}</button>
            <button className="win-btn" onClick={() => withProject((p) => onExport('minecraft', p))}>{t('Export to Minecraft')}</button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button className="win-btn" onClick={onClose}>{t('Close')}</button>
          </div>
        </div>
      }
    >
      <div ref={row} style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <CodeEditor value={text} onChange={edit} errorLines={shown ? shown.errors.map((e) => e.line) : []} onRun={start} />
          <div style={{ marginTop: 6, height: 62, overflow: 'auto', flexShrink: 0, fontSize: 12, color: '#a00' }}>
            {shown?.errors.slice(0, 20).map((e, k) => (
              <div key={k}>{t('Line')} {e.line}: {trText(e.message)}</div>
            ))}
            {shown?.simErrors.map((e, k) => <div key={`s${k}`}>{trMc(e)}</div>)}
            {stale && <div style={{ color: '#664' }}>{t('The text or the inputs were changed: press ▶ to simulate again.')}</div>}
            {msg && <div style={{ color: '#664' }}>{msg}</div>}
          </div>
        </div>
        <div
          title="↔"
          style={{ width: 10, flexShrink: 0, cursor: 'col-resize', display: 'flex', justifyContent: 'center' }}
          onPointerDown={(e) => {
            e.preventDefault();
            const x0 = e.clientX, w0 = panelW;
            const total = row.current?.clientWidth ?? 900;
            const move = (m: PointerEvent) => { const w = Math.max(150, Math.min(total - 220, w0 - (m.clientX - x0))); panelMemo = w; setPanelW(w); };
            const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
          }}
        >
          <div style={{ width: 2, background: '#999', borderRight: '1px solid #fff' }} />
        </div>
        <div style={{ width: panelW, fontSize: 13, overflowY: 'auto', flexShrink: 0 }}>
          <div style={{ marginBottom: 6, display: 'flex', gap: 4, alignItems: 'center' }}>
            {running ? (
              <button className="win-btn" title={t('Stop')} style={{ minWidth: 30, color: '#c00', fontWeight: 700 }} onClick={stop}>■</button>
            ) : (
              <button className="win-btn" title={t('Run the simulation') + ' (Ctrl+Enter)'} style={{ minWidth: 30, color: '#0a0', fontWeight: 700 }} onClick={start}>▶</button>
            )}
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
              <button className="win-btn" style={{ minWidth: 0, padding: '0 8px' }} onClick={() => { edit(example); setToggled({}); }}>{t('Insert the example')}</button>
            </div>
          ) : (
            <>
              <div style={{ margin: '4px 0' }}>{t('Inputs (click to switch)')}</div>
              {ins.length === 0 && <div style={{ color: '#777' }}>{t('No inputs yet: write in a, b')}</div>}
              {ins.map((i) => (
                <div key={i.name}>
                  <button className="win-btn" style={{ minWidth: 56, background: val(i.name, i.initial) ? '#cfe8c8' : undefined }} onClick={() => toggle(i.name, val(i.name, i.initial))}>
                    {i.name} = {val(i.name, i.initial)}
                  </button>
                </div>
              ))}
              <div style={{ margin: '10px 0 4px' }}>{t('Outputs')}</div>
              {running ? (
                <div style={{ color: '#555' }}>{t('Simulating...')}</div>
              ) : shown && !shown.errors.length && !shown.simErrors.length ? (
                <>
                  {shown.outs.map((o) => (
                    <div key={o.name}>
                      <span style={lamp(!!o.v)} />
                      {o.name} = {o.v}
                    </div>
                  ))}
                  {!shown.stable && <div style={{ marginTop: 10, color: '#a00' }}>{t('The circuit does not settle (it oscillates).')}</div>}
                </>
              ) : shown ? (
                <div style={{ color: '#777' }}>{t('Fix the errors to simulate.')}</div>
              ) : (
                <div style={{ color: '#777' }}>{stale ? t('The text or the inputs were changed: press ▶ to simulate again.') : t('Press ▶ to simulate.')}</div>
              )}
            </>
          )}
        </div>
      </div>
    </FloatingWindow>
  );
}
