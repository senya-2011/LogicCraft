# LogicCraft — нативный проект (Rust + Tauri)

Собираемое нативное приложение с классическим интерфейсом: меню, две панели инструментов с оригинальными иконками, поле схемы с листом, панель **Libraries** справа и окно **Timing** снизу.

![Главное окно](docs/screenshot-main.png)

## Запуск

Нужны Node.js 20+ и Rust 1.90+. Если Rust не установлен, поставьте его через rustup. В этой папке уже есть локальный toolchain:

```bash
export PATH="$PWD/../.tools/cargo/bin:$PATH"
export CARGO_HOME="$PWD/../.tools/cargo"
export RUSTUP_HOME="$PWD/../.tools/rustup"
```

(пути указаны из `native/`).

```bash
cd native
npm install
npm run tauri dev
```

Сборка:

```bash
npm run tauri build
# macOS: src-tauri/target/release/bundle/macos/LogicCraft.app
# или готовая копия: build/LogicCraft.app
# Windows: src-tauri/target/release/bundle/msi/... (собирать на Windows)
```

На macOS DMG-сборка может требовать запуска из обычного терминала (hdiutil не работает в песочнице):

```bash
npx tauri build --bundles app
```

## Библиотеки из LIBS

При старте Rust ищет папку `LIBS`:

1. `LOGICCRAFT_LIBS` (переменная окружения);
2. `./LIBS`, `../LIBS`, `./resources/LIBS`, `./src-tauri/resources/LIBS` относительно рабочего каталога;
3. рядом с исполняемым файлом;
4. ресурсы приложения (`resources/LIBS`).

Нативный код `src-tauri/src/clf.rs` читает `.clf` (LogicCraft Symbol Library) и отдаёт фронтенду список библиотек/компонентов. Все 10 библиотек из оригинальной папки загружаются в панель Libraries.

## Что соответствует оригиналу

- меню **File / Edit / View / Options / Window / Help** и пункты из `IDM_13000` (`Drawing.dwx`);
- две панели инструментов: используются **оригинальные bitmap-полосы** из ресурсов `Drawing.dwx` (файлы `src/assets/toolbar-main.png`, `toolbar-sim.png`);
- панель **Libraries** с выбором `.clf`, preview, фильтром и списком компонентов;
- лист схемы: серое рабочее поле, белый лист 11×8.5, сетка, красные провода;
- нижнее окно **Timing** с сигналами и временной диаграммой;
- строка состояния, вкладка `Circuit.cct`, отображение времени `ns`;
- классический Win32-стиль (3D-рамки, `MS Sans Serif`, без скруглений).

## Что уже работает

- размещение компонентов из библиотеки;
- выделение/перемещение/поворот/отражение, копирование/вставка/удаление, undo/redo;
- ортогональные провода, T-соединения, имена цепей;
- 4-состояния, событийный симулятор, генераторы, триггеры, счётчики, регистры, 74xx;
- Timing-диаграмма;
- открытие/сохранение `.lwlab`, импорт `.cct` (LogicCraft 4/5) с восстановлением проводов/символов;
- запуск/пауза/шаг/сброс, скорость.

## Что пока не 1:1

- часть диалогов оригинала заменена на упрощённые (Part Info, Design Attributes);
- не реализованы шины, подсхемы, RAM/ROM, PLA/PLD, аналог/SPICE, тестовые векторы;
- не весь набор 74xx имеет поведение — стандартные и распространённые есть;
- нет экспорта `.cct` (есть `.lwlab`, SVG/PNG);
- иконки тулбара — оригинальные, но привязка некоторых второстепенных кнопок упрощена.

## Архитектура

```
src-tauri/
  src/clf.rs        парсер .clf, каталог LIBS
  src/lib.rs        Tauri-команды: LIBS, чтение/запись файлов
src/
  core/             модель схемы, геометрия, связи, симулятор, импорт .cct
  ui/               классический интерфейс
  assets/           оригинальные полосы иконок из Drawing.dwx
  platform.ts       Tauri-команды + fallback для веб-сборки
public/catalog.json каталог LIBS для веб-сборки
```

Дальше можно наращивать Rust-ядро (симулятор/геометрию) и добавлять недостающие диалоги/моды, не меняя UI-каркас. Веб-сборка (`npm run build`) использует тот же фронтенд и `public/catalog.json`.

## Скриншот собранной схемы

![Схема и симуляция](docs/screenshot-circuit.png)

![Импорт реального .cct](docs/screenshot-import.png)


## Известные заглушки и открытые задачи

Версия **0.1.0**. Цель — полный паритет с LogicWorks 4; приоритеты задач (P0 сделаны для v0.1, P1 — v0.2, P2 — v0.3, P3 — позже) в [docs/TASKS.md](docs/TASKS.md). Всё, что ещё не сделано, получило номер в [docs/TASKS.md](docs/TASKS.md). В интерфейсе такие пункты открывают диалог «Not implemented yet» с номером задачи. Структура меню оригинала снята с живого окна: [docs/ORIGINAL_UI.md](docs/ORIGINAL_UI.md); полный анализ различий: [docs/PARITY.md](docs/PARITY.md).

| Где в программе | Задача |
|---|---|
| Edit → Draw Bus, Schematic → New Breakout (шины) | T-001 |
| Schematic → Push Into / Pop Up / Attach / Detach / Discard Sub-circuit (серые) | T-002 |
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
| Иконка 11 второго тулбара и поле счётчика справа (назначение уточнить) | T-015 |
| File → Export LogicWorks .cct: не кодируются поворот и отражение деталей | T-041 |
| Модель симуляции (задержки по деталям, pull-up), детали 7400DEVS/SPICE/DISCRETE, детекторы, тестовые векторы | T-017, T-018, T-019, T-020, T-042 |
| Диалоги оригинала (info-диалоги, Orientation, Preferences, Sheet/Border/Hierarchy Wizards, атрибуты, Export Wizard, Delay/Clock Parameters, Timing Options, PLA wizards, Librarian, редактор символов), контекстные меню, точные подсказки тулбаров | T-027…T-040 |
