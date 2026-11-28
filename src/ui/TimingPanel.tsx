import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Trace, SimStatus } from './useSimulation';
import { bitName, type Bit } from '../core/values';
import { t } from '../i18n';
import { formatTime } from './format';
import { Icon } from './Icon';

interface Props {
  height?: number;
  winNs?: number;
  onWinNs?: (v: number | ((w: number) => number)) => void;
  open: boolean;
  onToggle: () => void;
  traces: Map<number, Trace>;
  selected: Set<number>;
  onToggleSignal: (id: number) => void;
  onSelectSignals: (ids: number[]) => void;
  time: number;
  status: SimStatus;
  onClear: () => void;
}

const WINDOWS = [
  { label: '0.5 s', ns: 0.5e9 },
  { label: '2 s', ns: 2e9 },
  { label: '10 s', ns: 10e9 },
  { label: '60 s', ns: 60e9 },
];

const COLORS: Record<number, string> = { 0: '#2563eb', 1: '#dc2626', 2: '#b45309', 3: '#94a3b8' };

function useWidth(open: boolean): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setW(Math.max(200, Math.floor(el.getBoundingClientRect().width)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [open]);
  return [ref, w];
}

function yFor(v: Bit, row: number): number {
  const top = row * 28 + 8;
  const bottom = row * 28 + 20;
  return v === 1 ? top : v === 0 ? bottom : v === 2 ? (top + bottom) / 2 : (top + bottom) / 2;
}

export function TimingPanel(props: Props) {
  const [localWin, setLocalWin] = useState(2e9);
  const winNs = props.winNs ?? localWin;
  const setWinNs = props.onWinNs ?? setLocalWin;
  const zoomTime = (f: number) => setWinNs((w) => Math.min(3600e9, Math.max(1e3, w * f)));
  const [wrapRef, width] = useWidth(props.open);
  const listRef = useRef<HTMLDivElement>(null);

  const signals = useMemo(() => {
    const arr = [...props.traces.values()];
    arr.sort((a, b) => {
      const an = /^N\d+$/.test(a.name) ? 1 : 0;
      const bn = /^N\d+$/.test(b.name) ? 1 : 0;
      if (an !== bn) return an - bn;
      return a.name.localeCompare(b.name, 'ru', { numeric: true });
    });
    return arr;
  }, [props.traces]);

  const selectedTraces = signals.filter((s) => props.selected.has(s.netId));
  const end = Math.max(winNs, props.time + winNs * 0.02);
  const start = Math.max(0, end - winNs);
  const plotW = Math.max(160, width - 16);
  const x = (t: number) => ((t - start) / (end - start)) * plotW;
  const H = Math.max(28, selectedTraces.length * 28 + 22);
  const rowH = 28;

  const tickStep = useMemo(() => {
    const raw = (end - start) / Math.max(2, Math.floor(plotW / 90));
    const pow = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw))));
    const m = raw / pow;
    const mult = m >= 5 ? 5 : m >= 2 ? 2 : 1;
    return pow * mult;
  }, [start, end, plotW]);

  if (!props.open) {
    return (
      <div className="timing-collapsed">
        <button className="timing-reopen" onClick={props.onToggle}>
          <Icon name="wave" size={16} /> Timing
          <span>{props.selected.size ? `${props.selected.size}` : '—'}</span>
        </button>
      </div>
    );
  }

  const RULER = 30;
  const minor = tickStep / 5;
  return (
    <div className="timing-panel" style={props.height ? { flexBasis: props.height, height: props.height } : undefined}>
      <div className="timing-body">
        <div className="signal-list" ref={listRef}>
          <div style={{ height: RULER }} />
          {selectedTraces.map((s) => {
            const last = s.changes[s.changes.length - 1]?.v ?? 3;
            return (
              <button key={s.netId} className="signal-row on" style={{ height: rowH }} onClick={() => props.onToggleSignal(s.netId)} title={t("Remove from timing")}>
                <span className="signal-name">{s.name}</span>
                <span className={`signal-val v${last}`}>{bitName(last)}</span>
              </button>
            );
          })}
        </div>
        <div className="wave-area" ref={wrapRef}>
          <svg width={width} height={Math.max(RULER, H + RULER)} className="wave-svg">
            {Array.from({ length: Math.ceil((end - start) / minor) + 2 }, (_, i) => {
              const t = Math.ceil(start / minor) * minor + i * minor;
              if (t > end) return null;
              const major = Math.round(t / minor) % 5 === 0;
              const xx = x(t);
              return (
                <g key={i}>
                  <line x1={xx} y1={major ? 14 : 18} x2={xx} y2={22} stroke="#000" strokeWidth={1} />
                  {major && (
                    <text x={xx} y={11} fontSize={11} textAnchor={xx < 24 ? 'start' : 'middle'} fill="#000" fontFamily="Arial, sans-serif">
                      {formatTime(t)}
                    </text>
                  )}
                </g>
              );
            })}
            <line x1={0} y1={22} x2={plotW} y2={22} stroke="#000" strokeWidth={1} />
            <line x1={0} y1={RULER - 2} x2={plotW} y2={RULER - 2} stroke="#000" strokeWidth={1} />
            <g transform={`translate(0,${RULER})`}>
              {selectedTraces.map((tr, row) => {
                const changes = tr.changes;
                let value: Bit = 3;
                let cursor = start;
                let first = true;
                const segs: React.ReactNode[] = [];
                const pushSeg = (t0: number, t1: number, v: Bit) => {
                  if (t1 <= t0) return;
                  const yy = yFor(v, row);
                  segs.push(
                    <line
                      key={`${row}-${t0}-${t1}`}
                      x1={x(t0)}
                      y1={yy}
                      x2={x(t1)}
                      y2={yy}
                      stroke={COLORS[v]}
                      strokeWidth={2}
                      strokeDasharray={v === 3 ? '4 3' : undefined}
                    />,
                  );
                  if (v === 3) {
                    segs.push(<circle key={`z${row}-${t0}`} cx={x(t0) + 2} cy={yy} r={1.6} fill={COLORS[v]} />);
                  }
                };
                // determine initial value before the window
                for (const c of changes) {
                  if (c.t <= start) value = c.v;
                  else break;
                }
                for (const c of changes) {
                  if (c.t <= start) continue;
                  if (c.t > end) break;
                  if (first && c.t > start) {
                    pushSeg(start, c.t, value);
                    first = false;
                  } else if (!first) {
                    pushSeg(cursor, c.t, value);
                  } else {
                    pushSeg(start, c.t, value);
                    first = false;
                  }
                  const yy1 = yFor(value, row);
                  value = c.v;
                  const yy2 = yFor(value, row);
                  segs.push(<line key={`v${row}-${c.t}`} x1={x(c.t)} y1={yy1} x2={x(c.t)} y2={yy2} stroke={COLORS[value]} strokeWidth={2} />);
                  cursor = c.t;
                  first = false;
                }
                pushSeg(cursor, end, value);
                // high/low rails
                segs.push(
                  <line key={`rail${row}`} x1={0} y1={row * rowH + 8} x2={plotW} y2={row * rowH + 8} stroke="#f1f5f9" strokeWidth={1} />,
                );
                return (
                  <g key={tr.netId}>
                    <rect x={0} y={row * rowH + 1} width={plotW} height={rowH - 2} fill={row % 2 ? '#f8fafc' : '#ffffff'} />
                    {segs}
                  </g>
                );
              })}
              <line x1={x(props.time)} y1={0} x2={x(props.time)} y2={H} stroke="#0ea5e9" strokeWidth={1.5} />
            </g>
          </svg>
          <div className="timing-strip">
            <button className="chip" onClick={() => zoomTime(0.5)} title={t('Zoom in')}>+</button>
            <button className="chip" onClick={() => zoomTime(2)} title={t('Zoom out')}>−</button>
            {WINDOWS.map((w) => (
              <button key={w.label} className={`chip ${winNs === w.ns ? 'active' : ''}`} onClick={() => setWinNs(w.ns)}>{w.label}</button>
            ))}
            <button className="chip" onClick={() => props.onSelectSignals(signals.map((s) => s.netId))} title={t("Show all signals")}>{t("all")}</button>
            <button className="chip" onClick={props.onClear} title={t("Clear traces")}>{t("clear")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
