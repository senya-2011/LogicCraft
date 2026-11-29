# Реестр задач (паритет с LogicWorks 4)

Всё, что в приложении заглушка или реализовано не полностью, имеет номер `T-NNN`. Заглушки в интерфейсе показывают номер в диалоге «Not implemented yet». В `README.md` есть таблица «Известные заглушки». Данные оригинала: `docs/ORIGINAL_UI.md` (меню), `docs/PARITY.md` (анализ), реверс `../reverse` (диалоги, команды, строки, форматы).

**Приоритеты:** `P0` — нужно для первого релиза v0.1 (сделано), `P1` — v0.2 (самое используемое в оригинале), `P2` — v0.3, `P3` — позже.
**Статус:** `done`, `partial`, `open`, `won't` (сознательно не делаем).
**Размер:** S — день, M — несколько дней, L — неделя и больше.

## Релиз v0.1 (P0): закрыто

| ID | Что | Статус |
|----|-----|--------|
| T-016 | Экспорт `.cct`. Проверено в живом LogicWorks 4: файл открывается, детали, цепи, имена на месте, пробы показывают значения, Timing видит сигналы. Чёрная заливка и жёлтые провода в окне LogicWorks не вина экспорта: тот же эффект получает и оригинальный `NAND.cct` после смены состояния окна LogicWorks в Parallels. Ограничение: поворот и отражение деталей не кодируются (T-041) | done |
| T-017 | Модель симуляции (эталон: `npm run check:vectors` прогоняет тестовые векторы оригинальных библиотек; проходят 25 символов из 29 с векторами: вентили, триггеры, защёлки, счётчики, регистры, сдвиговые регистры, сумматоры, декодеры; пропущены Mux T.S., One Shot, D FF En wo/SQ/, n.i. RS). Сделано: триггеры и защёлки стартуют в неизвестном состоянии (X); счётчики, регистры и сдвиговые регистры стартуют с 0 (в оригинальном `NAND.cct` счётчик работает без сброса); индикатор «Unstable» в строке состояния. Осталось: задержки по деталям, pull-up у open-collector, лимит событий (T-042) | partial |
| T-006 | Clear Unknowns: переводит неизвестные состояния в 0 и досчитывает схему | done |
| T-010 | Zap: стереть щелчком (меню и тулбар) | done |
| T-015 | Второй тулбар сверен со строками оригинала. Осталась иконка 11 и поле счётчика (T-043) | partial |
| T-022 | Undo для кликов по switch: не делаем, как в оригинале это состояние симуляции, а не правка схемы | won't |
| T-025 | Строгий CSP в Tauri (`default-src 'self'`, без внешних источников) | done |

## v0.2 (P1)

| ID | Что | Где видно | Размер | Статус |
|----|-----|-----------|--------|--------|
| T-001 | Шины: Draw Bus, New Breakout, ширина проводов, разветвители | Edit → Draw Bus, Schematic → New Breakout | L | open |
| T-004 | Рамка листа с зонами, Sheet Size, несколько листов | Schematic → Sheet Size | M | open |
| T-018 | Покрытие моделей деталей: 7400DEVS (24 из 186), Simulation IO/Logic до конца, MAKEPLD, PSEUDO | Палитра | L | partial |
| T-021 | Get Info полный (атрибуты, позиция), Design Preferences полный | Schematic | M | partial |
| T-023 | Перевод на русский: названия деталей, динамические сообщения | RU | M | partial |
| T-027 | Signal Info, Pin Information, Device info, Bus Info, Bus Pin Info, Add Signals to Bus, Port Connector | Drawing.dwx | L | open |
| T-034 | Device/Pin Delay, Clock Parameters, Simulation Trigger Setup | Simulator.dwx | M | open |
| T-005 | Simulation Params: задержки, единицы времени, лимиты | Simulation → Simulation Params | M | open |
| T-035 | Timing: Signal Info, Find, Group Info, Timing Options | Timing.dwx | M | open |
| T-003 | Несколько открытых документов (MDI), Cascade/Tile, список в Window. Сделано: документы переключаются из меню Window, Open принимает несколько файлов, недавние файлы. Осталось: Cascade/Tile | Window | M | partial |
| T-039 | Контекстные меню оригинала (IDM_13002…13008) | Drawing.dwx | M | open |
| T-040 | Подсказки тулбаров из `strings.csv` (точные тексты) | тулбары | S | open |
| T-042 | Симуляция: задержки по деталям, pull-up, лимит событий с предупреждением | Симуляция | M | open |
| T-041 | Экспорт `.cct`: поворот и отражение деталей, детали без символа в `.clf` | File → Export | M | open |

## v0.3 (P2)

| ID | Что | Размер | Статус |
|----|-----|--------|--------|
| T-002 | Иерархия: сделано Push Into, Pop Up, Expand, Detach, свои детали и библиотеки `.lclib`; осталось Attach/Discard; редактор символов (T-038) сделан: Schematic → Edit Symbol… | L | partial |
| T-007 | Stick Signals | M | open |
| T-008 | Import/Export/Print Timing, Timing Print Setup | M | open |
| T-014 | Add as Group в Timing | S | open |
| T-020 | Тестовые векторы, курсоры в Timing | L | open |
| T-024 | Производительность: не клонировать проект на каждое изменение | M | open |
| T-028 | Device Orientation (диалог оригинала), Text Justification, Text Object Options | M | open |
| T-029 | Design Preferences (полный), Print Scaling, Page Setup, Statistics | M | open |
| T-030 | Sheet Size Wizard, Border Wizard, Customize Sheet Setup, Page Select, Circuit Pages | L | open |
| T-032 | Define Attribute Fields, Attribute Values, Make Unique Type, Save/Update from Library | M | open |
| T-033 | Export Wizard и Export Text Reports (netlist, BOM) | L | open |
| T-011 | Magnify | S | open |
| T-013 | Print Setup | S | open |
| T-026 | Web-версия на GitHub Pages и ссылки на скачивание сделаны; Linux-сборка добавлена в CI (не проверена); планшеты и мобильный интерфейс не сделаны | L | partial |
| T-043 | Иконка 11 второго тулбара и поле счётчика справа | S | open |

## Позже (P3)

| ID | Что | Размер | Статус |
|----|-----|--------|--------|
| T-009 | PROM/RAM/PLA Wizard | L | open |
| T-019 | Детекторы Glitch, Setup/Hold, Unknown | M | open |
| T-031 | Hierarchy Wizard и режимы, Device Naming/Packaging, Signal Auto-Naming | L | open |
| T-036 | PLA/PROM/RAM синтезаторы | L | open |
| T-037 | Librarian: окно Libraries (создать, импорт/экспорт, правка, удаление) сделано; Parts List и Library Maintenance оригинала нет | L | partial |
| T-038 | Редактор символов (DevEditor): Schematic → Edit Symbol… (фигуры, цвета, шрифты, выводы, undo/redo, автосимвол); не сделано: импорт графики символа из .clf, поворот/зеркало фигур, группы | L | partial |
| T-012 | Справка онлайн, Technical Support: Help → LogicCraft Website, GitHub Repository, Report an Issue | S | done |

## Источник истины для диалогов

`../reverse/ui/dialogs/*.json` (точные подписи, размеры, поля), `strings.csv` (подсказки), `menus.csv`, `commands.csv`, `../reverse/analysis/formats.md` (форматы файлов).
