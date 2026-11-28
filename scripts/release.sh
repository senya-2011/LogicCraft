#!/usr/bin/env bash
# Собирает релизные артефакты в build/release/v<версия>/.
#
#   bash scripts/release.sh            # web + mac (.app в zip)
#   bash scripts/release.sh --dmg      # дополнительно DMG (нужен обычный Terminal: hdiutil)
#   bash scripts/release.sh web        # только веб-версия
#   bash scripts/release.sh mac        # только macOS
#
# Windows (.msi/.exe) на Mac не собирается: его собирает GitHub Actions по тегу (docs/RELEASING.md).
set -euo pipefail
cd "$(dirname "$0")/.."

WANT_DMG=0
TARGETS=()
for a in "$@"; do
  case "$a" in
    --dmg) WANT_DMG=1 ;;
    web|mac) TARGETS+=("$a") ;;
    *) echo "неизвестный аргумент: $a"; exit 2 ;;
  esac
done
[ ${#TARGETS[@]} -eq 0 ] && TARGETS=(web mac)

# Rust из локального toolchain, если cargo нет в PATH
if ! command -v cargo >/dev/null 2>&1 && [ -d ../.tools/cargo/bin ]; then
  export PATH="$PWD/../.tools/cargo/bin:$PATH" CARGO_HOME="$PWD/../.tools/cargo" RUSTUP_HOME="$PWD/../.tools/rustup"
fi

VERSION=$(node -p "require('./package.json').version")
TAURI_V=$(node -p "require('./src-tauri/tauri.conf.json').version")
CARGO_V=$(grep -m1 '^version' src-tauri/Cargo.toml | sed 's/.*"\(.*\)".*/\1/')
if [ "$VERSION" != "$TAURI_V" ] || [ "$VERSION" != "$CARGO_V" ]; then
  echo "Версии не совпадают: package.json=$VERSION tauri.conf.json=$TAURI_V Cargo.toml=$CARGO_V"; exit 1
fi
OUT="build/release/v$VERSION"
rm -rf "$OUT"; mkdir -p "$OUT"
ARCH=$(uname -m); [ "$ARCH" = "arm64" ] && ARCH=aarch64

echo "== LogicCraft v$VERSION =="
echo "-- проверки"
npx tsc --noEmit
npx esbuild tools/check-parts.ts --bundle --platform=node --format=esm --outfile="$OUT/.check.mjs" --log-level=error
node "$OUT/.check.mjs" | tail -1 | tee "$OUT/.check.txt"
grep -q " 0 failures" "$OUT/.check.txt" || { echo "проверки логики не прошли"; exit 1; }
rm -f "$OUT/.check.mjs" "$OUT/.check.txt"

for t in "${TARGETS[@]}"; do
  case "$t" in
    web)
      echo "-- web"
      npm run build >/dev/null
      cat > dist/ЗАПУСК.txt <<TXT
LogicCraft $VERSION (веб-версия)

Открыть файл index.html двойным щелчком нельзя: браузер блокирует загрузку библиотек. Нужен любой статический сервер:

  python3 -m http.server 8080     (из этой папки)

и откройте http://localhost:8080 . Папку можно выложить на любой статический хостинг (GitHub Pages, Netlify и т.п.).
TXT
      (cd dist && zip -qr "../$OUT/LogicCraft-web-v$VERSION.zip" .)
      rm -f dist/ЗАПУСК.txt
      ;;
    mac)
      echo "-- macOS ($ARCH)"
      BUNDLES=app; [ $WANT_DMG -eq 1 ] && BUNDLES=app,dmg
      npx tauri build --bundles "$BUNDLES"
      APP=src-tauri/target/release/bundle/macos/LogicCraft.app
      ditto -c -k --keepParent "$APP" "$OUT/LogicCraft-v$VERSION-macos-$ARCH.zip"
      if [ $WANT_DMG -eq 1 ]; then
        cp src-tauri/target/release/bundle/dmg/*.dmg "$OUT/LogicCraft-v$VERSION-macos-$ARCH.dmg"
      fi
      rm -rf build/LogicCraft.app; cp -R "$APP" build/LogicCraft.app
      ;;
  esac
done

# заметки к релизу из CHANGELOG.md
awk -v v="## $VERSION" '$0==v{f=1;next} /^## /{f=0} f' CHANGELOG.md > "$OUT/RELEASE_NOTES.md"
(cd "$OUT" && shasum -a 256 *.zip *.dmg 2>/dev/null > SHA256SUMS.txt || true)

echo; echo "Готово: $OUT"; ls -lh "$OUT"
echo; echo "Windows (.msi/.exe) собирает GitHub Actions: git tag v$VERSION && git push origin v$VERSION (docs/RELEASING.md)."
