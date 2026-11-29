# Logo and icons

- `logo-animated.svg` — the animated logo (a signal runs through the circuit and
  lights the lamp), `wordmark.png` — the wordmark on its own. Regenerate with
  `node scripts/make-logo-animation.mjs`.
- `logo-source.png` — the logo source (1254×1254, transparent background). Change
  the icon here.
- `png/logo-16 … logo-1024.png` — ready sizes: 16/32/48 for favicons, 64–256 for
  the interface, 180 for the Apple touch icon, 192 and 512 for PWA/site, 1024 for
  stores.
- `favicon.ico` — a multi-size `.ico` (Windows, site favicon). `app.icns` — the
  macOS icon.
- Web copies live in `public/` (`favicon.png`, `favicon.ico`, `apple-touch-icon.png`,
  `icon-192.png`, `icon-512.png`).
- Application icons for all platforms (including Android/iOS) live in
  `src-tauri/icons/`.

To change the icon, replace `logo-source.png` and run:

```bash
for n in 16 32 48 64 96 128 180 192 256 512 1024; do sips -z $n $n branding/logo-source.png --out branding/png/logo-$n.png; done
npm run tauri icon branding/logo-source.png
cp src-tauri/icons/icon.ico branding/favicon.ico && cp src-tauri/icons/icon.icns branding/app.icns
cp branding/png/logo-32.png public/favicon.png && cp branding/png/logo-180.png public/apple-touch-icon.png
cp branding/png/logo-192.png public/icon-192.png && cp branding/png/logo-512.png public/icon-512.png && cp branding/favicon.ico public/favicon.ico
```

(`sips` is macOS-only; on other systems any image editor can resize the PNGs.)
