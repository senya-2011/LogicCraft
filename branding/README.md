# Логотип и иконки

- `logo-animated.svg` — анимированный логотип (сигнал проходит по схеме и зажигает лампочку), `wordmark.png` — надпись отдельно. Пересоздаётся: `node scripts/make-logo-animation.mjs`.
- `logo-source.png` — исходник логотипа (1254×1254, прозрачный фон). Менять иконку нужно здесь.
- `png/logo-16 … logo-1024.png` — готовые размеры: 16/32/48 для favicon, 64–256 для интерфейса, 180 для Apple touch icon, 192 и 512 для PWA/сайта, 1024 для магазинов.
- `favicon.ico` — многоразмерный .ico (Windows, favicon сайта). `app.icns` — иконка macOS.
- Копии для веб-версии лежат в `public/` (`favicon.png`, `favicon.ico`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`).
- Иконки приложения (все платформы, включая Android/iOS) лежат в `src-tauri/icons/`.

Поменять иконку: замените `logo-source.png` и выполните

```bash
for n in 16 32 48 64 96 128 180 192 256 512 1024; do sips -z $n $n branding/logo-source.png --out branding/png/logo-$n.png; done
npm run tauri icon branding/logo-source.png
cp src-tauri/icons/icon.ico branding/favicon.ico && cp src-tauri/icons/icon.icns branding/app.icns
cp branding/png/logo-32.png public/favicon.png && cp branding/png/logo-180.png public/apple-touch-icon.png
cp branding/png/logo-192.png public/icon-192.png && cp branding/png/logo-512.png public/icon-512.png && cp branding/favicon.ico public/favicon.ico
```
(`sips` есть только на macOS; на других системах подойдёт любой редактор для ресайза.)
