import React from 'react';
import { bodyBox, bodyEdge, gateBounds, gatePath } from '../core/parts/render';
import { findPin, localToWorld, partBBox, type PartDef, type PartInstance, type PinDef } from '../core/model';
import type { Bit } from '../core/values';
import { bitName } from '../core/values';

export interface PartSymbolProps {
  part: PartInstance;
  def: PartDef;
  pinValues: Map<string, Bit> | null;
  showPinNames: boolean;
  selected?: boolean;
  zoom?: number;
  onPointerDown?: (e: React.PointerEvent, part: PartInstance) => void;
  onDoubleClick?: (e: React.MouseEvent, part: PartInstance) => void;
}

const INK = '#20262e';
const WIRE_IDLE = '#4b5563';
const COLORS: Record<number, string> = { 0: '#2563eb', 1: '#dc2626', 2: '#b45309', 3: '#94a3b8' };

function valueColor(v: Bit | undefined, idle = WIRE_IDLE): string {
  if (v === undefined) return idle;
  return COLORS[v] ?? idle;
}

function pinVal(pinValues: Map<string, Bit> | null, partId: string, name: string): Bit | undefined {
  return pinValues?.get(`${partId}.${name}`);
}

/** seven-segment patterns for 0..F: a b c d e f g */
const SEG: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abdeg',
  '3': 'abcdg',
  '4': 'bcfg',
  '5': 'acdfg',
  '6': 'acdefg',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  A: 'abcefg',
  B: 'cdefg',
  C: 'adef',
  D: 'bcdeg',
  E: 'adefg',
  F: 'aefg',
};

function SevenSeg({ value, segments, x, y, w, h }: { value: string; segments?: string; x: number; y: number; w: number; h: number }) {
  const on = segments ?? SEG[value] ?? '';
  const t = 10;
  const segs: { k: string; pts: [number, number][] }[] = [
    { k: 'a', pts: [[x + t, y], [x + w - t, y], [x + w - 2 * t, y + t], [x + 2 * t, y + t]] },
    { k: 'b', pts: [[x + w, y + t], [x + w, y + h / 2 - t], [x + w - t, y + h / 2 - 2 * t], [x + w - t, y + 2 * t]] },
    { k: 'c', pts: [[x + w, y + h / 2 + t], [x + w, y + h - t], [x + w - t, y + h - 2 * t], [x + w - t, y + h / 2 + 2 * t]] },
    { k: 'd', pts: [[x + t, y + h], [x + w - t, y + h], [x + w - 2 * t, y + h - t], [x + 2 * t, y + h - t]] },
    { k: 'e', pts: [[x, y + h / 2 + t], [x, y + h - t], [x + t, y + h - 2 * t], [x + t, y + h / 2 + 2 * t]] },
    { k: 'f', pts: [[x, y + t], [x, y + h / 2 - t], [x + t, y + h / 2 - 2 * t], [x + t, y + 2 * t]] },
    { k: 'g', pts: [[x + t, y + h / 2], [x + w - t, y + h / 2], [x + w - 2 * t, y + h / 2 + t], [x + 2 * t, y + h / 2 + t]] },
  ];
  return (
    <g>
      {segs.map((s) => (
        <polygon
          key={s.k}
          points={s.pts.map((p) => p.join(',')).join(' ')}
          fill={on.includes(s.k) ? '#ef4444' : '#d1d5db'}
          opacity={on.includes(s.k) ? 0.95 : 0.28}
        />
      ))}
    </g>
  );
}

function pinLineAndBubble(def: PartDef, pin: PinDef, color: string, zoom = 1) {
  const edge = bodyEdge(def, pin);
  const line = (
    <line x1={pin.x} y1={pin.y} x2={edge.x} y2={edge.y} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
  );
  const bubble = pin.inverted ? (
    <circle cx={edge.x} cy={edge.y} r={4 / Math.max(0.04, zoom)} fill="#fffdf7" stroke={INK} strokeWidth={1.2} />
  ) : null;
  // clock wedge on the inside of the body
  let clock: React.ReactNode = null;
  if (pin.clock) {
    const inward = edge.x <= pin.x ? 1 : -1;
    clock = (
      <polyline
        points={`${edge.x} ${edge.y - 7 / Math.max(0.04, zoom)} ${edge.x + 11 * inward / Math.max(0.04, zoom)} ${edge.y} ${edge.x} ${edge.y + 7 / Math.max(0.04, zoom)}`}
        fill="none"
        stroke={INK}
        strokeWidth={2}
      />
    );
  }
  return (
    <g>
      {line}
      {bubble}
      {clock}
    </g>
  );
}

export function PartSymbol({ part, def, pinValues, showPinNames, selected, onPointerDown, onDoubleClick, zoom = 1 }: PartSymbolProps) {
  const bbox = partBBox(part, def);
  const isRect = def.body.kind === 'rect';
  const displayPart = ['probe', 'led', 'hexdisplay', 'sevenseg', 'ascii', 'keyboard', 'clock', 'switch', 'pushbutton', 'const'].includes(def.behavior.kind);
  const showNames = showPinNames && (isRect || def.pins.length > 4) && !displayPart;
  const live = pinValues !== null;

  // Interactive display values
  const outPin = def.pins.find((p) => p.dir === 'out') ?? def.pins[0];
  const outVal = pinVal(pinValues, part.id, outPin?.name ?? 'OUT');
  const inPin = def.pins.find((p) => p.dir === 'in') ?? def.pins[0];
  const inVal = pinVal(pinValues, part.id, inPin?.name ?? 'IN');
  const bb = bodyBox(def);
  const rectBody = def.body.kind === 'rect';
  const cx = bb.x + bb.w / 2;
  const cy = bb.y + bb.h / 2;

  const displayNodes: React.ReactNode[] = [];

  if (def.behavior.kind === 'probe') {
    const v = live ? inVal : undefined;
    const r = rectBody ? Math.min(bb.w, bb.h) * 0.32 : 28;
    const cx = rectBody ? bb.x + bb.w / 2 : 90;
    const cy = rectBody ? bb.y + bb.h / 2 : 70;
    displayNodes.push(
      <g key="probe">
        <circle cx={cx} cy={cy} r={r} fill={v === 1 ? '#fee2e2' : v === 0 ? '#dbeafe' : '#f1f5f9'} stroke={v === 1 || v === 0 ? valueColor(v) : INK} strokeWidth={3} />
        <text x={cx} y={cy + r * 0.35} textAnchor="middle" fontSize={r * 1.1} fontFamily="ui-monospace, monospace" fontWeight={700} fill={valueColor(v, INK)}>
          {live ? bitName(v ?? 3) : '?'}
        </text>
      </g>,
    );
  }

  if (def.behavior.kind === 'led') {
    const v = live ? inVal : undefined;
    const lit = v === 1;
    const lx = rectBody ? bb.x + bb.w * 0.18 : 30;
    const rx = rectBody ? bb.x + bb.w * 0.68 : 100;
    const y0 = rectBody ? bb.y + bb.h * 0.28 : 60;
    const y1 = rectBody ? bb.y + bb.h * 0.72 : 140;
    const midY = (y0 + y1) / 2;
    displayNodes.push(
      <g key="led">
        {lit && <circle cx={(lx + rx) / 2} cy={midY} r={Math.abs(rx - lx) * 0.8} fill="#ef4444" opacity={0.18} />}
        <polygon points={`${lx},${y0} ${lx},${y1} ${rx},${midY}`} fill={lit ? '#ef4444' : '#e5e7eb'} stroke={INK} strokeWidth={2.4} />
        <line x1={rx} y1={y0} x2={rx} y2={y1} stroke={INK} strokeWidth={2.4} />
      </g>,
    );
  }

  if (def.behavior.kind === 'switch') {
    const v = live ? outVal : (part.props.value ?? '0') === '1' ? 1 : 0;
    const closed = v === 1;
    const x0 = rectBody ? bb.x + bb.w * 0.28 : 60;
    const x1 = rectBody ? bb.x + bb.w * 0.72 : 140;
    const yy = rectBody ? bb.y + bb.h * 0.55 : 80;
    displayNodes.push(
      <g key="sw">
        <line x1={x0} y1={yy} x2={x0 + (x1 - x0) * (closed ? 1 : 0.9)} y2={closed ? yy : yy - (rectBody ? bb.h * 0.3 : 50)} stroke={INK} strokeWidth={6} strokeLinecap="round" />
        <circle cx={x0} cy={yy} r={7} fill={INK} />
        <circle cx={x1} cy={yy} r={7} fill={INK} />
      </g>,
    );
  }

  if (def.behavior.kind === 'pushbutton') {
    const v = live ? outVal : 0;
    const pressed = v === 1;
    const px = rectBody ? cx : 100;
    const top = rectBody ? bb.y + bb.h * 0.2 : 46;
    const bar = rectBody ? bb.y + bb.h * 0.45 : 70;
    displayNodes.push(
      <g key="pb">
        <line x1={px} y1={pressed ? bar + 22 : top} x2={px} y2={pressed ? bar + 30 : bar} stroke={INK} strokeWidth={6} strokeLinecap="round" />
        {!rectBody && pressed && <line x1={50} y1={100} x2={150} y2={100} stroke={INK} strokeWidth={5} />}
      </g>,
    );
  }

  if (def.behavior.kind === 'hexdisplay') {
    const bits = [0, 1, 2, 3].map((i) => pinVal(pinValues, part.id, `D${i}`));
    const defined = live && bits.every((b) => b === 0 || b === 1);
    const val = defined ? bits.reduce<number>((acc, b, i) => acc + (b ? 1 << i : 0), 0) : null;
    displayNodes.push(
      <g key="hex">
        <rect x={bb.x + 12} y={bb.y + 16} width={Math.max(30, bb.w - 24)} height={Math.max(30, bb.h - 32)} rx={8} fill="#0f172a" stroke="#334155" strokeWidth={2} />
        <text x={cx} y={cy + Math.min(bb.w, bb.h) * 0.22} textAnchor="middle" fontSize={Math.min(bb.w, bb.h) * 0.55} fontFamily="ui-monospace, monospace" fontWeight={700} fill={defined ? '#f87171' : '#64748b'}>
          {!live ? '—' : defined ? val!.toString(16).toUpperCase() : 'X'}
        </text>
      </g>,
    );
  }

  if (def.behavior.kind === 'sevenseg') {
    const bits = [0, 1, 2, 3].map((i) => pinVal(pinValues, part.id, `D${i}`));
    const defined = live && bits.every((b) => b === 0 || b === 1);
    const val = defined ? bits.reduce<number>((acc, b, i) => acc + (b ? 1 << i : 0), 0) : null;
    const sw = Math.max(30, bb.w - 24);
    const sh = Math.max(80, bb.h - 30);
    displayNodes.push(
      <g key="7seg">
        <rect x={bb.x + 12} y={bb.y + 12} width={sw} height={sh} rx={10} fill="#111827" stroke="#334155" strokeWidth={2} />
        <SevenSeg value={!live ? '—' : defined ? val!.toString(16).toUpperCase() : 'X'} x={bb.x + 12 + sw * 0.18} y={bb.y + 20} w={sw * 0.64} h={sh - 20} />
      </g>,
    );
  }

  if (def.behavior.kind === 'ascii') {
    const bits = [0, 1, 2, 3].map((i) => pinVal(pinValues, part.id, `D${i}`));
    const defined = live && bits.every((b) => b === 0 || b === 1);
    const val = defined ? bits.reduce<number>((acc, b, i) => acc + (b ? 1 << i : 0), 0) : null;
    displayNodes.push(
      <g key="ascii">
        <rect x={bb.x + 12} y={bb.y + 12} width={bb.w - 24} height={bb.h - 24} rx={6} fill="#0f172a" />
        <text x={cx} y={cy + Math.min(bb.w, bb.h) * 0.2} textAnchor="middle" fontSize={Math.min(bb.w, bb.h) * 0.5} fontFamily="ui-monospace, monospace" fill="#f87171">
          {defined ? String.fromCharCode(48 + val!) : '?'}
        </text>
      </g>,
    );
  }

  if (def.behavior.kind === 'keyboard') {
    let val = (parseInt(String(part.props.value ?? '0'), 16) || 0) & 0xf;
    if (live) {
      val = 0;
      for (let i = 0; i < 4; i++) if (pinVal(pinValues, part.id, `Q${i}`) === 1) val |= 1 << i;
    }
    displayNodes.push(
      <g key="kbd">
        <rect x={bb.x + 12} y={bb.y + 30} width={bb.w - 24} height={Math.min(bb.h - 40, 110)} rx={8} fill="#0f172a" />
        <text x={cx} y={bb.y + 30 + Math.min(bb.h - 40, 110) * 0.72} textAnchor="middle" fontSize={Math.min(bb.w * 0.5, 62)} fontFamily="ui-monospace, monospace" fontWeight={700} fill="#fbbf24">
          {val.toString(16).toUpperCase()}
        </text>
        <text x={cx} y={bb.y + 24} textAnchor="middle" fontSize={70} fill="#475569">
          HEX KEYBOARD
        </text>
      </g>,
    );
  }

  if (def.behavior.kind === 'clock') {
    const v = live ? outVal : 0;
    const x0 = bb.x + 16;
    const x1 = bb.x + bb.w - 16;
    const yy0 = bb.y + bb.h * 0.4;
    const yy1 = bb.y + bb.h * 0.7;
    const xs = [x0, x0 + (x1 - x0) * 0.15, x0 + (x1 - x0) * 0.15, x0 + (x1 - x0) * 0.4, x0 + (x1 - x0) * 0.4, x0 + (x1 - x0) * 0.65, x0 + (x1 - x0) * 0.65, x0 + (x1 - x0) * 0.9, x1];
    const ys = [yy1, yy1, yy0, yy0, yy1, yy1, yy0, yy0, yy1];
    displayNodes.push(
      <g key="clk">
        <polyline points={xs.map((x, i) => `${x},${ys[i]}`).join(' ')} fill="none" stroke={live ? valueColor(v, INK) : INK} strokeWidth={2.4} />
        <text x={cx} y={bb.y + bb.h - 12} textAnchor="middle" fontSize={70} fill="#475569">
          {part.props.freq ?? '10'} Hz
        </text>
      </g>,
    );
  }

  // 74xx / sequential labels and pin names
  const body = def.body;
  const bodyExtent = bodyBox(def);

  return (
    <g data-part-id={part.id} onPointerDown={(e) => onPointerDown?.(e, part)} onDoubleClick={(e) => onDoubleClick?.(e, part)} style={{ cursor: 'pointer' }}>
      {selected && (
        <rect
          x={bbox.x1 - 14}
          y={bbox.y1 - 14}
          width={bbox.x2 - bbox.x1 + 28}
          height={bbox.y2 - bbox.y1 + 28}
          fill="rgba(245,158,11,0.08)"
          stroke="#f59e0b"
          strokeWidth={2}
          strokeDasharray="8 5"
          rx={6}
          pointerEvents="none"
        />
      )}
      <g transform={`translate(${part.x} ${part.y}) rotate(${part.rotation}) scale(${part.mirror ? -1 : 1} 1)`}>
        {/* body */}
        {body.kind === 'gate' && (
          <path d={gatePath(body)} fill="#fffdf7" stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
        )}
        {body.kind === 'gate' && body.shape === 'xor' && (
          <path
            d={`M ${gateBounds(body).left - 22} ${gateBounds(body).top} C ${gateBounds(body).left + 40} ${gateBounds(body).top + 10} ${gateBounds(body).left + 40} ${gateBounds(body).bottom - 10} ${gateBounds(body).left - 22} ${gateBounds(body).bottom}`}
            fill="none"
            stroke={INK}
            strokeWidth={2.4}
          />
        )}
        {body.kind === 'rect' && (
          <>
            <rect x={body.x ?? 0} y={body.y ?? 0} width={body.width} height={body.height} rx={body.rounded ? 12 : 2} fill="#fffdf7" stroke={INK} strokeWidth={2.4} />
            {body.label && (
              <text x={(body.x ?? 0) + body.width / 2} y={(body.y ?? 0) + 55} textAnchor="middle" fontSize={90} fontWeight={600} fill="#334155">
                {body.label}
              </text>
            )}
            {body.sublabel && (
              <text x={(body.x ?? 0) + body.width / 2} y={(body.y ?? 0) + body.height - 35} textAnchor="middle" fontSize={80} fill="#64748b">
                {body.sublabel}
              </text>
            )}
          </>
        )}
        {body.kind === 'shape' && (
          <>
            {body.prims.map((p, i) => {
              if (p.t === 'line') return <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={INK} strokeWidth={2.2} strokeLinecap="round" />;
              if (p.t === 'poly')
                return (
                  <polygon
                    key={i}
                    points={p.pts.map((q) => q.join(',')).join(' ')}
                    fill={p.fill === 'none' ? 'none' : p.fill ?? '#fffdf7'}
                    stroke={INK}
                    strokeWidth={2.2}
                    strokeLinejoin="round"
                  />
                );
              if (p.t === 'rect') return <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r ?? 0} fill={p.fill ?? '#fffdf7'} stroke={INK} strokeWidth={2.2} />;
              if (p.t === 'circle') return <circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill={p.fill ?? '#fffdf7'} stroke={INK} strokeWidth={2.2} />;
              if (p.t === 'arc')
                return <path key={i} d={`M ${p.cx + p.r * Math.cos((p.a1 * Math.PI) / 180)} ${p.cy + p.r * Math.sin((p.a1 * Math.PI) / 180)} A ${p.r} ${p.r} 0 0 1 ${p.cx + p.r * Math.cos((p.a2 * Math.PI) / 180)} ${p.cy + p.r * Math.sin((p.a2 * Math.PI) / 180)}`} fill="none" stroke={INK} strokeWidth={2.2} />;
              if (p.t === 'text')
                return (
                  <text key={i} x={p.x} y={p.y} textAnchor={p.anchor ?? 'start'} fontSize={p.size ?? 20} fill="#334155">
                    {p.text}
                  </text>
                );
              return null;
            })}
            {displayNodes}
          </>
        )}

        {/* live indicators for box-shaped devices */}
        {body.kind === 'rect' && displayNodes}

        {/* pin stubs & names */}
        {def.pins.map((pin) => {
          const v = live ? pinVal(pinValues, part.id, pin.name) : undefined;
          const color = live && v !== undefined ? valueColor(v) : INK;
          const edge = bodyEdge(def, pin);
          const hide = pin.hideName || pin.dir === 'power';
          let tx = edge.x;
          let ty = edge.y;
          let anchor: 'start' | 'middle' | 'end' = 'start';
          if (body.kind === 'rect' || body.kind === 'shape') {
            const bx = body.kind === 'rect' ? body.x ?? 0 : 0;
            const by = body.kind === 'rect' ? body.y ?? 0 : 0;
            if (pin.x < bx) {
              tx = bx + 24;
              anchor = 'start';
            } else if (pin.x > bx + (body.width ?? 0)) {
              tx = bx + (body.width ?? 0) - 24;
              anchor = 'end';
            } else if (pin.y < by) {
              tx = pin.x;
              ty = by + 32;
              anchor = 'middle';
            } else if (pin.y > by + (body.height ?? 0)) {
              tx = pin.x;
              ty = by + (body.height ?? 0) - 24;
              anchor = 'middle';
            }
          }
          return (
            <g key={pin.name} data-pin={pin.name}>
              {pinLineAndBubble(def, pin, color, zoom)}
              {showNames && !hide && (
                <text
                  x={tx}
                  y={ty + (pin.y < 0 || pin.y > (body.height ?? 0) ? 0 : 6)}
                  textAnchor={anchor}
                  fontSize={80}
                  fontFamily="ui-sans-serif, system-ui"
                  fill={live && v === 1 ? '#b91c1c' : '#334155'}
                >
                  {pin.name}
                </text>
              )}
            </g>
          );
        })}


        {/* small status dot for output pins */}
        {live &&
          def.pins
            .filter((p) => p.dir === 'out')
            .slice(0, 24)
            .map((p) => {
              const v = pinVal(pinValues, part.id, p.name);
              if (v === undefined) return null;
              return <circle key={`d${p.name}`} cx={p.x} cy={p.y} r={2.5 / Math.max(0.04, zoom)} fill={valueColor(v)} opacity={0.9} />;
            })}
      </g>

      {/* reference / value labels, always upright */}
      <text x={bbox.x1} y={bbox.y1 - 45} fontSize={100} fontFamily="ui-sans-serif, system-ui" fontWeight={600} fill="#475569">
        {part.ref}
        {part.label ? ` · ${part.label}` : ''}
      </text>
      {live && def.behavior.kind === 'probe' && (
        <text x={bbox.x2 + 12} y={bbox.y1 + 40} fontSize={110} fontFamily="ui-monospace, monospace" fontWeight={700} fill={valueColor(pinVal(pinValues, part.id, 'IN'))}>
          {bitName(pinVal(pinValues, part.id, 'IN') ?? 3)}
        </text>
      )}
    </g>
  );
}
