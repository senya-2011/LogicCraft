<p align="center"><b>English</b> · <a href="MC-LAYOUT.ru.md">Русский</a></p>

# Layout and routing of redstone circuits: design notes

How `src/core/mc/layout.ts` turns a netlist of NOR cells into a compact redstone structure, why the first layout was replaced, and what is measured. (The Russian version, [MC-LAYOUT.ru.md](MC-LAYOUT.ru.md), has the same content with a few more details.)

## TL;DR
Pipeline: **netlist optimisation → placement on a 3D grid of slots with annealing → PathFinder (negotiated congestion) → block assembly + repeaters by DP.**

- Iterative SHA-256 (16,029 NOR cells): **26 s**, 261×145×309 blocks, **730 blocks of bounding box per gate**, 340 chunks, ~1 GB of memory; geometry checked by `route-check`.
- The previous algorithm (columns by logic depth, one A* per net, "one failed net, redo everything"): a 32-bit adder took more than 5 min, one SHA-256 round more than 20 min, the whole machine did not finish.
- Verified on a real server (`tools/mc/e2e.mjs`): all 16 test circuits.

## 1. Why the old algorithm was bad
1. **Columns by logic depth** are very loose: an adder has ~100 columns of ~4 gates, the grid is ~10% full; even perfect routing gives 2,600–22,000 blocks per gate.
2. **Hard occupancy and "one failure, start over"**: up to 11 of 12 attempts failed, each failure costing almost a full layout.
3. **The netlist was bloated**: `lowerSheet` gave 40 NOR cells per adder bit (double NOTs, XOR from NANDs).
4. Hidden bugs of the old router: the ramp-in-a-row counter reset on a branch of the tree (3 ramps in a row → weak signal); A* could cross its own air above a ramp.

## 2. The solution
### 2.1 Netlist optimisation (`optimize.ts`)
Constants, `NOR(x, ~x)`, double inversion, structural hashing, OR absorbed into NOR inputs (up to 3), dead cells. Loops (latches) are kept. A ripple-adder bit goes from 40 to 12 cells; hand-made templates are better still (SAT-minimal: full adder 8 cells with NOR3, XOR3 7, MAJ 4).

### 2.2 Placement: grid of slots + annealing
- A slot holds one cell (node, level = floor·3); slot pitch ≥ 3 nodes (otherwise the pins of neighbours collide), best 4×5. About 70% of the slots are filled; empty ones carry wires.
- The number of floors F is chosen for a roughly cubic bounding box (for 16 thousand cells F = 24, 145 blocks high).
- Annealing minimises the sum of 3D half-perimeter wire lengths with pin offsets; deterministic PRNG, swaps with empty slots, shrinking window, incremental cost, ~1000 moves per cell (fewer than 300 breaks the convergence of routing).
- **Control wall:** switches and lamps are not moved by annealing; they stand on the west face in the natural order of their names, lamps from the bottom floor up, switches below the top floor.

### 2.3 Routing: PathFinder
- Resources: node, edge and "air above the low end of a ramp" on every level. Cost = (base + history) × (1 + pf · overuse); pf grows, history accumulates. The first iteration routes all nets; later only nets on overused resources are ripped up and re-routed.
- A* on the state (ramps in a row, level, node), a search window of bbox ± margin, a heuristic that counts level changes; the first sink is searched from the sink to the tree.
- A net's own conflicts (the same node or air twice) are forbidden on later re-routes. Convergence on 16 thousand cells: 16 iterations, overuse 67,535 → 0.

### 2.4 Repeaters by DP (`repDP`) and up to 6 ramps in a row
Bottom-up over the tree of a net: `need(sink) = 1`, +2 per edge, maximum over branches; a repeater goes on a flat edge when `need > 15`. Instead of "repeater at power ≤ 7": 37% fewer repeaters, 47% fewer A* expansions. The ramp counter cannot be dropped altogether (chains of more than 7 ramps appear).

### 2.5 Independent check (`route-check.ts`)
Every tree is connected, no node or edge belongs to two nets, no wire on a closed cell, air above ramps, ramp-run limit, no unpowered cell.

## 3. Tried and rejected
| idea | result |
|---|---|
| PathFinder on columns | fast but loose (2,600–22,000 blocks per gate): placement matters more |
| A* without a ramp counter | chains of > 7 ramps, worse convergence |
| less annealing (100–300 moves per cell) | PathFinder does not converge |
| greedy annealing without temperature | worse |
| freezing nets with a large fan-out | worse |
| uniform slot 4 | does not converge at first try (322 s) |
| F = 8 floors | 1,190 chunks, 3× expansions; F = 24–32 is better |

## 4. Measurements (Apple M5, single Node thread, ±×2 because of background load)
| circuit | cells | time | size | blocks per gate | chunks |
|---|---|---|---|---|---|
| 16-bit adder (optimised) | 194 | 0.1 s | 63×31×45 | 453 | 12 |
| 32-bit adder (optimised) | 386 | 0.3 s | 75×37×63 | 453 | 20 |
| add32 (full adder of 9 cells) | 252 | 1–2 s | 75×31×63 | 581 | 20 |
| SHA-256 schedule step | 1,178 | 1.6 s | 133×49×121 | 669 | 72 |
| SHA-256 round | 2,463 | 5–8 s | 157×67×145 | 619 | 100 |
| iterative SHA-256 | 16,029 | 26 s | 261×145×309 | 730 | 340 |

Scaling (chains of unrolled rounds, old settings): 4,400 cells 11 s; 8,771 cells 26 s; 17,521 cells 68 s; 35,031 cells 187 s for the successful attempt (a failed attempt re-places everything: 1,723 s in total). Time of a successful attempt ≈ 1.25·10⁻⁴·G^1.36 s. **Above ~30 thousand cells the bottleneck is failed attempts**; the cure is local spreading of hot zones by the PathFinder history map.

Time per cell for the iterative machine: ~1.6 ms (annealing 0.55, PathFinder 0.95, assembly 0.1); 2.5 repeaters per cell; ~60 KB of memory per cell.

## 5. SHA-256 sizes
| variant | cells | layout time | size | status |
|---|---|---|---|---|
| iterative (K-ROM, 69 ticks per block) | 16,029 | 26 s | 261×145×309 | measured |
| iterative, double hash (208 ticks) | 17,546 | ~30–40 s | ~13 million blocks | measured with old settings |
| unrolled block | ~207,000 | ~35 min (extrapolated) | ~190–260 million blocks | not measured (~16 GB) |
| unrolled double hash | ~589,000 | ~2.5 h (extrapolated) | ~0.5–0.7 billion blocks | does not fit in memory without hierarchy |

In game: the critical path of a round is 420–740 ticks, i.e. 40–75 s per round and ~0.8–1.4 h per block. The generator is `tools/mc/sha256-netlist.ts` (verified against `node:crypto`).

## 6. Next steps
1. ~~Switch the export to the new layout~~ — **done** (grid, DP, 6 ramps, control wall; tiles still use columns).
2. **Local spreading** instead of re-placing after a failure (insert empty rows by the history map).
3. **Latches on lockable repeaters** instead of NOR flip-flops: −7 thousand cells (−40% of the machine); needs checking on a server, including torch burnout.
4. **Hierarchy** for the unrolled variant: lay out a 32-bit slice or a round once and stamp it. The only way to 200–600 thousand cells.
5. Fast adders (carry-select) for in-game speed; a Web Worker and parallel routing of disjoint nets.

## 7. Files
| file | role |
|---|---|
| `src/core/mc/layout.ts` | placement (`placeGrid`), PathFinder (`PFRouter`), block assembly; `layoutNetlist(nl, opts)` and `layoutNetlistPF(nl, opts, debug?, pfOpts?)`, options `PFOptions` / `PF_DEFAULTS` |
| `src/core/mc/optimize.ts` | `optimizeNetlist()` |
| `src/core/mc/route-check.ts` | `checkRouting()` |
| `tools/mc/sha256-netlist.ts`, `sha256-report.ts`, `sha-chain.ts` | SHA-256 as NOR netlists, reference and report, scaling chains |
| `tools/mc/nor-sim.ts`, `nor-exact.py` | race-checking simulators, SAT search for minimal NOR circuits |
| `tools/mc/probe-nl.ts`, `probe-nl-scale.ts`, `scale-run.sh` | lay out any netlist from `build/mc-nl/*.json` and print time and size |
| `tools/mc/e2e.mjs` | the real-server oracle: `npm run mc:build && node tools/mc/e2e.mjs` |

## 8. Reproduce
```bash
# SHA-256 netlists and the cell-count table → build/mc-nl/*.json
npx esbuild tools/mc/sha256-report.ts --bundle --platform=node --format=esm --outfile=build/mc-sha256.mjs && node build/mc-sha256.mjs --quick --no-timing
# lay out any netlist
npx esbuild tools/mc/probe-nl.ts --bundle --platform=node --format=esm --outfile=build/mc-probe-nl.mjs
PFOPTS='{"gridFloors":24}' node --max-old-space-size=8192 build/mc-probe-nl.mjs build/mc-nl/sha256-iter.opt.json
# tests and the real server
npx vitest run
npm run mc:build && node tools/mc/e2e.mjs
```
