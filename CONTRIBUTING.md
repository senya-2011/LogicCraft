# Contributing to LogicCraft

Thanks for helping. LogicCraft is a small Tauri + React + Rust project; the
fastest way to contribute is a focused bug fix with a test.

## Setup

```bash
git clone https://github.com/senya-2011/LogicCraft.git
cd LogicCraft
npm install
npm run tauri dev     # native window
# or: npm run dev     # browser only, http://127.0.0.1:5173
```

Requirements: Node 22 (`.nvmrc`), Rust stable 1.90+, Xcode Command Line Tools on
macOS, WebKitGTK on Linux, MSVC + WebView2 on Windows. See the Tauri prerequisites
guide for the platform packages.

## Before opening a PR

Run the local gate:

```bash
npm run verify       # types, lint, unit tests, part checks, generated assets, build
npm run test:e2e     # once: npm run test:e2e:install
```

If you touched the Rust side:

```bash
cd src-tauri
cargo test
cargo clippy --all-targets
```

CI runs the same commands on every pull request to `main` (web, Rust, Playwright).
The `CI passed` check must be green.

## What to test

- Core logic, parsers and geometry → `tests/unit/` (Vitest). Use
  `tools/demos.ts`'s `Builder` to make circuits without hand-written coordinates.
- A part model or a demo circuit → `tools/check-parts.ts` (and an original test
  vector in `tools/check-vectors.ts` when one exists).
- A user-visible flow → `tests/e2e/` (Playwright). Use `boot()` / `openExample()`
  and `clickPart()`; see `docs/TESTING.md`.
- A new generated asset → add it to `gen:*` and `check:generated`.

A bug fix without a regression test is accepted only for documentation, release
or clearly untestable UI details.

## Code layout

- `src/core/` — framework-free model, geometry, connectivity, simulator, file IO.
  Keep it free of React/DOM imports.
- `src/ui/` — React components and canvas interaction.
- `src-tauri/` — Tauri commands and the `.clf` reader; keep commands small and
  validate paths/URLs.
- `tools/` — developer scripts and test harnesses, not shipped in the app.
- `public/` — generated web assets (`catalog.json`, `lwsymbols.json`,
  `lwdevices.json`) and samples. Do not edit generated files by hand; run the
  matching `npm run gen:*` and commit the result.

## Style

- TypeScript strict mode; no new `any` unless unavoidable.
- ESLint must report 0 errors. Warnings are allowed but should not grow.
- Prefer small pure functions in `src/core/` and thin React components.
- User-facing strings go through `src/i18n.ts` (EN + RU). Parser errors are being
  migrated there (T-046).
- Comments explain *why*, not *what*. Russian comments are fine in existing code;
  new public documentation is English.

## Commits and PRs

- Use a clear prefix: `fix:`, `feat:`, `test:`, `ci:`, `docs:`, `chore:`.
- Keep unrelated refactors out of bug-fix PRs.
- Fill in the PR template: what changed, how it was tested, and the checklist.
- Do not commit `/tmp` paths, debug scripts, editor settings or generated build
  output (`dist/`, `build/`, `coverage/`, `test-results/`).
- By contributing you agree that your changes are licensed under GPL-3.0-only
  (the project license). Do not add third-party code or data without a compatible
  license and a note in the PR.

## Releasing

Maintainers only; see `docs/RELEASING.md`.
