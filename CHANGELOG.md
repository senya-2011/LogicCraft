# Changelog

All notable changes are documented here. The release workflow extracts the
section that matches the version (`scripts/release.sh`), so keep the headings
exactly `## X.Y.Z`. New entries go under an `## Unreleased` heading, which is renamed to the version by
`npm run bump X.Y.Z`.

## 0.1.4

### Added

- **Symbol editor** (Schematic → Edit Symbol…, or Part Info → Edit symbol…): lines, rectangles, ellipses, arcs, polygons and text with colours, line width and fonts; pins can be added, renamed, moved, inverted; undo/redo, grid snap, zoom/fit, Auto symbol. Gate outlines become editable polygons. Symbols are saved in parts, `.lcraft` and `.lclib` files; wires follow moved pins. Arcs larger than 180° now draw correctly.
- **Real logic from the original libraries.** The circuits stored inside `7400DEVS.CLF` and `DemoLib.clf` (49 + 2 chips, including the PLA tables and pull-ups) are read and simulated (fixed after review: the port names and links of these circuits were being lost, so the chips did nothing). 9 gate chips are verified against our hand-written models with real values; the other converted chips have no names for their pins in the library (PIN1…PINn), so they cannot be compared automatically and are not yet independently verified. The standard "Simulation Logic" parts (counters, registers, shift registers, adders, decoders, latches, flip-flops) now have the original pins and polarities (e.g. counter CLR active high, EN active low) and pass the original test vectors: `npm run check:vectors` → 25 ok, 0 failed, 4 skipped. Not readable from `.clf`: the behaviour of flat primitives lives in the original program (verified by test vectors instead); DISCRETE/SPICE parts only carry analog metadata.
- **Custom parts and libraries.** Port In/Out parts, Schematic → New Part from Circuit… (automatic symbol), parts inside parts, libraries (Schematic → Libraries…), `.lclib` files that carry their dependencies (an already installed library with the same content is not imported twice, different content becomes a separate version).
- **Push Into / Pop Up** (look inside a part in its own tab, choose to update everywhere, copy for this instance or discard), **Expand into circuit** (collision-free), **Detach Sub-circuit**.
- Projects can be saved with embedded libraries (default) or with references only (File → Include Libraries in Saved Files); opening a project without its library asks to import it.
- `.cct` export writes custom parts as the circuits inside them. Examples: `examples/arithmetic.lclib`, `examples/adder-from-library.lcraft`.
- Part name labels can be dragged with the mouse (also onto the part itself); the position is saved in the `.lcraft` file.
- A selected part shows a handle at its bottom-right corner: drag it to resize the part, attached wires follow.
- Top-right corner: a GitHub button (app and web), an "Update available" notice with a link to the latest release when a newer version exists, and a split Download button in the web version: the main part downloads for your platform ("Download for macOS"), the arrow lists the other platforms. Open the site with `?fakeLatest=v9.9.9` to preview the update notice.
- Help menu: LogicCraft Website, GitHub Repository and Report an Issue replace the unimplemented LogicWorks Online / Technical Support items.
- **Code editor:** syntax colours, error lines, completion of commands/functions/signal names; `.lctext` opens from File → Open (straight into the editor) and from the editor (*Open text...*). Русский: подсветка синтаксиса, автодополнение, открытие `.lctext` через File → Open и из редактора.
- **Circuit text editor** (Code → Circuit Code Editor...): write a gate circuit as text (`sum = a ^ b ^ cin`, `q = nor(r, qn)`, functions and operators), see a live simulation (switches and lamps), draw it as a schematic on the sheet or in a new tab, and write a sheet back as text. See `docs/CIRCUIT-TEXT.md`. Текстовый редактор схем: схема описывается текстом, рядом живая симуляция, рисуется на листе или в новой вкладке, лист можно записать обратно в текст.
- **Minecraft export, new layout**: grid placement with annealing and PathFinder routing, a netlist optimiser, a control wall (switches with signs and indicator lamps on top, output lamps below) and a colour legend in chat. A 4-bit ripple adder is 45x19x33 blocks (was 535x9x101) and lays out in well under a second; a 16-thousand-cell SHA-256 machine takes about 26 s. Новая раскладка экспорта: сетка слотов с отжигом, PathFinder, оптимизатор нетлиста, стена управления и легенда цветов в чате; 4-битный сумматор 45x19x33 вместо 535x9x101.
- **Export to Minecraft** (File → Export to Minecraft (redstone)...): a circuit of gates, switches and probes becomes a datapack with real redstone for Minecraft Java 1.21 (levers = inputs, lamps = outputs, `.mcmap.json` with coordinates). Verified on a real vanilla server on all input combinations (`npm run test:mc`). See `docs/MINECRAFT.md`. Экспорт в Minecraft: схема из вентилей превращается в датапак с настоящим редстоуном (рычаги = входы, лампы = выходы). Несколько уровней проводов (3D), цветные блоки (вид вентиля, уровень, входы/выходы) и повторяющиеся части как плитки (рассчитываются один раз); примеры в `examples/minecraft/`. Multi-level (3D) wires, colour-coded blocks and repeated parts laid out once as tiles; examples in `examples/minecraft/`. Этажи: большие схемы раскладываются стопкой (до 12 этажей), входы и выходы остаются в своих колонках. Floors: big circuits are stacked (up to 12 floors), switches and lamps stay in their columns. Компактная раскладка (складывается и в длину, и в высоту), лампа под каждым рычагом, таблички с именами, лампы выходов рядом с рычагами. Compact layout (folds in length and height), a lamp under every lever, name signs, output lamps next to the switches.
- `npm run check:vectors` runs the test vectors stored in the original LogicWorks libraries against our part models (D flip-flops, gates and the 4-bit adder agree; the remaining devices are listed as skipped).

### Changed

- Parts have no visible name by default: the text appears only when you set it (Part Info → Reference, or the "Show the name next to the part" checkbox, or a label). Names imported from LogicWorks stay visible. The name label can still be dragged.
- A new part placed next to others is wired automatically to their free pins (output ↔ input) within a short distance.
- Library list: "＋ Import library…" and "⚙ Libraries…" at the bottom; resize handle, bubbles and dots keep a sensible size when zoomed out.
- Making a part is easier: "New Part from Circuit" explains what ports are and can create them from the switches, probes and LEDs of the drawing in one click; port parts have a name field in Part Info and get unique default names; a "Ports" library with Port In / Out / InOut is always in the palette.
- Libraries dialog works in the app window (no browser prompt/confirm): create a library inline, delete asks inline.
- `.cct` import keeps the instance names from LogicWorks (switches, probes, flip-flops are labelled `S`, `CLK`, `Q3` instead of `SW1`...), and export writes them back.
- Box parts (flip-flops, counters, registers) are readable: tight bodies like in the original, names of top/bottom pins outside the body, inversion shown by a bubble and an overline, a chevron clock wedge pointing into the body, the part type written under the part.

### Fixed

- LEDs and 7-segment displays imported from `.cct`, or placed from the palette ("LED - Green"…), get the colour named in their library name instead of always red.
- "n.i." (non-inverting) flip-flops of the original libraries have active-HIGH Set/Reset and no bubbles on them; imported circuits such as `24-D.cct` now give the same 0/1 values as in LogicWorks instead of X and inverted bits.
- The symbol editor no longer leaves an empty pin name in the input when an invalid rename is rejected.
- `.lcraft` files with null or broken sheet entries are rejected or filtered instead of crashing the app.
- Starting the simulation with no current simulator stores the newly built one (the old code discarded it).
- Removed dead code and an invalid CSS rule from the splash screen.

### Quality

- CI on pull requests to `main` and pushes to `main`: typecheck, ESLint, Vitest with coverage, 724 part checks, original test vectors, library-circuit checks, generated-asset reproducibility, production build, Rust clippy/`cargo test` and Playwright e2e.
- 65 Vitest tests and 7 Playwright tests; generated assets (`catalog.json`, `lwsymbols.json`, `lwdevices.json`, `cctTemplate.ts`) are checked for reproducibility.
- The release workflow runs the same quality gate before building.

## 0.1.3

- English is the default interface language (Russian is one click away in the Help menu); the page title and description are English too.
- Release descriptions and the changelog are in English.
- Fix: the release tag is now created on the commit with the bumped version, so the website's About dialog and the built app show the same, correct version number.

## 0.1.2

- New logo and app icon (an inverter and an OR gate feed an AND gate that lights a lamp), in all sizes (`branding/`).
- Animated logo as the loading splash and as a busy indicator for slow operations; the animation always plays to the end of a cycle.
- README in English (`README.md`) and Russian (`README.ru.md`) with new compact screenshots; ready-made examples in `examples/` (full adder, counter).
- Web version: download links (macOS / Windows / Linux), recent files kept in the browser, no Exit item; published to GitHub Pages when a release is published.
- Linux builds (`.deb`, `.AppImage`) in the release workflow.
- About dialog: version, GitHub link and a new-version check.
- Parts are named by type (`NAND1`, `NOT2`); inverters and buffers are equilateral triangles; 7-segment display with pins `0..6` (segments a–g) and `dot`.
- Wires: a click selects the whole wire (with a glow), Ctrl/Cmd-click or right-click picks one piece; a wire that ends on a junction no longer duplicates the existing wire.
- Part appearance: size, fill, outline and display colour per part (Part Info → Appearance); the exported `.cct` keeps the default size and colours.
- Several open documents (Window menu), multi-file Open, recent files (right-click removes an entry).
- Native project format is now `.lcraft` (old `.lwlab` files still open).
- Shortcuts work on any keyboard layout; Space runs and stops the simulation.
- The schematic is fitted to the window when a file is opened.

## 0.1.1

- Build: the macOS app is ad-hoc signed (macOS offers "Open Anyway"), clearer release file names, the release is started from the Actions tab.

## 0.1.0

First release. macOS app (Tauri), LogicWorks 4-style interface, English and Russian.

- Schematic: parts from `.clf` libraries, wires with draggable segments, junctions, wire colours, net names, deleting a branch up to a junction, rotate/mirror, copy (paste at the cursor), Zap, signal probe.
- Always-live simulation: switches, buttons, the hex keyboard and probes work without a run; Run/Pause/Step/Reset, unknown states (X) for flip-flops and latches, Clear Unknowns, an instability indicator.
- Timing: diagram, ruler, zoom, signals added automatically.
- Menus and toolbars follow the original (File, Edit, View, Schematic, Simulation, Window, Help).
- Files: `.lwlab` (with colours), `.cct` import and export for LogicWorks 4, SVG and PNG export with colours and net names.
- Part-logic checks: `tools/check-parts.ts`.
- Known stubs and the plan: `docs/TASKS.md`, `README.md`.
