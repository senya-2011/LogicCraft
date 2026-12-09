# Export to Minecraft (redstone)

File → **Export to Minecraft (redstone)...** turns a sheet of gates, switches and probes into a real redstone circuit for **Minecraft Java Edition 1.21.x** (written against 1.21.11, data version 4671).

## Using it
1. Build a circuit from basic gates (AND/OR/NAND/NOR/XOR/XNOR with any inputs, NOT, buffer), switches, push buttons, `+5V`, LEDs and Binary Probes (custom parts made of these are expanded).
2. File → Export to Minecraft. Save the `.zip`.
3. Put the zip into `<world>/datapacks/`, run `/reload` in the world.
4. Stand where the south-west corner of the circuit should be and run `/function logiccraft:place_<name>`.
5. Levers are the switches (push buttons become stone buttons, `+5V` a redstone block), redstone lamps are the LEDs/probes. The circuit is built on a stone floor, wires run at y+1 and y+3.

The zip also contains `<name>.mcmap.json`: size, and the position of every input and output relative to the structure corner (for scripts that drive the circuit over RCON).

## How it works
`lower.ts` reduces everything to NOR gates with 1–3 inputs (De Morgan, XOR = NOR(NOR(a,b), AND(a,b))). `layout.ts` puts gates in columns by logic depth and routes every net with A* over a grid of nodes on two levels (ramps between levels, repeaters on long runs). Every NOR is a block with up to three input wires and a redstone torch as output. `structure.ts`/`nbt.ts`/`zip.ts` write the structure file and the datapack without dependencies. After placing, the function re-places each torch so that the whole circuit settles (blocks placed from a structure are not re-evaluated otherwise).

## Verified
- `tests/unit/mc-lower.test.ts`: the lowered netlist equals the simulator for every gate and the sample circuits.
- `npm run test:mc` (not part of `verify`, needs Java 21 and downloads the Mojang server into `.mc-test/`, which accepts the Mojang EULA locally): places the exported circuits on a real vanilla server and toggles every input combination: full adder, nested adder, NOT/NOR3/AND/XOR/NAND4 all match the simulator.

## Limits
- Combinational circuits and NOR latches; no tri-state, open-collector, RAM/ROM, clocks, or library chips (error is shown).
- Delay is in redstone ticks (0.1 s), not nanoseconds; circuits with feedback loops may burn out torches when oscillating.
- Size grows quickly: a full adder is about 75x5x59 blocks. Keep chunks loaded (`/forceload add`) for big circuits.
