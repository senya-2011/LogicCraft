import type { Behavior, BodyDef, PartDef, PinDef, Project } from '../model';

/* ------------------------------------------------------------------ */
/* Builders                                                           */
/* ------------------------------------------------------------------ */

interface GateOpts {
  invertedOutput?: boolean;
  invertedInputs?: number[];
  description?: string;
  keywords?: string[];
}

export function gate(id: string, name: string, op: 'and' | 'or' | 'xor', n: number, opts: GateOpts = {}): PartDef {
  const h = n * 140;
  const pins: PinDef[] = [];
  for (let i = 0; i < n; i++) {
    pins.push({
      name: `IN${String.fromCharCode(65 + i)}`,
      x: 0,
      y: 70 + i * 140,
      dir: 'in',
      inverted: opts.invertedInputs?.includes(i),
      aliases: [`A${i + 1}`, `I${i + 1}`],
    });
  }
  pins.push({ name: 'OUT', x: 560, y: h / 2, dir: 'out', inverted: opts.invertedOutput, aliases: ['Y', 'Q'] });
  return {
    id,
    name,
    category: 'Логические элементы',
    prefix: 'U',
    pins,
    body: { kind: 'gate', shape: op, width: 560, height: h },
    behavior: { kind: 'gate', op, inputs: n, invertedOutput: opts.invertedOutput, invertedInputs: opts.invertedInputs },
    description: opts.description ?? `${n}-входовый ${name}`,
    keywords: opts.keywords,
    source: 'builtin',
  };
}

function notDef(id: string, name: string, inverted = true, opts: GateOpts = {}): PartDef {
  return {
    id,
    name,
    category: 'Логические элементы',
    prefix: 'U',
    pins: [
      { name: 'IN', x: 0, y: 140, dir: 'in' },
      { name: 'OUT', x: 480, y: 140, dir: 'out', inverted },
    ],
    body: { kind: 'gate', shape: inverted ? 'not' : 'buffer', width: 480, height: 280 },
    behavior: { kind: inverted ? 'not' : 'buffer', inputs: 1, invertedOutput: inverted },
    description: opts.description ?? name,
    keywords: opts.keywords,
    source: 'builtin',
  };
}

interface BoxPinSpec {
  name: string;
  side: 'left' | 'right' | 'top' | 'bottom';
  /** position along the side; defaults to evenly spaced */
  pos?: number;
  dir: PinDef['dir'];
  inverted?: boolean;
  clock?: boolean;
  hideName?: boolean;
  activeLow?: boolean;
  width?: number;
  aliases?: string[];
}

function box(
  id: string,
  name: string,
  category: string,
  prefix: string,
  w: number,
  h: number,
  behavior: Behavior,
  pinSpecs: BoxPinSpec[],
  extra: Partial<PartDef> = {},
  bodyExtra: Partial<Extract<BodyDef, { kind: 'rect' }>> = {},
): PartDef {
  const counters: Record<string, number> = {};
  const pins: PinDef[] = pinSpecs.map((p) => {
    counters[p.side] = (counters[p.side] ?? 0) + 1;
    let x: number;
    let y: number;
    if (p.side === 'left') {
      x = -70;
      y = p.pos ?? 60 + (counters.left - 1) * 80;
    } else if (p.side === 'right') {
      x = w + 70;
      y = p.pos ?? 60 + (counters.right - 1) * 80;
    } else if (p.side === 'top') {
      x = p.pos ?? 70 + (counters.top - 1) * 80;
      y = -70;
    } else {
      x = p.pos ?? 70 + (counters.bottom - 1) * 80;
      y = h + 70;
    }
    return {
      name: p.name,
      x,
      y,
      dir: p.dir,
      inverted: p.inverted,
      clock: p.clock,
      hideName: p.hideName,
      activeLow: p.activeLow,
      width: p.width,
      aliases: p.aliases,
    };
  });
  return {
    id,
    name,
    category,
    prefix,
    pins,
    body: { kind: 'rect', width: w, height: h, label: name, rounded: false, ...bodyExtra },
    behavior,
    description: extra.description ?? name,
    keywords: extra.keywords,
    defaults: extra.defaults,
    source: 'builtin',
  };
}

/* ------------------------------------------------------------------ */
/* Gates                                                              */
/* ------------------------------------------------------------------ */

const gateDefs: PartDef[] = [
  gate('AND-2', 'AND-2', 'and', 2),
  gate('AND-3', 'AND-3', 'and', 3),
  gate('AND-4', 'AND-4', 'and', 4),
  gate('AND-8', 'AND-8', 'and', 8),
  gate('NAND-2', 'NAND-2', 'and', 2, { invertedOutput: true }),
  gate('NAND-3', 'NAND-3', 'and', 3, { invertedOutput: true }),
  gate('NAND-4', 'NAND-4', 'and', 4, { invertedOutput: true }),
  gate('NAND-5', 'NAND-5', 'and', 5, { invertedOutput: true }),
  gate('NAND-8', 'NAND-8', 'and', 8, { invertedOutput: true }),
  gate('NAND-16', 'NAND-16', 'and', 16, { invertedOutput: true }),
  gate('OR-2', 'OR-2', 'or', 2),
  gate('OR-3', 'OR-3', 'or', 3),
  gate('OR-4', 'OR-4', 'or', 4),
  gate('OR-8', 'OR-8', 'or', 8),
  gate('NOR-2', 'NOR-2', 'or', 2, { invertedOutput: true }),
  gate('NOR-3', 'NOR-3', 'or', 3, { invertedOutput: true }),
  gate('NOR-4', 'NOR-4', 'or', 4, { invertedOutput: true }),
  gate('NOR-8', 'NOR-8', 'or', 8, { invertedOutput: true }),
  gate('XOR-2', 'XOR-2', 'xor', 2),
  gate('XOR-3', 'XOR-3', 'xor', 3),
  gate('XOR-4', 'XOR-4', 'xor', 4),
  gate('XOR-8', 'XOR-8', 'xor', 8),
  gate('XNOR-2', 'XNOR-2', 'xor', 2, { invertedOutput: true }),
  gate('XNOR-3', 'XNOR-3', 'xor', 3, { invertedOutput: true }),
  gate('XNOR-4', 'XNOR-4', 'xor', 4, { invertedOutput: true }),
  gate('XNOR-8', 'XNOR-8', 'xor', 8, { invertedOutput: true }),
  notDef('NOT', 'NOT', true),
  notDef('Buffer-1', 'Buffer-1', false),
];

// Inverted-input gate variants "<gate> (k-Inv)": the LAST k inputs carry bubbles, as in the original
// libraries (verified against the symbols in Simulation Gates.clf).
for (const def of [...gateDefs]) {
  if (def.behavior.kind !== 'gate') continue;
  const n = def.behavior.inputs ?? 2;
  if (n < 2 || n > 4) continue;
  for (let k = 1; k <= n; k++) {
    const inv = Array.from({ length: k }, (_, i) => n - 1 - i);
    const id = `${def.id} (${k}-Inv)`;
    gateDefs.push(
      gate(id, id, def.behavior.op ?? 'and', n, {
        invertedOutput: def.behavior.invertedOutput,
        invertedInputs: inv,
      }),
    );
  }
}

/* ------------------------------------------------------------------ */
/* Tri-state / open collector                                         */
/* ------------------------------------------------------------------ */

gateDefs.push(
  box(
    'Buffer-1 T.S.',
    'Buffer-1 T.S.',
    'Логические элементы',
    'U',
    220,
    200,
    { kind: 'tristate', activeLow: true, enablePin: 'EN/' },
    [
      { name: 'D', side: 'left', pos: 70, dir: 'in' },
      { name: 'EN/', side: 'left', pos: 150, dir: 'in', inverted: true },
      { name: 'Q', side: 'right', pos: 110, dir: 'out' },
    ],
    { description: 'Буфер с третьим состоянием' },
  ),
  box(
    'Buffer-1 O.C.',
    'Buffer-1 O.C.',
    'Логические элементы',
    'U',
    220,
    180,
    { kind: 'tristate', openCollector: true } as Behavior,
    [
      { name: 'D', side: 'left', pos: 90, dir: 'in' },
      { name: 'Q', side: 'right', pos: 90, dir: 'out' },
    ],
    { description: 'Буфер с открытым коллектором' },
  ),
);

/* ------------------------------------------------------------------ */
/* I/O devices                                                        */
/* ------------------------------------------------------------------ */

const ioDefs: PartDef[] = [];

ioDefs.push({
  id: 'Binary Switch',
  name: 'Binary Switch',
  category: 'Ввод / вывод',
  prefix: 'SW',
  pins: [{ name: 'OUT', x: 200, y: 80, dir: 'out' }],
  body: {
    kind: 'shape',
    width: 200,
    height: 160,
    prims: [
      { t: 'text', x: 18, y: 56, text: '1', size: 28, anchor: 'middle' },
      { t: 'line', x1: 32, y1: 46, x2: 56, y2: 46 },
      { t: 'text', x: 18, y: 126, text: '0', size: 28, anchor: 'middle' },
      { t: 'line', x1: 32, y1: 116, x2: 56, y2: 116 },
      { t: 'line', x1: 130, y1: 80, x2: 200, y2: 80 },
    ],
  },
  behavior: { kind: 'switch' },
  defaults: { value: '0' },
  description: 'Двоичный переключатель: 0/1',
  keywords: ['switch', 'переключатель', 'SPST'],
  source: 'builtin',
});

ioDefs.push({
  id: 'Pushbutton',
  name: 'Pushbutton',
  category: 'Ввод / вывод',
  prefix: 'SW',
  pins: [{ name: 'OUT', x: 200, y: 80, dir: 'out' }],
  body: {
    kind: 'shape',
    width: 200,
    height: 160,
    prims: [
      { t: 'line', x1: 0, y1: 100, x2: 50, y2: 100 },
      { t: 'line', x1: 150, y1: 100, x2: 200, y2: 100 },
      { t: 'circle', cx: 50, cy: 100, r: 6, fill: '#fff' },
      { t: 'circle', cx: 150, cy: 100, r: 6, fill: '#fff' },
      { t: 'line', x1: 50, y1: 100, x2: 50, y2: 70 },
      { t: 'line', x1: 150, y1: 100, x2: 150, y2: 70 },
      { t: 'line', x1: 50, y1: 70, x2: 150, y2: 70 },
    ],
  },
  behavior: { kind: 'pushbutton' },
  description: 'Кнопка: 1 пока удерживается',
  keywords: ['button', 'кнопка'],
  source: 'builtin',
});

ioDefs.push(
  box(
    'Clock',
    'Clock',
    'Ввод / вывод',
    'CLK',
    200,
    140,
    { kind: 'clock' },
    [{ name: 'OUT', side: 'right', pos: 70, dir: 'out' }],
    { defaults: { freq: '10' }, description: 'Генератор прямоугольных импульсов (частота в Гц)', keywords: ['clock', 'генератор', 'тактовый'] },
    { label: '' },
  ),
);

ioDefs.push({
  id: 'Binary Probe',
  name: 'Binary Probe',
  category: 'Ввод / вывод',
  prefix: 'P',
  pins: [{ name: 'IN', x: 0, y: 70, dir: 'in' }],
  body: {
    kind: 'shape',
    width: 150,
    height: 140,
    prims: [
      { t: 'line', x1: 0, y1: 70, x2: 40, y2: 70 },
      { t: 'poly', pts: [[40, 30], [140, 30], [140, 110], [40, 110]], close: true, fill: '#fff' },
      { t: 'poly', pts: [[48, 38], [132, 38], [132, 102], [48, 102]], close: true, fill: '#fff' },
    ],
  },
  behavior: { kind: 'probe' },
  description: 'Пробник: показывает логический уровень',
  keywords: ['probe', 'пробник', 'индикатор'],
  source: 'builtin',
});

ioDefs.push({
  id: 'LED',
  name: 'LED',
  category: 'Ввод / вывод',
  prefix: 'D',
  pins: [{ name: 'IN', x: 0, y: 100, dir: 'in' }],
  body: {
    kind: 'shape',
    width: 150,
    height: 200,
    prims: [
      { t: 'line', x1: 0, y1: 100, x2: 30, y2: 100 },
      { t: 'poly', pts: [[30, 60], [30, 140], [100, 100]], close: true, fill: '#fff' },
      { t: 'line', x1: 100, y1: 60, x2: 100, y2: 140 },
      { t: 'line', x1: 100, y1: 100, x2: 140, y2: 100 },
      { t: 'line', x1: 112, y1: 46, x2: 128, y2: 30 },
      { t: 'line', x1: 124, y1: 60, x2: 140, y2: 44 },
      { t: 'text', x: 70, y: 178, text: 'LED', size: 20, anchor: 'middle' },
    ],
  },
  behavior: { kind: 'led' },
  description: 'Светодиод',
  keywords: ['led', 'светодиод'],
  source: 'builtin',
});

ioDefs.push(
  box(
    'Hex Keyboard',
    'Hex Keyboard',
    'Ввод / вывод',
    'SW',
    180,
    260,
    { kind: 'keyboard' },
    [
      { name: 'Q0', side: 'right', pos: 60, dir: 'out' },
      { name: 'Q1', side: 'right', pos: 120, dir: 'out' },
      { name: 'Q2', side: 'right', pos: 180, dir: 'out' },
      { name: 'Q3', side: 'right', pos: 240, dir: 'out' },
      { name: 'STB', side: 'left', pos: 150, dir: 'in' },
    ],
    { defaults: { value: '0' }, description: 'Шестнадцатеричная клавиатура (4 бита + строб)', keywords: ['keyboard', 'клавиатура', 'hex'] },
    { label: '' },
  ),
);

ioDefs.push(
  box(
    'Hex Display',
    'Hex Display',
    'Ввод / вывод',
    'U',
    150,
    170,
    { kind: 'hexdisplay' },
    [
      { name: 'D0', side: 'left', pos: 50, dir: 'in' },
      { name: 'D1', side: 'left', pos: 90, dir: 'in' },
      { name: 'D2', side: 'left', pos: 130, dir: 'in' },
      { name: 'D3', side: 'left', pos: 170, dir: 'in' },
    ],
    { description: 'Шестнадцатеричный индикатор', keywords: ['display', 'индикатор', 'hex'] },
    { label: 'HEX', sublabel: '0' },
  ),
);

// Seven-segment display: pins 0..6 are segments a..g (bottom pin = a), then "dot" at the top,
// exactly the pin set of the original "7-Seg Disp" symbols.
ioDefs.push(
  box(
    '7-Seg Disp',
    '7-Seg Disp',
    'Ввод / вывод',
    'DISP',
    420,
    1260,
    { kind: 'sevenseg' },
    [
      { name: 'dot', side: 'left', pos: 140, dir: 'in' },
      ...[6, 5, 4, 3, 2, 1, 0].map((i, k) => ({ name: String(i), side: 'left' as const, pos: 280 + k * 140, dir: 'in' as const })),
    ],
    { description: 'Семисегментный индикатор: выводы 0..6 = сегменты a..g, dot = точка', keywords: ['7seg', 'индикатор', 'семь'], defaults: { color: '#ef4444' } },
    { label: '' },
  ),
);

ioDefs.push(
  box(
    'ASCII Display',
    'ASCII Display',
    'Ввод / вывод',
    'U',
    200,
    140,
    { kind: 'ascii' },
    [
      { name: 'D0', side: 'left', pos: 40, dir: 'in' },
      { name: 'D1', side: 'left', pos: 70, dir: 'in' },
      { name: 'D2', side: 'left', pos: 100, dir: 'in' },
      { name: 'D3', side: 'left', pos: 130, dir: 'in' },
    ],
    { description: 'ASCII-индикатор (младшие 4 бита)', keywords: ['ascii', 'display'] },
  ),
);

/* ------------------------------------------------------------------ */
/* Power                                                              */
/* ------------------------------------------------------------------ */

function powerDefs(): PartDef[] {
  const gnd: PartDef = {
    id: 'Ground',
    name: 'Ground',
    category: 'Питание',
    prefix: 'GND',
    pins: [{ name: 'GND', x: 60, y: 0, dir: 'power' }],
    body: {
      kind: 'shape',
      width: 120,
      height: 100,
      prims: [
        { t: 'line', x1: 60, y1: 0, x2: 60, y2: 40 },
        { t: 'line', x1: 20, y1: 40, x2: 100, y2: 40 },
        { t: 'line', x1: 32, y1: 56, x2: 88, y2: 56 },
        { t: 'line', x1: 46, y1: 72, x2: 74, y2: 72 },
      ],
    },
    behavior: { kind: 'const', op: undefined },
    defaults: { value: '0' },
    description: 'Логический ноль / земля',
    keywords: ['ground', 'gnd', 'земля', '0'],
    source: 'builtin',
  };
  const vcc: PartDef = {
    id: '+5V',
    name: '+5V',
    category: 'Питание',
    prefix: 'VCC',
    pins: [{ name: 'VCC', x: 60, y: 100, dir: 'power' }],
    body: {
      kind: 'shape',
      width: 120,
      height: 100,
      prims: [
        { t: 'line', x1: 60, y1: 60, x2: 60, y2: 100 },
        { t: 'line', x1: 20, y1: 60, x2: 100, y2: 60 },
        { t: 'circle', cx: 60, cy: 38, r: 20, fill: 'none' },
        { t: 'text', x: 60, y: 45, text: '+', size: 24, anchor: 'middle' },
      ],
    },
    behavior: { kind: 'const' },
    defaults: { value: '1' },
    description: 'Логическая единица / питание',
    keywords: ['vcc', 'power', 'питание', '5v', '1'],
    source: 'builtin',
  };
  return [gnd, vcc];
}

/* ------------------------------------------------------------------ */
/* Sequential                                                         */
/* ------------------------------------------------------------------ */

const ffDefs: PartDef[] = [];

ffDefs.push(
  box(
    'D Latch',
    'D Latch',
    'Триггеры и регистры',
    'U',
    220,
    240,
    { kind: 'latch', enablePin: 'EN' },
    [
      { name: 'D', side: 'left', pos: 70, dir: 'in' },
      { name: 'EN', side: 'left', pos: 170, dir: 'in', clock: true },
      { name: 'Q', side: 'right', pos: 80, dir: 'out' },
      { name: 'Q/', side: 'right', pos: 170, dir: 'out', inverted: true },
    ],
    { description: 'D-защёлка', keywords: ['latch', 'защелка'] },
  ),
);

ffDefs.push(
  box(
    'D Flip Flop',
    'D Flip Flop',
    'Триггеры и регистры',
    'U',
    240,
    320,
    { kind: 'dff', clockPin: 'CLK', clearPin: 'R/', setPin: 'S/' },
    [
      { name: 'S/', side: 'top', pos: 110, dir: 'in', inverted: true, activeLow: true },
      { name: 'R/', side: 'bottom', pos: 110, dir: 'in', inverted: true, activeLow: true },
      { name: 'D', side: 'left', pos: 80, dir: 'in' },
      { name: 'CLK', side: 'left', pos: 220, dir: 'in', clock: true },
      { name: 'Q', side: 'right', pos: 100, dir: 'out' },
      { name: 'Q/', side: 'right', pos: 220, dir: 'out', inverted: true },
    ],
    { description: 'D-триггер с асинхронными S/R', keywords: ['dff', 'триггер', 'flip-flop'] },
  ),
);

ffDefs.push(
  box(
    'D Flip Flop wo/RS',
    'D Flip Flop wo/RS',
    'Триггеры и регистры',
    'U',
    220,
    260,
    { kind: 'dff', clockPin: 'CLK' },
    [
      { name: 'D', side: 'left', pos: 80, dir: 'in' },
      { name: 'CLK', side: 'left', pos: 180, dir: 'in', clock: true },
      { name: 'Q', side: 'right', pos: 90, dir: 'out' },
      { name: 'Q/', side: 'right', pos: 180, dir: 'out', inverted: true },
    ],
    { description: 'D-триггер без S/R', keywords: ['dff'] },
  ),
);

ffDefs.push(
  box(
    'JK Flip Flop',
    'JK Flip Flop',
    'Триггеры и регистры',
    'U',
    240,
    320,
    { kind: 'jkff', clockPin: 'CLK', clearPin: 'R/', setPin: 'S/' },
    [
      { name: 'S/', side: 'top', pos: 110, dir: 'in', inverted: true, activeLow: true },
      { name: 'R/', side: 'bottom', pos: 110, dir: 'in', inverted: true, activeLow: true },
      { name: 'J', side: 'left', pos: 80, dir: 'in' },
      { name: 'CLK', side: 'left', pos: 220, dir: 'in', clock: true },
      { name: 'K', side: 'right', pos: 80, dir: 'in' },
      { name: 'Q', side: 'right', pos: 160, dir: 'out' },
      { name: 'Q/', side: 'right', pos: 250, dir: 'out', inverted: true },
    ],
    { description: 'JK-триггер', keywords: ['jk', 'триггер'] },
  ),
);

ffDefs.push(
  box(
    'T Flip Flop',
    'T Flip Flop',
    'Триггеры и регистры',
    'U',
    220,
    260,
    { kind: 'tff', clockPin: 'CLK', clearPin: 'R/' },
    [
      { name: 'R/', side: 'top', pos: 110, dir: 'in', inverted: true, activeLow: true },
      { name: 'T', side: 'left', pos: 80, dir: 'in' },
      { name: 'CLK', side: 'left', pos: 180, dir: 'in', clock: true },
      { name: 'Q', side: 'right', pos: 130, dir: 'out' },
    ],
    { description: 'T-триггер', keywords: ['tff'] },
  ),
);

const regDefs: PartDef[] = [];
for (const bits of [4, 8]) {
  const left: BoxPinSpec[] = [];
  const right: BoxPinSpec[] = [];
  const h = Math.max(300, bits * 70 + 100);
  for (let i = 0; i < bits; i++) {
    left.push({ name: `D${i}`, side: 'left', pos: 60 + i * 70, dir: 'in' });
    right.push({ name: `Q${i}`, side: 'right', pos: 60 + i * 70, dir: 'out' });
  }
  regDefs.push(
    box(
      `Reg-${bits}`,
      `Reg-${bits}`,
      'Триггеры и регистры',
      'U',
      260,
      h,
      { kind: 'reg', bits, clockPin: 'CLK', clearPin: 'CLR' },
      [
        ...left,
        { name: 'CLR', side: 'top', pos: 130, dir: 'in', inverted: true, activeLow: true },
        { name: 'CLK', side: 'bottom', pos: 130, dir: 'in', clock: true },
        ...right,
      ],
      { description: `${bits}-битный регистр`, keywords: ['register', 'регистр'] },
    ),
  );
  regDefs.push(
    box(
      `Counter-${bits}`,
      `Counter-${bits}`,
      'Триггеры и регистры',
      'U',
      280,
      h,
      { kind: 'counter', bits, clockPin: 'CLK', clearPin: 'CLR', updown: true, load: true },
      [
        { name: 'CLR', side: 'top', pos: 140, dir: 'in', inverted: true, activeLow: true },
        { name: 'CLK', side: 'left', pos: 60, dir: 'in', clock: true },
        { name: 'EN', side: 'left', pos: 140, dir: 'in' },
        { name: 'UP', side: 'left', pos: 220, dir: 'in' },
        { name: 'LD/', side: 'left', pos: 300, dir: 'in', inverted: true, activeLow: true },
        ...Array.from({ length: bits }, (_, i) => ({ name: `D${i}`, side: 'bottom' as const, pos: 50 + i * 60, dir: 'in' as const })),
        ...Array.from({ length: bits }, (_, i) => ({ name: `Q${i}`, side: 'right' as const, pos: 60 + i * 70, dir: 'out' as const })),
      ],
      { description: `${bits}-битный счётчик`, keywords: ['counter', 'счетчик'] },
    ),
  );
  regDefs.push(
    box(
      `Shift Reg-${bits}`,
      `Shift Reg-${bits}`,
      'Триггеры и регистры',
      'U',
      260,
      h,
      { kind: 'shift', bits, clockPin: 'CLK', clearPin: 'CLR', load: true },
      [
        { name: 'CLR', side: 'top', pos: 130, dir: 'in', inverted: true, activeLow: true },
        { name: 'CLK', side: 'left', pos: 60, dir: 'in', clock: true },
        { name: 'SH/LD', side: 'left', pos: 140, dir: 'in' },
        { name: 'SI', side: 'left', pos: 220, dir: 'in' },
        ...Array.from({ length: bits }, (_, i) => ({ name: `D${i}`, side: 'bottom' as const, pos: 40 + i * 55, dir: 'in' as const })),
        ...Array.from({ length: bits }, (_, i) => ({ name: `Q${i}`, side: 'right' as const, pos: 60 + i * 70, dir: 'out' as const })),
      ],
      { description: `${bits}-битный сдвиговый регистр`, keywords: ['shift', 'сдвиг'] },
    ),
  );
}

/* ------------------------------------------------------------------ */
/* Combinational MSI                                                  */
/* ------------------------------------------------------------------ */

const msiDefs: PartDef[] = [];

for (const n of [2, 4, 8]) {
  const selects = n === 2 ? 1 : n === 4 ? 2 : 3;
  const h = Math.max(260, n * 60 + 160);
  msiDefs.push(
    box(
      `Mux-${n}`,
      `Mux-${n}`,
      'Комбинационные узлы',
      'U',
      220,
      h,
      { kind: 'mux', selects },
      [
        ...Array.from({ length: n }, (_, i) => ({ name: `D${i}`, side: 'left' as const, pos: 50 + i * 60, dir: 'in' as const })),
        ...Array.from({ length: selects }, (_, i) => ({ name: `S${i}`, side: 'bottom' as const, pos: 60 + i * 60, dir: 'in' as const })),
        { name: 'Y', side: 'right', pos: h / 2, dir: 'out' },
      ],
      { description: `Мультиплексор ${n}:1`, keywords: ['mux', 'мультиплексор'] },
    ),
  );
}

msiDefs.push(
  box(
    'Decoder-4',
    'Decoder-4',
    'Комбинационные узлы',
    'U',
    240,
    320,
    { kind: 'decoder', selects: 2, outActiveLow: true },
    [
      { name: 'S0', side: 'left', pos: 80, dir: 'in' },
      { name: 'S1', side: 'left', pos: 180, dir: 'in' },
      ...Array.from({ length: 4 }, (_, i) => ({ name: `Q${i}`, side: 'right' as const, pos: 70 + i * 60, dir: 'out' as const, inverted: true })),
    ],
    { description: 'Дешифратор 2→4 (активный низкий)', keywords: ['decoder', 'дешифратор'] },
  ),
  box(
    'Decoder-8',
    'Decoder-8',
    'Комбинационные узлы',
    'U',
    260,
    560,
    { kind: 'decoder', selects: 3, outActiveLow: true },
    [
      { name: 'S0', side: 'left', pos: 80, dir: 'in' },
      { name: 'S1', side: 'left', pos: 160, dir: 'in' },
      { name: 'S2', side: 'left', pos: 240, dir: 'in' },
      ...Array.from({ length: 8 }, (_, i) => ({ name: `Q${i}`, side: 'right' as const, pos: 60 + i * 60, dir: 'out' as const, inverted: true })),
    ],
    { description: 'Дешифратор 3→8 (активный низкий)', keywords: ['decoder', 'дешифратор'] },
  ),
);

msiDefs.push(
  box(
    'Adder-4',
    'Adder-4',
    'Комбинационные узлы',
    'U',
    320,
    420,
    { kind: 'adder', bits: 4 },
    [
      ...Array.from({ length: 4 }, (_, i) => ({ name: `A${i}`, side: 'left' as const, pos: 50 + i * 60, dir: 'in' as const })),
      ...Array.from({ length: 4 }, (_, i) => ({ name: `B${i}`, side: 'left' as const, pos: 300 + i * 60, dir: 'in' as const })),
      { name: 'CI', side: 'left', pos: 550, dir: 'in' },
      ...Array.from({ length: 4 }, (_, i) => ({ name: `S${i}`, side: 'right' as const, pos: 50 + i * 60, dir: 'out' as const })),
      { name: 'CO', side: 'right', pos: 300, dir: 'out' },
    ],
    { description: '4-битный сумматор', keywords: ['adder', 'сумматор'] },
  ),
  box(
    'Comparator-4',
    'Comparator-4',
    'Комбинационные узлы',
    'U',
    300,
    420,
    { kind: 'comparator', bits: 4 },
    [
      ...Array.from({ length: 4 }, (_, i) => ({ name: `A${i}`, side: 'left' as const, pos: 50 + i * 60, dir: 'in' as const })),
      ...Array.from({ length: 4 }, (_, i) => ({ name: `B${i}`, side: 'left' as const, pos: 300 + i * 60, dir: 'in' as const })),
      { name: 'EQ', side: 'right', pos: 100, dir: 'out' },
      { name: 'GT', side: 'right', pos: 180, dir: 'out' },
      { name: 'LT', side: 'right', pos: 260, dir: 'out' },
    ],
    { description: '4-битный компаратор', keywords: ['comparator', 'компаратор'] },
  ),
);

/* ------------------------------------------------------------------ */
/* 74xx ICs                                                           */
/* ------------------------------------------------------------------ */

function icDef(name: string, pins: BoxPinSpec[], behavior: Behavior, w = 380, h = 700): PartDef {
  return box(name, name, 'Микросхемы 74xx', 'U', w, h, behavior, pins, {
    description: `Интегральная микросхема ${name.replace('_', '')}`,
    keywords: ['74xx', 'IC', name],
  });
}

function multiGate(gateCount: number, inputLabels: string[], outPrefix = 'X', inverted = false): BoxPinSpec[] {
  const out: BoxPinSpec[] = [];
  const rowH = 160;
  for (let g = 0; g < gateCount; g++) {
    inputLabels.forEach((lab, k) => {
      out.push({ name: `${lab}${g + 1}`, side: 'left', pos: 60 + g * rowH + k * 50, dir: 'in' });
    });
    out.push({ name: `${outPrefix}${g + 1}`, side: 'right', pos: 80 + g * rowH, dir: 'out', inverted });
  }
  return out;
}

const icDefs: PartDef[] = [
  icDef('74_00', multiGate(4, ['A', 'B'], 'X', true), { kind: 'ic', ic: '74_00' }, 360, 700),
  icDef('74_02', multiGate(4, ['A', 'B'], 'X', true), { kind: 'ic', ic: '74_02' }, 360, 700),
  icDef('74_04', multiGate(6, ['A'], 'X', true), { kind: 'ic', ic: '74_04' }, 360, 1000),
  icDef('74_08', multiGate(4, ['A', 'B'], 'X', false), { kind: 'ic', ic: '74_08' }, 360, 700),
  icDef('74_10', multiGate(3, ['A', 'B', 'C'], 'X', true), { kind: 'ic', ic: '74_10' }, 360, 540),
  icDef('74_20', multiGate(2, ['A', 'B', 'C', 'D'], 'X', true), { kind: 'ic', ic: '74_20' }, 360, 380),
  icDef('74_30', [{ name: 'A', side: 'left', pos: 100, dir: 'in' }, { name: 'B', side: 'left', pos: 180, dir: 'in' }, { name: 'C', side: 'left', pos: 260, dir: 'in' }, { name: 'D', side: 'left', pos: 340, dir: 'in' }, { name: 'E', side: 'left', pos: 420, dir: 'in' }, { name: 'F', side: 'left', pos: 500, dir: 'in' }, { name: 'G', side: 'left', pos: 580, dir: 'in' }, { name: 'H', side: 'left', pos: 660, dir: 'in' }, { name: 'Y', side: 'right', pos: 380, dir: 'out', inverted: true }], { kind: 'ic', ic: '74_30' }, 340, 760),
  icDef('74_32', multiGate(4, ['A', 'B'], 'X', false), { kind: 'ic', ic: '74_32' }, 360, 700),
  icDef('74_86', multiGate(4, ['A', 'B'], 'X', false), { kind: 'ic', ic: '74_86' }, 360, 700),
  icDef('74_73', [
    { name: 'CLR1', side: 'left', pos: 70, dir: 'in', inverted: true },
    { name: 'J1', side: 'left', pos: 140, dir: 'in' },
    { name: 'K1', side: 'left', pos: 210, dir: 'in' },
    { name: 'CK1', side: 'left', pos: 280, dir: 'in', clock: true },
    { name: 'PRE1', side: 'left', pos: 350, dir: 'in', inverted: true },
    { name: 'CLR2', side: 'right', pos: 70, dir: 'in', inverted: true },
    { name: 'J2', side: 'right', pos: 140, dir: 'in' },
    { name: 'K2', side: 'right', pos: 210, dir: 'in' },
    { name: 'CK2', side: 'right', pos: 280, dir: 'in', clock: true },
    { name: 'PRE2', side: 'right', pos: 350, dir: 'in', inverted: true },
    { name: 'Q1', side: 'right', pos: 430, dir: 'out' },
    { name: 'Q1/', side: 'right', pos: 500, dir: 'out' },
    { name: 'Q2', side: 'right', pos: 570, dir: 'out' },
    { name: 'Q2/', side: 'right', pos: 640, dir: 'out' },
  ], { kind: 'ic', ic: '74_73' }, 360, 720),
  icDef('74_74', [
    { name: 'CLR1', side: 'left', pos: 60, dir: 'in', inverted: true },
    { name: 'D1', side: 'left', pos: 130, dir: 'in' },
    { name: 'CK1', side: 'left', pos: 200, dir: 'in', clock: true },
    { name: 'PRE1', side: 'left', pos: 270, dir: 'in', inverted: true },
    { name: 'CLR2', side: 'left', pos: 340, dir: 'in', inverted: true },
    { name: 'D2', side: 'left', pos: 410, dir: 'in' },
    { name: 'CK2', side: 'left', pos: 480, dir: 'in', clock: true },
    { name: 'PRE2', side: 'left', pos: 550, dir: 'in', inverted: true },
    { name: 'Q1', side: 'right', pos: 120, dir: 'out' },
    { name: 'Q1/', side: 'right', pos: 190, dir: 'out' },
    { name: 'Q2', side: 'right', pos: 330, dir: 'out' },
    { name: 'Q2/', side: 'right', pos: 400, dir: 'out' },
  ], { kind: 'ic', ic: '74_74' }, 380, 620),
  icDef('74_85', [
    ...Array.from({ length: 4 }, (_, i) => ({ name: `A${i}`, side: 'left' as const, pos: 70 + i * 60, dir: 'in' as const })),
    ...Array.from({ length: 4 }, (_, i) => ({ name: `B${i}`, side: 'left' as const, pos: 320 + i * 60, dir: 'in' as const })),
    { name: 'A=B', side: 'bottom', pos: 100, dir: 'in' },
    { name: 'A>B', side: 'bottom', pos: 180, dir: 'in' },
    { name: 'A<B', side: 'bottom', pos: 260, dir: 'in' },
    { name: 'EQ', side: 'right', pos: 120, dir: 'out' },
    { name: 'GT', side: 'right', pos: 200, dir: 'out' },
    { name: 'LT', side: 'right', pos: 280, dir: 'out' },
  ], { kind: 'ic', ic: '74_85' }, 360, 420),
  icDef('74_138', [
    { name: 'A', side: 'left', pos: 100, dir: 'in' },
    { name: 'B', side: 'left', pos: 180, dir: 'in' },
    { name: 'C', side: 'left', pos: 260, dir: 'in' },
    { name: 'G1', side: 'left', pos: 340, dir: 'in' },
    { name: 'G2A/', side: 'left', pos: 420, dir: 'in', inverted: true },
    { name: 'G2B/', side: 'left', pos: 500, dir: 'in', inverted: true },
    ...Array.from({ length: 8 }, (_, i) => ({ name: `Y${i}/`, side: 'right' as const, pos: 60 + i * 65, dir: 'out' as const, inverted: true })),
  ], { kind: 'ic', ic: '74_138' }, 340, 700),
  icDef('74_139', [
    { name: 'G1/', side: 'left', pos: 80, dir: 'in', inverted: true },
    { name: 'A1', side: 'left', pos: 150, dir: 'in' },
    { name: 'B1', side: 'left', pos: 220, dir: 'in' },
    { name: 'G2/', side: 'left', pos: 290, dir: 'in', inverted: true },
    { name: 'A2', side: 'left', pos: 360, dir: 'in' },
    { name: 'B2', side: 'left', pos: 430, dir: 'in' },
    { name: 'Y1_0/', side: 'right', pos: 100, dir: 'out', inverted: true },
    { name: 'Y1_1/', side: 'right', pos: 170, dir: 'out', inverted: true },
    { name: 'Y1_2/', side: 'right', pos: 240, dir: 'out', inverted: true },
    { name: 'Y1_3/', side: 'right', pos: 310, dir: 'out', inverted: true },
    { name: 'Y2_0/', side: 'right', pos: 400, dir: 'out', inverted: true },
    { name: 'Y2_1/', side: 'right', pos: 470, dir: 'out', inverted: true },
    { name: 'Y2_2/', side: 'right', pos: 540, dir: 'out', inverted: true },
    { name: 'Y2_3/', side: 'right', pos: 610, dir: 'out', inverted: true },
  ], { kind: 'ic', ic: '74_139' }, 340, 760),
  icDef('74_151', [
    ...Array.from({ length: 8 }, (_, i) => ({ name: `D${i}`, side: 'left' as const, pos: 60 + i * 60, dir: 'in' as const })),
    { name: 'S0', side: 'left', pos: 560, dir: 'in' },
    { name: 'S1', side: 'left', pos: 620, dir: 'in' },
    { name: 'S2', side: 'left', pos: 680, dir: 'in' },
    { name: 'E/', side: 'bottom', pos: 120, dir: 'in', inverted: true },
    { name: 'Y', side: 'right', pos: 250, dir: 'out' },
    { name: 'Y/', side: 'right', pos: 330, dir: 'out', inverted: true },
  ], { kind: 'ic', ic: '74_151' }, 340, 760),
  icDef('74_153', [
    ...Array.from({ length: 4 }, (_, i) => ({ name: `D1_${i}`, side: 'left' as const, pos: 60 + i * 60, dir: 'in' as const })),
    ...Array.from({ length: 4 }, (_, i) => ({ name: `D2_${i}`, side: 'left' as const, pos: 320 + i * 60, dir: 'in' as const })),
    { name: 'S0', side: 'bottom', pos: 80, dir: 'in' },
    { name: 'S1', side: 'bottom', pos: 160, dir: 'in' },
    { name: 'G1/', side: 'bottom', pos: 240, dir: 'in', inverted: true },
    { name: 'G2/', side: 'bottom', pos: 320, dir: 'in', inverted: true },
    { name: 'Y1', side: 'right', pos: 150, dir: 'out' },
    { name: 'Y2', side: 'right', pos: 330, dir: 'out' },
  ], { kind: 'ic', ic: '74_153' }, 380, 560),
  icDef('74_157', [
    ...Array.from({ length: 4 }, (_, i) => ({ name: `${i + 1}A`, side: 'left' as const, pos: 80 + i * 90, dir: 'in' as const })),
    ...Array.from({ length: 4 }, (_, i) => ({ name: `${i + 1}B`, side: 'left' as const, pos: 125 + i * 90, dir: 'in' as const })),
    { name: 'S', side: 'bottom', pos: 120, dir: 'in' },
    { name: 'E/', side: 'bottom', pos: 220, dir: 'in', inverted: true },
    ...Array.from({ length: 4 }, (_, i) => ({ name: `${i + 1}Y`, side: 'right' as const, pos: 100 + i * 90, dir: 'out' as const })),
  ], { kind: 'ic', ic: '74_157' }, 360, 500),
  icDef('74_161', [
    { name: 'CLR/', side: 'left', pos: 70, dir: 'in', inverted: true },
    { name: 'CLK', side: 'left', pos: 140, dir: 'in', clock: true },
    { name: 'A', side: 'left', pos: 210, dir: 'in' },
    { name: 'B', side: 'left', pos: 280, dir: 'in' },
    { name: 'C', side: 'left', pos: 350, dir: 'in' },
    { name: 'D', side: 'left', pos: 420, dir: 'in' },
    { name: 'ENP', side: 'left', pos: 490, dir: 'in' },
    { name: 'ENT', side: 'left', pos: 560, dir: 'in' },
    { name: 'LD/', side: 'left', pos: 630, dir: 'in', inverted: true },
    ...Array.from({ length: 4 }, (_, i) => ({ name: `Q${'ABCD'[i]}`, side: 'right' as const, pos: 120 + i * 80, dir: 'out' as const })),
    { name: 'RCO', side: 'right', pos: 500, dir: 'out' },
  ], { kind: 'ic', ic: '74_161' }, 360, 760),
  ...(['74_160', '74_162', '74_163'] as const).map((name) =>
    icDef(name, [
      { name: 'CLR/', side: 'left', pos: 70, dir: 'in', inverted: true },
      { name: 'CLK', side: 'left', pos: 140, dir: 'in', clock: true },
      { name: 'A', side: 'left', pos: 210, dir: 'in' },
      { name: 'B', side: 'left', pos: 280, dir: 'in' },
      { name: 'C', side: 'left', pos: 350, dir: 'in' },
      { name: 'D', side: 'left', pos: 420, dir: 'in' },
      { name: 'ENP', side: 'left', pos: 490, dir: 'in' },
      { name: 'ENT', side: 'left', pos: 560, dir: 'in' },
      { name: 'LD/', side: 'left', pos: 630, dir: 'in', inverted: true },
      ...Array.from({ length: 4 }, (_, i) => ({ name: `Q${'ABCD'[i]}`, side: 'right' as const, pos: 120 + i * 80, dir: 'out' as const })),
      { name: 'RCO', side: 'right', pos: 500, dir: 'out' },
    ], { kind: 'ic', ic: name }, 360, 760),
  ),
  icDef('74_174', [
    { name: 'CLR/', side: 'left', pos: 80, dir: 'in', inverted: true },
    { name: 'CLK', side: 'left', pos: 150, dir: 'in', clock: true },
    ...Array.from({ length: 6 }, (_, i) => ({ name: `D${i + 1}`, side: 'left' as const, pos: 230 + i * 65, dir: 'in' as const })),
    ...Array.from({ length: 6 }, (_, i) => ({ name: `Q${i + 1}`, side: 'right' as const, pos: 100 + i * 75, dir: 'out' as const })),
  ], { kind: 'ic', ic: '74_174' }, 380, 680),
  icDef('74_175', [
    { name: 'CLR/', side: 'left', pos: 80, dir: 'in', inverted: true },
    { name: 'CLK', side: 'left', pos: 150, dir: 'in', clock: true },
    ...Array.from({ length: 4 }, (_, i) => ({ name: `D${i + 1}`, side: 'left' as const, pos: 240 + i * 80, dir: 'in' as const })),
    ...Array.from({ length: 4 }, (_, i) => ({ name: `Q${i + 1}`, side: 'right' as const, pos: 100 + i * 100, dir: 'out' as const })),
    ...Array.from({ length: 4 }, (_, i) => ({ name: `Q${i + 1}/`, side: 'right' as const, pos: 150 + i * 100, dir: 'out' as const, inverted: true })),
  ], { kind: 'ic', ic: '74_175' }, 380, 720),
  icDef('74_244', [
    { name: '1OE/', side: 'left', pos: 70, dir: 'in', inverted: true },
    ...Array.from({ length: 4 }, (_, i) => ({ name: `1A${i + 1}`, side: 'left' as const, pos: 150 + i * 60, dir: 'in' as const })),
    { name: '2OE/', side: 'left', pos: 470, dir: 'in', inverted: true },
    ...Array.from({ length: 4 }, (_, i) => ({ name: `2A${i + 1}`, side: 'left' as const, pos: 550 + i * 60, dir: 'in' as const })),
    ...Array.from({ length: 4 }, (_, i) => ({ name: `1Y${i + 1}`, side: 'right' as const, pos: 150 + i * 60, dir: 'out' as const })),
    ...Array.from({ length: 4 }, (_, i) => ({ name: `2Y${i + 1}`, side: 'right' as const, pos: 450 + i * 60, dir: 'out' as const })),
  ], { kind: 'ic', ic: '74_244' }, 360, 760),
  icDef('74_374', [
    { name: 'OE/', side: 'left', pos: 70, dir: 'in', inverted: true },
    { name: 'CLK', side: 'left', pos: 140, dir: 'in', clock: true },
    ...Array.from({ length: 8 }, (_, i) => ({ name: `D${i}`, side: 'left' as const, pos: 220 + i * 55, dir: 'in' as const })),
    ...Array.from({ length: 8 }, (_, i) => ({ name: `Q${i}`, side: 'right' as const, pos: 100 + i * 55, dir: 'out' as const })),
  ], { kind: 'ic', ic: '74_374' }, 360, 760),
  icDef('74_273', [
    { name: 'CLR/', side: 'left', pos: 70, dir: 'in', inverted: true },
    { name: 'CLK', side: 'left', pos: 140, dir: 'in', clock: true },
    ...Array.from({ length: 8 }, (_, i) => ({ name: `D${i}`, side: 'left' as const, pos: 220 + i * 55, dir: 'in' as const })),
    ...Array.from({ length: 8 }, (_, i) => ({ name: `Q${i}`, side: 'right' as const, pos: 100 + i * 55, dir: 'out' as const })),
  ], { kind: 'ic', ic: '74_273' }, 360, 760),
  icDef('74_283', [
    ...Array.from({ length: 4 }, (_, i) => ({ name: `A${i}`, side: 'left' as const, pos: 80 + i * 60, dir: 'in' as const })),
    ...Array.from({ length: 4 }, (_, i) => ({ name: `B${i}`, side: 'left' as const, pos: 330 + i * 60, dir: 'in' as const })),
    { name: 'CI', side: 'left', pos: 570, dir: 'in' },
    ...Array.from({ length: 4 }, (_, i) => ({ name: `S${i}`, side: 'right' as const, pos: 100 + i * 60, dir: 'out' as const })),
    { name: 'CO', side: 'right', pos: 380, dir: 'out' },
  ], { kind: 'ic', ic: '74_283' }, 360, 640),
];

/* ------------------------------------------------------------------ */
/* Registry                                                           */
/* ------------------------------------------------------------------ */

/** Port In / Out / InOut: the inputs and outputs of a user-made part when it is drawn as a circuit. */
function portDefs(): PartDef[] {
  const mk = (id: string, pinX: number, shape: [number, number][], desc: string): PartDef => ({
    id,
    name: id,
    category: 'Порты',
    prefix: 'PORT',
    pins: [{ name: 'P', x: pinX, y: 50, dir: 'passive', hideName: true }],
    body: { kind: 'shape', width: 280, height: 100, prims: [{ t: 'poly', pts: shape, close: true, fill: '#e0f2fe' }] },
    behavior: { kind: 'port' },
    defaults: { name: 'P1' },
    description: desc,
    keywords: ['port', 'порт'],
    source: 'builtin',
  });
  return [
    // the signal enters the circuit: pin on the right
    mk('Port In', 280, [[0, 10], [220, 10], [270, 50], [220, 90], [0, 90]], 'Вход самодельной детали'),
    // the signal leaves the circuit: pin on the left
    mk('Port Out', 0, [[60, 10], [280, 10], [280, 90], [60, 90], [10, 50]], 'Выход самодельной детали'),
    mk('Port InOut', 280, [[40, 10], [220, 10], [270, 50], [220, 90], [40, 90], [10, 50]], 'Двунаправленный вывод самодельной детали'),
  ];
}

export const BUILTIN_DEFS: PartDef[] = [
  ...gateDefs,
  ...portDefs(),
  ...ioDefs,
  ...powerDefs(),
  ...ffDefs,
  ...regDefs,
  ...msiDefs,
  ...icDefs,
];

export const BUILTIN_MAP: Map<string, PartDef> = new Map(BUILTIN_DEFS.map((d) => [d.id, d]));

export const CATEGORY_ORDER = [
  'Логические элементы',
  'Триггеры и регистры',
  'Комбинационные узлы',
  'Ввод / вывод',
  'Микросхемы 74xx',
  'Питание',
  'Порты',
];

export function getDef(project: Project, defId: string): PartDef | undefined {
  return project.customDefs.find((d) => d.id === defId) ?? BUILTIN_MAP.get(defId);
}

/** parts read from the circuits stored in the original libraries (public/lwdevices.json), registered at startup */
let LW_DEVICES: PartDef[] = [];
export function registerLwDevices(defs: PartDef[]): void {
  LW_DEVICES = defs;
}
export function lwDevices(): PartDef[] {
  return LW_DEVICES;
}

export function getAllDefs(project: Project): PartDef[] {
  // the circuits of the original libraries come first: a name like "74_00" resolves to the real circuit
  return [...LW_DEVICES, ...BUILTIN_DEFS, ...project.customDefs];
}

export function defsByCategory(project: Project): { category: string; defs: PartDef[] }[] {
  const all = getAllDefs(project);
  const map = new Map<string, PartDef[]>();
  for (const d of all) {
    const arr = map.get(d.category) ?? [];
    arr.push(d);
    map.set(d.category, arr);
  }
  const cats = [...map.keys()].sort((a, b) => {
    const ia = CATEGORY_ORDER.indexOf(a);
    const ib = CATEGORY_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return cats.map((c) => ({ category: c, defs: map.get(c)!.sort((a, b) => a.name.localeCompare(b.name)) }));
}

/** Find a LogicCraft part by its library name, including variant suffixes. */
export function findDefByName(project: Project, rawName: string): PartDef | undefined {
  // library names sometimes lose or keep a stray ')'; only strip when it is unbalanced
  let name = rawName.trim();
  while (name.endsWith(')') && (name.match(/\)/g)?.length ?? 0) > (name.match(/\(/g)?.length ?? 0)) name = name.slice(0, -1).trim();
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[‑_]+/g, '-')
      .replace(/\s*([()/])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  const target = norm(name).replace(/-/g, '-');
  const all = getAllDefs(project);

  if (target === 'invert' || target === 'inverter') return all.find((d) => d.id === 'NOT');
  // exact id/name
  let found = all.find((d) => norm(d.id) === target || norm(d.name) === target);
  if (found) return found;
  found = all.find((d) => d.keywords?.some((k) => norm(k) === target));
  if (found) return found;

  // 7-seg / LED colour variants
  const base = target.replace(/ -(red|green|blue|yellow|cyan|magenta|black)$/, '');
  found = all.find((d) => norm(d.name) === base);
  if (found) return found;

  // gates with inverted input suffix: "NAND-2 (1-Inv)"
  const m = /^(.*?) ?\((\d+)-inv\)$/.exec(target);
  if (m) {
    const g = all.find((d) => norm(d.name) === m[1]);
    if (g) {
      const n = g.behavior.inputs ?? 2;
      const k = Math.min(Number(m[2]), n);
      // (k-Inv): the LAST k inputs are inverted (checked against the .clf symbols)
      const inv = Array.from({ length: k }, (_, i) => n - 1 - i);
      return {
        ...g,
        id: `${g.id} (${k}-Inv)`,
        name: `${g.name} (${k}-Inv)`,
        pins: g.pins.map((p, i) => (i < n ? { ...p, inverted: inv.includes(i) } : p)),
        behavior: { ...g.behavior, invertedInputs: inv },
      };
    }
  }

  // suffix variants that only change an enable / reset style
  const loose = target.replace(/ (o\.c\.|t\.s\.|wo\/[a-z/]+|n\.i\. rs)$/, '');
  if (loose !== target) {
    found = all.find((d) => norm(d.name) === loose);
    if (found) return found;
  }

  // prefix match (e.g. "74_00" variants)
  found = all.find((d) => norm(d.name).startsWith(target) || target.startsWith(norm(d.name)));
  return found;
}
