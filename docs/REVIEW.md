# Review: LogicCraft `dev` → `chore/qa-ci-review`

Date: 2026-11-29. Baseline: `dev` at `46b2813`, 31 commits ahead of `main`
(64 files, +7,884 / −239 lines). The review covers the whole repository, with
extra attention to the newer custom-part, library, hierarchy and symbol-editor
work.

The branch contains the review fixes and the new quality infrastructure. This
document records what was found, what was changed, what was deliberately left
for later, and how the result was verified.

## Executive summary

The application is in good shape functionally: the production build passes, 724
part-logic checks pass, 25 original LogicWorks vectors pass (4 are skipped by
design) and all 49 library circuits convert. The main weaknesses were not in the
simulator but around it: no CI on pull requests, no unit-test runner, manual and
brittle browser tests, stale documentation, debug leftovers, non-reproducible
generated assets and a license mismatch.

After this branch:

- CI gates pull requests to `main` and pushes to `main` (web, Rust, Playwright);
- the release workflow runs the same gate before building;
- 65 Vitest tests and 7 Playwright tests were added;
- generated assets are reproducible and checked;
- the license metadata says GPL-3.0-only, matching `LICENSE`;
- stale files were removed, README/CHANGELOG/TASKS/RELEASING were rewritten;
- a handful of real bugs found during the review were fixed.

Remaining work is listed in `docs/TASKS.md` (T-044…T-049) and in the residual
risks below.

## Baseline (before changes)

| Check | Result |
|---|---|
| `npm run build` | passed; 724 KB single JS chunk (warning) |
| `npm run check` | 724 checks, 0 failures (README claimed 606) |
| `npm run check:vectors` | 25 ok, 0 failed, 4 skipped |
| `npm run check:clf` | 49/49 converted; 9 agree, 15 unverified, 25 without a model |
| `npm audit` | 0 vulnerabilities |
| Browser e2e | manual script only; needed macOS Chrome, `/tmp` paths and a running dev server |
| CI on PR/main | none (only release and Pages workflows) |

## Findings and actions

### P1 — blocked quality or release correctness

| # | Finding | Action |
|---|---|---|
| 1 | `LICENSE` is GNU GPL-3.0, `src-tauri/Cargo.toml` declared MIT and `package.json` had no license. A consumer could not tell which terms apply. | Fixed: `GPL-3.0-only` in `Cargo.toml`, `package.json`, README (EN/RU). |
| 2 | Bundled LogicWorks `.clf` libraries and `NAND.cct` are third-party material; the repo did not state that they are outside the GPL. | Documented in the README license section and `docs/RELEASING.md`. Legal confirmation is still required before redistribution (see residual risks). |
| 3 | No CI for pull requests or `main`; only tag/release and Pages workflows existed. | Added `.github/workflows/ci.yml` (PR to `main`, push to `main`, manual dispatch). |
| 4 | The 724 part checks, vectors and library checks were never run automatically. | CI runs all of them; `npm run verify` runs them locally. |
| 5 | No unit-test runner; `tools/check-parts.ts` is a 38 KB monolith. | Added Vitest with 65 tests for core modules; kept the 724 checks as a broad behavioural suite. |
| 6 | Browser test was a manual script with a hard-coded macOS Chrome path, `/tmp` screenshots and absolute user paths; it broke on current Chrome/Node. | Removed `scripts/e2e-symbol.mjs` and the `_qa_*` scripts; added Playwright with 7 tests and a CI job. |
| 7 | `public/lwdevices.json` changed on every generation because converted circuits used random `uid()` sheet ids; `check:generated` was impossible. | `src/core/io/clfBuild.ts` now derives a deterministic sheet id from the device name; generators are checked by `npm run check:generated`. |
| 8 | README/CHANGELOG claimed 606 checks (actual 724); the stub table still listed Push Into/Pop Up/Detach and the symbol editor as unimplemented; the README had two items numbered `8`. | README EN/RU rewritten with accurate status, one numbering and a testing section. |
| 9 | `docs/PARITY.md` was a snapshot from before v0.1.0, describing an older UI (Options menu, single document, etc.) and contradicting the current code. | Deleted. `ORIGINAL_UI.md` remains as the menu reference. |
| 10 | `docs/RELEASING.md` was gitignored and stale (manual bump of three files, 581 checks, no Linux). | Rewritten in English and tracked in git. |
| 11 | `npm run bump` inserted a placeholder `## X.Y.Z` but left the real notes under `## Unreleased`; `release.sh` extracts the version section, so release notes would have been empty. | `scripts/bump-version.mjs` now moves the Unreleased body into the released section and starts a fresh Unreleased section. |
| 12 | Release workflow built installers without running tests. | The `prepare` job runs `npm ci && npm run verify` before bumping/building. |
| 13 | `parseProject` assumed every sheet entry was an object; a `.lcraft` with `sheets: [null]` crashed with a `TypeError`. | Hardened in `src/core/io/project.ts`; covered by unit tests. |
| 14 | The symbol editor kept an empty pin name in the input after rejecting it (`onBlur` returned without resetting the DOM value). Found by the new e2e test. | Fixed in `src/ui/SymbolEditor.tsx`. |
| 15 | `index.html` contained an invalid CSS fragment (`to { margin-left: 60%; } }`) in the splash styles. | Removed. |

### P2 — maintainability, correctness, docs

| # | Finding | Action |
|---|---|---|
| 16 | `tools/` and tests were outside `tsconfig.json`; type errors in the test harness went unnoticed. | Added `tsconfig.tools.json`; `typecheck` covers app + tools + tests. It immediately found a `possibly undefined` bug in `check-parts.ts`, fixed. |
| 17 | No lint or formatting gate; several dead stores and an invalid duplicate `case 'view.statusbar'` produced a Vite/esbuild warning. | Added ESLint (0 errors, warnings only) and fixed dead assignments, escapes and the duplicate case. |
| 18 | `useSimulation.start` built a simulator and discarded it instead of storing it in `simRef`. | Fixed. |
| 19 | `.gitignore` missed Playwright/test output and local `.env` files. | Extended; `docs/RELEASING.md` is no longer ignored. |
| 20 | No `engines`/`.nvmrc`; CI used Node 20, while Vite 7 requires 20.19+ or 22.12+. | `.nvmrc` = 22, `engines.node >= 20.19`, CI uses Node 22. |
| 21 | Three parsers for the same `.CLF` format (Rust, TypeScript, Python); the Python generator was the only way to refresh `catalog.json`. | Replaced `tools/gen_catalog.py` with `tools/gen-catalog.ts`; its output matches the old catalog exactly (523 parts, same pins), sorted like the Rust backend. |
| 22 | No Rust tests for the path allowlist and URL allowlist. | Extracted `url_allowed`, added 4 Rust unit tests (`.clf` parser + allowlists). |
| 23 | Release documentation mixed two different processes and did not mention the CI gate or Pages setup. | `docs/RELEASING.md` rewritten. |
| 24 | `docs/TASKS.md` statuses were stale (T-002/T-037/T-038) and the file was Russian while the rest of the public docs are English. | Rewritten in English, statuses corrected, new review tasks added. |
| 25 | `branding/README.md` and `docs/ORIGINAL_UI.md` were Russian-only. | Translated to English. |
| 26 | Coverage was unknown. | 65 tests, 54.45% lines / 50.75% statements of `src/core`; thresholds 52/48 lines/statements in CI. |

### P3 — recorded, not changed

| # | Finding | Where |
|---|---|---|
| 27 | Production bundle is one ~725 KB chunk; the symbol editor and dialogs are not split. | T-045 |
| 28 | No React error boundary: a render crash leaves a blank page. | T-044 |
| 29 | Core parser errors are hard-coded Russian strings even in the English UI. | T-046 |
| 30 | `.lcraft`/`.lclib` validation is still shallow (top-level arrays, not every part/pin/wire field). | T-047 |
| 31 | Canvas interaction is mouse-first; no keyboard path for placing/selecting parts. | T-048 |
| 32 | Rust is not formatted with `rustfmt` in CI (component was unavailable locally; clippy/test are gated). | T-049 |
| 33 | `.cct` export does not encode rotation/mirroring. | T-041 (existing) |
| 34 | 15 of the 49 converted library chips cannot be compared because their original pin order is unknown; they are reported as `UNVERIFIED`, not hidden. | `check:clf` output, README |
| 35 | Linux packages are built but not tested on real distributions. | README, docs/RELEASING.md |
| 36 | The app clones the project on many edits (performance). | T-024 (existing) |

## Documentation audit

| Document | Before | Now |
|---|---|---|
| `README.md` | Accurate feature prose but stale counts (606), duplicate numbering, stub table contradicted CHANGELOG | Rewritten: badges, accurate counts, testing/CI, reproducible commands, layout, license, corrected stubs |
| `README.ru.md` | Same stale points, plus an outdated architecture list | Rewritten in sync with EN |
| `CHANGELOG.md` | One long `Unreleased` block with mixed concerns and no structure | `Unreleased` grouped into Added/Changed/Fixed/Quality; released sections kept |
| `docs/TASKS.md` | Russian, stale statuses, no review tasks | English, statuses corrected, T-044…T-049 added |
| `docs/PARITY.md` | Pre-v0.1 snapshot, misleading | Deleted |
| `docs/RELEASING.md` | Gitignored, stale | Rewritten, tracked |
| `docs/ORIGINAL_UI.md` | Useful reference, Russian | Translated, kept |
| `docs/cct-format.md` | Accurate technical note | Kept; references still valid |
| `docs/TESTING.md` | Did not exist | Added: layers, commands, fixtures, CI, troubleshooting |
| `CONTRIBUTING.md` | Did not exist | Added: setup, checks, PR rules |
| `branding/README.md` | Russian | Translated |

## Cleanup decisions

**Removed**

- `scripts/_qa_a1.mjs` … `_qa_a9.mjs`, `scripts/_qa_lib.mjs` — debug sessions with
  absolute paths and no assertions.
- `scripts/e2e-symbol.mjs` — replaced by Playwright.
- `docs/PARITY.md` — superseded audit snapshot.
- `tools/gen_catalog.py` — replaced by `tools/gen-catalog.ts`.
- `tools/make-small-cct.ts`, `tools/test-cct-export.ts` — one-off generators;
  their coverage now lives in `tests/unit/cct.test.ts`.

**Kept on purpose**

- `tools/verify-lw-symbols.ts` and `tools/build-lw-symbols.ts` — byte-compatibility
  and generated-template sources; now run in CI.
- `tools/build-lw-devices.ts`, `tools/make-examples.ts`, `tools/demos.ts`,
  `tools/fixtures/24-D.cct` — generators and fixtures used by tests.
- `scripts/screenshots.mjs`, `scripts/make-logo-animation.mjs` — release/manual
  tooling.
- `public/samples/NAND.cct` — the only real LogicWorks 4 sample used for
  import/export compatibility.
- `branding/`, `examples/`, `docs/screenshots/` — user-facing assets.

## QA and CI delivered

- `.github/workflows/ci.yml`:
  - `web`: `npm ci`, typecheck, ESLint, Vitest coverage, `check:parts`,
    `check:vectors`, `check:clf`, `check:symbols`, `check:generated`, build;
  - `rust`: WebKitGTK packages, clippy, `cargo test`;
  - `e2e`: Playwright Chromium, failure report artifact;
  - `ci`: one summary check for branch protection.
- `.github/dependabot.yml` for npm, Cargo and Actions.
- `.github/pull_request_template.md` with the verification checklist.
- `npm run verify` as the single local gate.
- Deterministic generated assets and a reproducibility check.
- Coverage thresholds (lines 52%, statements 48%, functions 52%, branches 38%).

## Verification evidence

Run on this branch (macOS, Node 26, local Chrome 158 for the first exploratory
run; CI uses Node 22 and Playwright Chromium):

| Command | Result |
|---|---|
| `npm run typecheck` | passed (app, tools, tests) |
| `npm run lint` | 0 errors, 33 warnings |
| `npm test` | 10 files, 65 tests passed |
| `npm run test:coverage` | 54.45% lines, 50.75% statements, thresholds met |
| `npm run check:parts` | 724 checks, 0 failures |
| `npm run check:vectors` | 25 ok, 0 failed, 4 skipped |
| `npm run check:clf` | 49/49 converted; 9 agree, 15 unverified, 25 without a model |
| `npm run build` | passed; no duplicate-case warning |
| `npm run test:e2e` | 7 tests passed (Playwright Chromium 159) |
| `cargo test` (src-tauri) | 4 tests passed |
| `npm audit` | 0 vulnerabilities |

## Residual risks and manual steps

1. **License/redistribution of `.clf` libraries** — the repository now states
   they are third-party and outside the GPL, but permission to redistribute them
   must be confirmed by the owner. This is a legal, not a code, decision.
2. **Branch protection** — after the PR is opened, enable "Require status checks"
   and select **CI passed**; this is a repository setting, not a file.
3. **CI has not run on GitHub yet** — the workflow is validated by the same
   commands locally, but the first PR run is the real check (Linux WebKitGTK,
   Playwright deps, Rust clippy).
4. **Rust clippy** is gated but was not runnable locally (components unavailable
   in the sandbox); it may surface warnings on the first CI run. `rustfmt` is not
   gated yet (T-049).
5. **Playwright browser cache** — on machines where `~/Library/Caches` is
   read-only, set `PLAYWRIGHT_BROWSERS_PATH` to a writable path for both install
   and run.
6. **`dev` base** — the branch is based on the local `dev` (already pushed as
   `origin/dev` at the time of writing). Open the PR against `dev`, or merge
   `dev` into `main` first if the CI trigger on `main` should run immediately.
7. **Version** — the code is still `0.1.3` with v0.2 features under `Unreleased`;
   no version bump was made in this branch.

## Recommended next steps

1. Open the PR, let CI run, fix anything the Linux/Rust jobs surface.
2. Protect `main` with the **CI passed** check.
3. Confirm the `.clf` redistribution rights and, if needed, replace the bundled
   libraries with a download-on-demand step.
4. Work through T-044…T-049 (error boundary, code splitting, i18n errors, schema
   validation, accessibility, rustfmt).
5. Release 0.2.0 through the release workflow; the bump now carries the
   Unreleased notes into the release body.
