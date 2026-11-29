# Task register (parity with LogicWorks 4)

Everything that is a stub or not fully implemented has a `T-NNN` id. Stubs in
the interface show the id in the "Not implemented yet" dialog. `README.md` has
the user-facing "What is missing" table.

**Priorities:** `P0` — needed for v0.1 (done), `P1` — v0.2 (most used in the
original), `P2` — v0.3, `P3` — later.
**Status:** `done`, `partial`, `open`, `won't` (deliberately not doing it).
**Size:** S — a day, M — a few days, L — a week or more.

## v0.1 (P0): closed

| ID | What | Status |
|----|------|--------|
| T-016 | `.cct` export. Verified in a live LogicWorks 4: the file opens, parts, nets and names are in place, probes show values, Timing sees the signals. Black fill and yellow wires in the LogicWorks window are not an export bug: the original `NAND.cct` gets the same effect after the LogicWorks window state changes in Parallels. Limit: part rotation and mirroring are not encoded (T-041) | done |
| T-017 | Simulation model (reference: `npm run check:vectors` runs the original library vectors; 25 of 29 symbols pass: gates, flip-flops, latches, counters, registers, shift registers, adders, decoders; skipped: Mux T.S., One Shot, D FF En wo/SQ/, n.i. RS). Done: flip-flops and latches start in X; counters, registers and shift registers start at 0; an "Unstable" indicator. Remaining: per-part delays, pull-up on open-collector, event limit (T-042) | partial |
| T-006 | Clear Unknowns: turns unknown states into 0 and settles the circuit | done |
| T-010 | Zap: click to erase (menu and toolbar) | done |
| T-015 | Second toolbar checked against the original strings. Icon 11 and the counter field remain (T-043) | partial |
| T-022 | Undo for switch clicks: not doing it; in the original this is simulation state, not a schematic edit | won't |
| T-025 | Strict CSP in Tauri (`default-src 'self'`, no external sources) | done |

## v0.2 (P1)

| ID | What | Where | Size | Status |
|----|------|-------|------|--------|
| T-001 | Buses: Draw Bus, New Breakout, wire width, bus taps | Edit → Draw Bus, Schematic → New Breakout | L | open |
| T-004 | Sheet border with zones, Sheet Size, multiple sheets | Schematic → Sheet Size | M | open |
| T-018 | Part model coverage: 7400DEVS (24 of 186), Simulation IO/Logic to the end, MAKEPLD, PSEUDO | Palette | L | partial |
| T-021 | Full Get Info (attributes, position), full Design Preferences | Schematic | M | partial |
| T-023 | Russian translation: part names, dynamic messages, core error strings (T-046) | RU | M | partial |
| T-027 | Signal Info, Pin Information, Device info, Bus Info, Bus Pin Info, Add Signals to Bus, Port Connector | Drawing.dwx | L | open |
| T-034 | Device/Pin Delay, Clock Parameters, Simulation Trigger Setup | Simulator.dwx | M | open |
| T-005 | Simulation Params: delays, time units, limits | Simulation → Simulation Params | M | open |
| T-035 | Timing: Signal Info, Find, Group Info, Timing Options | Timing.dwx | M | open |
| T-003 | Multiple documents (MDI), Cascade/Tile, window list. Done: documents switch from the Window menu, Open accepts several files, recent files. Remaining: Cascade/Tile | Window | M | partial |
| T-039 | Original context menus (IDM_13002…13008) | Drawing.dwx | M | open |
| T-040 | Toolbar tooltips from `strings.csv` (exact texts) | Toolbars | S | open |
| T-042 | Simulation: per-part delays, pull-up, event limit with a warning | Simulation | M | open |
| T-041 | `.cct` export: rotation and mirroring of parts, parts without a symbol in `.clf` | File → Export | M | open |
| T-044 | React error boundary: a crash should show a reload screen instead of a blank page | UI shell | S | open |
| T-045 | Code splitting: the production bundle is one ~725 KB chunk; split the symbol editor and dialogs | Web build | M | open |
| T-046 | Localize core error messages (`.lcraft`/`.lclib`/`.cct` parsing currently throws Russian strings even in the English UI) | `src/core/io/*` | S | open |
| T-047 | Deeper schema validation for `.lcraft`/`.lclib` (parts, pins, wires, behaviour fields), not only the top-level shape | File IO | M | open |
| T-048 | Keyboard/accessibility pass for the canvas: focus, selection and part placement without a mouse | Canvas | M | open |
| T-049 | Format the Rust side with `rustfmt` and add `cargo fmt --check` to CI | `src-tauri/` | S | open |

## v0.3 (P2)

| ID | What | Size | Status |
|----|------|------|--------|
| T-002 | Hierarchy: Push Into, Pop Up, Expand, Detach, custom parts and `.lclib` are done; Attach/Discard remain; symbol editor (T-038) is done | L | partial |
| T-007 | Stick Signals | M | open |
| T-008 | Import/Export/Print Timing, Timing Print Setup | M | open |
| T-014 | Add as Group in Timing | S | open |
| T-020 | Test vectors, cursors in Timing | L | open |
| T-024 | Performance: do not clone the project on every change | M | open |
| T-028 | Device Orientation dialog, Text Justification, Text Object Options | M | open |
| T-029 | Full Design Preferences, Print Scaling, Page Setup, Statistics | M | open |
| T-030 | Sheet Size Wizard, Border Wizard, Customize Sheet Setup, Page Select, Circuit Pages | L | open |
| T-032 | Define Attribute Fields, Attribute Values, Make Unique Type, Save/Update from Library | M | open |
| T-033 | Export Wizard and text reports (netlist, BOM) | L | open |
| T-011 | Magnify | S | open |
| T-013 | Print Setup | S | open |
| T-026 | Web version on GitHub Pages and download links are done; Linux build is in CI (not tested on real distributions); tablets and mobile UI are not done | L | partial |
| T-043 | Icon 11 of the second toolbar and the counter field on the right | S | open |

## Later (P3)

| ID | What | Size | Status |
|----|------|------|--------|
| T-009 | PROM/RAM/PLA Wizard | L | open |
| T-019 | Glitch, Setup/Hold and Unknown detectors | M | open |
| T-031 | Hierarchy Wizard and modes, Device Naming/Packaging, Signal Auto-Naming | L | open |
| T-036 | PLA/PROM/RAM synthesizers | L | open |
| T-037 | Librarian: the Libraries window (create, import/export, edit, delete) is done; the original Parts List and Library Maintenance are missing | L | partial |
| T-038 | Symbol editor (DevEditor): Schematic → Edit Symbol… is done (shapes, colours, fonts, pins, undo/redo, auto symbol); missing: importing symbol graphics from `.clf`, rotating/mirroring shapes, groups | L | partial |
| T-012 | Online help, Technical Support: Help → LogicCraft Website, GitHub Repository, Report an Issue | S | done |

## Source of truth for dialogs

`../reverse/ui/dialogs/*.json` (exact labels, sizes, fields), `strings.csv`
(tooltips), `menus.csv`, `commands.csv`, `../reverse/analysis/formats.md`
(file formats).
