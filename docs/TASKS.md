# Реестр задач (паритет с LogicWorks 4)

Всё, что в приложении пока заглушка или реализовано не полностью, имеет номер `T-NNN`. Заглушки в интерфейсе показывают этот номер в диалоге «Not implemented yet», а в README есть таблица «Известные заглушки». Подробный анализ: `docs/PARITY.md`, структура меню оригинала: `docs/ORIGINAL_UI.md`.

Статус: `open` — не начато, `partial` — частично, `done` — готово.

| ID | Что | Где видно | Размер | Статус |
|----|-----|-----------|--------|--------|
| T-001 | Шины: Draw Bus, New Breakout, ширина проводов, разветвители | Edit → Draw Bus, Schematic → New Breakout | L | open |
| T-002 | Иерархия: Push Into, Pop Up, Attach/Detach/Discard Sub-circuit, свои символы | Schematic → пункты подсхем | L | open |
| T-003 | Несколько открытых документов (MDI), Cascade/Tile, список документов в Window | Window → Cascade, Tile | M | open |
| T-004 | Рамка листа с зонами, Sheet Size, несколько листов | Schematic → Sheet Size | M | open |
| T-005 | Simulation Params: задержки, единицы времени, лимиты | Simulation → Simulation Params | M | open |
| T-006 | Clear Unknowns (сделано в упрощённом виде: симулятор не вводит X, поэтому действие только дорабатывает логику) | Simulation → Clear Unknowns | S | partial |
| T-007 | Stick Signals (закрепить значения сигналов) | Simulation → Stick Signals | M | open |
| T-008 | Import/Export/Print Timing и Timing Print Setup | Simulation → Import/Export/Print Timing | M | open |
| T-009 | PROM/RAM/PLA Wizard | Simulation → PROM/RAM/PLA Wizard | L | open |
| T-010 | Zap (стереть щелчком) | Edit → Zap, тулбар 2 | S | done |
| T-011 | Magnify (лупа-инструмент) | View → Magnify | S | open |
| T-012 | Справка онлайн, Technical Support (ссылки) | Help | S | open |
| T-013 | Print Setup (параметры печати листа) | File → Print Setup | S | open |
| T-014 | Add as Group в Timing | Simulation → Add as Group | S | open |
| T-015 | Второй тулбар: назначение иконок сверено со строками оригинала (`strings.csv`): Add automatically, Add to timing, Zap, Signal probe, Run/Stop, Reset, Clear unknowns, Timing zoom ×3, Single step готовы; иконка 11 и ползунок скорости/счётчик (поле справа) уточнить | второй тулбар | S | partial |
| T-016 | Экспорт `.cct`: проверено в живом LogicWorks 4 (файл `test2.cct` открывается, цепи на месте), но символы деталей рисуются чёрной заливкой, имена цепей зелёные на чёрном, провода жёлтые, не кодируются поворот и отражение | File → Export LogicWorks .cct | L | partial |
| T-017 | Модель симуляции: X при старте, задержки по деталям, pull-up, индикатор неустойчивости, лимит событий | Симуляция | L | open |
| T-018 | Покрытие моделей деталей: 7400DEVS (24 из 186), DISCRETE, SPICE, MAKEPLD, PSEUDO | Палитра | L | partial |
| T-019 | Детекторы Glitch, Setup/Hold, Unknown | Simulation IO.clf | M | open |
| T-020 | Тестовые векторы, курсоры в Timing | Timing | L | open |
| T-021 | Недостающие диалоги: Get Info полный (атрибуты, позиция), Design Preferences полный | Schematic | M | partial |
| T-022 | Undo для кликов по switch/клавишам | Правка | S | open |
| T-023 | Перевод на русский: названия деталей, динамические сообщения | RU | M | partial |
| T-024 | Производительность: клонирование проекта на каждое изменение | Большие схемы | M | open |
| T-025 | Строгий CSP в Tauri | Безопасность | S | open |
| T-026 | Web-версия и остальные платформы | Платформы | L | open |

## Источник истины для остальных задач

Реверс оригинала лежит рядом с приложением: `../reverse/ui` (все 142 диалога, меню, 736 команд, 1503 строки с подсказками тулбаров: `dialogs.csv`, `menus.csv`, `commands.csv`, `strings.csv`, `rc/*.rc`), `../reverse/analysis` (форматы `.clf/.cct`, карта кода), `../reverse/decompiled` (18 205 функций). Все диалоги ниже реализуются по `dialogs/*.json` с точными подписями и размерами.

| ID | Диалоги/функции оригинала | Модуль | Размер | Статус |
|----|---------------------------|--------|--------|--------|
| T-027 | Signal Info, Pin Information, Device info, Bus Info, Bus Pin Info, Add Signals to Bus, Information on Port Connector | Drawing.dwx | L | open |
| T-028 | Device Orientation, Text Justification, Text Object Options, Picture Object Info, Text Tool Settings | Drawing.dwx | M | open |
| T-029 | Design Preferences (полный), Print Scaling, Page Setup, Statistics for circuit | Drawing.dwx, System.dll | M | open |
| T-030 | Sheet Size Wizard (6 шагов), Border Wizard, Customize Sheet Setup, Page Select, Circuit Pages, Import Sheet Info | Drawing.dwx | L | open |
| T-031 | Hierarchy Wizard, Hierarchy Mode, Physical Hierarchy Mode, Device Naming and Packaging, Packaging Options, Name Tool, Signal Auto-Naming Options | Drawing.dwx | L | open |
| T-032 | Define Attribute Fields, Attribute Values for…, Make Unique Type, Save Part Type to Library, Update from Library, Select Library, Select Part | Drawing.dwx | M | open |
| T-033 | Export Wizard и Export Text Reports (netlist, BOM) | Drawing.dwx | L | open |
| T-034 | Device/Pin Delay, Clock Parameters, Simulation Trigger Setup | Simulator.dwx | M | open |
| T-035 | Timing: Signal Info, Find, Group Info, Timing Options | Timing.dwx | M | open |
| T-036 | PLA/PROM/RAM Construction Wizard и синтезаторы | pla.dwx | L | open |
| T-037 | Librarian: Parts List, Library Maintenance, Name Change, Duplicate Device, Close Library | Librarian.dwx | L | open |
| T-038 | Редактор символов (DevEditor): Part Type, Pin List, Auto Create Symbol, Add Pins, Grid Settings, Line Width, Arc/Rounded Rectangle Properties, Save Part As | DevEditor.dwx | L | open |
| T-039 | Контекстные меню оригинала (IDM_13002…13008: провода, сигналы, текст, pin info) | Drawing.dwx | M | open |
| T-040 | Подсказки тулбаров из `strings.csv` (точные тексты) | Drawing.dwx | S | open |
