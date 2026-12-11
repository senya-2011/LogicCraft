<p align="center"><img src="branding/logo-animated.svg" alt="LogicCraft" width="440" /></p>

<p align="center">
  <b>English</b> · <a href="README.ru.md">Русский</a>
</p>

# LogicCraft

**LogicCraft is a free schematic editor and digital-logic simulator.** Draw a circuit from gates, flip-flops, counters and chips, click the switches and watch the signal travel along the wires right away: a red wire is 1, a blue wire is 0. A Timing diagram sits underneath, like on a real logic analyzer.

It is a modern replacement for the classic **LogicWorks 4**: the same familiar interface, the same part libraries and `.cct` files, but it runs on macOS, Windows, Linux and right in the browser. It is an educational project: handy for digital-design courses, and student circuits made in LogicWorks open without rework.

<p align="center">
  <a href="https://github.com/senya-2011/LogicCraft/actions/workflows/ci.yml"><img src="https://github.com/senya-2011/LogicCraft/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/senya-2011/LogicCraft/actions/workflows/release.yml"><img src="https://github.com/senya-2011/LogicCraft/actions/workflows/release.yml/badge.svg" alt="Release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--only-blue" alt="GPL-3.0-only" /></a>
  <a href="https://senya-2011.github.io/LogicCraft/"><img src="https://img.shields.io/badge/web-live-brightgreen" alt="Web version" /></a>
</p>

**Why it exists**

- The original LogicWorks only runs on old versions of Windows. LogicCraft runs anywhere, including without installation (the web version).
- **New:** [write circuits as code](#write-a-circuit-as-code) and [build them in Minecraft](#build-it-in-minecraft).
- Circuits move in both directions: `.cct` can be opened and saved (the export is readable by the real LogicWorks 4), and the native `.lcraft` format additionally keeps colours, sizes and custom parts.
- Open source: you can study how the simulator works and add your own parts and models.

## Write a circuit as code

Describe the logic in a few lines and LogicCraft simulates it, draws it and exports it. Open it with **Code → Circuit Code Editor...**

```
circuit full adder
in a, b, cin          # switches
out sum, cout         # lamps

sum  = a ^ b ^ cin    # ~ not   & and   ^ xor   | or
cout = (a & b) | (cin & (a ^ b))
```

Set the inputs, press ▶ and read the outputs next to the code:

![Circuit code editor with a running simulation](docs/screenshots/code-editor.png)

**Draw on this sheet** turns the text into gates and wires. Snap the editor to the side and watch the schematic next to the code:

![Code on the left, the schematic built from it on the right](docs/screenshots/code-to-schematic.png)

It works the other way too (**From this sheet** writes your drawing as text), with syntax colours, completion and `.lctext` files. Full reference: [docs/CIRCUIT-TEXT.md](docs/CIRCUIT-TEXT.md).

## Build it in Minecraft

**File → Export to Minecraft** (or the button in the code editor) turns your circuit into real redstone: a datapack for Java 1.21. Put it into the world, run one command and the circuit builds itself, with levers for the inputs and lamps for the outputs.

![SHA-256 logic in redstone, exported by LogicCraft](docs/screenshots/minecraft-sha256.jpg)

*SHA-256 in redstone, laid out by LogicCraft.*

- **Small circuits** take a moment: a 4-bit adder is 45×19×33 blocks.
- **One round of SHA-256** (`examples/sha256/round.lctext`) exports in about 10 seconds into 261×97×233 blocks.
- **The whole SHA-256** is a 16,029-cell machine that computes real hashes on a vanilla server, about 30 minutes each. `npm run sha:mc` builds it and `tools/mc/sha256.py` types your word in and prints the hash to the chat: [docs/SHA256.md](docs/SHA256.md).

How to use it: [docs/MINECRAFT.md](docs/MINECRAFT.md). How the layout works: [docs/MC-LAYOUT.md](docs/MC-LAYOUT.md).

## Documentation

| | |
|---|---|
| [Circuit code](docs/CIRCUIT-TEXT.md) ([RU](docs/CIRCUIT-TEXT.ru.md)) | the text language and the **Code** menu: write a circuit as text, simulate, draw, export |
| [Export to Minecraft](docs/MINECRAFT.md) ([RU](docs/MINECRAFT.ru.md)) | redstone datapack: how to use it, colours, control wall, limits, tests |
| [Redstone layout](docs/MC-LAYOUT.md) ([RU](docs/MC-LAYOUT.ru.md)) | placement and PathFinder routing, measurements, SHA-256 estimates |
| [SHA-256 / Bitcoin](docs/SHA256.md) ([RU](docs/SHA256.ru.md)) | SHA-256 and the Bitcoin proof of work as circuit text, verified against `node:crypto` |
| [`.cct` format](docs/cct-format.md) | what the LogicWorks 4 exporter relies on |
| [Testing](docs/TESTING.md) · [Releasing](docs/RELEASING.md) · [Contributing](CONTRIBUTING.md) | for developers |
| [Task register](docs/TASKS.md) · [Original UI](docs/ORIGINAL_UI.md) · [Review](docs/REVIEW.md) | what is not done yet, LogicWorks 4 menus, the code review |

## Try it

- **In the browser:** <https://senya-2011.github.io/LogicCraft/> (updated with every published release).
- **Desktop app:** the latest release on the [Releases](https://github.com/senya-2011/LogicCraft/releases/latest) page (macOS, Windows, Linux).
- **Examples:** the [`examples/`](examples) folder: a full adder, a counter, and a library example (`arithmetic.lclib` + `adder-from-library.lcraft`). Open a file with File → Open.

## What it looks like

A full adder: switches A=1, B=0, Cin=1, wires coloured by signal level, probes show Sum=0 and Cout=1.

![Full adder](docs/screenshots/adder.png)

A 0…F counter: clock generator, counter, hex display. The Timing diagram at the bottom shows CLK and Q0…Q3.

![Counter with the Timing diagram](docs/screenshots/counter.png)

The menus follow the original (File, Edit, View, Schematic, Simulation, Window, Help):

![Simulation menu](docs/screenshots/menu-simulation.png)

## Features

- **Original-style interface:** menus, two toolbars with the original icons, a library palette on the right, the Timing window at the bottom. English and Russian (Help → English / Русский).
- **Parts:** 10 `.clf` libraries, 523 parts. Parts are named by type (`NAND1`, `NOT2`, `XOR1`); inverters and buffers are drawn as equilateral triangles.
- **Wires:** a click selects the whole wire with a glow, Ctrl/Cmd-click or right-click picks a single piece. Drag segments and vertices, jogs (Alt), start a wire from a junction, a pin or another wire. A wire that ends on a junction does not duplicate the existing one. Colour a wire or a whole net, name a net (double-click).
- **Part appearance:** size, fill, outline and display colour for every part (double-click → Part Info → Appearance). Defaults match the original.
- **Displays:** 7-segment (pins `0..6` = segments a–g and `dot`), Hex, ASCII, LED.
- **Simulation:** switches, buttons, the hex keyboard and probes work instantly, without starting a run. Run, Pause, Step, Reset. Flip-flops and latches start in the unknown state (X); Clear Unknowns and an instability indicator are available.
- **Timing:** diagram, zoom, signals added automatically.
- **Files:** `.lcraft` (native format: JSON that keeps colours, sizes and custom parts; old `.lwlab` files still open), `.cct` import and export, SVG and PNG export. A `.cct` gets the default size and colours, and wires return to the standard pin positions.
- **Several documents:** File → Open accepts several files at once, open documents are listed in the Window menu, and there is a recent-files list (right-click an entry to remove it).
- **Splash and loading indicator:** an animated logo (a signal runs through NOT + OR → AND → a lamp). It is shown at startup and during long operations, and it always plays to the end of a cycle.
- **Help → About:** version, a GitHub link and a new-version check (needs internet; offline the line is simply not shown).
- **Original library circuits:** the circuits stored inside `7400DEVS.CLF` and `DemoLib.clf` are read and simulated; 49 chips, including PLA tables and pull-ups. The "Simulation Logic" parts carry the original pin names and active levels and pass 25 of the 29 available original test vectors.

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
9. **.cct export** writes custom parts as the circuits inside them (the original LogicWorks does not know custom parts).

Try it: open `examples/arithmetic.lclib` (Schematic → Libraries… → Import…), then `examples/adder-from-library.lcraft`.

## Installing a release

Download a file from the Releases page (or use the "Download app" links in the top-right corner of the web version): macOS Apple Silicon (M1 and newer) — `...aarch64.dmg`, Intel Mac — `...x64.dmg`, Windows — `.msi` or `.exe`, Linux — `.AppImage` or `.deb`.

**macOS.** The app is ad-hoc signed (no Apple Developer certificate), so macOS asks for confirmation on first launch: drag LogicCraft to Applications, then right-click the app → Open → Open (or System Settings → Privacy & Security → "Open Anyway"). If macOS says the file is "damaged", remove the quarantine flag that the browser adds:

```bash
xattr -cr /Applications/LogicCraft.app
```

**Windows.** SmartScreen may show "Unknown publisher": More info → Run anyway.

**Linux.** AppImage: `chmod +x LogicCraft-*.AppImage && ./LogicCraft-*.AppImage` (needs WebKitGTK 4.1). Or `sudo apt install ./LogicCraft-*.deb`. The Linux build is produced by CI but has not been tested on real distributions yet.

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

**Requirements:** Node.js 20.19+ or 22.12+ (`.nvmrc` pins Node 22), Rust stable 1.90+ (`rustup`), on macOS the Xcode Command Line Tools (`xcode-select --install`), on Windows the Microsoft C++ Build Tools and WebView2, on Linux the WebKitGTK packages from the [Tauri guide](https://tauri.app/start/prerequisites/).

```bash
npm install
npm run tauri dev        # native window
npm run dev              # frontend only, in the browser (http://127.0.0.1:5173)
npm run verify           # the full local quality gate (types, lint, tests, checks, build)
npm run test:e2e         # Playwright browser tests (install Chromium once: npm run test:e2e:install)
npm run examples         # regenerate examples/*.lcraft
npm run screenshots      # regenerate the README screenshots (needs Google Chrome)
npm run tauri build -- --debug --bundles app   # an .app bundle for testing
```

The app reads and writes only files with the extensions `.cct`, `.lcraft`, `.lclib`, `.lwlab`, `.json`, `.clf`, `.svg`, `.png`, and writes `.zip` (Minecraft datapack) and `.lctext` (circuit text).

## Testing and CI

Tests are part of the repository, not a separate afterthought. `npm run verify` runs everything below except the browser tests.

| Layer | What it covers | Command |
|---|---|---|
| Unit and integration (Vitest) | 4-state logic, netlist, simulator, project/library parsing, `.cct` import/export, symbol geometry, sub-circuits, routing, editing helpers | `npm run test` / `npm run test:coverage` |
| Part logic (724 checks) | Every built-in gate, flip-flop, counter, register, display and the demo circuits | `npm run check:parts` |
| Original test vectors | The vectors stored in the LogicWorks libraries (25 pass, 4 skipped, 0 fail) | `npm run check:vectors` |
| Library circuits | 49 chips from `7400DEVS.CLF` / `DemoLib.clf`; 9 agree with our models, 15 cannot be compared because the original pin order is unknown, 25 have no model | `npm run check:clf` |
| Browser (Playwright) | Boot, open an example, live simulation, menus, language switch, `.cct` download, symbol editor | `npm run test:e2e` |
| Generated assets | `catalog.json`, `lwsymbols.json`, `lwdevices.json`, `cctTemplate.ts` are reproducible from the libraries | `npm run check:generated` |

CI (`.github/workflows/ci.yml`) runs on every pull request to `main` and every push to `main`: a web job (types, lint, coverage, all checks, production build), a Rust job (clippy, `cargo test`) and a Playwright job. The release workflow runs the same `npm run verify` before it bumps the version and builds installers. See [docs/TESTING.md](docs/TESTING.md) for fixtures and for how to add a test.

## Project layout

```
src-tauri/            Rust: Tauri commands (file read/write), .clf parser, resource lookup
src/core/             schematic model, geometry, connectivity, wires, simulator
src/core/io/          .lcraft / .cct / .lclib / SVG / PNG import and export
src/core/parts/       part library, symbol editor model, sub-circuits, rendering helpers
src/core/sim/         event-driven 4-state simulator and flattening of custom parts
src/ui/               Canvas, menus, toolbars, Timing, palette, dialogs, symbol editor
src/i18n.ts           EN/RU dictionary
tests/unit/           Vitest unit and integration tests
tests/e2e/            Playwright browser tests
tools/                device checks, generators, demo circuits, fixtures
scripts/              release, version bump, screenshots, logo animation
docs/                 TASKS, TESTING, REVIEW, RELEASING, ORIGINAL_UI, cct-format, MINECRAFT, CIRCUIT-TEXT, MC-LAYOUT (EN + RU), screenshots
examples/             ready-made .lcraft circuits and a .lclib library
public/               web fallback: LIBS catalog, symbols, devices, samples, icons
branding/             logo, animation and icons of all sizes
.github/workflows/    ci.yml (quality gate), release.yml (installers), pages.yml (web site)
```

The reverse-engineering of the original (dialogs, strings, formats) lives in the sibling folder `../reverse` and is the data source for tasks `T-027…T-040`.

## Version and releases

The **version number** is shown in Help → About and comes from `package.json`. It lives in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`; you never edit them by hand:

```bash
npm run bump 0.2.0      # sets the version everywhere and moves "Unreleased" into a "## 0.2.0" section
```

**Releasing through GitHub.** After `git push origin main`, open Actions → Release → Run workflow and enter the version. The action verifies the tree, runs `bump`, commits the change to `main`, builds macOS (Apple Silicon and Intel), Windows (`.msi`, `.exe`) and Linux (`.deb`, `.AppImage`) and creates a **draft release** `vX.Y.Z`. Then open Releases and press Publish release: the tag is created and the GitHub Pages site is updated. Add your changes under `## Unreleased` in `CHANGELOG.md` before starting; the bump moves them into the released section. To make a branch show the current number, pull `main` (`git merge origin/main`).

**Local builds (Mac and web):** `npm run release` puts a macOS archive, a web archive, `RELEASE_NOTES.md` and `SHA256SUMS.txt` into `build/release/vX.Y.Z/`; `bash scripts/release.sh --dmg` adds a `.dmg`. Windows and Linux builds cannot be made on a Mac; Actions builds them. See [docs/RELEASING.md](docs/RELEASING.md).

## What is missing (stubs)

Everything not done yet has a `T-NNN` number in [docs/TASKS.md](docs/TASKS.md) (priorities P0–P3). Such menu items open a "Not implemented yet" dialog with the number.

| Where in the app | Task |
|---|---|
| Edit → Draw Bus, Schematic → New Breakout (buses) | T-001 |
| Schematic → Attach / Discard Sub-circuit | T-002 |
| Window → Cascade, Tile (documents open and switch, but no cascade or tiles) | T-003 |
| Schematic → Sheet Size (sheet border, sheets) | T-004 |
| Simulation → Simulation Params | T-005 |
| Simulation → Stick Signals | T-007 |
| Simulation → Import / Export / Print Timing, Timing Print Setup | T-008 |
| Simulation → PROM/RAM/PLA Wizard | T-009 |
| View → Magnify | T-011 |
| File → Print Setup | T-013 |
| Simulation → Add as Group | T-014 |
| Per-part delays, pull-up, part models 7400DEVS/SPICE/DISCRETE, detectors, test vectors | T-017, T-018, T-019, T-020, T-042 |
| Original dialogs (info dialogs, Orientation, Preferences, sheet and border wizards, attributes, Export Wizard, Delay/Clock Parameters, Timing Options, PLA, Librarian) | T-027…T-040 |
| `.cct` export does not encode part rotation and mirroring | T-041 |
| Icon 11 of the second toolbar and the counter field on the right | T-043 |

Known limitation: the LogicWorks window in Parallels sometimes draws a circuit in black and yellow (that is its own display state; it also affects original files), which has nothing to do with the export.

## LIBS libraries

At startup the Rust side looks for the `LIBS` folder: the `LOGICCRAFT_LIBS` variable; then `./LIBS`, `./resources/LIBS`, `./src-tauri/resources/LIBS`; then next to the executable; then the app resources. `src-tauri/src/clf.rs` reads `.clf` files and hands the part list to the frontend. CI runs its unit tests.

## License

The LogicCraft source code is licensed under **GNU GPL v3** (see [LICENSE](LICENSE)). `Cargo.toml` and `package.json` declare `GPL-3.0-only`.

The bundled LogicWorks `.clf` libraries (`src-tauri/resources/LIBS`, `public/*.json` generated from them) and the `public/samples/NAND.cct` sample are third-party material from LogicWorks 4. They are included for interoperability and education; they are **not** covered by the GPL. If you redistribute the app, check that you have the right to redistribute these files.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).
