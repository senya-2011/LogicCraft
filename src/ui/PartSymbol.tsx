import { arcPath } from '../core/parts/symbolEdit';
import React from 'react';
import { LABEL_FONT, refLabelPos, refLabelText } from '../core/labels';
import { bodyBox, bodyEdge, gateBounds, gatePath } from '../core/parts/render';
import { findPin, localToWorld, partBBox, partScale, type PartDef, type PartInstance, type PinDef } from '../core/model';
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

const SEG_NAMES = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

function SevenSeg({ on, dot, color, x, y, w, h }: { on: boolean[]; dot: boolean; color: string; x: number; y: number; w: number; h: number }) {
  const t = w * 0.15;
  const segs: { k: number; pts: [number, number][] }[] = [
    { k: 0, pts: [[x + t, y], [x + w - t, y], [x + w - 2 * t, y + t], [x + 2 * t, y + t]] },
    { k: 1, pts: [[x + w, y + t], [x + w, y + h / 2 - t / 2], [x + w - t, y + h / 2 - 1.5 * t], [x + w - t, y + 2 * t]] },
    { k: 2, pts: [[x + w, y + h / 2 + t / 2], [x + w, y + h - t], [x + w - t, y + h - 2 * t], [x + w - t, y + h / 2 + 1.5 * t]] },
    { k: 3, pts: [[x + t, y + h], [x + w - t, y + h], [x + w - 2 * t, y + h - t], [x + 2 * t, y + h - t]] },
    { k: 4, pts: [[x, y + h / 2 + t / 2], [x, y + h - t], [x + t, y + h - 2 * t], [x + t, y + h / 2 + 1.5 * t]] },
    { k: 5, pts: [[x, y + t], [x, y + h / 2 - t / 2], [x + t, y + h / 2 - 1.5 * t], [x + t, y + 2 * t]] },
    { k: 6, pts: [[x + t, y + h / 2], [x + 2 * t, y + h / 2 - t / 2], [x + w - 2 * t, y + h / 2 - t / 2], [x + w - t, y + h / 2], [x + w - 2 * t, y + h / 2 + t / 2], [x + 2 * t, y + h / 2 + t / 2]] },
  ];
  return (
    <g>
      {segs.map((s) => (
        <polygon key={s.k} points={s.pts.map((p) => p.join(',')).join(' ')} fill={on[s.k] ? color : '#4b5563'} opacity={on[s.k] ? 1 : 0.7} />
      ))}
      <circle cx={x + w + t * 1.2} cy={y + h} r={t * 0.7} fill={dot ? color : '#374151'} opacity={dot ? 1 : 0.55} />
    </g>
  );
}

function pinLineAndBubble(def: PartDef, pin: PinDef, color: string, zoom = 1, INK = '#20262e', fillC = '#fffdf7') {
  const edge = bodyEdge(def, pin);
  const line = (
    <line x1={pin.x} y1={pin.y} x2={edge.x} y2={edge.y} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
  );
  const bubble = pin.inverted ? (
    <circle cx={edge.x} cy={edge.y} r={Math.min(24, Math.max(14, 5 / Math.max(0.04, zoom)))} fill={fillC} stroke={INK} strokeWidth={2} />
  ) : null;
  // clock wedge: a chevron pointing into the body, whichever side the pin is on
  let clock: React.ReactNode = null;
  if (pin.clock) {
    const bb = bodyBox(def);
    const k = Math.min(2.2, 1 / Math.max(0.04, zoom));
    const w = Math.max(18, 8 * k); // half width of the chevron
    const h = Math.max(24, 11 * k); // depth
    const left = pin.x <= bb.x + 1 || edge.x <= bb.x + 1;
    const right = !left && (pin.x >= bb.x + bb.w - 1 || edge.x >= bb.x + bb.w - 1);
    const top = !left && !right && (pin.y <= bb.y + 1 || edge.y <= bb.y + 1);
    let pts: string;
    if (left) pts = `${edge.x} ${edge.y - w} ${edge.x + h} ${edge.y} ${edge.x} ${edge.y + w}`;
    else if (right) pts = `${edge.x} ${edge.y - w} ${edge.x - h} ${edge.y} ${edge.x} ${edge.y + w}`;
    else if (top) pts = `${edge.x - w} ${edge.y} ${edge.x} ${edge.y + h} ${edge.x + w} ${edge.y}`;
    else pts = `${edge.x - w} ${edge.y} ${edge.x} ${edge.y - h} ${edge.x + w} ${edge.y}`;
    clock = <polyline points={pts} fill="none" stroke={INK} strokeWidth={2.2} strokeLinejoin="miter" />;
  }
  return (
    <g>
      {line}
      {bubble}
      {clock}
    </g>
  );
}

/** Layout of the hex keyboard face: a small display on top and a 4x4 key grid below. */
export function hexKeyGeometry(bb: { x: number; y: number; w: number; h: number }) {
  const dx = bb.x + 10;
  const dy = bb.y + 10;
  const dw = bb.w - 20;
  const dh = 56;
  const kx = bb.x + 10;
  const ky = dy + dh + 10;
  const kw = (bb.w - 20) / 4;
  const kh = (bb.h - (ky - bb.y) - 10) / 4;
  return { dx, dy, dw, dh, kx, ky, kw, kh };
}

/** Which key (0-15) is under a point given in the part's local coordinates, if any. */
export function hexKeyAt(def: PartDef, local: { x: number; y: number }): number | null {
  const g = hexKeyGeometry(bodyBox(def));
  const col = Math.floor((local.x - g.kx) / g.kw);
  const row = Math.floor((local.y - g.ky) / g.kh);
  if (col < 0 || col > 3 || row < 0 || row > 3) return null;
  return row * 4 + col;
}

/** text next to a pin: the bubble already shows inversion, so a trailing "/" becomes an overline */
function pinText(pin: PinDef): string {
  return pin.label ?? (pin.name.length > 1 ? pin.name.replace(/\/$/, '') : pin.name);
}

/** Largest font size (<= max) at which `text` fits inside `width` with a small margin. */
function fitFont(text: string, width: number, max: number): number {
  const chars = Math.max(1, text.length);
  return Math.max(24, Math.min(max, (width * 0.88) / (chars * 0.58)));
}

export function PartSymbol({ part, def, pinValues, showPinNames, selected, onPointerDown, onDoubleClick, zoom = 1 }: PartSymbolProps) {
  const ink = part.props.stroke || INK;
  const fillC = part.props.fill || '#fffdf7';
  const bbox = partBBox(part, def);
  const labelPos = refLabelPos(part, def);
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

  // names of boxes with pins on the top/bottom edge go under the part: inside they would hit the pin names
  const titleBelow =
    def.body.kind === 'rect' &&
    !!def.body.label &&
    (def.behavior.kind === 'subcircuit' ||
    def.pins.some((p) => p.y < ((def.body as { y?: number }).y ?? 0) || p.y > ((def.body as { y?: number }).y ?? 0) + (def.body as { height: number }).height));

  // many pins on the top/bottom edge (counters, registers): smaller names so neighbours do not touch
  const crowdedEdges = def.pins.filter((p) => p.y <= bodyBox(def).y + 1 || p.y >= bodyBox(def).y + bodyBox(def).h - 1).length > 4;

  const displayNodes: React.ReactNode[] = [];

  if (def.behavior.kind === 'port') {
    displayNodes.push(
      <text key="port" x={140} y={64} textAnchor="middle" fontSize={46} fontWeight={600} fontFamily="ui-sans-serif, system-ui" fill={ink}>
        {part.props.name ?? 'P'}
      </text>,
    );
  }

  if (def.behavior.kind === 'probe') {
    const v = live ? inVal : undefined;
    const pcx = rectBody ? bb.x + bb.w / 2 : 90;
    const pcy = rectBody ? bb.y + bb.h / 2 : 70;
    const size = rectBody ? Math.min(bb.w, bb.h) * 0.5 : 46;
    displayNodes.push(
      <text key="probe" x={pcx} y={pcy + size * 0.35} textAnchor="middle" fontSize={size} fontFamily="Arial, Helvetica, sans-serif" fill={ink}>
        {live ? bitName(v ?? 3) : '?'}
      </text>,
    );
  }

  if (def.behavior.kind === 'led') {
    const v = live ? inVal : undefined;
    const lit = v === 1;
    const lit_c = part.props.color || '#ef4444';
    const lx = rectBody ? bb.x + bb.w * 0.18 : 30;
    const rx = rectBody ? bb.x + bb.w * 0.68 : 100;
    const y0 = rectBody ? bb.y + bb.h * 0.28 : 60;
    const y1 = rectBody ? bb.y + bb.h * 0.72 : 140;
    const midY = (y0 + y1) / 2;
    displayNodes.push(
      <g key="led">
        {lit && <circle cx={(lx + rx) / 2} cy={midY} r={Math.abs(rx - lx) * 0.8} fill={lit_c} opacity={0.18} />}
        <polygon points={`${lx},${y0} ${lx},${y1} ${rx},${midY}`} fill={lit ? lit_c : '#e5e7eb'} stroke={ink} strokeWidth={2.4} />
        <line x1={rx} y1={y0} x2={rx} y2={y1} stroke={ink} strokeWidth={2.4} />
      </g>,
    );
  }

  if (def.behavior.kind === 'switch') {
    const v = live ? outVal : (part.props.value ?? '0') === '1' ? 1 : 0;
    const closed = v === 1;
    // lever pivots at the output and rests on the "1" or "0" contact
    displayNodes.push(
      <line key="sw" x1={130} y1={80} x2={56} y2={closed ? 46 : 116} stroke={ink} strokeWidth={3} strokeLinecap="round" />,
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
        <line x1={px} y1={pressed ? bar + 22 : top} x2={px} y2={pressed ? bar + 30 : bar} stroke={ink} strokeWidth={6} strokeLinecap="round" />
        {!rectBody && pressed && <line x1={50} y1={100} x2={150} y2={100} stroke={ink} strokeWidth={5} />}
      </g>,
    );
  }

  if (def.behavior.kind === 'hexdisplay') {
    const bits = def.pins.filter((p) => p.dir === 'in').slice(0, 4).map((p) => pinVal(pinValues, part.id, p.name));
    const defined = live && bits.every((b) => b === 0 || b === 1);
    const val = defined ? bits.reduce<number>((acc, b, i) => acc + (b ? 1 << i : 0), 0) : null;
    displayNodes.push(
      <g key="hex">
        <rect x={bb.x + 12} y={bb.y + 16} width={Math.max(30, bb.w - 24)} height={Math.max(30, bb.h - 32)} rx={8} fill="#0f172a" stroke="#334155" strokeWidth={2} />
        <text x={cx} y={cy + Math.min(bb.w, bb.h) * 0.22} textAnchor="middle" fontSize={Math.min(bb.w, bb.h) * 0.55} fontFamily="ui-monospace, monospace" fontWeight={700} fill={defined ? part.props.color || '#f87171' : '#64748b'}>
          {!live ? '—' : defined ? val!.toString(16).toUpperCase() : 'X'}
        </text>
      </g>,
    );
  }

  if (def.behavior.kind === 'sevenseg') {
    const color = part.props.color || '#ef4444';
    const on = SEG_NAMES.map((_, i) => pinVal(pinValues, part.id, String(i)) === 1);
    const dot = pinVal(pinValues, part.id, 'dot') === 1;
    const sw = bb.w - 24;
    const sh = bb.h - 24;
    const dw = Math.min(sw * 0.6, 240);
    const dh = Math.min(dw * 2.1, sh - 300);
    displayNodes.push(
      <g key="7seg">
        <rect x={bb.x + 12} y={bb.y + 12} width={sw} height={sh} rx={10} fill="#111827" stroke="#334155" strokeWidth={2} />
        {SEG_NAMES.map((n, i) => (
          <text key={n} x={bb.x + 24} y={280 + (6 - i) * 140 + 14 - 0} fontSize={44} fill="#9ca3af" fontFamily="ui-sans-serif, system-ui">{n}</text>
        ))}
        <text x={bb.x + 24} y={140 + 14} fontSize={44} fill="#9ca3af" fontFamily="ui-sans-serif, system-ui">dot</text>
        <SevenSeg on={on} dot={dot} color={color} x={bb.x + (bb.w - dw) / 2 + 30} y={bb.y + (bb.h - dh) / 2 + 40} w={dw} h={dh} />
      </g>,
    );
  }

  if (def.behavior.kind === 'ascii') {
    const bits = def.pins.filter((p) => p.dir === 'in').slice(0, 4).map((p) => pinVal(pinValues, part.id, p.name));
    const defined = live && bits.every((b) => b === 0 || b === 1);
    const val = defined ? bits.reduce<number>((acc, b, i) => acc + (b ? 1 << i : 0), 0) : null;
    displayNodes.push(
      <g key="ascii">
        <rect x={bb.x + 12} y={bb.y + 12} width={bb.w - 24} height={bb.h - 24} rx={6} fill="#0f172a" />
        <text x={cx} y={cy + Math.min(bb.w, bb.h) * 0.2} textAnchor="middle" fontSize={Math.min(bb.w, bb.h) * 0.5} fontFamily="ui-monospace, monospace" fill={part.props.color || '#f87171'}>
          {defined ? String.fromCharCode(48 + val!) : '?'}
        </text>
      </g>,
    );
  }

  if (def.behavior.kind === 'keyboard') {
    const val = (parseInt(String(part.props.value ?? '0'), 16) || 0) & 0xf;
    const g = hexKeyGeometry(bb);
    displayNodes.push(
      <g key="kbd">
        <rect x={g.dx} y={g.dy} width={g.dw} height={g.dh} rx={6} fill="#0f172a" />
        <text x={g.dx + g.dw / 2} y={g.dy + g.dh * 0.74} textAnchor="middle" fontSize={g.dh * 0.7} fontFamily="ui-monospace, monospace" fontWeight={700} fill="#fbbf24">
          {val.toString(16).toUpperCase()}
        </text>
        {Array.from({ length: 16 }, (_, k) => {
          const col = k % 4;
          const row = Math.floor(k / 4);
          const kx = g.kx + col * g.kw;
          const ky = g.ky + row * g.kh;
          const on = k === val;
          return (
            <g key={k}>
              <rect x={kx + 3} y={ky + 3} width={g.kw - 6} height={g.kh - 6} rx={4} fill={on ? '#fde68a' : '#e5e7eb'} stroke="#334155" strokeWidth={1.6} />
              <text x={kx + g.kw / 2} y={ky + g.kh / 2 + g.kh * 0.17} textAnchor="middle" fontSize={g.kh * 0.46} fontFamily="Arial, sans-serif" fontWeight={600} fill="#0f172a">
                {k.toString(16).toUpperCase()}
              </text>
            </g>
          );
        })}
      </g>,
    );
  }

  if (def.behavior.kind === 'clock') {
    const v = live ? outVal : 0;
    const x0 = bb.x + 16;
    const x1 = bb.x + bb.w - 16;
    const yy0 = bb.y + bb.h * 0.2;
    const yy1 = bb.y + bb.h * 0.5;
    const xs = [x0, x0 + (x1 - x0) * 0.15, x0 + (x1 - x0) * 0.15, x0 + (x1 - x0) * 0.4, x0 + (x1 - x0) * 0.4, x0 + (x1 - x0) * 0.65, x0 + (x1 - x0) * 0.65, x0 + (x1 - x0) * 0.9, x1];
    const ys = [yy1, yy1, yy0, yy0, yy1, yy1, yy0, yy0, yy1];
    displayNodes.push(
      <g key="clk">
        <polyline points={xs.map((x, i) => `${x},${ys[i]}`).join(' ')} fill="none" stroke={live ? valueColor(v, ink) : ink} strokeWidth={2.4} />
        <text x={cx} y={bb.y + bb.h - 22} textAnchor="middle" fontSize={44} fill="#475569">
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
      <g transform={`translate(${part.x} ${part.y}) rotate(${part.rotation}) scale(${(part.mirror ? -1 : 1) * partScale(part)} ${partScale(part)})`}>
        {/* body */}
        {body.kind === 'gate' && (
          <path d={gatePath(body, def.pins)} fill={fillC} stroke={ink} strokeWidth={2.4} strokeLinejoin="round" />
        )}
        {body.kind === 'gate' && body.shape === 'xor' && (
          <path
            d={`M ${gateBounds(body).left - 22} ${gateBounds(body).top} C ${gateBounds(body).left + 40} ${gateBounds(body).top + 10} ${gateBounds(body).left + 40} ${gateBounds(body).bottom - 10} ${gateBounds(body).left - 22} ${gateBounds(body).bottom}`}
            fill="none"
            stroke={ink}
            strokeWidth={2.4}
          />
        )}
        {body.kind === 'rect' && (
          <>
            <rect x={body.x ?? 0} y={body.y ?? 0} width={body.width} height={body.height} rx={body.rounded ? 12 : 2} fill={fillC} stroke={ink} strokeWidth={2.4} />
            {body.label && !titleBelow && (
              <text x={(body.x ?? 0) + body.width / 2} y={(body.y ?? 0) + 55} textAnchor="middle" fontSize={fitFont(body.label, body.width, 66)} fontWeight={600} fill="#334155">
                {body.label}
              </text>
            )}
            {body.sublabel && (
              <text x={(body.x ?? 0) + body.width / 2} y={(body.y ?? 0) + body.height - 35} textAnchor="middle" fontSize={fitFont(body.sublabel ?? "", body.width, 56)} fill="#64748b">
                {body.sublabel}
              </text>
            )}
          </>
        )}
        {body.kind === 'shape' && (
          <>
            {body.prims.map((p, i) => {
              if (p.t === 'text')
                return (
                  <text key={i} x={p.x} y={p.y} textAnchor={p.anchor ?? 'start'} fontSize={p.size ?? 20} fill={p.color ?? '#334155'} fontFamily={p.font} fontWeight={p.bold ? 700 : undefined} fontStyle={p.italic ? 'italic' : undefined}>
                    {p.text}
                  </text>
                );
              const st = { stroke: p.stroke ?? ink, strokeWidth: p.sw ?? 2.2 };
              const fillOf = (f?: string) => (f === 'none' ? 'none' : f === '#fff' || f === undefined ? fillC : f);
              if (p.t === 'line') return <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} {...st} strokeLinecap="round" />;
              if (p.t === 'poly') return p.close === false ? <polyline key={i} points={p.pts.map((q) => q.join(',')).join(' ')} fill="none" {...st} strokeLinejoin="round" /> : <polygon key={i} points={p.pts.map((q) => q.join(',')).join(' ')} fill={fillOf(p.fill)} {...st} strokeLinejoin="round" />;
              if (p.t === 'rect') return <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r ?? 0} fill={fillOf(p.fill)} {...st} />;
              if (p.t === 'circle') return <circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill={fillOf(p.fill)} {...st} />;
              if (p.t === 'ellipse') return <ellipse key={i} cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} fill={fillOf(p.fill)} {...st} />;
              if (p.t === 'arc') return <path key={i} d={arcPath(p)} fill="none" {...st} strokeLinecap="round" />;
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
          const color = live && v !== undefined ? valueColor(v) : ink;
          const edge = bodyEdge(def, pin);
          const hide = pin.hideName || pin.dir === 'power';
          let tx = edge.x;
          let ty = edge.y;
          let anchor: 'start' | 'middle' | 'end' = 'start';
          let outside = false;
          if (body.kind === 'gate') {
            // gates: names sit inside the body with a gap from the edge / bubble
            const gap = pin.inverted ? 26 : 16;
            const outSide = pin.dir === 'out' || pin.x >= gateBounds(body, def.pins).right;
            tx = outSide ? edge.x - gap : edge.x + gap;
            anchor = outSide ? 'end' : 'start';
          }
          if (body.kind === 'rect' || body.kind === 'shape') {
            const bx = body.kind === 'rect' ? body.x ?? 0 : 0;
            const by = body.kind === 'rect' ? body.y ?? 0 : 0;
            // names keep clear of inversion bubbles and clock wedges drawn on the edge
            const pad = pin.inverted ? 34 : pin.clock ? 46 : 24;
            const bw = body.width ?? 0;
            const bh = body.height ?? 0;
            if (pin.x <= bx + 1) {
              tx = bx + pad;
              anchor = 'start';
            } else if (pin.x >= bx + bw - 1) {
              tx = bx + bw - pad;
              anchor = 'end';
            } else if (pin.y <= by + 1) {
              // top / bottom pins: the name goes outside the body, beside the pin, so it cannot hit the labels inside
              tx = pin.x + 20;
              ty = by - 16;
              anchor = 'start';
              outside = true;
            } else if (pin.y >= by + bh - 1) {
              tx = pin.x + 20;
              ty = by + bh + 46;
              anchor = 'start';
              outside = true;
            }
          }
          return (
            <g key={pin.name} data-pin={pin.name}>
              {pinLineAndBubble(def, pin, color, zoom, ink, fillC)}
              {showNames && !hide && (
                <text
                  x={tx}
                  y={ty + (outside ? 0 : 6)}
                  textAnchor={anchor}
                  fontSize={body.kind === 'gate' ? 56 : outside ? (crowdedEdges ? 34 : 46) : Math.max(44, Math.min(62, (body.width ?? 300) * 0.2))}
                  fontFamily="ui-sans-serif, system-ui"
                  fill={live && v === 1 ? '#b91c1c' : '#334155'}
                  textDecoration={pin.label === undefined && pin.name.endsWith('/') && pin.inverted ? 'overline' : undefined}
                >
                  {pinText(pin)}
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
              return <circle key={`d${p.name}`} cx={p.x} cy={p.y} r={Math.min(10, 2.5 / Math.max(0.04, zoom))} fill={valueColor(v)} opacity={0.9} />;
            })}
      </g>

      {titleBelow && def.body.kind === 'rect' && (
        <text x={(bbox.x1 + bbox.x2) / 2} y={bbox.y2 + 62} textAnchor="middle" fontSize={46} fontFamily="ui-sans-serif, system-ui" fill="#64748b" stroke="#fff" strokeWidth={6} paintOrder="stroke" pointerEvents="none">
          {def.body.label}
        </text>
      )}
      {/* reference / value labels, always upright */}
      {refLabelText(part) && (
        <text x={labelPos.x} y={labelPos.y} fontSize={LABEL_FONT} fontFamily="ui-sans-serif, system-ui" fontWeight={600} fill="#475569" stroke="#fff" strokeWidth={8} paintOrder="stroke">
          {refLabelText(part)}
        </text>
      )}
    </g>
  );
}
