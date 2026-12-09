import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';

const KEYWORDS = ['circuit', 'in', 'out', 'button'];
const FUNCS = ['and', 'or', 'xor', 'nand', 'nor', 'xnor', 'not', 'buf'];
const FONT = '13px ui-monospace, Menlo, Consolas, monospace';
const LH = 18;
const PAD = 6;
const GW = 42;

type Kind = 'kw' | 'fn' | 'num' | 'op' | 'com' | 'id';
const COLOR: Record<Kind, string> = { kw: '#0b4ea2', fn: '#7a2fa3', num: '#b35a00', op: '#c0262d', com: '#6b8e5a', id: '#111' };

/** split one line into coloured pieces */
function tokens(line: string): { s: string; k: Kind }[] {
  const out: { s: string; k: Kind }[] = [];
  const ci = line.search(/#|\/\//);
  const code = ci < 0 ? line : line.slice(0, ci);
  const re = /[\p{L}_][\p{L}\w.[\]]*|\d+|\s+|./gu;
  let first = true;
  for (const m of code.matchAll(re)) {
    const s = m[0];
    let k: Kind = 'id';
    if (/^\s+$/.test(s)) { out.push({ s, k: 'id' }); continue; }
    if (/^[\p{L}_]/u.test(s)) {
      const l = s.toLowerCase();
      const next = code.slice((m.index ?? 0) + s.length).trimStart()[0];
      if (first && KEYWORDS.includes(l)) k = 'kw';
      else if (FUNCS.includes(l) && next === '(') k = 'fn';
      else if (l === 'out' || l === 'in') k = 'kw';
    } else if (/^\d+$/.test(s)) k = 'num';
    else k = '~&^|=(),'.includes(s) ? 'op' : 'id';
    first = false;
    out.push({ s, k });
  }
  if (ci >= 0) out.push({ s: line.slice(ci), k: 'com' });
  return out;
}

/** a text area with syntax colours and name/command completion */
export function CodeEditor({ value, onChange, errorLines, onRun }: { value: string; onChange: (v: string) => void; errorLines: number[]; onRun?: () => void }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  const [caret, setCaret] = useState(0);
  const [sel, setSel] = useState(0);
  const [closed, setClosed] = useState(false);
  const pendingCaret = useRef<number | null>(null);
  const cw = useMemo(() => {
    const c = document.createElement('canvas').getContext('2d');
    if (!c) return 7.8;
    c.font = FONT;
    return c.measureText('M'.repeat(20)).width / 20;
  }, []);

  useLayoutEffect(() => {
    if (pendingCaret.current != null && ta.current) {
      ta.current.setSelectionRange(pendingCaret.current, pendingCaret.current);
      setCaret(pendingCaret.current);
      pendingCaret.current = null;
    }
  }, [value]);

  const before = value.slice(0, caret);
  const word = /[A-Za-z_][\w.]*$/.exec(before)?.[0] ?? '';
  const atLineStart = before.slice(0, before.length - word.length).split('\n').pop()!.trim() === '';
  const items = useMemo(() => {
    if (!word || closed) return [] as { text: string; label: string; hint: string }[];
    const low = word.toLowerCase();
    const res: { text: string; label: string; hint: string }[] = [];
    if (atLineStart) for (const k of KEYWORDS) if (k.startsWith(low) && k !== low) res.push({ text: k + ' ', label: k, hint: 'command' });
    for (const f of FUNCS) if (f.startsWith(low) && f !== low) res.push({ text: f + '(', label: f + '(...)', hint: 'function' });
    const seen = new Set<string>();
    for (const m of (value.slice(0, caret - word.length) + ' ' + value.slice(caret)).matchAll(/[A-Za-z_][\w.[\]]*/g)) {
      const n = m[0];
      if (seen.has(n) || KEYWORDS.includes(n.toLowerCase()) || FUNCS.includes(n.toLowerCase())) continue;
      seen.add(n);
      if (n.toLowerCase().startsWith(low) && n !== word) res.push({ text: n, label: n, hint: 'signal' });
    }
    return res.slice(0, 8);
  }, [word, closed, atLineStart, value, caret]);
  const open = items.length > 0;

  /** a click below the last line makes the lines up to it real, so the caret can stand there */
  const placeAtLine = (e: React.MouseEvent<HTMLElement>) => {
    const r = ta.current?.getBoundingClientRect();
    if (!r) return;
    const line = Math.max(0, Math.floor((e.clientY - r.top + scroll.top - PAD) / LH));
    const have = value.split('\n');
    if (line < have.length && e.currentTarget === ta.current) return; // an ordinary click inside the text
    e.preventDefault();
    const text = line >= have.length ? value + '\n'.repeat(line - have.length + 1) : value;
    const rows = text.split('\n');
    let pos = 0;
    for (let i = 0; i < line; i++) pos += rows[i].length + 1;
    if (text !== value) onChange(text);
    pendingCaret.current = pos;
    setClosed(true);
    ta.current?.focus();
  };

  const accept = (it: { text: string }) => {
    const start = caret - word.length;
    onChange(value.slice(0, start) + it.text + value.slice(caret));
    pendingCaret.current = start + it.text.length;
    setSel(0);
  };

  const lines = value.split('\n');
  const [boxH, setBoxH] = useState(400);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxH(el.clientHeight));
    ro.observe(el);
    setBoxH(el.clientHeight);
    return () => ro.disconnect();
  }, []);
  const numCount = Math.max(lines.length, Math.ceil((boxH - 2 * PAD) / LH) + 1);
  const errs = new Set(errorLines);
  const pre = before.split('\n');
  const popLeft = GW + PAD + (pre[pre.length - 1].length - word.length) * cw - scroll.left;
  const popTop = PAD + pre.length * LH - scroll.top;

  return (
    <div ref={box} onMouseDown={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).closest('[data-gutter]')) placeAtLine(e); }} onKeyDown={(e) => { if (onRun && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onRun(); } }} style={{ position: 'relative', flex: 1, minHeight: 80, border: '2px inset #999', background: '#fff', overflow: 'hidden' }}>
      <div data-gutter aria-hidden style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: GW, background: '#e4e4e4', borderRight: '1px solid #999', overflow: 'hidden' }}>
        <div style={{ transform: `translateY(${-scroll.top}px)`, padding: `${PAD}px 6px`, font: FONT, lineHeight: `${LH}px`, textAlign: 'right', color: '#777' }}>
          {Array.from({ length: numCount }, (_, i) => <div key={i} style={{ height: LH, color: i >= lines.length ? '#aaa' : errs.has(i + 1) ? '#c00' : undefined, fontWeight: errs.has(i + 1) ? 700 : undefined }}>{i + 1}</div>)}
        </div>
      </div>
      <div aria-hidden style={{ position: 'absolute', left: GW, top: 0, transform: `translate(${-scroll.left}px, ${-scroll.top}px)`, padding: PAD, font: FONT, lineHeight: `${LH}px`, whiteSpace: 'pre', pointerEvents: 'none' }}>
        {lines.map((l, i) => (
          <div key={i} style={{ height: LH, background: errs.has(i + 1) ? '#fdd' : undefined, minWidth: 600 }}>
            {tokens(l).map((p, j) => <span key={j} style={{ color: COLOR[p.k] }}>{p.s}</span>)}
            {l === '' ? '​' : null}
          </div>
        ))}
      </div>
      <textarea
        ref={ta}
        value={value}
        spellCheck={false}
        wrap="off"
        onChange={(e) => { onChange(e.target.value); setCaret(e.target.selectionStart); setClosed(false); setSel(0); }}
        onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft })}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onBlur={() => setClosed(true)}
        onMouseDown={placeAtLine}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => (s + 1) % items.length); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => (s + items.length - 1) % items.length); return; }
            if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === 'Tab') { e.preventDefault(); accept(items[Math.min(sel, items.length - 1)]); return; }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setClosed(true); return; }
          }
          if (e.key === 'Tab') {
            e.preventDefault();
            const s = e.currentTarget.selectionStart;
            onChange(value.slice(0, s) + '  ' + value.slice(e.currentTarget.selectionEnd));
            pendingCaret.current = s + 2;
          }
        }}
        style={{
          position: 'absolute', left: GW, top: 0, right: 0, bottom: 0, margin: 0, padding: PAD, border: 0, outline: 'none', resize: 'none', boxSizing: 'border-box',
          font: FONT, lineHeight: `${LH}px`, whiteSpace: 'pre', overflow: 'auto', background: 'transparent', color: 'transparent', caretColor: '#000', tabSize: 2,
        }}
      />
      {open && (
        <div style={{ position: 'absolute', left: Math.max(2, popLeft), top: popTop, zIndex: 5, background: '#fffff0', border: '1px solid #000', font: '12px ui-monospace, Menlo, monospace', boxShadow: '2px 2px 0 rgba(0,0,0,.3)' }}>
          {items.map((it, i) => (
            <div key={it.label + i} onMouseDown={(e) => { e.preventDefault(); accept(it); }} style={{ padding: '1px 8px', background: i === Math.min(sel, items.length - 1) ? '#000080' : undefined, color: i === Math.min(sel, items.length - 1) ? '#fff' : '#000', display: 'flex', gap: 14, justifyContent: 'space-between', cursor: 'default' }}>
              <span>{it.label}</span>
              <span style={{ opacity: 0.6 }}>{it.hint}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
