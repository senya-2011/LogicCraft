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
| T-006 | Clear Unknowns | Simulation → Clear Unknowns | S | open |
| T-007 | Stick Signals (закрепить значения сигналов) | Simulation → Stick Signals | M | open |
| T-008 | Import/Export/Print Timing и Timing Print Setup | Simulation → Import/Export/Print Timing | M | open |
| T-009 | PROM/RAM/PLA Wizard | Simulation → PROM/RAM/PLA Wizard | L | open |
| T-010 | Zap (назначение в оригинале уточнить) | Edit → Zap | S | open |
| T-011 | Magnify (лупа-инструмент) | View → Magnify | S | open |
| T-012 | Справка онлайн, Technical Support (ссылки) | Help | S | open |
| T-013 | Print Setup (параметры печати листа) | File → Print Setup | S | open |
| T-014 | Add as Group в Timing | Simulation → Add as Group | S | open |
| T-015 | Кнопки второго тулбара: Fix-up, Wizard, Probe-инструмент, Unknown и др. (назначение угадано) | второй тулбар | M | open |
| T-016 | Экспорт `.cct`: символы отображаются чёрными, цвета/форматирование отличаются от оригинала, не кодируются поворот и отражение | File → Export LogicWorks .cct | L | partial |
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
