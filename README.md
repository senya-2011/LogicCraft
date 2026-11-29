<p align="center"><img src="branding/logo-animated.svg" alt="LogicCraft" width="420" /></p>

# LogicCraft

![Схема NAND с симуляцией и диаграммой Timing](docs/screenshots/nand-simulation.png)

Редактор схем и симулятор цифровой логики (Rust + Tauri + React/TypeScript) с интерфейсом классического LogicWorks 4. Работает как приложение для **macOS, Windows и Linux** (всё собирается GitHub Actions) и как **веб-версия** в браузере. Текущая версия указана в [CHANGELOG.md](CHANGELOG.md) и в Help → About. Цель проекта — полный паритет с LogicWorks 4, а затем веб-версия и остальные платформы. Приложение учебное.

## Что уже есть

Главное окно и меню Simulation (скриншоты обновляются командой `npm run screenshots`):

![Главное окно](docs/screenshots/main.png)

![Меню Simulation](docs/screenshots/menu-simulation.png)


- Интерфейс как у оригинала: меню File, Edit, View, Schematic, Simulation, Window, Help; два тулбара с оригинальными иконками; палитра библиотек справа; окно Timing снизу. EN и RU (Help → English / Русский).
- Схема: детали из библиотек `.clf` (10 библиотек, 523 детали), ортогональные провода, T-соединения, имена цепей, поворот и отражение, копирование (вставка по курсору), Zap, пробник сигнала. Детали получают имена по типу (`NAND1`, `NOT2`, `XOR1`), инвертор и буфер рисуются равносторонним треугольником.
- Вид деталей: размер (в процентах), заливка, контур и цвет индикации у каждой детали (двойной клик → Part Info → Appearance). По умолчанию всё как в оригинале. Провода, подключённые к детали, следуют за выводами при смене размера.
- Индикаторы: 7-сегментный (выводы `0..6` = сегменты a–g, `dot`), Hex и ASCII, LED; цвет настраивается.
- Провода: клик выделяет весь провод (с подсветкой), Ctrl/Cmd-клик или правый клик — один участок; перетаскивание сегментов и вершин, «ступеньки» (Alt), начало провода из узла, пина или с провода; провод, заканчивающийся на узле, не дублирует существующий; удаление участка до узла или всего провода; цвет провода или всей цепи (в меню правого клика по целому проводу стоит «Whole net»); имя цепи — двойной клик или правый клик.
- Симуляция: переключатели, кнопки, hex-клавиатура и пробы работают без запуска; Run, Pause, Step, Reset; триггеры и защёлки стартуют в неизвестном состоянии (X), Clear Unknowns; индикатор неустойчивости.
- Timing: диаграмма, масштаб, автодобавление сигналов.
- Файлы: свой формат `.lcraft` (JSON; хранит цвета, размеры, свои определения деталей; старые `.lwlab` открываются), импорт `.cct`, **экспорт `.cct` для LogicWorks 4** (с настройками вида по умолчанию: размер и цвета в `.cct` не попадают, провода возвращаются на штатные позиции выводов), экспорт SVG и PNG (с цветами и названиями цепей).
- Несколько документов: File → Open принимает несколько файлов сразу, открытые документы перечислены в меню Window; File → список недавних файлов (правый клик по пункту → «Remove from recent», внизу «Clear recent files»). Список недавних работает в приложении (в браузере у файлов нет путей).
- Help → About: версия, ссылка на GitHub и проверка новой версии (запрос к GitHub; без интернета строка просто не показывается).
- Логика деталей проверена скриптом `tools/check-parts.ts` (589 проверок: вентили, триггеры, счётчики, мультиплексоры, сумматоры, часть микросхем 74xx, размеры деталей и экспорт, обрезка проводов, форма инвертора).

## Чего нет (заглушки)

Всё, что ещё не сделано, имеет номер `T-NNN` в [docs/TASKS.md](docs/TASKS.md) (с приоритетами P0–P3). В программе такие пункты открывают диалог «Not implemented yet» с номером.

| Где в программе | Задача |
|---|---|
| Edit → Draw Bus, Schematic → New Breakout (шины) | T-001 |
| Schematic → Push Into / Pop Up / Attach / Detach / Discard Sub-circuit (серые, иерархия) | T-002 |
| Window → Cascade, Tile (несколько документов открываются и переключаются из меню Window, но без каскада и плиток) | T-003 |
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

## Горячие клавиши

Буквенные клавиши работают при любой раскладке (английской, русской).

| Клавиша | Действие |
|---|---|
| V / W / T | Выбор / провод / текст |
| R / M | Повернуть / отразить выделенное |
| F | Показать всё (Reduce to fit) |
| Пробел | Run / Stop симуляции |
| S / Shift+S | Один шаг / сброс симуляции |
| Ctrl(Cmd)+N / O / S | Новый / открыть / сохранить |
| Ctrl(Cmd)+Z / Shift+Z | Отмена / повтор |
| Ctrl(Cmd)+C / V / X / D | Копировать / вставить / вырезать / дублировать |
| Ctrl(Cmd)+A | Выделить всё |
| Delete / Backspace | Удалить выделенное |
| Esc | Отменить размещение или инструмент, затем снять выделение |
| Ctrl(Cmd)+колесо | Масштаб; колесо — прокрутка |

Остальные сочетания показаны в меню.

## Установка готовых сборок

Скачайте файл со страницы Releases (или по ссылкам «Download app» в правом верхнем углу веб-версии): macOS Apple Silicon (M1 и новее) — `...aarch64.dmg`, Mac на Intel — `...x64.dmg`, Windows — `.msi` или `.exe`, Linux — `.AppImage` (сделайте исполняемым: `chmod +x`) или `.deb`.

**macOS.** Приложение подписано без сертификата разработчика (ad-hoc), поэтому при первом запуске macOS спросит подтверждение: перетащите LogicCraft в «Программы», затем правый клик по приложению → «Открыть» → «Открыть» (или Настройки → Конфиденциальность и безопасность → «Всё равно открыть»). Если вместо этого пишет, что файл «повреждён», снимите карантин, который ставит браузер:

```bash
xattr -cr /Applications/LogicCraft.app
```

**Linux.** AppImage: `chmod +x LogicCraft-*.AppImage && ./LogicCraft-*.AppImage`; нужен WebKitGTK 4.1 (в современных дистрибутивах есть). Или `sudo apt install ./LogicCraft-*.deb`. Сборка под Linux добавлена в релизный workflow недавно и ещё не проверена на реальных дистрибутивах.

**Windows.** SmartScreen может показать «Неопознанный издатель»: «Подробнее» → «Выполнить в любом случае».

## Веб-версия

Тот же интерфейс работает в браузере без установки, бэкенд не нужен. Отличия от приложения: нет пункта Exit; файлы открываются через диалог браузера и сохраняются скачиванием; «Недавние файлы» хранят копию в браузере (IndexedDB, до 8 МБ на файл), а не пути на диске. Работают открытие нескольких файлов, импорт и экспорт `.cct`, экспорт SVG и PNG. В правом верхнем углу показаны ссылки «Download app» на последний релиз для macOS, Windows и Linux (берутся из GitHub Releases).

Публикация на GitHub Pages делается автоматически (`.github/workflows/pages.yml`) **при публикации релиза** (кнопка Publish release), а не при каждом пуше в `main`: на сайте всегда стабильная версия. Один раз настройте в репозитории: **Settings → Pages → Build and deployment → Source: GitHub Actions**, а также **Settings → Environments → github-pages → Deployment branches and tags → Add rule → Tag → `v*`** (иначе деплой с тега релиза будет отклонён). Адрес: `https://senya-2011.github.io/LogicCraft/`. Если нужно перевыложить сайт без нового релиза: Actions → Web → Run workflow (запускайте на теге релиза). Локально: `npm run dev` (разработка) или `npm run web:build && npm run preview` (как на хостинге).

## Запуск из исходников

**Требования:** Node.js 20+, Rust (stable, 1.90+; `rustup`), на macOS — Xcode Command Line Tools (`xcode-select --install`), на Windows — Microsoft C++ Build Tools и WebView2, на Linux — пакеты WebKitGTK из [инструкции Tauri](https://tauri.app/start/prerequisites/). Для чтения диска и записи файлов приложение разрешает только расширения `.cct`, `.lcraft`, `.lwlab`, `.json`, `.clf`, `.svg`, `.png`.

```bash
npm install
npm run tauri dev        # нативное окно (в Dock у него иконка бинарника; настоящая иконка видна у собранного .app)
npm run dev              # только фронтенд в браузере (http://127.0.0.1:5173)
```

Пакет `.app` для проверки иконки и установки (без инсталлятора):

```bash
npm run tauri build -- --debug --bundles app
```

Проверки типов и логики деталей:

```bash
npm run check
```

## Версия и релиз

**Номер версии** показывается в Help → About и берётся из `package.json` (подставляется при сборке). Чтобы получить номер последнего релиза в рабочей ветке, подтяните `main` (`git pull origin main` или `git merge origin/main`): релизный workflow коммитит новый номер в `main`, а ветки без этого коммита показывают старый. **Где хранится номер версии** (всё должно совпадать): `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`. Руками их менять не нужно:

```bash
npm run bump 0.2.0      # проставит номер во всех файлах и добавит раздел «## 0.2.0» в CHANGELOG.md
```

**Релиз через GitHub (macOS, Windows, Linux, без ручной загрузки файлов).** После `git push origin main` откройте на GitHub Actions → Release → Run workflow и введите номер версии. Action сам выполнит `bump`, закоммитит изменение в `main`, соберёт macOS (Apple Silicon и Intel), Windows (`.msi`, `.exe`) и Linux (`.deb`, `.AppImage`) и создаст **черновик релиза** `vX.Y.Z` со всеми установщиками. Остаётся открыть Releases и нажать Publish release (тег создастся при публикации). Перед запуском допишите изменения в раздел версии в `CHANGELOG.md`. Если репозиторий защищён правилами ветки `main`, которые запрещают пуш из Actions, поднимайте версию локально (`npm run bump`), пушьте и запускайте workflow с тем же номером.

**Локальная сборка (Mac и веб):**

```bash
npm run release                 # build/release/vX.Y.Z/: macOS (.zip), веб (.zip), RELEASE_NOTES.md, SHA256SUMS.txt
bash scripts/release.sh --dmg   # плюс .dmg (в обычном Terminal)
```

Windows (`.msi`/`.exe`) и Linux на Mac не собираются: их собирает Actions (или соответствующая машина: `npm ci && npx tauri build`). Веб-версия публикуется на GitHub Pages автоматически; архив `LogicCraft-web-vX.Y.Z.zip` из `npm run release` нужен только для размещения на своём сервере.

## Библиотеки LIBS

При старте Rust ищет папку `LIBS`: переменная `LOGICCRAFT_LIBS`; затем `./LIBS`, `./resources/LIBS`, `./src-tauri/resources/LIBS`; затем рядом с исполняемым файлом; затем ресурсы приложения. Модуль `src-tauri/src/clf.rs` читает `.clf` и отдаёт список деталей фронтенду.

## Архитектура

```
src-tauri/            Rust: Tauri-команды (файлы только .cct/.lcraft/.json/.clf/.svg/.png), парсер .clf
src/core/             модель схемы, геометрия, связи, провода (wireEdit), симулятор (sim/engine), импорт/экспорт .cct (io/)
src/ui/               интерфейс: Canvas, меню, тулбары, Timing, палитра, диалоги
src/i18n.ts           словарь EN/RU
tools/                скрипты проверки логики деталей и экспорта .cct
branding/             логотип и иконки всех размеров (favicon, .ico, .icns, png 16–1024), см. branding/README.md
`.github/workflows/`  release.yml (сборки macOS/Windows/Linux и черновик релиза), pages.yml (веб-версия на GitHub Pages)
scripts/              release.sh (релизные сборки), bump-version.mjs (номер версии), screenshots.mjs (скриншоты для README)
docs/                 TASKS.md (задачи), PARITY.md (анализ), ORIGINAL_UI.md (меню оригинала), cct-format.md
public/               каталог LIBS и символы для веб-режима
```

Реверс оригинала (диалоги, строки, форматы) лежит в соседней папке `../reverse` и служит источником данных для задач `T-027…T-040`.

## Иконка и логотип

Исходник — `branding/logo-source.png` (с прозрачным фоном). Анимированный логотип (сигнал проходит по схеме NOT + OR → AND → лампочка) — `branding/logo-animated.svg`, он же используется как заставка загрузки веб-версии; пересоздаётся командой `node scripts/make-logo-animation.mjs`; готовые размеры и инструкция по пересозданию иконок приложения (`npm run tauri icon branding/logo-source.png`) — в [branding/README.md](branding/README.md). Для веб-версии копии лежат в `public/`.

## История версий

См. [CHANGELOG.md](CHANGELOG.md).
