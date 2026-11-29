# Testing LogicCraft

The goal is to catch logic, parser and file-format regressions before they reach
a release. Tests are split by cost and purpose; `npm run verify` is the local
gate and CI runs the same commands.

## Quick commands

```bash
npm install
npm run typecheck        # src + tools + tests
npm run lint             # ESLint, 0 errors
npm run test             # Vitest, 65 tests
npm run test:coverage    # Vitest + coverage thresholds
npm run check:parts      # 724 part-logic and demo-circuit checks
npm run check:vectors    # original LogicWorks test vectors
npm run check:clf        # circuits stored inside 7400DEVS/DemoLib
npm run check:symbols    # .cct symbols are byte-compatible with NAND.cct
npm run check:generated  # generated assets are reproducible
npm run build            # production bundle
npm run verify           # all of the above
```

Browser tests are separate because they need Chromium:

```bash
npm run test:e2e:install  # once: downloads Playwright Chromium
npm run test:e2e
```

## Layers

| Layer | Location | What it is for |
|---|---|---|
| Unit/integration | `tests/unit/*.test.ts` | Pure core logic: 4-state values, geometry, netlist, simulator, project and library parsing, `.cct` import/export, symbol geometry, sub-circuits, routing, edit helpers. Fast, no browser. |
| Device checks | `tools/check-parts.ts` | Every built-in gate/FF/counter/register/display and the demo circuits, through the real simulator. This is the broadest behavioural suite. |
| Original vectors | `tools/check-vectors.ts` | Vectors stored in the original LogicWorks libraries. Compares our models with the expected values and reports skipped devices. |
| Library circuits | `tools/check-clf.ts` | Converts the circuits inside `7400DEVS.CLF` / `DemoLib.clf` and compares them with our models where the original pin order is known. |
| Browser e2e | `tests/e2e/*.spec.ts` | Boot, open an example, live simulation, menus, language switch, `.cct` download, symbol editor. Uses the Vite dev server on port 4173. |
| Generated assets | `npm run check:generated` | Regenerates `public/catalog.json`, `public/lwsymbols.json`, `public/lwdevices.json` and `src/core/io/cctTemplate.ts`, then `git diff --exit-code`. |

### Fixtures

- `public/samples/NAND.cct` — a real LogicWorks 4 file used for import/export and
  byte-compatible symbol export.
- `tools/fixtures/24-D.cct` — a circuit with instance names and "n.i." flip-flops;
  used by `check:parts` and the Vitest suite.
- `examples/full-adder.lcraft`, `examples/counter.lcraft` — used by e2e and the
  demo checks.
- `examples/arithmetic.lclib`, `examples/adder-from-library.lcraft` — library
  round-trip and custom-part demos.

## CI

`.github/workflows/ci.yml` runs on pull requests to `main` and pushes to `main`:

- **web** — `npm ci`, typecheck, lint, coverage, all `check:*` suites, build.
- **rust** — WebKitGTK packages, `cargo clippy --all-targets`,
  `cargo test` (`.clf` parser, path allowlist, URL allowlist).
- **e2e** — Playwright Chromium, `npm run test:e2e`; the HTML report is uploaded
  when a test fails.
- **ci** — a single summary check (`CI passed`) suitable for branch protection.

The release workflow runs `npm run verify` before bumping the version and building
installers, so a release cannot be produced from a red tree.

## Adding a test

- A bug in core logic or a parser → add a case to the matching
  `tests/unit/*.test.ts`; import the module directly. Use `tools/demos.ts`
  (`Builder`) to build small circuits instead of writing coordinates by hand.
- A new part or model → add a check in `tools/check-parts.ts` (and a vector if the
  original library has one).
- A user-visible flow → add a Playwright test in `tests/e2e/`. Use `boot()` and
  `openExample()` from `tests/e2e/helpers.ts`; click schematic parts with
  `clickPart()` (the canvas handles pointer events on the sheet background, so
  `locator.click()` on an SVG group can be intercepted).
- A new generated file → add it to `gen:*` and to `check:generated`.

## Troubleshooting

- **Port 4173 is busy** — stop the other server, or let Playwright reuse it
  (`reuseExistingServer` is on outside CI).
- **Playwright cannot find Chromium** — run `npm run test:e2e:install`. In a
  restricted environment set `PLAYWRIGHT_BROWSERS_PATH` to a writable directory
  and use the same variable when running the tests.
- **Generated-assets check fails** — run the failing `npm run gen:*`, inspect the
  diff, and commit the regenerated file. `public/lwdevices.json` is minified on
  purpose (it is large).
- **Coverage threshold fails** — add tests for the changed core module rather than
  lowering the threshold.

## Manual checks before a release

1. Open `examples/full-adder.lcraft`, toggle switches, run/stop, open Timing.
2. Import `public/samples/NAND.cct`, export it and reopen the result.
3. Draw a small circuit, make a part, Push Into, Pop Up, Expand, save and reopen.
4. Edit a symbol, move a pin, check that wires follow.
5. Try both languages and the Help → About version.
