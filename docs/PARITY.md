# PARITY: LogicCraft против LogicWorks 4

Статусы: DONE, PARTIAL (что не так), MISSING.
Источники: «ВИДЕЛ» — я это видел на скриншоте оригинала. «ПО ПАМЯТИ» — это знание о LogicWorks 4, в окне оригинала не проверено.

## 0. Важное ограничение аудита

Живой обход оригинала не удался. Окно Parallels («Windows 11») открыто в полноэкранном режиме на другом Space.
- `app_click`, `app_key` и `app_bring_to_current_space` в фоне отказали. Окно не переехало на текущий Space.
- Запрос `request_full_control` остался без ответа (пользователь не подтвердил).
- Поэтому меню, диалоги, контекстные меню, тултипы и поведение мыши я **не открывал**. Есть один статичный скриншот плюс зум.
- Всё помеченное «ПО ПАМЯТИ» надо проверить.
- Чтобы закрыть пробел: вернуть Parallels на текущий Space (выйти из полноэкранного режима) или разрешить full control, и я пройду чек-лист в разделе 1.

Что было на скриншоте («LogicWorks4 - [C:\Mac\Home\Desktop\test2.cct]», в окне уже другая схема, не Circuit3):
- Строка меню: **File, Edit, View, Schematic, Simulation, Window, Help**. Слева значок системного меню MDI, справа кнопки MDI-потомка.
- Меню **Options нет**. У нас оно есть и забрало на себя то, что в оригинале лежит в Schematic.
- Тулбар 1 (по порядку):
  - New, Open, Save, Print
  - Cut, Copy, Paste, Paste-special (серая)
  - «?» (жирный вопрос), лупа, лупа с «?»
  - стрелка Select, наклонная линия (wire), «A» (text), тонкий «+», жирный «+»
  - 4 иконки-«картинки» (вид/зум: fit, normal, центр и т. д.)
  - значок микросхемы и значок «книги» (Libraries, нажата, потому что палитра открыта)
- Тулбар 2:
  - 7 кнопок, первая нажата (схема/«Wizard», пара «Fix-up», «пистолет/Probe», «?» Unknown, молния, стрелка Undo, красный крест)
  - ромб «◇», «×», «=»
  - две «человечка» (серый и активный), ползунок скорости, серая кнопка «бегущего человечка», поле со значением «9» (время или число шагов)
- Статус-бар: слева «Ready», справа «NUM».
- Палитра деталей закреплена справа (docked), со своим крестиком закрытия:
  - выпадающий список «Simulation Gates.clf»
  - поле **Filter:**
  - чекбокс **Preview**
  - окно предпросмотра
  - список: AND-2, AND-2 (1-Inv), AND-2 (2-Inv), AND-2 O.C., AND-3 … AND-8, NAND-16, NAND-2 …
- Окно Timing закреплено снизу:
  - слева имена сигналов белым на чёрном (X1, X2, y1, Y2)
  - линейка 200…1000
  - кнопка закрытия панели в левом верхнем углу
  - серая зона под дорожками и полоса прокрутки
  - сигналы рисуются от t=0
- Лист:
  - синяя вертикальная рамка слева и справа
  - номера зон (2, 3, 4) по краям
  - серые линии сетки
  - поле вокруг страницы серое
- Детали и провода:
  - switch рисуется как «1 —/0 —», probe как квадратик со значением (1 / 0)
  - имена сигналов (X1, X2, y1, Y2) розово-фиолетовые
  - провод красный на уровне 1
  - вокруг листа два скроллбара

## 1. Чек-лист по областям

### 1.1 UI chrome

| Элемент | Оригинал | У нас | Статус |
|---|---|---|---|
| Меню верхнего уровня | ВИДЕЛ: File Edit View Schematic Simulation Window Help | File Edit View **Options** Simulation Window Help; Schematic нет | PARTIAL (переименовать Options в Schematic и перегруппировать) |
| File | ПО ПАМЯТИ: New, Open, Close, Save, Save As, Print, Print Setup, Recent, Exit (точный состав и текст проверить) | New, Open, Import, Close, Save, Save As, Revert, Export SVG/PNG/.cct, Print, Print Setup, Recent, Exit | PARTIAL (лишние пункты; Recent File заглушка «No recent files»; Print Setup заглушка) |
| Edit | ПО ПАМЯТИ: Undo, Cut, Copy, Paste, Clear, Select All и т. п. | Все есть, плюс Duplicate, Text, Signal, Bus (заглушка), Zap, Point | PARTIAL (Draw Bus только уведомление; семантика Zap/Point не сверена) |
| View | ПО ПАМЯТИ: Toolbars, Status Bar, Parts Palette, Zoom | Много пунктов; Go To Selection и Find открывают окно шорткатов; Pages, Sheet Size, Border, Hierarchy wizard, Import Sheet это заглушки; Toolbar/Statusbar пункты ничего не делают | PARTIAL |
| Schematic | ВИДЕЛ: есть. Состав проверить. ПО ПАМЯТИ: Orientation, Get Info, Push Into/Pop Up, Naming and Packaging, Design Preferences и т. д. | Пункты лежат в нашем Options; Orientation показывает окно «Landscape.»; Breakout, Attribute Fields, Push/Pop, Naming, PartType, Subcircuit заглушки | MISSING по сути |
| Simulation | ПО ПАМЯТИ: Run/Pause/Step/Reset, Timing window, Simulation Preferences, Test Vectors, Clear, Unknown Detector и т. п. | Run, Stop, Pause, Step, Reset, Faster, Slower, Timing Window | PARTIAL (нет Preferences, Test Vectors, Setup/Hold, Glitch/Unknown detector) |
| Window | ПО ПАМЯТИ: Cascade, Tile, список окон, Timing, Parts Palette | Cascade/Tile делают только уведомление; нет списка окон | PARTIAL |
| Help | ПО ПАМЯТИ: Contents, Search, About LogicWorks | About LogicCraft, Shortcuts, Library folder | PARTIAL (нет встроенной справки) |
| Тулбар 1, раскладка | ВИДЕЛ (порядок выше) | Спрайты из оригинала, тот же порядок | DONE (внешне) |
| Тулбар 1, тултипы | Нужно снять с оригинала | Угаданы по иконкам; «Paste special», «Add junction», «Add bus tap» серые | PARTIAL |
| Тулбар 2 | ВИДЕЛ: 7+3+2 кнопок, ползунок, поле «9» | Кнопки Wizard, Fix-up, Probe, Unknown серые; то, что я принял за «Run/Reset/Delete», угадано | PARTIAL (назначение кнопок неизвестно и не реализовано) |
| Поле справа от ползунка («9») | ВИДЕЛ: поле; смысл (скорость или счётчик шагов) проверить | Показывает время sim в нс | PARTIAL |
| Строка состояния | ВИДЕЛ: «Ready», «NUM»; ПО ПАМЯТИ: подсказки по кнопкам | Есть, текст базовый | PARTIAL |
| Палитра деталей | ВИДЕЛ: docked справа, выпадающий список .clf, Filter, Preview, список, крестик закрытия | Есть выпадающий список, фильтр, превью | DONE/PARTIAL (проверить drag-and-drop, двойной клик, сортировку: в оригинале «AND-2 … NAND-16, NAND-2» стоит вперемешку) |
| Docking панелей | ВИДЕЛ: Timing и палитра закреплены, у Timing свой сплиттер | Timing есть, ресайз есть | PARTIAL (нет откреплённого режима) |
| Окно документа (MDI) | ВИДЕЛ: рамка MDI-потомка с кнопками min/max/close | Один документ | MISSING (несколько открытых схем) |
| Рамка листа | ВИДЕЛ: синяя рамка с номерами зон | Нет рамок и зон | MISSING |
| Контекстное меню (parts / wires / sheet) | Не открывал | Есть (RU/EN) | UNKNOWN, сверить |
| Диалоги | Не открывал: Get Info, Design Preferences, Simulation Preferences, Orientation, Naming | Part Info, About, Shortcuts, Libraries, Attributes | PARTIAL |
| Язык | В оригинале один английский | EN/RU | Сверх оригинала |

### 1.2 Редактирование схемы

| Функция | Оригинал | У нас | Статус |
|---|---|---|---|
| Select (стрелка), рамочное выделение | Тулбар «стрелка» | Есть | DONE |
| Wire | Наклонная линия на тулбаре; ВИДЕЛ красные провода | Тянется из пина, junction, route as drawn, красные провода | DONE |
| Bus | Нужно проверить (меню Schematic, «Draw Bus») | Нет; поле ширины шины в модели есть (`model.ts:170`), UI нет | MISSING |
| Junction / «+» кнопки | ВИДЕЛ: тонкий и жирный «+» | Серые | MISSING |
| Text («A») | Есть | Есть | DONE |
| Имя цепи (signal name) | ВИДЕЛ: розовое X1, X2, Y2 у проводов | Есть | DONE (положение/шрифт сверить) |
| Копирование, вставка у курсора, дубликат, Delete | Есть | Есть | DONE |
| Undo/Redo | Есть (кнопка на тулбаре 2) | Есть, но клики по switch не попадают в историю | PARTIAL |
| Rotate / Mirror (Orientation) | ПО ПАМЯТИ: Orientation диалог | Есть rotation/mirror в модели; диалог «Landscape.» | PARTIAL |
| Move, drag сегментов, Alt-ступенька | Нужно сверить | Есть | DONE (сверить) |
| Get Info / Part Info | ПО ПАМЯТИ: поля ref, value, атрибуты | Диалог есть, X/Y только чтение | PARTIAL |
| Zoom: in/out/fit/normal/center | ВИДЕЛ: 4 иконки + 2 лупы | Есть | DONE |
| Magnify, Go To Selection, Find | Меню View | Заглушки | MISSING |
| Сетка | ВИДЕЛ: серые линии на листе | Show Grid | DONE |
| Скроллбары | ВИДЕЛ | Есть | DONE |
| Zap, Point | Меню Edit (из памяти) | Zap снимает выделение, Point это Select | UNKNOWN |

### 1.3 Библиотеки и модели деталей

Всего в 10 `.clf` по `public/catalog.json`: 523 детали.

| Библиотека | Деталей | Модель симуляции у нас | Статус |
|---|---|---|---|
| Simulation Gates.clf | 55 | Гейты AND/OR/XOR/NAND/NOR/XNOR, (k-Inv), O.C., NAND-16; проверка `check-parts.ts` | DONE |
| Simulation IO.clf | 34 | Switch, pushbutton, clock, probe, LED, 7-seg, hex display, ASCII, keyboard есть; **не** Glitch Detector, SetupHold Detector, Unknown Detector; SPDT/SPST часть | PARTIAL |
| Simulation Logic.clf | 60 | dff/latch/jk/t, reg, counter, shift, mux, decoder, adder, comparator есть; **не** One Shot, X-Gate, Resistor, Incrementer/Decrementer/Subtractor (проверить); многие варианты (wo/EN, n.i. RS, T.S.) частично | PARTIAL |
| 7400DEVS.CLF | 186 | 24 IC-поведения `74_xx` (00,02,04,08,10,20,30,32,86,73,74,85,138,139,151,153,157,161,174,175,244,374,273,283); остальное рисуется как `unknown`; детали состоят из PLA и вложенных схем | PARTIAL (около 13%) |
| CONNECT.CLF | 15 | Питание/земля/порты частично (const) | PARTIAL |
| PSEUDO.CLF | 19 | Земли, напряжения, Page Conn (Bus) | PARTIAL (Page Conn нужны для листов) |
| DemoLib.clf | 16 | 74_161, 74_164, 74LS160 PLA и др.; PLA нет | PARTIAL |
| MAKEPLD.CLF | 11 | Super REG, Super TSBuf нет | MISSING |
| DISCRETE.CLF | 104 | Аналоговая часть (R, C, диоды, транзисторы…) | MISSING |
| SPICE.CLF | 23 | Нужен SPICE-движок | MISSING |

Заметки:
- Символы в окне палитры берутся из оригинальных `.clf` (в `cct.ts` и `lwSymbols.ts`), хорошо.
- В библиотеке 7400DEVS есть дубли имён (`46LOGIC` x2, `74153 PLA` x2 и т. д.). Для импорта по именам нужны ключи по индексу.
- Пользовательские библиотеки (File > Open Library?) и создание детали (Symbol Editor) не реализованы.

### 1.4 Симуляция

| Функция | Оригинал | У нас | Статус |
|---|---|---|---|
| Живой switch/probe без Run | ВИДЕЛ: значения у probe и switch | Есть | DONE |
| Run/Pause/Step/Reset | Тулбар 2, меню Simulation | Есть | DONE |
| Ползунок скорости | ВИДЕЛ | Есть, 0.25-4x | PARTIAL (шкала оригинала неизвестна) |
| Состояния 0/1/X/Z | ПО ПАМЯТИ: 0,1,X,Z, ещё «unknown» detector | values.ts есть | PARTIAL (цвета 0/X/Z угаданы; красный 1 подтверждён) |
| Задержки | ПО ПАМЯТИ: задаются деталью (в нс) | Плоские 2 нс | PARTIAL |
| X на старте у триггеров | ПО ПАМЯТИ: да | Нет | MISSING |
| Неустойчивость/осцилляция | ПО ПАМЯТИ: сообщение | Лимит 250 000 событий молча | MISSING |
| Open collector / pull-up | ПО ПАМЯТИ: есть | Нет pull-up | MISSING |
| Setup/Hold, Glitch, Unknown detector | В Simulation IO.clf | Нет | MISSING |
| Тестовые векторы (запись/воспроизведение) | ПО ПАМЯТИ: Simulation > Test Vectors/ Signal generators | Нет | MISSING |
| Память RAM/ROM (загрузка/сохранение содержимого) | ПО ПАМЯТИ: есть, Part Info > Memory | Тип в модели, UI нет | MISSING |
| PLA/PLD (MAKEPLD, 7400DEVS) | Есть | Нет | MISSING |
| Аналог (SPICE) | DISCRETE.CLF, SPICE.CLF | Нет | MISSING |
| Редактирование во время Run | ПО ПАМЯТИ: в оригинале ограничено, проверить | Блокируется в Run, в паузе нет | UNKNOWN |

### 1.5 Timing / анализ

| Функция | Оригинал | У нас | Статус |
|---|---|---|---|
| Окно Timing, закреплено снизу | ВИДЕЛ | Есть | DONE |
| Имена слева (белое на чёрном) | ВИДЕЛ | Есть | DONE (сверить цвета) |
| Линейка (200…1000) | ВИДЕЛ | Есть | DONE |
| Добавление сигнала в Timing | ПО ПАМЯТИ: выбор провода + кнопка/меню | Есть (signalIds) | PARTIAL |
| Zoom in/out/fit по времени | Тулбар 2 | Есть | DONE |
| Курсоры, измерения, экспорт | ПО ПАМЯТИ | Нет | MISSING |
| Шинные сигналы в Timing | ПО ПАМЯТИ | Нет | MISSING |
| Цвета дорожек | ВИДЕЛ: красный участок у y1 | Есть цвета по уровню | PARTIAL |

### 1.6 Форматы файлов

| Функция | Оригинал | У нас | Статус |
|---|---|---|---|
| Открыть .cct | Родной | Импорт (`cct.ts`), диалект F406 | PARTIAL (диалекты других версий, иерархия, шины не разобраны) |
| Сохранить .cct | Родной | Экспорт; в LW не проверен на реальных схемах | PARTIAL (нет rotation/mirror, шин, иерархии, деталей без символа в .clf) |
| .lwlab | Наш формат (цвета и т. п.) | Есть | DONE (сверх оригинала) |
| .clf библиотеки | Читают LW | Читаются на этапе сборки, в `catalog.json` | PARTIAL (нет рантайм-загрузки пользовательских .clf) |
| Сохранение трасс Timing, test vectors | ПО ПАМЯТИ | Нет | MISSING |
| SVG/PNG | Нет в оригинале | Есть | Сверх оригинала |

### 1.7 Иерархия и подсхемы

| Функция | Оригинал | У нас | Статус |
|---|---|---|---|
| Вложенные схемы (Push Into / Pop Up) | ПО ПАМЯТИ: Schematic menu | Заглушки | MISSING |
| Создание детали из схемы (Symbol, Naming and Packaging) | ПО ПАМЯТИ | Нет | MISSING |
| Редактор символов | ПО ПАМЯТИ | Нет | MISSING |
| Несколько листов (Pages, Page Conn) | ВИДЕЛ: рамка с зонами 2,3,4; View > Pages | В модели `sheets[]`, UI нет | MISSING |
| Ports (In/Out/Bidir) | CONNECT.CLF | Детали есть, связей между уровнями нет | MISSING |

### 1.8 Печать и экспорт

| Функция | У нас | Статус |
|---|---|---|
| Print | `window.print` | PARTIAL |
| Print Setup, масштаб, колонтитулы, рамка | Заглушка | MISSING |
| Экспорт диаграммы Timing | Нет | MISSING |
| Copy as picture / в буфер | Нет | MISSING |

## 2. Бэклог

Размеры: S (до 1 дня), M (2-4 дня), L (неделя и более).

### P0: «работает как LogicWorks»
| # | Эпик | Размер | Зависит от |
|---|---|---|---|
| 1 | **Закончить аудит оригинала** (меню, диалоги, тултипы, контекстные меню, wire/bus/junction) | S | нужен доступ к окну (раздел 3) |
| 2 | **Каркас меню как в оригинале**: Schematic вместо Options, состав File/Edit/View/Simulation/Window/Help, тултипы тулбаров, убрать заглушки | M | 1 |
| 3 | **Кнопки тулбара 2**: Wizard, Fix-up, Probe, Unknown, ◇ × =, «человечки», поле «9» | M | 1 |
| 4 | **Модель сима**: X на старте, задержки по детали, неустойчивость, pull-up, лимит событий с сообщением | M | |
| 5 | **Покрытие моделей**: все Simulation Logic/IO (One Shot, X-Gate, детекторы, SPST/SPDT, инкрементеры) и 74xx из 7400DEVS (минимум 74_xx из популярных) | L | 4 |
| 6 | **Bus**: рисование, ширина, bus tap/breakout, Timing для шин | L | 2 |
| 7 | **Несколько листов и рамка**: Pages, Page Conn, зоны 1…N, Sheet Size/Border wizard | L | |
| 8 | **Иерархия**: Naming and Packaging, Push Into/Pop Up, Sub-circuit, Ports | L | 6, 7 |
| 9 | **Корректный .cct экспорт**: проверка в настоящем LogicWorks, rotation/mirror, шины, иерархия, детали без символа | L | 6, 8 |
| 10 | **Undo для switch, паузы-редактирование по оригиналу** | S | 1 |

### P1
| # | Эпик | Размер | Зависит от |
|---|---|---|---|
| 11 | Тестовые векторы и запись сигналов | M | 4 |
| 12 | Timing: курсоры, измерения, шины, экспорт | M | 6 |
| 13 | RAM/ROM: загрузка/сохранение содержимого, Part Info Memory | M | 5 |
| 14 | Part Info/Get Info как в оригинале (атрибуты, Design Attributes, редактирование X/Y) | M | 1 |
| 15 | Find, Go To Selection, Magnify, Recent Files | S | |
| 16 | Подписи деталей: перенос, настраиваемое положение | M | |
| 17 | Несколько документов (MDI), Window > Cascade/Tile/список | M | |
| 18 | Рантайм-загрузка пользовательских .clf, дубли имён по индексу | M | 5 |
| 19 | Print Setup, экспорт Timing, печать с рамкой | M | 7 |
| 20 | Справка (Help Contents) | S | |

### P2
| # | Эпик | Размер | Зависит от |
|---|---|---|---|
| 21 | PLA/PLD (7400DEVS, MAKEPLD) | L | 5 |
| 22 | Редактор символов | L | 8 |
| 23 | Аналоговая часть: DISCRETE, SPICE | L (отдельный движок) | |
| 24 | Производительность: не клонировать проект на каждое изменение | M | |
| 25 | Windows-сборка, web-версия | M | |
| 26 | Перевод названий деталей и ошибок | S | |

## 3. Вопросы пользователю

1. Вернуть Parallels на текущий Space (выйти из полноэкранного режима) или подтвердить full control, чтобы я мог открыть меню и диалоги оригинала?
2. Нужна ли аналоговая часть (SPICE, DISCRETE: 127 деталей)? Это отдельный движок.
3. Нужна ли PLA/PLD (7400DEVS: 186 деталей, MAKEPLD)? Или достаточно перечня 74xx через поведения?
4. Нужен ли точный .cct round trip с настоящим LogicWorks (после сохранения у нас открывается в LW), или импорт достаточен?
5. Оставляем ли сверх-оригинальное (RU, SVG/PNG, цвета проводов, .lwlab)? Меню Options придётся убрать или спрятать.
6. Редактирование на паузе: запрещать или разрешать (в оригинале не проверено)?
7. Какие версии .cct поддерживать, кроме F406? Есть ли образцы старых версий?
8. Какой уровень 100%: бинарно совместимые задержки каждой детали или логически эквивалентное поведение?

## 4. Оценка покрытия (грубо, 0-100%)

| Область | % | Комментарий |
|---|---|---|
| UI chrome | 55 | Внешний вид близок; меню не совпадают (Options вместо Schematic), много заглушек, нет MDI, рамки листа |
| Редактирование схемы | 60 | Провода, выделение, копирование, зум есть; нет шин, junction-кнопок, Orientation, Find |
| Библиотеки и модели | 35 | Gates, IO и базовая логика есть; 7400DEVS ~13%, аналог и PLD нет |
| Движок симуляции | 50 | Событийная 0/1/X/Z, но плоские задержки, нет pull-up и X на старте |
| Timing/анализ | 45 | Дорожки, зум, линейка; нет курсоров, шин, test vectors |
| Форматы файлов | 50 | Импорт F406 хорошо; экспорт не проверен в LW |
| Иерархия/подсхемы | 5 | Заглушки |
| Печать/экспорт | 20 | Системная печать, SVG/PNG |
| **Итого (среднее)** | **около 40** | |

Оценки по оригиналу занижены/завышены в тех местах, где отмечено «ПО ПАМЯТИ». Их надо проверить после доступа к окну (вопрос 1).
