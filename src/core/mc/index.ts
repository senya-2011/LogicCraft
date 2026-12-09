import type { PartDef, Sheet } from '../model';
import { layoutNetlist, type LayoutResult } from './layout';
import { lowerSheet } from './lower';
import { MC_VERSION, DATA_VERSION, structureNbt } from './structure';
import { zipStored } from './zip';

export interface McExportOptions {
  /** name of the structure and the datapack (lower case letters, digits and underscores are kept) */
  name?: string;
  namespace?: string;
  pitch?: number;
  /** floors of wires above each other (2..6, default 4) */
  levels?: number;
  floors?: number;
  /** lay repeated user parts out once (default true) */
  tiles?: boolean;
  /** colour the blocks by gate kind and wire level (default true) */
  colors?: boolean;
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

/** the chat message of place_<name>: what to run to load this circuit's chunks, copyable and clickable */
function chatHint(lay: LayoutResult, namespace: string, name: string): string {
  const cmds = forceloadCommands(lay);
  const chunks = (Math.ceil(lay.grid.sx / 16) + 1) * (Math.ceil(lay.grid.sz / 16) + 1);
  const t = (o: unknown) => `tellraw @s ${JSON.stringify(o)}`;
  const lines = [
    t([
      { text: `[LogicCraft] ${name}: ${lay.grid.sx}x${lay.grid.sy}x${lay.grid.sz} blocks, about ${chunks} chunks. `, color: 'green' },
      { text: '[load chunks]', color: 'aqua', underlined: true, click_event: { action: 'run_command', command: `/function ${namespace}:load_${name}` }, hover_event: { action: 'show_text', value: 'Runs the /forceload commands below (stand at the circuit corner)' } },
      { text: ' Загрузить чанки: нажмите кнопку или скопируйте команды ниже, стоя в углу схемы.', color: 'gray' },
    ]),
  ];
  for (const c of cmds) lines.push(t({ text: '  /' + c, color: 'yellow', click_event: { action: 'copy_to_clipboard', value: '/' + c }, hover_event: { action: 'show_text', value: 'Click to copy' } }));
  return lines.join('\n');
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

/** Turn a sheet of gates, switches and probes into a redstone structure for Minecraft Java Edition. */
export function exportMinecraft(sheet: Sheet, defs: Map<string, PartDef>, opts: McExportOptions = {}): McExportResult | { errors: string[] } {
  const nl = lowerSheet(sheet, defs, { tiles: opts.tiles });
  if (nl.errors.length) return { errors: nl.errors };
  if (!nl.inputs.length && !nl.outputs.length) return { errors: ['The sheet has no switches, buttons or probes: there is nothing to build.'] };
  const lay = layoutNetlist(nl, { pitch: opts.pitch, levels: opts.levels, floors: opts.floors, colors: opts.colors });
  if ('error' in lay) return { errors: [`The circuit could not be routed (${lay.error}). Try a smaller circuit.`] };
  const name = safe(opts.name ?? sheet.name, 'circuit');
  const namespace = safe(opts.namespace ?? 'logiccraft', 'logiccraft');
  const nbt = structureNbt(lay.grid);
  const enc = new TextEncoder();
  const map = {
    format: 'logiccraft-minecraft-map',
    minecraft: MC_VERSION,
    dataVersion: DATA_VERSION,
    name,
    size: [lay.grid.sx, lay.grid.sy, lay.grid.sz],
    note: 'Positions are relative to the structure corner (the block the structure is placed from). The floor is y=0, wires y=1..3.',
    inputs: lay.inputs.map((i) => ({ id: i.id, name: i.name, kind: i.kind, initial: i.initial, pos: [i.x, i.y, i.z] })),
    outputs: lay.outputs.map((o) => ({ id: o.id, name: o.name, pos: [o.x, o.y, o.z] })),
    stats: lay.stats,
  };
  const mapJson = JSON.stringify(map, null, 2);
  const files = [
    { path: 'pack.mcmeta', data: enc.encode(JSON.stringify({ pack: { description: `LogicCraft export: ${name}`, pack_format: 94, min_format: 94, max_format: 94 } })) },
    { path: `data/${namespace}/structure/${name}.nbt`, data: nbt },
    {
      path: `data/${namespace}/function/place_${name}.mcfunction`,
      data: enc.encode(`# LogicCraft: builds the circuit "${name}" with its corner under your feet (the floor replaces the block below you)\n${chatHint(lay, namespace, name)}\nplace template ${namespace}:${name} ~ ~-1 ~\n# blocks placed from a structure are not re-evaluated: re-place every torch so that the whole circuit settles\n${refresh(lay)}\n`),
    },
    {
      path: `data/${namespace}/function/load_${name}.mcfunction`,
      data: enc.encode(`# LogicCraft: loads the chunks of "${name}" (run it where you will place the circuit, before place_${name}; the chunks stay loaded until /forceload remove all)\n${forceloadCommands(lay).join('\n')}\n`),
    },
    { path: `${name}.mcmap.json`, data: enc.encode(mapJson) },
  ];
  return { zip: zipStored(files), nbt, mapJson, name, namespace, stats: lay.stats, layout: lay, warnings: nl.warnings };
}
