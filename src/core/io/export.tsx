import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PartSymbol } from '../../ui/PartSymbol';
import { partBBox, pinWorld, type PartDef, type Project, type Sheet } from '../model';
import { sheetBBox } from '../edit';
import { downloadBlob } from './project';
import { pointKey } from '../connectivity';
import { pointOnSegment } from '../geometry';

interface ExportProps {
  sheet: Sheet;
  defs: Map<string, PartDef>;
  showPinNames: boolean;
  title?: string;
}

function JunctionDots({ sheet, defs }: { sheet: Sheet; defs: Map<string, PartDef> }) {
  const counts = new Map<string, { x: number; y: number; n: number }>();
  const add = (x: number, y: number, n = 1) => {
    const k = `${x},${y}`;
    const cur = counts.get(k);
    if (cur) cur.n += n;
    else counts.set(k, { x, y, n });
  };
  for (const w of sheet.wires) {
    if (!w.points.length) continue;
    add(w.points[0].x, w.points[0].y);
    add(w.points[w.points.length - 1].x, w.points[w.points.length - 1].y);
    for (let i = 1; i + 1 < w.points.length; i++) add(w.points[i].x, w.points[i].y, 2);
  }
  for (const p of sheet.parts) {
    const def = defs.get(p.defId);
    if (!def) continue;
    for (const pin of def.pins) {
      const q = pinWorld(p, pin);
      add(q.x, q.y);
    }
  }
  for (const w of sheet.wires) {
    for (const p of w.points) {
      for (const other of sheet.wires) {
        if (other.id === w.id) continue;
        for (let j = 0; j + 1 < other.points.length; j++) {
          if (pointKey(p) === pointKey(other.points[j]) || pointKey(p) === pointKey(other.points[j + 1])) continue;
          if (pointOnSegment(p, other.points[j], other.points[j + 1])) add(p.x, p.y);
        }
      }
    }
  }
  return (
    <g>
      {[...counts.values()]
        .filter((c) => c.n >= 3)
        .map((c, i) => (
          <circle key={i} cx={c.x} cy={c.y} r={5.5} fill="#334155" />
        ))}
    </g>
  );
}

export function SheetSvg({ sheet, defs, showPinNames, title }: ExportProps) {
  const box = sheetBBox(sheet, defs) ?? { x1: 0, y1: 0, x2: 800, y2: 600 };
  const margin = 80;
  const w = Math.max(200, box.x2 - box.x1 + margin * 2);
  const h = Math.max(140, box.y2 - box.y1 + margin * 2);
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${w} ${h}`} width={w} height={h}>
      <rect width={w} height={h} fill="#ffffff" />
      <g transform={`translate(${margin - box.x1} ${margin - box.y1})`}>
        {sheet.wires.map((wire) => (
          <path
            key={wire.id}
            d={wire.points.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ')}
            fill="none"
            stroke="#334155"
            strokeWidth={3.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        <JunctionDots sheet={sheet} defs={defs} />
        {sheet.parts.map((part) => {
          const def = defs.get(part.defId);
          return def ? <PartSymbol key={part.id} part={part} def={def} pinValues={null} showPinNames={showPinNames} /> : null;
        })}
        {sheet.labels.map((l) => (
          <text key={l.id} x={l.x} y={l.y} fontSize={l.size ?? 22} fill="#0f172a" fontFamily="ui-sans-serif, system-ui">
            {l.text}
          </text>
        ))}
        {title ? (
          <text x={box.x1} y={box.y1 - 36} fontSize={30} fill="#0f172a" fontWeight={600} fontFamily="ui-sans-serif, system-ui">
            {title}
          </text>
        ) : null}
      </g>
    </svg>
  );
}

export function svgStringForSheet(sheet: Sheet, defs: Map<string, PartDef>, showPinNames: boolean, title?: string): string {
  return renderToStaticMarkup(<SheetSvg sheet={sheet} defs={defs} showPinNames={showPinNames} title={title} />);
}

export function downloadSvg(project: Project, sheet: Sheet, defs: Map<string, PartDef>, fileName: string): void {
  const svg = svgStringForSheet(sheet, defs, project.settings.showPinNames, sheet.name);
  downloadBlob(fileName.endsWith('.svg') ? fileName : `${fileName}.svg`, new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
}

export async function downloadPng(project: Project, sheet: Sheet, defs: Map<string, PartDef>, fileName: string): Promise<void> {
  const svg = svgStringForSheet(sheet, defs, project.settings.showPinNames, sheet.name);
  const box = sheetBBox(sheet, defs) ?? { x1: 0, y1: 0, x2: 800, y2: 600 };
  const w = Math.max(200, box.x2 - box.x1 + 160);
  const h = Math.max(140, box.y2 - box.y1 + 160);
  const scale = Math.min(2.5, Math.max(1, 4000 / Math.max(w, h)));
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('canvas 2d unavailable'));
        return;
      }
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('PNG export failed'));
          return;
        }
        downloadBlob(fileName.endsWith('.png') ? fileName : `${fileName}.png`, blob);
        resolve();
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('SVG render failed'));
    img.src = url;
  });
}

export function printSheet(project: Project, sheet: Sheet, defs: Map<string, PartDef>): void {
  const svg = svgStringForSheet(sheet, defs, project.settings.showPinNames, sheet.name);
  const win = window.open('', '_blank');
  if (!win) throw new Error('Браузер заблокировал окно печати. Разрешите всплывающие окна.');
  win.document.write(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${sheet.name} — LogicCraft</title>
  <style>
    @page { size: landscape; margin: 10mm; }
    html, body { margin: 0; padding: 0; background: #fff; }
    svg { width: 100%; height: auto; max-height: 95vh; }
  </style></head><body>${svg}
  <script>window.addEventListener('load', function(){ setTimeout(function(){ window.print(); }, 250); });<\/script>
  </body></html>`);
  win.document.close();
}
