<p align="center"><img src="branding/logo-animated.svg" alt="LogicCraft" width="440" /></p>

<p align="center">
  <b>English</b> · <a href="README.ru.md">Русский</a>
</p>

# LogicCraft

**LogicCraft is a free schematic editor and digital-logic simulator.** Draw a circuit from gates, flip-flops, counters and chips, click the switches and watch the signal travel along the wires right away: a red wire is 1, a blue wire is 0. A Timing diagram sits underneath, like on a real logic analyzer.

It is a modern replacement for the classic **LogicWorks 4**: the same familiar interface, the same part libraries and `.cct` files, but it runs on macOS, Windows, Linux and right in the browser. It is an educational project: handy for digital-design courses, and student circuits made in LogicWorks open without any rework.

**Why it exists**

- The original LogicWorks only runs on old versions of Windows. LogicCraft runs anywhere, including without installation (the web version).
- Circuits move in both directions: `.cct` can be opened and saved (the export is readable by the real LogicWorks 4), and the native `.lcraft` format additionally keeps colors and sizes.
- Open source: you can study how the simulator works and add your own parts and models.

## Try it

- **In the browser:** <https://senya-2011.github.io/LogicCraft/> (the site is updated with every release).
- **Desktop app:** the latest release on the [Releases](https://github.com/senya-2011/LogicCraft/releases/latest) page (macOS, Windows, Linux).
- **Examples:** the [`examples/`](examples) folder (a full adder and a counter). Open a file with File → Open.

## What it looks like

A full adder: switches A=1, B=0, Cin=1, wires colored by signal level, probes show Sum=0 and Cout=1.

![Full adder](docs/screenshots/adder.png)

A 0…F counter: clock generator, counter, hex display. The Timing diagram at the bottom shows CLK and Q0…Q3.

![Counter with the Timing diagram](docs/screenshots/counter.png)

The menus follow the original (File, Edit, View, Schematic, Simulation, Window, Help):

![Simulation menu](docs/screenshots/menu-simulation.png)

## Features

- **Original-style interface:** menus, two toolbars with the original icons, a library palette on the right, the Timing window at the bottom. English and Russian (Help → English / Русский).
- **Parts:** 10 `.clf` libraries, 523 parts. Parts are named by type (`NAND1`, `NOT2`, `XOR1`); inverters and buffers are drawn as equilateral triangles.
- **Wires:** a click selects the whole wire with a glow, Ctrl/Cmd-click or right-click picks a single piece. Drag segments and vertices, jogs (Alt), start a wire from a junction, a pin or another wire. A wire that ends on a junction does not duplicate the existing one. Color a wire or a whole net, name a net (double-click).
- **Part appearance:** size, fill, outline and display color for every part (double-click → Part Info → Appearance). Defaults match the original.
- **Displays:** 7-segment (pins `0..6` = segments a–g and `dot`), Hex, ASCII, LED.
- **Simulation:** switches, buttons, the hex keyboard and probes work instantly, without starting a run. Run, Pause, Step, Reset. Flip-flops and latches start in the unknown state (X); Clear Unknowns and an instability indicator are available.
- **Timing:** diagram, zoom, signals added automatically.
- **Files:** `.lcraft` (native format: JSON that keeps colors, sizes and custom parts; old `.lwlab` files still open), `.cct` import and export, SVG and PNG export. A `.cct` gets the default size and colors, and wires return to the standard pin positions.
- **Several documents:** File → Open accepts several files at once, open documents are listed in the Window menu, and there is a recent-files list (right-click an entry to remove it).
- **Splash and loading indicator:** an animated logo (a signal runs through NOT + OR → AND → a lamp). It is shown at startup and during long operations, and it always plays to the end of a cycle.
- **Help → About:** version, a GitHub link and a new-version check (needs internet; offline the line is simply not shown).
- **Checks:** `tools/check-parts.ts` runs 606 automated checks of part logic and the demo circuits.

## Your own parts and libraries

Draw a circuit, turn it into a part, keep parts in libraries and share them as files.

1. Draw the circuit as usual and add **Port In** / **Port Out** parts (palette library "Ports") for its inputs and outputs. Double-click a port → give it a name (the `name` field): these names become the pins of the new part.
2. **Schematic → New Part from Circuit…** asks for a name, a description and a library (an existing one or a new one). The part gets an automatic symbol (a box with the inputs on the left and the outputs on the right) and appears in the palette under "★ library name".
3. Place it like any other part. The simulator runs the circuit inside it (parts can contain other parts: a full adder from half adders from XOR gates).
4. **Look inside:** right-click a part → **Push Into** (or Schematic → Push Into, Ctrl+Shift+I; double-click stays Part Info, which also has an "Open inside" button). The inner circuit opens in its own tab, live. **Pop Up** (Ctrl+Shift+U) goes back; if you changed something you choose: update the part everywhere (all copies and the library), keep the change only for this instance as a separate copy, or discard.
5. **Expand into circuit** (right-click, or Schematic → Expand Sub-circuit) replaces the part by the circuit inside it on your sheet (placed in place when there is room, otherwise below the drawing; the wires are joined to the ports without touching anything else). **Detach Sub-circuit** makes one instance an independent copy.
6. **Schematic → Libraries…** manages libraries: create, rename, edit the names and descriptions of parts, delete, **Export .lclib…** and **Import…**. A `.lclib` file carries the libraries its parts were built from; importing a library that is already installed with the same content does nothing, different content is added as a separate version. Libraries are kept in the app (in the browser: in the browser).
7. **File → Include Libraries in Saved Files** (on by default): a saved project then contains the circuits of its custom parts and opens anywhere. Turn it off for small files: the project keeps only references, and when it is opened without the library the app asks you to import the `.lclib` first (the parts are drawn but do nothing until then).
8. **Symbol editor:** select a part and choose **Schematic → Edit Symbol…** (or Part Info → *Edit symbol…*). Draw lines, rectangles, ellipses, arcs, polygons and text (tools V/L/R/E/A/P/T, N adds a pin), set outline/fill colours, line width, text font/size/bold/italic, drag things around (grid snap), reorder, duplicate, undo/redo (Ctrl+Z / Ctrl+Shift+Z), add/rename/move pins and mark them inverted or clock. **Auto symbol** redraws a plain box with inputs on the left and outputs on the right. Editing a part you made changes it everywhere (and in its library); editing a standard part gives you your own copy for that instance. Wires stay attached to moved pins.
8. **.cct export** writes custom parts as the circuits inside them (the original LogicWorks does not know custom parts).

Try it: open `examples/arithmetic.lclib` (Schematic → Libraries… → Import…), then `examples/adder-from-library.lcraft`.

## Installing a release

Download a file from the Releases page (or use the "Download app" links in the top-right corner of the web version): macOS Apple Silicon (M1 and newer) — `...aarch64.dmg`, Intel Mac — `...x64.dmg`, Windows — `.msi` or `.exe`, Linux — `.AppImage` or `.deb`.

**macOS.** The app is ad-hoc signed (no Apple Developer certificate), so macOS asks for confirmation on first launch: drag LogicCraft to Applications, then right-click the app → Open → Open (or System Settings → Privacy & Security → "Open Anyway"). If macOS says the file is "damaged", remove the quarantine flag that the browser adds:

```bash
xattr -cr /Applications/LogicCraft.app
```

**Windows.** SmartScreen may show "Unknown publisher": More info → Run anyway.

**Linux.** AppImage: `chmod +x LogicCraft-*.AppImage && ./LogicCraft-*.AppImage` (needs WebKitGTK 4.1). Or `sudo apt install ./LogicCraft-*.deb`. The Linux build was added to the release workflow recently and has not been tested on real distributions yet.

## Keyboard shortcuts

Letter keys work on any keyboard layout (English, Russian, …).

| Key | Action |
|---|---|
| V / W / T | Select / wire / text |
| R / M | Rotate / mirror the selection |
| F | Show everything (Reduce to fit) |
| Space | Run / stop the simulation |
| S / Shift+S | Single step / reset the simulation |
| Ctrl(Cmd)+N / O / S | New / open / save |
| Ctrl(Cmd)+Z / Shift+Z | Undo / redo |
| Ctrl(Cmd)+C / V / X / D | Copy / paste / cut / duplicate |
| Ctrl(Cmd)+A | Select all |
| Delete / Backspace | Delete the selection |
| Esc | Cancel placement or the tool, then clear the selection |
| Ctrl(Cmd)+wheel | Zoom; the wheel scrolls |

Other shortcuts are shown in the menus.

## Web version

The same interface runs in a browser with no installation and no backend. Differences from the app: there is no Exit item; files are opened through the browser dialog and saved as downloads; "Recent files" keep a copy inside the browser (IndexedDB, up to 8 MB per file) instead of file paths. The top-right corner shows links to the latest release for macOS, Windows and Linux.

The site is published to GitHub Pages automatically (`.github/workflows/pages.yml`) **when a release is published**, not on every push to `main`, so the site always shows a stable version. One-time repository setup: **Settings → Pages → Source: GitHub Actions**, and **Settings → Environments → github-pages → Deployment branches and tags → Add rule → Tag → `v*`** (otherwise deploying from a release tag is rejected). To republish without a new release: Actions → Web → Run workflow (run it on the release tag).

## Running from source

**Requirements:** Node.js 20+, Rust (stable, 1.90+; `rustup`), on macOS the Xcode Command Line Tools (`xcode-select --install`), on Windows the Microsoft C++ Build Tools and WebView2, on Linux the WebKitGTK packages from the [Tauri guide](https://tauri.app/start/prerequisites/).

```bash
npm install
npm run tauri dev        # native window (the Dock shows the bare binary's icon; the real icon appears in a built .app)
npm run dev              # frontend only, in the browser (http://127.0.0.1:5173)
npm run check            # types and 606 part-logic checks
npm run examples         # regenerate examples/*.lcraft
npm run screenshots      # regenerate the README screenshots (needs Google Chrome)
npm run tauri build -- --debug --bundles app   # an .app bundle for testing
```

The app reads and writes only files with the extensions `.cct`, `.lcraft`, `.lwlab`, `.json`, `.clf`, `.svg`, `.png`.

## Version and releases

The **version number** is shown in Help → About and comes from `package.json`. It lives in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`; you never edit them by hand:

```bash
npm run bump 0.2.0      # sets the version in all files and adds a "## 0.2.0" section to CHANGELOG.md
```

**Releasing through GitHub.** After `git push origin main`, open Actions → Release → Run workflow and enter the version. The action runs `bump`, commits the change to `main`, builds macOS (Apple Silicon and Intel), Windows (`.msi`, `.exe`) and Linux (`.deb`, `.AppImage`) and creates a **draft release** `vX.Y.Z`. Then open Releases and press Publish release: the tag is created and the GitHub Pages site is updated. Add your changes to the version's section in `CHANGELOG.md` before starting. To make a branch show the current number, pull `main` (`git merge origin/main`): the release workflow commits the new number there.

**Local builds (Mac and web):** `npm run release` puts a macOS archive, a web archive, `RELEASE_NOTES.md` and `SHA256SUMS.txt` into `build/release/vX.Y.Z/`; `bash scripts/release.sh --dmg` adds a `.dmg`. Windows and Linux builds cannot be made on a Mac; Actions builds them.

## What is missing (stubs)

Everything not done yet has a `T-NNN` number in [docs/TASKS.md](docs/TASKS.md) (priorities P0–P3). Such menu items open a "Not implemented yet" dialog with the number.

| Where in the app | Task |
|---|---|
| Edit → Draw Bus, Schematic → New Breakout (buses) | T-001 |
| Schematic → Push Into / Pop Up / Attach / Detach / Discard Sub-circuit (hierarchy) | T-002 |
| Window → Cascade, Tile (documents open and switch, but no cascade or tiles) | T-003 |
| Schematic → Sheet Size (sheet border, sheets) | T-004 |
| Simulation → Simulation Params | T-005 |
| Simulation → Stick Signals | T-007 |
| Simulation → Import / Export / Print Timing, Timing Print Setup | T-008 |
| Simulation → PROM/RAM/PLA Wizard | T-009 |
| View → Magnify | T-011 |
| File → Print Setup | T-013 |
| Simulation → Add as Group | T-014 |
| Icon 11 of the second toolbar and the counter field on the right | T-043 |
| `.cct` export does not encode part rotation and mirroring | T-041 |
| Per-part delays, pull-up, part models 7400DEVS/SPICE/DISCRETE, detectors, test vectors | T-017, T-018, T-019, T-020, T-042 |
| Original dialogs (info dialogs, Orientation, Preferences, sheet and border wizards, attributes, Export Wizard, Delay/Clock Parameters, Timing Options, PLA, Librarian, symbol editor), context menus, exact toolbar tooltips | T-027…T-040 |

Known limitation: the LogicWorks window in Parallels sometimes draws a circuit in black and yellow (that is its own display state; it also affects original files), which has nothing to do with the export.

## LIBS libraries

At startup the Rust side looks for the `LIBS` folder: the `LOGICCRAFT_LIBS` variable; then `./LIBS`, `./resources/LIBS`, `./src-tauri/resources/LIBS`; then next to the executable; then the app resources. `src-tauri/src/clf.rs` reads `.clf` files and hands the part list to the frontend.

## Architecture

```
src-tauri/            Rust: Tauri commands (file read/write), .clf parser
src/core/             schematic model, geometry, connectivity, wires (wireEdit), simulator (sim/engine), .cct import/export (io/)
src/ui/               interface: Canvas, menus, toolbars, Timing, palette, dialogs, loading splash
src/i18n.ts           EN/RU dictionary
tools/                part-logic checks, demo circuits (demos.ts)
examples/             ready-made .lcraft circuits
branding/             logo, animation and icons of all sizes (favicon, .ico, .icns, png 16–1024)
.github/workflows/    release.yml (macOS, Windows, Linux and a draft release), pages.yml (the GitHub Pages site)
scripts/              release.sh, bump-version.mjs, screenshots.mjs, make-logo-animation.mjs
docs/                 TASKS.md (tasks), PARITY.md (analysis), ORIGINAL_UI.md (original menus), cct-format.md
public/               the LIBS catalog and symbols for the web mode
```

The reverse-engineering of the original (dialogs, strings, formats) lives in the sibling folder `../reverse` and is the data source for tasks `T-027…T-040`.

## Icon and logo

The source is `branding/logo-source.png` (transparent background). The animated logo `branding/logo-animated.svg` is generated by `node scripts/make-logo-animation.mjs`; the same animation is used as the splash screen and loading indicator. Ready-made sizes and instructions for regenerating the app icons (`npm run tauri icon branding/logo-source.png`) are in [branding/README.md](branding/README.md).

## Changelog

See [CHANGELOG.md](CHANGELOG.md).
