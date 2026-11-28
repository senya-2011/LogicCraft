# Иконка приложения

`icon-source.png` — исходник иконки (512×512, лучше делать 1024×1024 с прозрачным фоном).

Поменять иконку: замените `icon-source.png` своим файлом и выполните

```bash
npm run tauri icon branding/icon-source.png
```

Команда перегенерирует все размеры в `src-tauri/icons/` (icns для macOS, ico для Windows, png). Потом закоммитьте изменения в `src-tauri/icons/`.
