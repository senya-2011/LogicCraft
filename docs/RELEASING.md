# Releasing LogicCraft

A release produces installers for macOS (Apple Silicon and Intel), Windows
(`.msi` and `.exe`) and Linux (`.deb`, `.AppImage`), plus the web build published
to GitHub Pages. GitHub Actions builds everything; a Mac is only needed for
local test builds.

## Before you start

1. Make sure `main` is green: the **CI** workflow must pass (types, lint, unit
   tests, 724 part checks, original vectors, library circuits, generated assets,
   Rust clippy/tests and Playwright).
2. Add user-facing changes under `## Unreleased` in [`CHANGELOG.md`](../CHANGELOG.md).
   Use `### Added`, `### Changed`, `### Fixed`; the release notes are extracted
   from the released section verbatim.
3. Check that the version files agree (`package.json`, `src-tauri/tauri.conf.json`,
   `src-tauri/Cargo.toml`) and that `git status` is clean.

## Release through GitHub (recommended)

1. Open **Actions → Release → Run workflow**, choose `main` and enter the version
   (`X.Y.Z`, for example `0.2.0`).
2. The workflow:
   - runs `npm ci` and `npm run verify`;
   - runs `node scripts/bump-version.mjs X.Y.Z`, which updates `package.json`,
     `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`,
     `src-tauri/Cargo.lock` and moves the `Unreleased` section into `## X.Y.Z`;
   - commits the bump to `main`;
   - builds the four installers and creates a **draft** release `vX.Y.Z`.
3. Open **Releases**, check the draft and its assets, then press **Publish release**.
   Publishing creates the tag and starts the `Web (GitHub Pages)` workflow.
4. The site is updated after Pages deploys. Check
   <https://senya-2011.github.io/LogicCraft/> and the download links.

The version bump is committed by `github-actions[bot]`. Pull `main` before
continuing work.

### Releasing from a tag

Pushing a tag is also supported:

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

The workflow takes the version from the tag and does **not** modify files. The
tree at that tag must already have the correct version and changelog section.

## One-time repository setup

- **Settings → Pages → Build and deployment → Source: GitHub Actions.**
- **Settings → Environments → github-pages → Deployment branches and tags →
  Add rule → Tag → `v*`** (otherwise a deploy from a release tag is rejected).
- Optional but recommended: protect `main` and require the **CI passed** check
  from `.github/workflows/ci.yml` before merging.

## Local builds (macOS and web)

```bash
npm run release                # web + macOS .app archive
bash scripts/release.sh --dmg  # additionally a .dmg (run in a normal Terminal)
npm run release:web            # web only
npm run release:mac            # macOS only
```

The result is in `build/release/vX.Y.Z/`:

- `LogicCraft-vX.Y.Z-macos-<arch>.zip` (and `.dmg` with `--dmg`);
- `LogicCraft-web-vX.Y.Z.zip`;
- `RELEASE_NOTES.md` (the changelog section for the version);
- `SHA256SUMS.txt`.

The script checks that the versions agree and runs the full local gate
(`test:coverage`, `typecheck`, `check:parts`, `check:vectors`, `check:clf`,
`check:symbols`, `check:generated`) before building. Windows and Linux cannot be built on a Mac; use Actions or a
native machine (`npm ci && npx tauri build`).

## What users see

- **macOS:** the app is ad-hoc signed. First launch: right-click → Open → Open.
  If macOS says the file is damaged, run `xattr -cr /Applications/LogicCraft.app`.
- **Windows:** SmartScreen may show "Unknown publisher": More info → Run anyway.
- **Web:** `index.html` cannot be opened by double-clicking; serve the folder with
  any static server (`python3 -m http.server`) or use GitHub Pages.

## Before publishing

- The original `.clf` libraries live in `src-tauri/resources/LIBS` and are bundled
  into the app. Check that you may redistribute them; they are third-party
  material and are not covered by the GPL (see the License section of the README).
- Refresh the README screenshots if the UI changed: `npm run screenshots`
  (needs Google Chrome).
- Test the draft installers on a clean machine when possible, especially the
  Linux packages (they have not been tested on real distributions yet).
