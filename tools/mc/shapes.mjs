// What dust blockstates does the real game compute? (the exporter must write the same ones)
import { startServer, sleep } from './server.mjs';
const Y = -60;
const s = await startServer(); const R = s.rcon;
await R.cmd('forceload add -32 -32 96 96'); await sleep(1500);
const set = (x, y, z, b) => R.cmd(`setblock ${x} ${y} ${z} ${b}`);
const clear = async () => { await R.cmd(`fill -12 ${Y - 1} -12 40 ${Y + 8} 40 minecraft:air`); await R.cmd(`fill -12 ${Y - 1} -12 40 ${Y - 1} 40 minecraft:stone`); };
const V = ['none', 'side', 'up'];
const dust = async (x, y, z) => {
  for (const n of V) for (const e of V) for (const so of V) for (const w of V)
    if ((await R.cmd(`execute if block ${x} ${y} ${z} minecraft:redstone_wire[north=${n},east=${e},south=${so},west=${w}]`)).includes('passed')) return `N:${n} E:${e} S:${so} W:${w}`;
  return '?';
};
const show = async (title, cells) => { console.log('--', title); for (const [x, y, z, name] of cells) console.log('  ', name, await dust(x, y, z)); };
await clear(); await set(0, Y, 0, 'minecraft:redstone_wire'); await show('single', [[0, Y, 0, 'dot']]);
await clear(); await set(0, Y, 0, 'minecraft:redstone_wire'); await set(1, Y, 0, 'minecraft:redstone_wire'); await show('two in a row (x)', [[0, Y, 0, 'A'], [1, Y, 0, 'B']]);
await clear(); await R.cmd(`fill 0 ${Y} 0 2 ${Y} 0 minecraft:redstone_wire`); await show('three in a row', [[0, Y, 0, 'end'], [1, Y, 0, 'mid'], [2, Y, 0, 'end']]);
await clear(); await R.cmd(`fill 0 ${Y} 0 2 ${Y} 0 minecraft:redstone_wire`); await R.cmd(`fill 2 ${Y} 1 2 ${Y} 2 minecraft:redstone_wire`); await show('L corner', [[2, Y, 0, 'corner'], [2, Y, 2, 'end']]);
await clear(); await set(1, Y, 0, 'minecraft:redstone_wire'); await set(0, Y, 0, 'minecraft:lever[face=floor,facing=east,powered=false]'); await show('dust next to lever', [[1, Y, 0, 'dust']]);
await clear(); await set(1, Y, 0, 'minecraft:redstone_wire'); await set(0, Y, 0, 'minecraft:redstone_wall_torch[facing=west]'); await set(0 - 1, Y, 0, 'minecraft:stone'); await show('dust next to wall torch (torch facing away from dust)', [[1, Y, 0, 'dust']]);
await clear(); await set(0, Y, 0, 'minecraft:stone'); await set(1, Y, 0, 'minecraft:redstone_wall_torch[facing=east]'); await set(2, Y, 0, 'minecraft:redstone_wire'); await show('dust east of wall torch', [[2, Y, 0, 'dust']]);
await clear(); await set(0, Y, 0, 'minecraft:redstone_wire'); await set(1, Y, 0, 'minecraft:repeater[facing=west,delay=1]'); await set(2, Y, 0, 'minecraft:redstone_wire'); await show('dust-repeater-dust', [[0, Y, 0, 'before'], [2, Y, 0, 'after']]);
await clear(); await set(0, Y, 0, 'minecraft:redstone_wire'); await set(1, Y, 0, 'minecraft:redstone_block'); await show('dust next to redstone block', [[0, Y, 0, 'dust']]);
await clear(); await set(0, Y, 0, 'minecraft:redstone_wire'); await set(1, Y, 0, 'minecraft:redstone_lamp'); await show('dust next to lamp', [[0, Y, 0, 'dust']]);
await clear(); await set(0, Y, 0, 'minecraft:redstone_wire'); await set(1, Y, 0, 'minecraft:stone'); await show('dust next to stone', [[0, Y, 0, 'dust']]);
// ramp up along +x: low dust (0,Y), support (1,Y), dust (1,Y+1), support (2,Y+1), dust (2,Y+2)
await clear(); await set(0, Y, 0, 'minecraft:redstone_wire'); await set(1, Y, 0, 'minecraft:stone'); await set(1, Y + 1, 0, 'minecraft:redstone_wire'); await set(2, Y + 1, 0, 'minecraft:stone'); await set(2, Y + 2, 0, 'minecraft:redstone_wire');
await show('ramp up', [[0, Y, 0, 'low'], [1, Y + 1, 0, 'mid'], [2, Y + 2, 0, 'high']]);
await clear(); await set(0, Y + 1, 0, 'minecraft:stone'); await set(0, Y + 2, 0, 'minecraft:redstone_wire'); await set(1, Y + 1, 0, 'minecraft:stone'); await set(1, Y + 2, 0, 'minecraft:redstone_wire'); await show('level 2 two in a row', [[0, Y + 2, 0, 'a'], [1, Y + 2, 0, 'b']]);
console.log(await R.cmd(`execute if block 0 ${Y} 0 minecraft:redstone_wire[power=0]`));
await s.stop();
