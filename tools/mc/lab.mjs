// Experiments on the real server that fix the redstone layout rules the exporter relies on.
import { startServer, sleep } from './server.mjs';
export const Y = -60; // first air layer of the flat world (stone floor below)
const s = await startServer();
const R = s.rcon;
await R.cmd('forceload add -32 -32 96 96');
await R.cmd('gamerule doDaylightCycle false');
await sleep(1500);
const set = (x, y, z, b) => R.cmd(`setblock ${x} ${y} ${z} ${b}`);
const fill = (x1, y1, z1, x2, y2, z2, b) => R.cmd(`fill ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} ${b}`);
const is = async (x, y, z, b) => (await R.cmd(`execute if block ${x} ${y} ${z} ${b}`)).includes('passed');
const lever = (x, y, z, on) => set(x, y, z, `minecraft:lever[face=floor,facing=east,powered=${on}]`);
const lampLit = (x, y, z) => is(x, y, z, 'minecraft:redstone_lamp[lit=true]');
const clear = async () => { await fill(-12, Y - 1, -12, 40, Y + 8, 40, 'minecraft:air'); await fill(-12, Y - 1, -12, 40, Y - 1, 40, 'minecraft:stone'); };
/** what the datapack function will do after placing a structure: re-place the cell so neighbours are updated */
const nudge = async (x, y, z, b) => { await set(x, y, z, 'minecraft:air'); await set(x, y, z, b); };
const T = 700;
let fails = 0;
const check = (name, got, want) => { const ok = String(got) === String(want); if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : `  got ${got} want ${want}`)); };
const TORCH = 'minecraft:redstone_wall_torch[facing=east]';

// E1: NOT cell
await clear();
await set(1, Y, 0, 'minecraft:redstone_wire'); await set(2, Y, 0, 'minecraft:stone'); await set(3, Y, 0, TORCH);
await set(4, Y, 0, 'minecraft:redstone_wire'); await set(5, Y, 0, 'minecraft:redstone_wire'); await set(6, Y, 0, 'minecraft:redstone_lamp');
await lever(0, Y, 0, false);
await nudge(3, Y, 0, TORCH); await nudge(5, Y, 0, 'minecraft:redstone_wire'); await sleep(T);
check('E1 NOT: in=0 -> lamp lit (after refresh)', await lampLit(6, Y, 0), true);
await lever(0, Y, 0, true); await sleep(T);
check('E1 NOT: in=1 -> lamp off', await lampLit(6, Y, 0), false);
await lever(0, Y, 0, false); await sleep(T);
check('E1 NOT: back to 0 -> lamp lit', await lampLit(6, Y, 0), true);

// E2: NOR3 from W, N, S edges
await clear();
await set(4, Y, 0, 'minecraft:stone'); await set(5, Y, 0, TORCH);
await set(6, Y, 0, 'minecraft:redstone_wire'); await set(7, Y, 0, 'minecraft:redstone_lamp');
await set(3, Y, 0, 'minecraft:redstone_wire'); await lever(2, Y, 0, false);
await set(4, Y, -1, 'minecraft:redstone_wire'); await lever(4, Y, -2, false);
await set(4, Y, 1, 'minecraft:redstone_wire'); await lever(4, Y, 2, false);
await nudge(5, Y, 0, TORCH); await nudge(6, Y, 0, 'minecraft:redstone_wire'); await sleep(T);
check('E2 NOR3 000 -> 1', await lampLit(7, Y, 0), true);
for (const [name, l] of [['W', [2, 0]], ['N', [4, -2]], ['S', [4, 2]]]) {
  await lever(l[0], Y, l[1], true); await sleep(T);
  check(`E2 NOR3 only ${name} -> 0`, await lampLit(7, Y, 0), false);
  await lever(l[0], Y, l[1], false); await sleep(T);
  check('E2 NOR3 back to 000 -> 1', await lampLit(7, Y, 0), true);
}

// E3: ramps and crossing.  line 1 (x axis): L0 -> ramp up -> L2 -> ramp down -> L0, line 2 (z axis, L0) crosses under node x=4.
await clear();
await lever(-1, Y, 0, false); await set(0, Y, 0, 'minecraft:redstone_wire');
await set(1, Y, 0, 'minecraft:stone'); await set(1, Y + 1, 0, 'minecraft:redstone_wire'); // ramp up edge
await set(2, Y + 1, 0, 'minecraft:stone'); await set(2, Y + 2, 0, 'minecraft:redstone_wire'); // node B at level 2
await set(3, Y + 1, 0, 'minecraft:stone'); await set(3, Y + 2, 0, 'minecraft:redstone_wire');
await set(4, Y + 1, 0, 'minecraft:stone'); await set(4, Y + 2, 0, 'minecraft:redstone_wire'); // node C at level 2, crossing over line 2
await set(5, Y, 0, 'minecraft:stone'); await set(5, Y + 1, 0, 'minecraft:redstone_wire'); // ramp down edge
await set(6, Y, 0, 'minecraft:redstone_wire'); await set(7, Y, 0, 'minecraft:redstone_lamp');
await lever(4, Y, -7, false); await fill(4, Y, -6, 4, Y, 6, 'minecraft:redstone_wire'); await set(4, Y, 7, 'minecraft:redstone_lamp');
await nudge(6, Y, 0, 'minecraft:redstone_wire'); await sleep(T);
const both = async () => `${await lampLit(7, Y, 0)},${await lampLit(4, Y, 7)}`;
check('E3 both off', await both(), 'false,false');
await lever(-1, Y, 0, true); await sleep(T);
check('E3 line1 on -> only lamp1', await both(), 'true,false');
await lever(-1, Y, 0, false); await lever(4, Y, -7, true); await sleep(T);
check('E3 line2 on -> only lamp2', await both(), 'false,true');
await lever(-1, Y, 0, true); await sleep(T);
check('E3 both on', await both(), 'true,true');

// E4: two parallel L0 lines with a one-cell gap do not talk to each other
await clear();
await lever(0, Y, 0, true); await fill(1, Y, 0, 6, Y, 0, 'minecraft:redstone_wire'); await set(7, Y, 0, 'minecraft:redstone_lamp');
await lever(0, Y, 2, false); await fill(1, Y, 2, 6, Y, 2, 'minecraft:redstone_wire'); await set(7, Y, 2, 'minecraft:redstone_lamp');
await lever(0, Y, 0, false); await sleep(T); await lever(0, Y, 0, true); await sleep(T);
check('E4 gap isolates parallel lines', `${await lampLit(7, Y, 0)},${await lampLit(7, Y, 2)}`, 'true,false');

// E5: long wire with repeaters (signal strength limit)
await clear();
await lever(-1, Y, 0, false);
await fill(0, Y, 0, 40, Y, 0, 'minecraft:redstone_wire');
for (const x of [8, 17, 26, 35]) await set(x, Y, 0, 'minecraft:repeater[facing=west,delay=1]');
await set(41, Y, 0, 'minecraft:redstone_lamp');
await lever(-1, Y, 0, true); await sleep(1500);
check('E5 long wire with repeaters: on', await lampLit(41, Y, 0), true);
await lever(-1, Y, 0, false); await sleep(1500);
check('E5 long wire with repeaters: off', await lampLit(41, Y, 0), false);
await clear();
await lever(-1, Y, 0, false); await fill(0, Y, 0, 40, Y, 0, 'minecraft:redstone_wire'); await set(41, Y, 0, 'minecraft:redstone_lamp');
await lever(-1, Y, 0, true); await sleep(1500);
check('E5 control: 41 dust without repeaters is too long -> lamp off', await lampLit(41, Y, 0), false);

console.log(fails ? `${fails} FAILED` : 'all ok');
await s.stop();
