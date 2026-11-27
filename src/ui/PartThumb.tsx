import React from 'react';
import type { PartDef } from '../core/model';
import { bodyEdge, gateBounds, gatePath } from '../core/parts/render';

export function PartThumb({ def, width = 66, height = 44 }: { def: PartDef; width?: number; height?: number }) {
  const b = def.body;
  let x1 = 0;
  let y1 = 0;
  let x2 = b.width;
  let y2 = b.height;
  if (b.kind === 'gate') {
    const g = gateBounds(b);
    x1 = Math.min(0, g.left);
    x2 = Math.max(g.bubbleX + 20, ...def.pins.map((p) => p.x));
    y1 = Math.min(0, g.top);
    y2 = Math.max(g.bottom, ...def.pins.map((p) => p.y));
  } else if (b.kind === 'rect') {
    x1 = Math.min(b.x ?? 0, ...def.pins.map((p) => p.x));
    y1 = Math.min(b.y ?? 0, ...def.pins.map((p) => p.y));
    x2 = Math.max((b.x ?? 0) + b.width, ...def.pins.map((p) => p.x));
    y2 = Math.max((b.y ?? 0) + b.height, ...def.pins.map((p) => p.y));
  } else {
    x1 = Math.min(0, ...def.pins.map((p) => p.x));
    y1 = Math.min(0, ...def.pins.map((p) => p.y));
    x2 = Math.max(b.width, ...def.pins.map((p) => p.x));
    y2 = Math.max(b.height, ...def.pins.map((p) => p.y));
  }
  const pad = 20;
  const vb = `${x1 - pad} ${y1 - pad} ${Math.max(1, x2 - x1 + pad * 2)} ${Math.max(1, y2 - y1 + pad * 2)}`;
  return (
    <svg width={width} height={height} viewBox={vb} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <g stroke="#334155" fill="#fffdf7" strokeWidth={Math.max(12, (x2 - x1) / 30)}>
        {b.kind === 'gate' && <path d={gatePath(b)} strokeLinejoin="round" />}
        {b.kind === 'rect' && <rect x={b.x ?? 0} y={b.y ?? 0} width={b.width} height={b.height} rx={b.rounded ? 12 : 2} />}
        {b.kind === 'shape' &&
          b.prims.map((p, i) => {
            if (p.t === 'line') return <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} />;
            if (p.t === 'poly') return <polygon key={i} points={p.pts.map((q) => q.join(',')).join(' ')} fill={p.fill ?? 'none'} />;
            if (p.t === 'rect') return <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} />;
            if (p.t === 'circle') return <circle key={i} cx={p.cx} cy={p.cy} r={p.r} />;
            return null;
          })}
      </g>
      <g stroke="#64748b" strokeWidth={Math.max(8, (x2 - x1) / 40)}>
        {def.pins.map((pin) => {
          const e = bodyEdge(def, pin);
          return <line key={pin.name} x1={pin.x} y1={pin.y} x2={e.x} y2={e.y} />;
        })}
        {def.pins
          .filter((p) => p.inverted)
          .map((pin) => {
            const e = bodyEdge(def, pin);
            return <circle key={`b${pin.name}`} cx={e.x} cy={e.y} r={7} fill="#fffdf7" />;
          })}
      </g>
    </svg>
  );
}
