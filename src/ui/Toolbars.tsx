import React from 'react';
import { formatTime } from './format';
import type { Tool } from './types';

interface Props {
  tool: Tool;
  onTool: (t: Tool) => void;
  onAction: (id: string) => void;
  timeNs: number;
  running: boolean;
  speed: number;
  onSpeed: (v: number) => void;
}

type Btn = { icon: number; title: string; action?: string; tool?: Tool };

const MAIN: Btn[] = [
  { icon: 0, title: 'New circuit', action: 'file.new' },
  { icon: 1, title: 'Open circuit', action: 'file.open' },
  { icon: 2, title: 'Save circuit', action: 'file.save' },
  { icon: 3, title: 'Print', action: 'file.print' },
  { icon: 4, title: 'Cut', action: 'edit.cut' },
  { icon: 5, title: 'Copy', action: 'edit.copy' },
  { icon: 6, title: 'Paste', action: 'edit.paste' },
  { icon: 7, title: 'Delete', action: 'edit.delete' },
  { icon: 8, title: 'Undo', action: 'edit.undo' },
  { icon: 9, title: 'Find', action: 'view.find' },
  { icon: 10, title: 'Help', action: 'help.shortcuts' },
  { icon: 11, title: 'Select (arrow)', tool: 'select' },
  { icon: 12, title: 'Draw wire', tool: 'wire' },
  { icon: 13, title: 'Text', tool: 'text' },
  { icon: 14, title: 'Zoom in', action: 'view.zoomIn' },
  { icon: 15, title: 'Zoom out', action: 'view.zoomOut' },
  { icon: 16, title: 'Reduce to fit', action: 'view.fit' },
  { icon: 17, title: 'Normal size', action: 'view.normal' },
  { icon: 18, title: 'Center in page', action: 'view.center' },
  { icon: 19, title: 'Page setup', action: 'view.sheetSize' },
  { icon: 20, title: 'Parts palette', action: 'window.library' },
  { icon: 21, title: 'Libraries', action: 'file.libraries' },
  { icon: 22, title: 'Pin information', action: 'options.info' },
  { icon: 23, title: 'Run / stop simulation', action: 'sim.runStop' },
];

const SIM: Btn[] = [
  { icon: 0, title: 'Simulation mode', action: 'sim.mode' },
  { icon: 1, title: 'Analog device', action: 'options.partType' },
  { icon: 2, title: 'Digital device', action: 'options.partType' },
  { icon: 3, title: 'Device wizard', action: 'help.shortcuts' },
  { icon: 4, title: 'Zap', action: 'edit.zap' },
  { icon: 5, title: 'Undo', action: 'edit.undo' },
  { icon: 6, title: 'Delete', action: 'edit.delete' },
  { icon: 7, title: 'Add junction', action: 'edit.point' },
  { icon: 8, title: 'No-connect', action: 'edit.point' },
  { icon: 9, title: 'Bus', action: 'edit.bus' },
  { icon: 10, title: 'Pop up hierarchy', action: 'options.popUp' },
  { icon: 11, title: 'Push into hierarchy', action: 'options.pushInto' },
  { icon: 12, title: 'Part type', action: 'options.partType' },
];

function Bar({ buttons, sprite, tool, onTool, onAction }: { buttons: Btn[]; sprite: string; tool: Tool; onTool: (t: Tool) => void; onAction: (id: string) => void }) {
  return (
    <div className="toolbar-row">
      {buttons.map((b, i) => (
        <button
          key={i}
          className={`tb-btn ${b.tool && tool === b.tool ? 'active' : ''}`}
          title={b.title}
          onClick={() => (b.tool ? onTool(b.tool) : b.action ? onAction(b.action) : undefined)}
        >
          <span className="tb-sprite" style={{ backgroundImage: `url(${sprite})`, backgroundPosition: `${-b.icon * 16}px 0` }} />
        </button>
      ))}
    </div>
  );
}

export function Toolbars({ tool, onTool, onAction, timeNs, running, speed, onSpeed }: Props) {
  return (
    <div className="toolbars">
      <div className="toolbar-line">
        <Bar buttons={MAIN} sprite={new URL('../assets/toolbar-main.png', import.meta.url).href} tool={tool} onTool={onTool} onAction={onAction} />
        <div className="toolbar-gap" />
      </div>
      <div className="toolbar-line second">
        <Bar buttons={SIM} sprite={new URL('../assets/toolbar-sim.png', import.meta.url).href} tool={tool} onTool={onTool} onAction={onAction} />
        <div className="toolbar-sep" />
        <button className="tb-transport run" title={running ? 'Stop simulation' : 'Run simulation'} onClick={() => onAction(running ? 'sim.stop' : 'sim.run')}>{running ? '■' : '▶'}</button>
        <button className="tb-transport" title="Single step" onClick={() => onAction('sim.step')}>▮▶</button>
        <button className="tb-transport" title="Reset simulation" onClick={() => onAction('sim.reset')}>↺</button>
        <div className="toolbar-gap" />
        <input className="speed-slider" type="range" min={0.25} max={4} step={0.25} value={speed} onChange={(e) => onSpeed(Number(e.target.value))} title="Simulation speed" />
        <span className="speed-label">{speed}×</span>
        <input className="time-display" value={formatTime(timeNs)} readOnly tabIndex={-1} />
      </div>
    </div>
  );
}
