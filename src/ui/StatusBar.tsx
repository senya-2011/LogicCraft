import React from 'react';
import { formatTime, formatZoom } from './format';
import type { SimStatus } from './useSimulation';

export function StatusBar({ message, cursor, zoom, time, status, sheetName }: { message: string; cursor: { x: number; y: number } | null; zoom: number; time: number; status: SimStatus; sheetName: string }) {
  return (
    <div className="statusbar">
      <div className="status-pane grow">{message || 'Ready'}</div>
      <div className="status-pane small">{sheetName}</div>
      <div className="status-pane small">{cursor ? `X ${Math.round(cursor.x)}  Y ${Math.round(cursor.y)}` : ''}</div>
      <div className="status-pane small">{status === 'running' ? 'Simulating' : status === 'paused' ? 'Paused' : 'Stopped'} {formatTime(time)}</div>
      <div className="status-pane tiny">{formatZoom(zoom)}</div>
    </div>
  );
}
