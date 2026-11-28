# LogicCraft

![Схема NAND с симуляцией и диаграммой Timing](docs/screenshots/nand-simulation.png)

Нативный редактор схем и симулятор цифровой логики (Rust + Tauri + React/TypeScript) с интерфейсом классического LogicWorks 4. Версия **0.1.0**: macOS (Windows собирается из того же кода через GitHub Actions). Цель проекта — полный паритет с LogicWorks 4, а затем веб-версия и остальные платформы. Приложение учебное.

## Что уже есть в 0.1.0

Главное окно и меню Simulation (скриншоты обновляются командой `npm run screenshots`):

![Главное окно](docs/screenshots/main.png)

![Меню Simulation](docs/screenshots/menu-simulation.png)


- Интерфейс как у оригинала: меню File, Edit, View, Schematic, Simulation, Window, Help; два тулбара с оригинальными иконками; палитра библиотек справа; окно Timing снизу. EN и RU (Help → English / Русский).
- Схема: детали из библиотек `.clf` (10 библиотек, 523 детали), ортогональные провода, T-соединения, имена цепей, поворот и отражение, копирование (вставка по курсору), Zap, пробник сигнала.
- Провода: перетаскивание сегментов и вершин, «ступеньки» (Alt), начало провода из узла, пина или с провода, удаление участка до узла, цвет провода или всей цепи (правый клик).
- Симуляция: переключатели, кнопки, hex-клавиатура и пробы работают без запуска; Run, Pause, Step, Reset; триггеры и защёлки стартуют в неизвестном состоянии (X), Clear Unknowns; индикатор неустойчивости.
- Timing: диаграмма, масштаб, автодобавление сигналов.
- Файлы: свой формат `.lcraft` (хранит цвета проводов), импорт `.cct`, **экспорт `.cct` для LogicWorks 4**, экспорт SVG и PNG (с цветами и названиями цепей).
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

## Установка готовых сборок

Скачайте файл со страницы Releases: macOS Apple Silicon (M1 и новее) — `...aarch64.dmg`, Mac на Intel — `...x64.dmg`, Windows — `.msi` или `.exe`.

**macOS.** Приложение подписано без сертификата разработчика (ad-hoc), поэтому при первом запуске macOS спросит подтверждение: перетащите LogicCraft в «Программы», затем правый клик по приложению → «Открыть» → «Открыть» (или Настройки → Конфиденциальность и безопасность → «Всё равно открыть»). Если вместо этого пишет, что файл «повреждён», снимите карантин, который ставит браузер:

```bash
xattr -cr /Applications/LogicCraft.app
```

**Windows.** SmartScreen может показать «Неопознанный издатель»: «Подробнее» → «Выполнить в любом случае».

## Запуск из исходников

Нужны Node.js 20+ и Rust (stable, 1.90+).

```bash
npm install
npm run tauri dev        # нативное окно
npm run dev              # только фронтенд в браузере (http://127.0.0.1:5173)
```

Проверки типов и логики деталей:

```bash
npm run check
```

## Версия и релиз

**Где хранится номер версии** (всё должно совпадать): `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`. Руками их менять не нужно:

```bash
npm run bump 0.2.0      # проставит номер во всех файлах и добавит раздел «## 0.2.0» в CHANGELOG.md
```

**Релиз через GitHub (Windows + macOS, без ручной загрузки файлов).** После `git push origin main` откройте на GitHub Actions → Release → Run workflow и введите номер версии. Action сам выполнит `bump`, закоммитит изменение в `main`, соберёт macOS (Apple Silicon и Intel) и Windows (`.msi`, `.exe`) и создаст **черновик релиза** `vX.Y.Z` со всеми установщиками. Остаётся открыть Releases и нажать Publish release (тег создастся при публикации). Перед запуском допишите изменения в раздел версии в `CHANGELOG.md`. Если репозиторий защищён правилами ветки `main`, которые запрещают пуш из Actions, поднимайте версию локально (`npm run bump`), пушьте и запускайте workflow с тем же номером.

**Локальная сборка (Mac и веб):**

```bash
npm run release                 # build/release/vX.Y.Z/: macOS (.zip), веб (.zip), RELEASE_NOTES.md, SHA256SUMS.txt
bash scripts/release.sh --dmg   # плюс .dmg (в обычном Terminal)
```

Windows (`.msi`/`.exe`) на Mac не собирается: его собирает Actions или Windows-машина (`npm ci && npx tauri build`). Веб-версию (`LogicCraft-web-vX.Y.Z.zip`) соберите локально и добавьте к релизу вручную.

## Библиотеки LIBS

При старте Rust ищет папку `LIBS`: переменная `LOGICCRAFT_LIBS`; затем `./LIBS`, `./resources/LIBS`, `./src-tauri/resources/LIBS`; затем рядом с исполняемым файлом; затем ресурсы приложения. Модуль `src-tauri/src/clf.rs` читает `.clf` и отдаёт список деталей фронтенду.

## Архитектура

```
src-tauri/            Rust: Tauri-команды (файлы только .cct/.lcraft/.json/.clf/.svg/.png), парсер .clf
src/core/             модель схемы, геометрия, связи, провода (wireEdit), симулятор (sim/engine), импорт/экспорт .cct (io/)
src/ui/               интерфейс: Canvas, меню, тулбары, Timing, палитра, диалоги
src/i18n.ts           словарь EN/RU
tools/                скрипты проверки логики деталей и экспорта .cct
scripts/              release.sh (релизные сборки), bump-version.mjs (номер версии), screenshots.mjs (скриншоты для README)
docs/                 TASKS.md (задачи), PARITY.md (анализ), ORIGINAL_UI.md (меню оригинала), cct-format.md
public/               каталог LIBS и символы для веб-режима
```

Реверс оригинала (диалоги, строки, форматы) лежит в соседней папке `../reverse` и служит источником данных для задач `T-027…T-040`.

## История версий

См. [CHANGELOG.md](CHANGELOG.md).
