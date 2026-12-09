import { MC_ICON } from './mcIcon';
export interface MenuAction {
  id: string;
  label: string;
  shortcut?: string;
  check?: () => boolean;
  disabled?: boolean;
  /** small picture shown before the label (data URI) */
  icon?: string;
  /** task id from docs/TASKS.md for items that are not implemented yet */
  stub?: string;
}
export interface MenuSeparator {
  sep: true;
}
export type MenuEntry = MenuAction | MenuSeparator;
export interface MenuDef {
  label: string;
  entries: MenuEntry[];
}

function item(id: string, label: string, shortcut?: string, icon?: string): MenuAction {
  return { id, label, shortcut, icon };
}
const sep: MenuSeparator = { sep: true };

/** item that is not implemented: opens a dialog with its task number (see docs/TASKS.md) */
function stub(task: string, label: string, shortcut?: string): MenuAction {
  return { id: `stub:${task}:${label.replace(/&|\.\.\./g, '')}`, label, shortcut, stub: task };
}

export interface RecentItem {
  path: string;
  name: string;
}
export interface DocItem {
  id: string;
  name: string;
}

export function buildMenus(recent: RecentItem[] = [], docs: DocItem[] = [], web = false): MenuDef[] {
  const menus = buildMenusRaw(recent, docs);
  if (!web) return menus;
  // a browser tab cannot close itself: no Exit in the web version
  return menus.map((m) => {
    const entries = m.entries.filter((e) => !('id' in e && e.id === 'file.exit'));
    while (entries.length && 'sep' in entries[entries.length - 1]) entries.pop();
    return { ...m, entries };
  });
}

function buildMenusRaw(recent: RecentItem[], docs: DocItem[]): MenuDef[] {
  return [
    {
      label: '&File',
      entries: [
        item('file.new', '&New', 'Ctrl+N'),
        item('file.open', '&Open...', 'Ctrl+O'),
        item('file.close', '&Close', 'Ctrl+W'),
        item('file.save', '&Save', 'Ctrl+S'),
        item('file.saveAs', 'Save &As...', 'Ctrl+Shift+A'),
        item('file.revert', '&Revert', 'Ctrl+M'),
        sep,
        item('file.importCct', '&Import LogicWorks .cct...'),
        item('file.exportCct', 'Export LogicWorks .cct...'),
        item('file.exportMinecraft', 'Export to Minecraft (redstone)...', undefined, MC_ICON),
        item('file.exportSvg', 'Export SVG...'),
        item('file.exportPng', 'Export PNG...'),
        item('file.embedLibs', 'Include Libraries in Saved Files'),
        sep,
        item('file.print', '&Print...', 'Ctrl+P'),
        stub('T-013', 'P&rint Setup...'),
        sep,
        ...(recent.length
          ? [...recent.map((r, i) => item(`file.recent.${i}`, `${i + 1}  ${r.name}`)), item('file.recentClear', 'Clear recent files')]
          : [{ id: 'file.recent.none', label: 'Recent Files', disabled: true } as MenuAction]),
        sep,
        item('file.exit', 'E&xit', 'Alt+F4'),
      ],
    },
    {
      label: '&Edit',
      entries: [
        item('edit.undo', '&Undo', 'Ctrl+Z'),
        item('edit.redo', '&Redo', 'Ctrl+Shift+Z'),
        sep,
        item('edit.cut', 'Cu&t', 'Ctrl+X'),
        item('edit.copy', '&Copy', 'Ctrl+C'),
        item('edit.paste', '&Paste', 'Ctrl+V'),
        item('edit.delete', '&Delete', 'Del'),
        item('edit.duplicate', 'Du&plicate', 'Ctrl+D'),
        sep,
        item('edit.selectAll', 'Select &All', 'Ctrl+A'),
        item('edit.text', '&Text', 'Ctrl+E'),
        item('edit.signal', 'Draw &Signal', 'Ctrl+Shift+S'),
        stub('T-001', 'Draw &Bus', 'Ctrl+Shift+B'),
        item('edit.zap', '&Zap', 'Ctrl+H'),
        item('edit.point', 'P&oint', 'spacebar'),
      ],
    },
    {
      label: '&View',
      entries: [
        item('view.drawToolbar', '&Drawing Toolbar'),
        item('view.simToolbar', '&Simulation Toolbar'),
        item('view.statusbar', 'Status &Bar'),
        item('window.timing', '&Timing Window'),
        item('window.library', '&Parts Palette'),
        sep,
        item('view.normal', 'Normal Size', 'Ctrl+Shift+N'),
        item('view.fit', 'Reduce to Fit', 'Ctrl+Shift+F'),
        item('view.zoomIn', 'Zoom In', 'Ctrl+Shift+E'),
        item('view.zoomOut', 'Zoom Out', 'Ctrl+Shift+R'),
        stub('T-011', 'Magnify', 'Ctrl+Shift+M'),
        sep,
        item('options.grid', 'Show Grid'),
        item('options.pinNames', 'Show Pin Names'),
        item('options.levelColors', 'Color Wires by Signal Level'),
      ],
    },
    {
      label: 'Sche&matic',
      entries: [
        item('schematic.goto', '&Go To Selection', 'Ctrl+G'),
        item('schematic.orientation', '&Orientation...', 'Ctrl+Q'),
        item('options.info', 'Get &Info...', 'Ctrl+I'),
        stub('T-001', 'New &Breakout...', 'Ctrl+B'),
        sep,
        item('lib.make', 'New Part from &Circuit...'),
        item('lib.manage', '&Libraries...'),
        sep,
        item('lib.pushInto', 'Push &Into', 'Ctrl+Shift+I'),
        item('lib.popUp', 'Pop &Up', 'Ctrl+Shift+U'),
        item('lib.expand', '&Expand Sub-circuit'),
        item('lib.detach', '&Detach Sub-circuit'),
        item('lib.symbol', 'Edit &Symbol…'),
        stub('T-002', 'Attach Sub-circuit...'),
        stub('T-002', 'Discard Sub-circuit...'),
        sep,
        item('view.prefs', 'Design &Preferences...', 'Ctrl+J'),
        item('view.center', '&Center in Page'),
        stub('T-004', 'Sheet Size...'),
      ],
    },
    {
      label: 'Si&mulation',
      entries: [
        item('sim.step', 'Single Step', 'Ctrl+L'),
        item('sim.runStop', '&Run', 'Ctrl+R'),
        item('sim.reset', 'Reset Simulation', 'Ctrl+F'),
        item('sim.clearUnknowns', 'Clear Unknowns', 'Ctrl+U'),
        sep,
        stub('T-005', 'Simulation Params...', 'Ctrl+K'),
        item('sim.addToTiming', 'Add to Timing', 'Ctrl+T'),
        item('sim.addAuto', 'Add Automatically'),
        stub('T-014', 'Add as Group', 'Ctrl+Shift+T'),
        sep,
        stub('T-007', 'Stick Signals...', 'Ctrl+Y'),
        stub('T-008', 'Import Timing...'),
        stub('T-008', 'Export Timing...'),
        stub('T-008', 'Print Timing...', 'Ctrl+Shift+P'),
        stub('T-008', 'Timing Print Setup...'),
        sep,
        stub('T-009', 'PROM/RAM/PLA Wizard'),
        sep,
        item('sim.faster', 'Faster'),
        item('sim.slower', 'Slower'),
      ],
    },
    {
      label: 'C&ode',
      entries: [item('file.circuitText', '&Circuit Code Editor...'), item('text.reference', 'Code &Reference...')],
    },
    {
      label: '&Window',
      entries: [
        stub('T-003', '&Cascade'),
        stub('T-003', '&Tile'),
        item('window.library', '&Parts Palette'),
        item('window.timing', '&Timing Window'),
        sep,
        ...docs.map((d, i) => item(`window.doc.${d.id}`, `${i + 1}  ${d.name}`)),
      ],
    },
    {
      label: '&Help',
      entries: [
        item('help.about', '&About LogicCraft...'),
        item('help.website', 'LogicCraft &Website'),
        item('help.github', '&GitHub Repository'),
        item('help.issues', 'Report an &Issue...'),
        sep,
        item('help.shortcuts', 'Keyboard Shortcuts...'),
        item('help.libraries', 'Library Folder...'),
        sep,
        item('options.lang.en', 'English'),
        item('options.lang.ru', 'Русский'),
      ],
    },
  ];
}
