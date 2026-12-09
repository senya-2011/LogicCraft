# Export to Minecraft (redstone)

File → **Export to Minecraft (redstone)...** turns a sheet of gates, switches and probes into a real redstone circuit for **Minecraft Java Edition 1.21.x** (written against 1.21.11, data version 4671).

## Using it
1. Build a circuit from basic gates (AND/OR/NAND/NOR/XOR/XNOR with any inputs, NOT, buffer), switches, push buttons, `+5V`, LEDs and Binary Probes (custom parts made of these are expanded).
2. File → Export to Minecraft. Save the `.zip`.
3. Put the zip into `<world>/datapacks/`, run `/reload` in the world.
4. Stand where the north-west corner of the circuit should be and run the **one** command `/function logiccraft:place_<name>`. It loads the chunks of the circuit (`/forceload`, several commands for big circuits since one takes at most 256 chunks), waits until they are loaded and builds the circuit, then says "done" in chat. The chunks stay loaded (`/forceload remove all` releases them).
5. Levers are the switches (push buttons become stone buttons, `+5V` a redstone block), redstone lamps are the LEDs/probes. The circuit is built on a coloured floor (see the legend); wires run on several levels (up to 4) at y+1, y+3, y+5, y+7, so signals cross without touching.

The zip also contains `<name>.mcmap.json`: size, and the position of every input and output relative to the structure corner (for scripts that drive the circuit over RCON).

## Colours (legend)
Coloured concrete shows what a block is. Switch it off with the `colors: false` option.
- Gate blocks: AND yellow, OR purple, XOR orange, NOT lime, plain NOR light gray.
- Floor: gray; under a switch/button/+5V green; under a lamp red.
- A wire on level 2, 3, 4 sits on a light blue, blue, magenta support block (level 1 is on the floor); ramps between levels use the colour of the upper level.
- Repeated sub-circuits (tiles) get a tinted floor (white, cyan, pink, brown, ...): the same colour = the same part.

## Levels and tiles
- **3D layout**: wires are routed on up to 4 levels; going up/down is a two-block ramp. Different nets never share a node on different levels without a gap, so they cannot short. A route that would use the same edge twice at different levels is forbidden (this was a real bug found on the server).
- **Tiles**: a user-made part (sub-circuit) used two or more times is lowered and laid out **once** and stamped for every instance, each with its own torch/lamp states. Ports are repeaters (ring around the tile is free for wires of the parent). Only the outermost level is tiled; inner parts are flattened inside the tile. Example: a 4-bit ripple adder uses one full-adder tile four times.

## Layout: grid, floors, control wall
- **Grid placement + PathFinder** (`src/core/mc/layout.ts`): every cell gets a slot on a 3D grid (several floors of 3 wire levels, 6 blocks each); simulated annealing shortens the wires; then all nets are routed together with negotiated congestion (PathFinder): crowded spots make wires move, nothing is laid out twice. Repeaters are placed by a DP over the tree of each net. `route-check.ts` checks the result independently (no shared nodes, air above ramps, ramp limits).
- **Netlist optimiser** (`optimize.ts`): constants, double inversions, equal cells and OR-absorption are removed before layout (the 4-bit ripple adder goes from 160 to 50 cells).
- **Control wall**: all switches and lamps stand on the west wall of the circuit: levers (or buttons) on the wall with a name sign above each and an indicator lamp under it (lit = 1), the output lamps below them with signs. Names are sorted naturally (A0, A1, ... A10).
- After the build the chat shows a colour legend (gate kinds, floor, inputs, lamps, wire levels).
- **Tiles** (`tiles: true`, circuits with user-made parts used twice or more) still use the older column layout; they are off by default because the flat layout is far smaller (4-bit adder: 535x9x101 with tiles, 45x19x33 flat).
- Sizes now: 4-bit ripple adder 45x19x33, full adder 33x13x21; layout of an iterative SHA-256 machine (16 thousand cells) takes about 26 s (see `MC-LAYOUT-SOLUTION.md`).

## How it works
`lower.ts` reduces everything to NOR gates with 1–3 inputs (De Morgan, XOR = NOR(NOR(a,b), AND(a,b))); `optimize.ts` shrinks the netlist; `layout.ts` places the cells on a 3D grid of slots (annealing) and routes every net with PathFinder over a grid of nodes on several levels (ramps between levels, repeaters by DP), then builds the blocks: every NOR is a block with up to three input wires and a redstone torch, wires are dust and repeaters. `route-check.ts` verifies the routing independently, `structure.ts`/`nbt.ts`/`zip.ts` write the structure and the datapack. The design notes and measurements are in `docs/MC-LAYOUT-SOLUTION.md`.

## Examples
`examples/minecraft/` holds `.lcraft` schematics; the datapack zips are not stored in git, `npm run examples:mc` builds them: `gates-showcase` (every gate in its colour), `sr-latch` (memory), `ripple-adder-4bit` (45x19x33), `ripple-adder-4bit-tiles` (the same with tiles, 535x9x101), `adder-3-floors` (full adder on 3 floors), `full-adder`, `nested-adder`. Every zip is built with one command; big circuits load their chunks automatically (tested from a cold start on the 535x101 adder). Regenerate with `npm run examples` and `npm run examples:mc`.

## Verified
- `tests/unit/mc-lower.test.ts`, `mc-export.test.ts`: the lowered netlist equals the simulator; tiles and colours.
- `npm run test:mc` (not part of `verify`, needs Java 21 and downloads the Mojang server into `.mc-test/`, which accepts the Mojang EULA locally): places the exported circuits on a real vanilla server and toggles every input combination (or a fixed sample for many inputs): NOT/NOR3/AND/XOR/NAND4, full adder, nested adder (tiles), 2- and 4-bit ripple adders (tiles, and flat on floors), gate showcase (auto floors), a full adder on 3 floors, an SR latch on 2 floors and flat (stepped sequence) all match the simulator. Big areas are loaded with several `/forceload` commands.

## Limits
- Combinational circuits and NOR latches; no tri-state, open-collector, RAM/ROM, clocks, or library chips (error is shown).
- Delay is in redstone ticks (0.1 s), not nanoseconds; circuits with feedback loops may burn out torches when oscillating.
- Size: a full adder is about 33x13x21 blocks, a 4-bit adder 45x19x33. Big circuits load their chunks automatically (`/forceload` in strips of at most 256 chunks).
