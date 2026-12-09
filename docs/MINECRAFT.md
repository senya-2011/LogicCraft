<p align="center"><b>English</b> · <a href="MINECRAFT.ru.md">Русский</a></p>

# Export to Minecraft (redstone)

File → **Export to Minecraft (redstone)...** turns a sheet of gates, switches and probes into a real redstone circuit for **Minecraft Java Edition 1.21.x** (written against 1.21.11, data version 4671). The same export is available from the [circuit code editor](CIRCUIT-TEXT.md) (Code menu), straight from text.

## Using it
1. Build a circuit from basic gates (AND/OR/NAND/NOR/XOR/XNOR with any inputs, NOT, buffer), switches, push buttons, `+5V`, LEDs and Binary Probes (custom parts made of these are expanded), or write it as [text](CIRCUIT-TEXT.md).
2. File → Export to Minecraft. Save the `.zip`.
3. Put the zip into `<world>/datapacks/` (do not unpack it) and run `/reload` in the world. If you replace a zip with the same name, leave and re-enter the world (Minecraft keeps the old zip open), or use a new file name.
4. Stand where the north-west corner of the circuit should be and run the **one** command `/function logiccraft:place_<name>`. It loads the chunks of the circuit (`/forceload`, in strips of at most 256 chunks), waits until they are loaded and builds the circuit; the chat says "done" and shows the colour legend.
5. All switches stand on the **control wall** on the west side: levers (push buttons become stone buttons, `+5V` a redstone block) with a name sign above each and an indicator lamp under it (lit = 1); the output lamps are below them on the same wall, also with signs.

The zip also contains `<name>.mcmap.json`: size, and the position of every input and output relative to the structure corner (for scripts that drive the circuit over RCON).

## Colours (legend)
Coloured concrete shows what a block is (the legend is also printed in the chat after the build). Switch it off with the `colors: false` option.
- Gate blocks: AND yellow, OR purple, XOR orange, NOT lime, plain NOR light gray.
- Floor: gray; under a switch/button/+5V green; under a lamp red.
- A wire on level 2, 3, 4 sits on a light blue, blue, magenta support block (level 1 is on the floor); ramps between levels use the colour of the upper level.
- Repeated sub-circuits (tiles) get a tinted floor (white, cyan, pink, brown, ...): the same colour = the same part.

## Layout
- **Grid placement + PathFinder** (`src/core/mc/layout.ts`): every cell gets a slot on a 3D grid (floors of 3 wire levels, 6 blocks each); simulated annealing shortens the wires; then all nets are routed together with negotiated congestion (PathFinder): crowded spots make wires move, nothing is laid out twice. Repeaters are placed by a DP over the tree of each net. `route-check.ts` checks the result independently (no shared nodes, air above ramps, ramp limits).
- **Netlist optimiser** (`optimize.ts`): constants, double inversions, equal cells and OR-absorption are removed before layout (the 4-bit ripple adder goes from 160 to 50 cells).
- **3D wires**: up to 4 levels per floor; going up/down is a two-block ramp. Different nets never share a node or edge, so they cannot short.
- **Tiles** (`tiles: true`; a user-made part used two or more times is laid out once and stamped per instance, each with its own torch/lamp states) use the older column layout and have no control wall; they are off by default because the flat layout is far smaller (4-bit adder: 535x9x101 with tiles, 45x19x33 flat).
- Sizes: full adder 33x13x21, 4-bit ripple adder 45x19x33; an iterative SHA-256 machine (16 thousand cells) is laid out in about 26 s (see [MC-LAYOUT.md](MC-LAYOUT.md)).

## How it works
`lower.ts` reduces everything to NOR gates with 1–3 inputs (De Morgan, XOR = NOR(NOR(a,b), AND(a,b))); `optimize.ts` shrinks the netlist; `layout.ts` places and routes it and builds the blocks: every NOR is a block with up to three input wires and a redstone torch, wires are dust and repeaters; `structure.ts`/`nbt.ts`/`zip.ts` write the structure and the datapack (a function `place_<name>` that loads chunks and builds, plus sign texts and torch refresh).

## Examples
`examples/minecraft/` holds `.lcraft` schematics; the datapack zips are not stored in git, `npm run examples:mc` builds them: `gates-showcase`, `sr-latch`, `ripple-adder-4bit` (45x19x33), `ripple-adder-4bit-tiles` (535x9x101), `adder-3-floors`, `full-adder`, `nested-adder`. Regenerate the schematics with `npm run examples`.

## Verified
- `tests/unit/mc-lower.test.ts`, `mc-export.test.ts`, `mc-layout.test.ts`, `mc-optimize.test.ts`: the lowered netlist equals the simulator; layout and routing checks; colours.
- `npm run test:mc` (not part of `verify`, needs Java 21 and downloads the Mojang server into `.mc-test/`, which accepts the Mojang EULA locally): places 16 exported circuits on a real vanilla server and toggles every input combination (or a fixed sample for many inputs); lamps under levers and sign texts are checked too: gates, full adder, nested adder (tiles), 2- and 4-bit ripple adders, gate showcase, SR latch.

## Limits
- Combinational circuits and NOR latches; no tri-state, open-collector, RAM/ROM, clocks, or library chips (an error is shown).
- Delay is in redstone ticks (0.1 s), not nanoseconds; circuits with feedback loops may burn out torches when oscillating.
- Big circuits load their chunks automatically (`/forceload` in strips of at most 256 chunks) and stay loaded (`/forceload remove all` releases them).
