export interface MenuAction {
  id: string;
  label: string;
  shortcut?: string;
  check?: () => boolean;
  disabled?: boolean;
}
export interface MenuSeparator {
  sep: true;
}
export type MenuEntry = MenuAction | MenuSeparator;
export interface MenuDef {
  label: string;
  entries: MenuEntry[];
}

function item(id: string, label: string, shortcut?: string): MenuAction {
  return { id, label, shortcut };
}
const sep: MenuSeparator = { sep: true };

export function buildMenus(): MenuDef[] {
  return [
    {
      label: '&File',
      entries: [
        item('file.new', '&New', 'Ctrl+N'),
        item('file.open', '&Open...', 'Ctrl+O'),
        item('file.importCct', '&Import LogicCraft .cct...'),
        item('file.close', '&Close', 'Ctrl+W'),
        sep,
        item('file.save', '&Save', 'Ctrl+S'),
        item('file.saveAs', 'Save &As...', 'Ctrl+Shift+A'),
        item('file.revert', '&Revert', 'Ctrl+M'),
        sep,
        item('file.exportSvg', 'Export SVG...'),
        item('file.exportPng', 'Export PNG...'),
        item('file.exportCct', 'Export LogicWorks .&cct...'),
        sep,
        item('file.print', '&Print...', 'Ctrl+P'),
        item('file.printSetup', 'P&rint Setup...'),
        sep,
        item('file.recent', 'Recent File'),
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
        item('edit.bus', 'Draw &Bus', 'Ctrl+Shift+B'),
        item('edit.zap', '&Zap', 'Ctrl+H'),
        item('edit.point', 'P&oint'),
      ],
    },
    {
      label: '&View',
      entries: [
        item('view.toolbar', '&Drawing Toolbar'),
        item('view.statusbar', '&Status Bar'),
        item('view.library', '&Parts Palette'),
        item('view.browser', 'Browser'),
        sep,
        item('view.normal', 'Normal Size', 'Ctrl+Shift+N'),
        item('view.fit', 'Reduce to Fit', 'Ctrl+Shift+F'),
        item('view.zoomIn', 'Zoom In', 'Ctrl+Shift+E'),
        item('view.zoomOut', 'Zoom Out', 'Ctrl+Shift+R'),
        item('view.magnify', 'Magnify', 'Ctrl+Shift+M'),
        sep,
        item('view.goto', '&Go To Selection', 'Ctrl+G'),
        item('view.find', 'Find...'),
        item('view.center', '&Center in Page'),
        item('view.pages', 'Pages...'),
        sep,
        item('view.prefs', 'Design Pre&ferences...', 'Ctrl+J'),
        sep,
        item('view.importSheet', 'Import Sheet Info...'),
        item('view.sheetSize', 'Sheet Size Wizard...'),
        item('view.borderWizard', 'Border Wizard...'),
        item('view.hierarchyWizard', 'Hierarchy Wizard...'),
      ],
    },
    {
      label: '&Options',
      entries: [
        item('options.orientation', '&Orientation...', 'Ctrl+Q'),
        item('options.info', 'Get &Info...', 'Ctrl+I'),
        item('options.breakout', '&New Breakout...', 'Ctrl+B'),
        item('options.designAttributes', 'Design Attributes...'),
        item('options.attributeFields', 'Define Attribute Fields...'),
        sep,
        item('options.pushInto', 'Push Into', 'Ctrl+Shift+I'),
        item('options.popUp', 'Pop &Up', 'Ctrl+Shift+U'),
        sep,
        item('options.naming', 'Naming and Packaging'),
        item('options.partType', 'Part Type'),
        item('options.subcircuit', 'Sub-circuit'),
        sep,
        sep,
        item('options.lang.en', 'English'),
        item('options.lang.ru', 'Русский'),
        sep,
        item('options.grid', 'Show Grid'),
        item('options.pinNames', 'Show Pin Names'),
        item('options.levelColors', 'Color Wires by Signal Level'),
      ],
    },
    {
      label: '&Simulation',
      entries: [
        item('sim.run', '&Run'),
        item('sim.halt', 'S&top'),
        item('sim.stop', '&Pause'),
        item('sim.step', '&Step'),
        item('sim.reset', 'Re&set'),
        sep,
        item('sim.faster', '&Faster'),
        item('sim.slower', 'S&lower'),
        sep,
        item('window.timing', '&Timing Window'),
      ],
    },
    {
      label: '&Window',
      entries: [
        item('window.cascade', '&Cascade'),
        item('window.tile', '&Tile'),
        item('window.library', '&Parts Palette'),
      ],
    },
    {
      label: '&Help',
      entries: [
        item('help.about', '&About LogicCraft...'),
        item('help.shortcuts', 'Keyboard Shortcuts...'),
        item('help.libraries', 'Library Folder...'),
      ],
    },
  ];
}
