import type { PartDef, Sheet } from '../model';
import { optimizeNetlist } from './optimize';
import { layoutNetlist, type LayoutResult, type McProgress } from './layout';
import { lowerSheet, type McNetlist } from './lower';
import { MC_VERSION, DATA_VERSION, structureNbt } from './structure';
import { zipStored } from './zip';

export interface McExportOptions {
  /** called while the redstone is laid out */
  onProgress?: (p: McProgress) => void;
  /** name of the structure and the datapack (lower case letters, digits and underscores are kept) */
  name?: string;
  namespace?: string;
  pitch?: number;
  /** floors of wires above each other (2..6, default 4) */
  levels?: number;
  floors?: number;
  /** lay repeated user parts out once as tiles (default false: tiles save work, not space; the flat layout is smaller) */
  tiles?: boolean;
  /** colour the blocks by gate kind and wire level (default true) */
  colors?: boolean;
  /** `read_<name>` prints these groups of output lamps to the chat as hexadecimal numbers */
  readouts?: Readout[];
  /** leave air out of the structure (much smaller; the space is not cleared, so use it in empty ground) */
  skipAir?: boolean;
}

/** a number read from output lamps: `bits` are output ids, most significant first (the count should be a multiple of 4) */
export interface Readout {
  /** what the chat line starts with, e.g. "ХЕШ" */
  label: string;
  bits: string[];
  /** a space after every this many hex digits (default 8) */
  group?: number;
}

export interface McExportResult {
  /** datapack zip: put it into <world>/datapacks, /reload, then run /function <namespace>:place_<name> */
  zip: Uint8Array;
  /** the bare structure file */
  nbt: Uint8Array;
  /** description of the levers/lamps (positions relative to the structure corner) for scripts */
  mapJson: string;
  name: string;
  namespace: string;
  stats: LayoutResult['stats'];
  layout: LayoutResult;
  /** the netlist that was laid out (after the optimiser): the nets of `layout.torches` refer to it */
  netlist: McNetlist;
  warnings: string[];
}

/** /forceload commands (relative to the corner the circuit is placed from) that load the chunks of the circuit; one command takes at most 256 chunks */
function forceloadCommands(lay: LayoutResult): string[] {
  const sx = lay.grid.sx;
  const sz = lay.grid.sz;
  const zChunks = Math.ceil(sz / 16) + 1;
  const strip = Math.max(16, Math.floor(240 / zChunks) * 16);
  const cmds: string[] = [];
  for (let x = 0; x < sx; x += strip) cmds.push(`forceload add ~${x || ''} ~ ~${Math.min(x + strip, sx) - 1} ~${sz - 1}`);
  return cmds;
}

/** one command does everything: place_<name> loads the chunks, waits until they are loaded and then builds the circuit where the command was run */
function entryFunctions(lay: LayoutResult, namespace: string, name: string, colors = true): { place: string; wait: string; build: string } {
  const sx = lay.grid.sx;
  const sz = lay.grid.sz;
  const chunks = (Math.ceil(sx / 16) + 1) * (Math.ceil(sz / 16) + 1);
  const tag = `lc_${name}`;
  const t = (o: unknown) => `tellraw @a ${JSON.stringify(o)}`;
  // what the colours of the concrete mean (the same legend as in docs/MINECRAFT.md)
  const swatch = (text: string, color: string) => ({ text, color });
  const legend = [
    ['', swatch('[LogicCraft] Цвета / Colours: ', 'gray'), swatch('AND ', 'yellow'), swatch('OR ', 'dark_purple'), swatch('XOR ', 'gold'), swatch('NOT ', 'green'), swatch('NOR ', 'gray')],
    ['', swatch('  пол / floor: ', 'gray'), swatch('серый gray', 'dark_gray'), swatch(' · вход / input: ', 'gray'), swatch('зелёный green', 'green'), swatch(' · лампа / lamp: ', 'gray'), swatch('красный red', 'red')],
    ['', swatch('  провода на уровнях / wire levels 2-4: ', 'gray'), swatch('голубой ', 'aqua'), swatch('синий ', 'blue'), swatch('пурпурный', 'light_purple')],
  ];
  const place = [
    `# LogicCraft: ONE command builds the circuit "${name}": stand where its north-west corner should be and run /function ${namespace}:place_${name}`,
    `# (the floor replaces the block below you). It loads the chunks, waits for them and builds the circuit; the chunks stay loaded (/forceload remove all releases them).`,
    `kill @e[type=minecraft:marker,tag=${tag}]`,
    `summon minecraft:marker ~ ~ ~ {Tags:["${tag}"]}`,
    ...forceloadCommands(lay),
    t({ text: `[LogicCraft] ${name}: ${sx}x${lay.grid.sy}x${sz} blocks, loading about ${chunks} chunks; the circuit appears in a few seconds. Схема появится через несколько секунд.`, color: 'green' }),
    `schedule function ${namespace}:wait_${name} 2t replace`,
  ].join('\n');
  const loaded = `if loaded ~ ~ ~ if loaded ~${sx - 1} ~ ~ if loaded ~ ~ ~${sz - 1} if loaded ~${sx - 1} ~ ~${sz - 1}`;
  const wait = [
    `# LogicCraft: builds the circuit as soon as all its chunks are loaded, otherwise checks again in half a second`,
    `execute at @e[type=minecraft:marker,tag=${tag},limit=1] ${loaded} run return run function ${namespace}:build_${name}`,
    `schedule function ${namespace}:wait_${name} 10t replace`,
  ].join('\n');
  const build = [
    `# LogicCraft: places the circuit "${name}" at the marker (run by wait_${name})`,
    `execute at @e[type=minecraft:marker,tag=${tag},limit=1] run function ${namespace}:put_${name}`,
    t({ text: `[LogicCraft] ${name}: готово / done.`, color: 'green' }),
    ...(colors ? legend.map((l) => t(l)) : []),
  ].join('\n');
  return { place, wait, build };
}

/**
 * `read_<name>`: reads the lamps and writes every readout to the chat in hexadecimal.
 * The marker that place_<name> summoned stays at the structure corner, so the lamps are found relative to it.
 */
function readoutFunction(lay: LayoutResult, namespace: string, name: string, readouts: Readout[]): string {
  const tag = `lc_${name}`;
  const lamp = new Map(lay.outputs.map((o) => [o.id, o]));
  const lines: string[] = [`# LogicCraft: prints the readouts of "${name}" to the chat (the circuit must have been built with place_${name})`, `scoreboard objectives add lc dummy`];
  readouts.forEach((r, ri) => {
    const digits = Math.floor(r.bits.length / 4);
    const key = (i: number) => `r${ri}_${i}`;
    for (let d = 0; d < digits; d++) {
      lines.push(`scoreboard players set #n lc 0`);
      for (let k = 0; k < 4; k++) {
        const o = lamp.get(r.bits[d * 4 + k]);
        if (!o) throw new Error(`readout "${r.label}": there is no output ${r.bits[d * 4 + k]}`);
        lines.push(`execute as @e[type=minecraft:marker,tag=${tag},limit=1] at @s if block ~${o.x} ~${o.y - 1} ~${o.z} minecraft:redstone_lamp[lit=true] run scoreboard players add #n lc ${8 >> k}`);
      }
      for (let v = 0; v < 16; v++) lines.push(`execute if score #n lc matches ${v} run data modify storage lc:out ${key(d)} set value "${v.toString(16)}"`);
    }
    const group = r.group ?? 8;
    const parts: unknown[] = ['', { text: `${r.label}: `, color: 'gold', bold: true }];
    for (let d = 0; d < digits; d++) {
      parts.push({ storage: 'lc:out', nbt: key(d), color: 'white' });
      if ((d + 1) % group === 0 && d + 1 < digits) parts.push(' ');
    }
    lines.push(`tellraw @a ${JSON.stringify(parts)}`);
  });
  return lines.join('\n') + '\n';
}

/** write the names on the signs (block entities are set by command: the structure only holds the blocks) */
function signCommands(lay: LayoutResult): string {
  return lay.signs
    .map((sg) => {
      // eslint-disable-next-line no-control-regex
      const text = sg.text.replace(/[\\"'\u0000-\u001f]/g, '').slice(0, 15) || '?';
      return `data merge block ~${sg.x || ''} ~${sg.y - 1 || ''} ~${sg.z || ''} {front_text:{messages:['"${text}"','""','""','""']}}`;
    })
    .join('\n');
}

/** commands that re-place every torch of the circuit (relative to the structure corner, which is ~ ~-1 ~) */
function refresh(lay: LayoutResult): string {
  const g = lay.grid;
  const lines: string[] = [];
  for (let y = 0; y < g.sy; y++)
    for (let z = 0; z < g.sz; z++)
      for (let x = 0; x < g.sx; x++) {
        const b = g.get(x, y, z);
        if (!b.startsWith('minecraft:redstone_wall_torch')) continue;
        const pos = `~${x || ''} ~${y - 1 || ''} ~${z || ''}`;
        lines.push(`setblock ${pos} minecraft:air`, `setblock ${pos} ${b}`);
      }
  return lines.join('\n');
}

const safe = (s: string, fallback: string) => {
  const t = s
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return t || fallback;
};

const HUGE_VOLUME = 3_000_000;
export const HUGE_WARNING = 'The build is very large, so empty space is not written into the file: place it in an empty area (nothing is cleared).';

/** Turn a sheet of gates, switches and probes into a redstone structure for Minecraft Java Edition. */
export function exportMinecraft(sheet: Sheet, defs: Map<string, PartDef>, opts: McExportOptions = {}): McExportResult | { errors: string[] } {
  const lowered = lowerSheet(sheet, defs, { tiles: opts.tiles ?? false });
  if (lowered.errors.length) return { errors: lowered.errors };
  return exportNetlist(lowered, safe(opts.name ?? sheet.name, 'circuit'), opts);
}

/** the same for a netlist of NOR cells (a circuit that was never drawn as a sheet) */
export function exportNetlist(lowered: McNetlist, nameBase: string, opts: McExportOptions = {}): McExportResult | { errors: string[] } {
  // fewer cells: constants, double inversions, equal cells (a netlist with tiles keeps its structure)
  const nl = lowered.macros.length ? lowered : optimizeNetlist(lowered).netlist;
  if (!nl.inputs.length && !nl.outputs.length) return { errors: ['The sheet has no switches, buttons or probes: there is nothing to build.'] };
  const lay = layoutNetlist(nl, { pitch: opts.pitch, levels: opts.levels, floors: opts.floors, colors: opts.colors, onProgress: opts.onProgress });
  if ('error' in lay) return { errors: [`The circuit could not be routed (${lay.error}). Try a smaller circuit.`] };
  const name = safe(nameBase, 'circuit');
  const namespace = safe(opts.namespace ?? 'logiccraft', 'logiccraft');
  // a very large build would be hundreds of megabytes with its air: leave it out (then the ground has to be empty already)
  const skipAir = opts.skipAir ?? lay.grid.sx * lay.grid.sy * lay.grid.sz > HUGE_VOLUME;
  const nbt = structureNbt(lay.grid, { skipAir });
  const enc = new TextEncoder();
  const map = {
    format: 'logiccraft-minecraft-map',
    minecraft: MC_VERSION,
    dataVersion: DATA_VERSION,
    name,
    size: [lay.grid.sx, lay.grid.sy, lay.grid.sz],
    note: 'Positions are relative to the structure corner (the block the structure is placed from). The floor is y=0, wires y=1..3.',
    inputs: lay.inputs.map((i) => ({ id: i.id, name: i.name, kind: i.kind, initial: i.initial, pos: [i.x, i.y, i.z], mount: `face=${i.face ?? 'floor'},facing=${i.facing ?? 'east'}`, lamp: i.lamp, sign: i.sign })),
    outputs: lay.outputs.map((o) => ({ id: o.id, name: o.name, pos: [o.x, o.y, o.z], sign: o.sign })),
    stats: lay.stats,
  };
  const mapJson = JSON.stringify(map, null, 2);
  const entry = entryFunctions(lay, namespace, name, opts.colors !== false);
  const files = [
    { path: 'pack.mcmeta', data: enc.encode(JSON.stringify({ pack: { description: `LogicCraft export: ${name}`, pack_format: 94, min_format: 94, max_format: 94 } })) },
    { path: `data/${namespace}/structure/${name}.nbt`, data: nbt },
    { path: `data/${namespace}/function/place_${name}.mcfunction`, data: enc.encode(entry.place + '\n') },
    { path: `data/${namespace}/function/wait_${name}.mcfunction`, data: enc.encode(entry.wait + '\n') },
    { path: `data/${namespace}/function/build_${name}.mcfunction`, data: enc.encode(entry.build + '\n') },
    {
      path: `data/${namespace}/function/put_${name}.mcfunction`,
      data: enc.encode(`# LogicCraft: the structure, placed with its corner under the executing position (the floor replaces the block below)\nplace template ${namespace}:${name} ~ ~-1 ~\n# blocks placed from a structure are not re-evaluated: re-place every torch so that the whole circuit settles\n${refresh(lay)}\n# labels\n${signCommands(lay)}\n`),
    },
    ...(opts.readouts?.length ? [{ path: `data/${namespace}/function/read_${name}.mcfunction`, data: enc.encode(readoutFunction(lay, namespace, name, opts.readouts)) }] : []),
    { path: `${name}.mcmap.json`, data: enc.encode(mapJson) },
  ];
  return { zip: zipStored(files), nbt, mapJson, name, namespace, stats: lay.stats, layout: lay, netlist: nl, warnings: skipAir && opts.skipAir === undefined ? [...nl.warnings, HUGE_WARNING] : nl.warnings };
}
