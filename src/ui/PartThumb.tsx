import React from 'react';
import type { PartDef } from '../core/model';
import { gateBounds } from '../core/parts/render';
import { PartSymbol } from './PartSymbol';

export function PartThumb({ def, width = 66, height = 44 }: { def: PartDef; width?: number; height?: number }) {
  const b = def.body;
  let x1: number;
  let y1: number;
  let x2: number;
  let y2: number;
  if (b.kind === 'gate') {
    const g = gateBounds(b, def.pins);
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
  const vbW = Math.max(1, x2 - x1 + pad * 2);
  const vbH = Math.max(1, y2 - y1 + pad * 2);
  const vb = `${x1 - pad} ${y1 - pad} ${vbW} ${vbH}`;
  const scale = Math.min(width / vbW, height / vbH);
  const part = { id: 'thumb', defId: def.id, x: 0, y: 0, rotation: 0 as const, mirror: false, ref: '', props: { ...(def.defaults ?? {}) } };
  return (
    <svg className="thumb-sym" width={width} height={height} viewBox={vb} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <PartSymbol part={part} def={def} pinValues={null} showPinNames={false} selected={false} zoom={scale} />
    </svg>
  );
}
