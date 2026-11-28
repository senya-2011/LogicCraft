# LogicCraft

Нативный редактор схем и симулятор цифровой логики (Rust + Tauri + React/TypeScript) с интерфейсом классического LogicWorks 4. Версия **0.1.0**: macOS (Windows собирается из того же кода через GitHub Actions). Цель проекта — полный паритет с LogicWorks 4, а затем веб-версия и остальные платформы. Приложение учебное.

## Что уже есть в 0.1.0

- Интерфейс как у оригинала: меню File, Edit, View, Schematic, Simulation, Window, Help; два тулбара с оригинальными иконками; палитра библиотек справа; окно Timing снизу. EN и RU (Help → English / Русский).
- Схема: детали из библиотек `.clf` (10 библиотек, 523 детали), ортогональные провода, T-соединения, имена цепей, поворот и отражение, копирование (вставка по курсору), Zap, пробник сигнала.
- Провода: перетаскивание сегментов и вершин, «ступеньки» (Alt), начало провода из узла, пина или с провода, удаление участка до узла, цвет провода или всей цепи (правый клик).
- Симуляция: переключатели, кнопки, hex-клавиатура и пробы работают без запуска; Run, Pause, Step, Reset; триггеры, регистры, счётчики стартуют в неизвестном состоянии (X), Clear Unknowns; индикатор неустойчивости.
- Timing: диаграмма, масштаб, автодобавление сигналов.
- Файлы: свой формат `.lwlab` (хранит цвета проводов), импорт `.cct`, **экспорт `.cct` для LogicWorks 4**, экспорт SVG и PNG (с цветами и названиями цепей).
- Логика деталей проверена скриптом `tools/check-parts.ts` (581 проверка: вентили, триггеры, счётчики, мультиплексоры, сумматоры, часть микросхем 74xx).

## Чего нет (заглушки)

Всё, что ещё не сделано, имеет номер `T-NNN` в [docs/TASKS.md](docs/TASKS.md) (с приоритетами P0–P3). В программе такие пункты открывают диалог «Not implemented yet» с номером.

| Где в программе | Задача |
|---|---|
| Edit → Draw Bus, Schematic → New Breakout (шины) | T-001 |
| Schematic → Push Into / Pop Up / Attach / Detach / Discard Sub-circuit (серые, иерархия) | T-002 |
| Window → Cascade, Tile (несколько документов) | T-003 |
| Schematic → Sheet Size (рамка листа, листы) | T-004 |
| Simulation → Simulation Params | T-005 |
| Simulation → Stick Signals | T-007 |
| Simulation → Import / Export / Print Timing, Timing Print Setup | T-008 |
| Simulation → PROM/RAM/PLA Wizard | T-009 |
| View → Magnify | T-011 |
| Help → LogicWorks Online, Technical Support | T-012 |
| File → Print Setup | T-013 |
| Simulation → Add as Group | T-014 |
| Иконка 11 второго тулбара и поле счётчика справа | T-043 |
| File → Export LogicWorks .cct: не кодируются поворот и отражение деталей | T-041 |
| Задержки по деталям, pull-up, модели деталей 7400DEVS/SPICE/DISCRETE, детекторы, тестовые векторы | T-017, T-018, T-019, T-020, T-042 |
| Диалоги оригинала (info-диалоги, Orientation, Preferences, мастера листа и рамки, атрибуты, Export Wizard, Delay/Clock Parameters, Timing Options, PLA, Librarian, редактор символов), контекстные меню, точные подсказки тулбаров | T-027…T-040 |

Известное ограничение: окно LogicWorks в Parallels иногда рисует схему в чёрно-жёлтых цветах (это его собственное состояние отображения, оно же затрагивает и оригинальные файлы), к экспорту это не относится.

## Запуск из исходников

Нужны Node.js 20+ и Rust (stable, 1.90+).

```bash
npm install
npm run tauri dev        # нативное окно
npm run dev              # только фронтенд в браузере (http://127.0.0.1:5173)
```

Проверки:

```bash
npx tsc --noEmit
npx esbuild tools/check-parts.ts --bundle --platform=node --format=esm --outfile=/tmp/cp.mjs && node /tmp/cp.mjs
```

## Сборка релиза (macOS и Windows)

**macOS** (на Mac):

```bash
npm ci
npx tauri build --bundles app,dmg     # без DMG: --bundles app
# результат: src-tauri/target/release/bundle/macos/LogicCraft.app и .../dmg/LogicCraft_0.1.0_aarch64.dmg
```

Сборка идёт под архитектуру вашего Mac (Apple Silicon = aarch64). Для Intel: `rustup target add x86_64-apple-darwin` и `npx tauri build --target x86_64-apple-darwin`. Приложение не подписано: при первом запуске ПКМ → «Открыть».

**Windows**: собирается на Windows (кросс-компиляция с Mac не поддерживается). Два способа:

1. *Автоматически через GitHub Actions* (рекомендуется): файл `.github/workflows/release.yml` собирает macOS (aarch64 и x86_64) и Windows и кладёт установщики (`.dmg`, `.msi`, `.exe`) в черновик релиза.

   ```bash
   git push origin main
   git tag v0.1.0            # тег уже создан локально
   git push origin v0.1.0
   ```
   Затем на GitHub: Releases → черновик `LogicCraft v0.1.0` → проверить файлы → Publish.
2. *Вручную на Windows*: установить Node.js 20+, Rust (MSVC toolchain), Visual Studio Build Tools (C++), затем `npm ci` и `npx tauri build`. Результат: `src-tauri\target\release\bundle\msi\*.msi` и `...\nsis\*.exe`. WebView2 в Windows 11 уже есть.

Перед публикацией релиза посмотрите лицензию библиотек `.clf` из оригинального LogicWorks (`src-tauri/resources/LIBS`): они упаковываются в приложение.

## Библиотеки LIBS

При старте Rust ищет папку `LIBS`: переменная `LOGICCRAFT_LIBS`; затем `./LIBS`, `./resources/LIBS`, `./src-tauri/resources/LIBS`; затем рядом с исполняемым файлом; затем ресурсы приложения. Модуль `src-tauri/src/clf.rs` читает `.clf` и отдаёт список деталей фронтенду.

## Архитектура

```
src-tauri/            Rust: Tauri-команды (файлы только .cct/.lwlab/.json/.clf/.svg/.png), парсер .clf
src/core/             модель схемы, геометрия, связи, провода (wireEdit), симулятор (sim/engine), импорт/экспорт .cct (io/)
src/ui/               интерфейс: Canvas, меню, тулбары, Timing, палитра, диалоги
src/i18n.ts           словарь EN/RU
tools/                скрипты проверки логики деталей и экспорта .cct
docs/                 TASKS.md (задачи), PARITY.md (анализ), ORIGINAL_UI.md (меню оригинала), cct-format.md, ROADMAP.md
public/               каталог LIBS и символы для веб-режима
```

Реверс оригинала (диалоги, строки, форматы) лежит в соседней папке `../reverse` и служит источником данных для задач `T-027…T-040`.

## История версий

См. [CHANGELOG.md](CHANGELOG.md).
