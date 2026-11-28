import React from 'react';
import { formatTime } from './format';
import { t } from '../i18n';
import type { Tool } from './types';

interface Props {
  tool: Tool;
  onTool: (t: Tool) => void;
  onAction: (id: string) => void;
  timeNs: number;
  running: boolean;
  paused?: boolean;
  showDraw?: boolean;
  showSim?: boolean;
  speed: number;
  onSpeed: (v: number) => void;
}

type Btn = { icon: number; title: string; action?: string; tool?: Tool; disabled?: boolean; gap?: boolean; toggle?: 'run' | 'pause' };

// Icon order follows the original LogicWorks toolbar (sprite index == position).
const MAIN: Btn[] = [
  { icon: 0, title: 'New circuit', action: 'file.new' },
  { icon: 1, title: 'Open circuit', action: 'file.open' },
  { icon: 2, title: 'Save circuit', action: 'file.save' },
  { icon: 3, title: 'Print', action: 'file.print' },
  { icon: 4, title: 'Cut', action: 'edit.cut', gap: true },
  { icon: 5, title: 'Copy', action: 'edit.copy' },
  { icon: 6, title: 'Paste', action: 'edit.paste' },
  { icon: 7, title: 'Paste special', disabled: true },
  { icon: 8, title: 'Help', action: 'help.shortcuts' },
  { icon: 9, title: 'Zoom in', action: 'view.zoomIn' },
  { icon: 10, title: 'Zoom out', action: 'view.zoomOut' },
  { icon: 11, title: 'Select', tool: 'select', gap: true },
  { icon: 12, title: 'Draw wire', tool: 'wire' },
  { icon: 13, title: 'Text', tool: 'text' },
  { icon: 14, title: 'Add junction', disabled: true },
  { icon: 15, title: 'Add bus tap', disabled: true },
  { icon: 16, title: 'Reduce to fit', action: 'view.fit', gap: true },
  { icon: 17, title: 'Normal size', action: 'view.normal' },
  { icon: 18, title: 'Center in page', action: 'view.center' },
  { icon: 19, title: 'Page setup', action: 'view.sheetSize' },
  { icon: 20, title: 'Pin information', action: 'options.info', gap: true },
  { icon: 21, title: 'Libraries', action: 'window.library' },
];

const SIM: Btn[] = [
  { icon: 0, title: 'Schematic wizard', disabled: true },
  { icon: 1, title: 'Fix-up', disabled: true },
  { icon: 2, title: 'Probe', disabled: true },
  { icon: 3, title: 'Unknown values', disabled: true },
  { icon: 4, title: 'Run / stop simulation', action: 'sim.runStop', toggle: 'run' },
  { icon: 5, title: 'Reset simulation', action: 'sim.reset' },
  { icon: 6, title: 'Delete', action: 'edit.delete' },
  { icon: 7, title: 'Timing: zoom in', action: 'timing.zoomIn', gap: true },
  { icon: 8, title: 'Timing: zoom out', action: 'timing.zoomOut' },
  { icon: 9, title: 'Timing: show all', action: 'timing.fit' },
  { icon: 10, title: 'Single step', action: 'sim.step', gap: true },
  { icon: 11, title: 'Pause', action: 'sim.stop', toggle: 'pause' },
];

function Bar({ buttons, sprite, tool, onTool, onAction, running, paused }: { buttons: Btn[]; sprite: string; tool: Tool; onTool: (t: Tool) => void; onAction: (id: string) => void; running?: boolean; paused?: boolean }) {
  return (
    <div className="toolbar-row">
      {buttons.map((b, i) => (
        <React.Fragment key={i}>
        {b.gap && <div className="toolbar-sep" />}
        <button
          className={`tb-btn ${(b.tool && tool === b.tool) || (b.toggle === 'run' && running) || (b.toggle === 'pause' && paused) ? 'active' : ''}`}
          title={t(b.title)}
          disabled={b.disabled}
          onClick={() => (b.tool ? onTool(b.tool) : b.action ? onAction(b.action) : undefined)}
        >
          <span className="tb-sprite" style={{ backgroundImage: `url(${sprite})`, backgroundPosition: `${-b.icon * 16}px 0` }} />
        </button>
        </React.Fragment>
      ))}
    </div>
  );
}

export function Toolbars({ tool, onTool, onAction, timeNs, running, paused, speed, onSpeed, showDraw = true, showSim = true }: Props) {
  return (
    <div className="toolbars">
      {showDraw && <div className="toolbar-line">
        <Bar buttons={MAIN} sprite={new URL('../assets/toolbar-main.png', import.meta.url).href} tool={tool} onTool={onTool} onAction={onAction} />
        <div className="toolbar-gap" />
      </div>}
      {showSim && <div className="toolbar-line second">
        <Bar buttons={SIM} sprite={new URL('../assets/toolbar-sim.png', import.meta.url).href} tool={tool} onTool={onTool} onAction={onAction} running={running} paused={paused} />
        <div className="toolbar-gap" />
        <input className="speed-slider" type="range" min={0.25} max={4} step={0.25} value={speed} onChange={(e) => onSpeed(Number(e.target.value))} title={t("Simulation speed")} />
        <input className="time-display" value={formatTime(timeNs)} readOnly tabIndex={-1} />
      </div>}
    </div>
  );
}
