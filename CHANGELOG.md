# Changelog

All notable changes are documented here. The release workflow extracts the
section that matches the version (`scripts/release.sh`), so keep the headings
exactly `## X.Y.Z`. New entries go under an `## Unreleased` heading, which is renamed to the version by
`npm run bump X.Y.Z`.

## Unreleased

- (describe the changes)

## 0.1.5

### Write circuits as code

- **Circuit code editor** (Code → Circuit Code Editor...): describe a circuit as text (`sum = a ^ b ^ cin`, `q = nor(r, qn)`), set the inputs and press ▶ to see the outputs.
- **Code ↔ schematic:** draw the text as gates and wires on the current sheet or in a new tab, or turn the current sheet back into text.
- Syntax colours, line numbers, error lines and completion of commands, functions and signal names.
- The editor is a floating window: drag it over the app, snap it to a screen edge, resize it, maximize it. You can keep drawing while it is open.
- `.lctext` files: open them with File → Open or from the editor, save them from the editor.
- Export straight from the text to `.lcraft`, `.cct` or Minecraft. Large circuits are simulated in the background.
- Examples: one SHA-256 round and one message-schedule step (`examples/sha256/`). Language reference: `docs/CIRCUIT-TEXT.md`.

### Export to Minecraft

- **File → Export to Minecraft (redstone)...** turns a circuit of gates, switches and probes into a datapack for Minecraft Java 1.21: one command builds it in the world. Levers are the inputs, lamps are the outputs, `.mcmap.json` lists their coordinates.
- Compact 3D layout with a control wall (named switches with indicator lamps, output lamps below) and colour-coded blocks. A 4-bit adder is 45×19×33 blocks.
- The export runs in the background with an animation and a progress bar.
- Large circuits (thousands of gates) are spread over more floors; very large builds leave empty space out of the file, so place them in an empty area.
- **SHA-256 in redstone:** a 16,029-cell machine computes real SHA-256 on a vanilla server (checked against the reference; about 30 minutes per 64-byte block). `npm run sha:mc` builds it, `tools/mc/sha256.py` feeds it a word and prints the hash to the chat. See `docs/SHA256.md`.

### Fixed

- "Reduce to fit" now takes a code window docked to a side into account even when it covers more than half of the sheet.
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
