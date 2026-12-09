import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'ru';

const RU: Record<string, string> = {
  'Dock left': 'Прижать к левому краю',
  'Dock right': 'Прижать к правому краю',
  'Maximize': 'Развернуть',
  'Restore': 'Восстановить',
  'The text or the inputs were changed: press ▶ to simulate again.': 'Текст или входы изменены: нажмите ▶, чтобы пересчитать.',
  'No inputs yet: write in a, b': 'Входов пока нет: напишите in a, b',
  'The text was changed: press ▶ to simulate again.': 'Текст изменён: нажмите ▶, чтобы пересчитать.',
  'Press ▶ to simulate.': 'Нажмите ▶, чтобы запустить симуляцию.',
  'Simulating...': 'Считаю...',
  'Stop': 'Остановить',
  'Run the simulation': 'Запустить симуляцию',
  'Open text...': 'Открыть текст...',
  'Schematic': 'Схема',
  'Export': 'Экспорт',
  'C&ode': '&Код',
  '&Circuit Code Editor...': '&Редактор кода схем...',
  'Code &Reference...': '&Справка по коду...',
  'Circuit code': 'Код схемы',
  'Te&xt': 'Те&кст',
  '&Circuit Text Editor...': '&Текстовый редактор схем...',
  'Text &Reference...': '&Справка по тексту...',
  'Insert the example': 'Вставить пример',
  'Export .lcraft': 'Экспорт .lcraft',
  'Export .cct': 'Экспорт .cct',
  'Title of the circuit (optional).': 'Название схемы (необязательно).',
  'Switches: the inputs. "in a = 1" starts on.': 'Переключатели: входы. "in a = 1" — сразу включён.',
  'A push button (on only while pressed).': 'Кнопка (включена, только пока нажата).',
  'Probes (lamps): the outputs. Every output must be defined.': 'Пробы (лампы): выходы. Каждый выход должен быть определён.',
  'Defines the signal y. Any name: letters, digits, _ . [ ].': 'Определяет сигнал y. Имя: буквы, цифры, _ . [ ].',
  'Declares the output y and defines it at once.': 'Объявляет выход y и сразу определяет его.',
  'NOT, AND, XOR, OR. Strongest first: ~  &  ^  |. Use ( ) to group.': 'НЕ, И, исключающее ИЛИ, ИЛИ. Приоритет по убыванию: ~  &  ^  |. Скобки ( ) группируют.',
  'Functions with any number of arguments.': 'Функции с любым числом аргументов.',
  'The same gates with an inverted output.': 'Те же вентили с инверсным выходом.',
  'Inverter and buffer (one argument).': 'Инвертор и буфер (один аргумент).',
  'Constants: ground and +5V.': 'Константы: земля и +5V.',
  'A signal may be used before it is defined: this is how latches (loops) are written.': 'Сигнал можно использовать до его определения: так пишутся защёлки (петли).',
  'Comment to the end of the line. A statement may continue on the next line while ( is open.': 'Комментарий до конца строки. Выражение может продолжаться на следующей строке, пока скобка ( открыта.',
  'Circuit &Text Editor...': 'Текстовый редактор схем...',
  'Circuit text': 'Текст схемы',
  'From this sheet': 'Из этого листа',
  'Save text...': 'Сохранить текст...',
  'Draw on this sheet': 'Нарисовать на этом листе',
  'Draw in a new tab': 'Нарисовать в новой вкладке',
  'Simulation': 'Симуляция',
  'Inputs (click to switch)': 'Входы (нажмите, чтобы переключить)',
  'Outputs': 'Выходы',
  'NOR cells for Minecraft (before optimising)': 'NOR-ячеек для Minecraft (до оптимизации)',
  'The circuit does not settle (it oscillates).': 'Схема не успокаивается (колеблется).',
  'Fix the errors to simulate.': 'Исправьте ошибки, чтобы запустить симуляцию.',
  'Export to Minecraft (redstone)...': 'Экспорт в Minecraft (редстоун)...',
  'Export to Minecraft': 'Экспорт в Minecraft',
  'Part': 'Деталь',
  'Pins': 'Выводы',
  'Redo': 'Повторить',
  'Undo': 'Отменить',
  'Size': 'Размер',
  'Pins of a part with a circuit inside cannot be added or removed': 'У детали со схемой внутри нельзя добавлять и удалять выводы (они связаны с портами)',
  'Pins of a part with a circuit inside cannot be renamed': 'У детали со схемой внутри нельзя переименовывать выводы (имя связано с портом)',
  'A pin has no name': 'У вывода нет имени',
  'Fit': 'Вписать',
  'Edit &Symbol…': 'Редактировать &символ…',
  'Symbol Editor': 'Редактор символа',
  'Edit symbol…': 'Редактировать символ…',
  'Symbol': 'Символ',
  'Auto symbol': 'Автосимвол',
  'Duplicate': 'Дублировать',
  'Bring forward': 'Выше',
  'Send back': 'Ниже',
  'Inverted (bubble)': 'Инверсия (кружок)',
  'Clock (triangle)': 'Такт (треугольник)',
  'Hide the name': 'Скрыть имя',
  'Corner radius': 'Скругление',
  'Radius': 'Радиус',
  'From °': 'От °',
  'To °': 'До °',
  'Closed': 'Замкнуть',
  'Font': 'Шрифт',
  'Colour': 'Цвет',
  'Left': 'Слева',
  'Centre': 'По центру',
  'Right': 'Справа',
  'Shape': 'Фигура',
  'Pin': 'Вывод',
  'Direction': 'Направление',
  'None': 'Нет',
  'Width': 'Толщина',
  'Select / move': 'Выбор / перемещение',
  'Line': 'Линия',
  'Rectangle': 'Прямоугольник',
  'Ellipse / circle': 'Эллипс / круг',
  'Polygon / polyline (click points, double-click or Enter to finish)': 'Многоугольник (клики по точкам, двойной клик или Enter — готово)',
  'Pin (click where the wire attaches)': 'Вывод (клик там, где присоединяется провод)',
  'Arc (drag from the centre, set the angles on the right)': 'Дуга (тяните от центра, углы справа)',
  'Redraw as a plain box with the pins on the sides': 'Перерисовать простым прямоугольником с выводами по бокам',
  'Tools: V select, L line, R rectangle, E ellipse, A arc, P polygon, T text, N pin. Delete removes, arrows move, Ctrl+Z undo.': 'Инструменты: V выбор, L линия, R прямоугольник, E эллипс, A дуга, P многоугольник, T текст, N вывод. Delete удаляет, стрелки двигают, Ctrl+Z отмена.',
  // menus
  '&File': '&Файл', '&New': '&Новый', '&Open...': '&Открыть...', '&Import LogicCraft .cct...': '&Импорт .cct LogicCraft...',
  '&Close': '&Закрыть', '&Save': '&Сохранить', 'Save &As...': 'Сохранить &как...', '&Revert': '&Вернуть', 'Export SVG...': 'Экспорт SVG...',
  'Export PNG...': 'Экспорт PNG...', '&Print...': '&Печать...', 'P&rint Setup...': 'Параметры п&ечати...', 'Recent File': 'Недавние файлы', 'E&xit': '&Выход',
  '&Edit': '&Правка', '&Undo': '&Отменить', '&Redo': '&Повторить', 'Cu&t': '&Вырезать', '&Copy': '&Копировать', '&Paste': '&Вставить', '&Delete': '&Удалить',
  'Du&plicate': 'Дублировать', 'Select &All': 'Выделить &всё', '&Text': '&Текст', 'Draw &Signal': 'Рисовать &сигнал', 'Draw &Bus': 'Рисовать &шину', '&Zap': '&Zap', 'P&oint': 'Т&очка',
  '&View': '&Вид', '&Drawing Toolbar': '&Панель рисования', '&Status Bar': '&Строка состояния', '&Parts Palette': '&Палитра деталей', 'Browser': 'Обозреватель',
  'Normal Size': 'Обычный размер', 'Reduce to Fit': 'Вписать в окно', 'Zoom In': 'Увеличить', 'Zoom Out': 'Уменьшить', 'Magnify': 'Лупа', '&Go To Selection': '&К выделению',
  'Find...': 'Найти...', '&Center in Page': '&По центру листа', 'Pages...': 'Страницы...', 'Design Pre&ferences...': 'Н&астройки проекта...', 'Import Sheet Info...': 'Импорт данных листа...',
  'Sheet Size Wizard...': 'Мастер размера листа...', 'Border Wizard...': 'Мастер рамки...', 'Hierarchy Wizard...': 'Мастер иерархии...',
  '&Options': '&Параметры', '&Orientation...': '&Ориентация...', 'Get &Info...': '&Свойства...', '&New Breakout...': '&Новый разветвитель...', 'Design Attributes...': 'Атрибуты проекта...',
  'Define Attribute Fields...': 'Поля атрибутов...', 'Push Into': 'Войти внутрь', 'Pop &Up': 'Выйти &наверх', 'Naming and Packaging': 'Имена и корпуса', 'Part Type': 'Тип детали',
  'Sub-circuit': 'Подсхема', 'Show Grid': 'Показать сетку', 'Show Pin Names': 'Показать имена выводов',
  '&Window': '&Окно', '&Cascade': '&Каскад', '&Tile': '&Мозаика', '&Timing Window': '&Окно Timing', '&Help': '&Справка', '&About LogicCraft...': '&О программе LogicCraft...',
  'LogicCraft &Website': 'Сайт &LogicCraft', '&GitHub Repository': 'Репозиторий &GitHub', 'Report an &Issue...': 'Сообщить об &ошибке...',
  'Keyboard Shortcuts...': 'Горячие клавиши...', 'Library Folder...': 'Папка библиотек...',
  // toolbar
  'New circuit': 'Новая схема', 'Open circuit': 'Открыть схему', 'Save circuit': 'Сохранить схему', 'Print': 'Печать', 'Cut': 'Вырезать', 'Copy': 'Копировать', 'Paste': 'Вставить',
  'Paste special': 'Специальная вставка', 'Help': 'Справка', 'Zoom in': 'Увеличить', 'Zoom out': 'Уменьшить', 'Select': 'Выбор', 'Draw wire': 'Провод', 'Text': 'Текст',
  'Add junction': 'Добавить узел', 'Add bus tap': 'Отвод шины', 'Reduce to fit': 'Вписать в окно', 'Normal size': 'Обычный размер', 'Center in page': 'По центру листа',
  'Page setup': 'Параметры страницы', 'Pin information': 'Информация о выводе', 'Libraries': 'Библиотеки', 'Schematic wizard': 'Мастер схем', 'Fix-up': 'Исправление',
  'Probe': 'Пробник', 'Unknown values': 'Неизвестные значения', 'Run / stop simulation': 'Запуск / остановка', 'Reset simulation': 'Сброс симуляции', 'Delete': 'Удалить',
  'Junction': 'Узел', 'No connect': 'Нет соединения', 'Equal': 'Равно', 'Single step': 'Один шаг', 'Pause': 'Пауза', 'Simulation speed': 'Скорость симуляции',
  // context menu
  'Properties': 'Свойства', 'Rotate (R)': 'Повернуть (R)', 'Mirror (M)': 'Отразить (M)', 'Net name...': 'Имя цепи...', 'Add to timing': 'Добавить в Timing',
  'Select all': 'Выделить всё', 'Fit to window': 'Вписать в окно',
  // timing / status
  'all': 'все', 'clear': 'очистить', 'Show all signals': 'Показать все сигналы', 'Clear traces': 'Очистить графики', 'Remove from timing': 'Убрать из Timing',
  'Ready': 'Готово', 'Simulating': 'Симуляция', 'Paused': 'Пауза', 'Stopped': 'Остановлено', 'Drag to resize': 'Потяните, чтобы изменить размер',
  // messages
  'Stop the simulation to edit the circuit': 'Остановите симуляцию, чтобы править схему', 'Copied': 'Скопировано', 'SVG exported': 'SVG экспортирован', 'PNG exported': 'PNG экспортирован',
  'Import failed': 'Ошибка импорта', 'Open failed': 'Ошибка открытия', 'Save failed': 'Ошибка сохранения', 'Print failed': 'Ошибка печати',
  'Click a pin to start a wire; click corners, Enter to finish': 'Клик по выводу — начало провода; клики — изгибы, Enter — завершить',
  'Click the page to place text': 'Кликните по листу, чтобы поставить текст',
  'Wire: drag to a pin or click to add bends; double-click or Enter to finish': 'Провод: тяните к выводу или кликайте для изгибов; двойной клик или Enter — завершить',
  'Language': 'Язык',
  'Unstable': 'Неустойчиво',
  'Add to timing automatically': 'Автодобавление в Timing', 'Add signals to timing': 'Добавить сигналы в Timing', 'Zap (delete)': 'Zap (удалить)', 'Signal probe': 'Пробник сигнала', 'Clear unknowns': 'Очистить неизвестные', 'Unknown values cleared where possible': 'Неизвестные значения очищены, где возможно', 'No signal there': 'Здесь нет сигнала',
  '&Import LogicWorks .cct...': '&Импорт .cct LogicWorks...', 'Export LogicWorks .cct...': 'Экспорт .cct LogicWorks...', '&Simulation Toolbar': '&Панель симуляции', 'Status &Bar': 'Строка &состояния', 'Sche&matic': 'С&хема', 'Si&mulation': 'Си&муляция',
  'Design &Preferences...': '&Настройки проекта...', 'Sheet Size...': 'Размер листа...', 'Single Step': 'Один шаг', 'Reset Simulation': 'Сбросить симуляцию', 'Clear Unknowns': 'Очистить неизвестные',
  'Simulation Params...': 'Параметры симуляции...', 'Add to Timing': 'Добавить в Timing', 'Add Automatically': 'Добавлять автоматически', 'Add as Group': 'Добавить группой', 'Stick Signals...': 'Закрепить сигналы...',
  'Import Timing...': 'Импорт Timing...', 'Export Timing...': 'Экспорт Timing...', 'Print Timing...': 'Печать Timing...', 'Timing Print Setup...': 'Параметры печати Timing...', 'PROM/RAM/PLA Wizard': 'Мастер PROM/RAM/PLA',
  'Faster': 'Быстрее', 'Slower': 'Медленнее', '1 Circuit': '1 Схема', 'LogicWorks &Online': 'LogicWorks в &интернете', 'Technical &Support': 'Тех&поддержка', 
  'Attach Sub-circuit...': 'Подключить подсхему...', 'Detach Sub-circuit...': 'Отсоединить подсхему...', 'Discard Sub-circuit...': 'Удалить подсхему...', 'Draw Bus': 'Рисовать шину', 'Zap': 'Zap', 'New Breakout...': 'Новый разветвитель...',

  'Not implemented yet (see docs/TASKS.md).': 'Ещё не реализовано (см. docs/TASKS.md).', 'Rotate 90°': 'Повернуть на 90°', 'Mirror': 'Отразить', 'Applies to the selected parts.': 'Действует на выбранные детали.', 'Select something first': 'Сначала выделите что-нибудь', 'Select a wire first': 'Сначала выберите провод',
  'Timing: zoom in': 'Timing: приблизить', 'Timing: zoom out': 'Timing: отдалить', 'Timing: show all': 'Timing: показать всё', 'S&top': '&Стоп',
  'Color Wires by Signal Level': 'Красить провода по уровню сигнала',
  '&Simulation': '&Симуляция', '&Run': '&Запуск', '&Pause': '&Пауза', '&Step': '&Шаг', 'Re&set': '&Сброс', '&Faster': '&Быстрее', 'S&lower': '&Медленнее',
  'Delete branch to junction': 'Удалить участок до узла', 'Delete entire wire': 'Удалить весь провод', 'Wire color': 'Цвет провода', 'Automatic color': 'Авто-цвет', 'Whole net': 'Вся цепь',
  'OK': 'ОК', 'Cancel': 'Отмена', 'Apply': 'Применить', 'Close': 'Закрыть',
  'About LogicCraft': 'О программе LogicCraft', 'Add Text': 'Добавить текст', 'Description': 'Описание', 'Design Attributes': 'Атрибуты проекта', 'Designer': 'Разработчик',
  'Appearance': 'Вид', 'Size, %': 'Размер, %', 'Fill': 'Заливка', 'Outline': 'Контур', 'Display color': 'Цвет индикации', 'Default': 'По умолч.', 'Defaults are used in exported .cct files': 'В экспортируемом .cct используются стандартные размер и цвета', 'Recent Files': 'Недавние файлы',
  'Version': 'Версия', 'New version available': 'Доступна новая версия', 'Download': 'Скачать', 'You have the latest version': 'У вас последняя версия', 'Right-click: remove from recent': 'ПКМ: убрать из недавних', 'Remove from recent': 'Убрать из недавних', 'Clear recent files': 'Очистить список недавних',
  'Other platforms': 'Другие платформы', 'Update available': 'Доступно обновление', 'Current version': 'Текущая версия', 'Download for': 'Скачать для', 'All releases': 'Все релизы', 'Download app': 'Скачать приложение', 'Latest release': 'Последний релиз',
  'New Part from &Circuit...': 'Новая деталь из &схемы...', '&Libraries...': '&Библиотеки...', 'New Part from Circuit': 'Новая деталь из схемы', 'Library': 'Библиотека', 'New library…': 'Новая библиотека…', 'Library name': 'Имя библиотеки',
  'Pins (from the Port parts)': 'Выводы (по деталям Port)', 'input (left)': 'вход (слева)', 'output (right)': 'выход (справа)', 'bidirectional (right)': 'двунаправленный (справа)', 'No ports yet': 'Портов пока нет',
  'No libraries yet': 'Библиотек пока нет', 'New…': 'Создать…', 'Import…': 'Импорт…', 'Open inside': 'Открыть внутри', 'Export .lclib…': 'Экспорт .lclib…', 'Delete library': 'Удалить библиотеку',
  'Projects that already use its parts keep working.': 'Проекты, где уже стоят её детали, продолжат работать.', 'No parts. Draw a circuit with Port parts and use Schematic → New Part from Circuit.': 'Деталей нет. Нарисуйте схему с деталями Port и выберите Schematic → New Part from Circuit.',
  'Create a library or import a .lclib file.': 'Создайте библиотеку или импортируйте файл .lclib.', 'Added': 'Добавлено', 'Already installed (same content)': 'Уже установлены (то же содержимое)', 'Added as a separate version (different content)': 'Добавлены отдельной версией (содержимое отличается)',
  'Push &Into': 'Войти &внутрь', '&Expand Sub-circuit': '&Развернуть деталь в схему', '&Detach Sub-circuit': '&Отвязать экземпляр', 'Leave the part': 'Выход из детали', 'Discard changes': 'Отбросить изменения', 'Copy for this instance': 'Копия для этого экземпляра', 'Update everywhere': 'Обновить везде',
  'The circuit inside the part was changed.': 'Схема внутри детали изменена.', 'Update the part everywhere (all copies and the library), or keep the change only for this instance as a separate copy?': 'Обновить деталь везде (все копии и библиотеку) или оставить изменение только для этого экземпляра отдельной копией?',
  'Expand into circuit': 'Развернуть в схему', 'Inside': 'Внутри',
  'Include Libraries in Saved Files': 'Включать библиотеки в сохраняемые файлы', 'Libraries needed': 'Нужны библиотеки', 'Open anyway': 'Открыть всё равно', 'Import library…': 'Импорт библиотеки…',
  'This project uses libraries that are not installed. Add them first (File with the .lclib extension), otherwise the parts from them are drawn but do nothing:': 'Проект использует библиотеки, которых нет. Сначала добавьте их (файл .lclib), иначе их детали будут нарисованы, но не будут работать:',
  'The circuit has no ports yet.': 'В схеме пока нет портов.', 'Ports are the inputs and outputs of the new part.': 'Порты — это входы и выходы новой детали.',
  'Make ports from switches, probes and LEDs': 'Сделать порты из переключателей, проб и светодиодов', 'Switches become inputs, probes and LEDs become outputs (named after their wires). You can rename them afterwards.': 'Переключатели станут входами, пробы и светодиоды выходами (с именами их проводов). Потом имена можно поменять.',
  'Or add them by hand: palette → library "Ports" → Port In / Port Out; double-click a port and set its name.': 'Или добавьте вручную: палитра → библиотека «Ports» → Port In / Port Out; двойной клик по порту → задайте имя.',
  'Create': 'Создать', 'To make a part: draw a circuit with Port In / Port Out parts, then Schematic → New Part from Circuit… (it can create the library for you).': 'Чтобы сделать деталь: нарисуйте схему с деталями Port In / Port Out, затем Schematic → New Part from Circuit… (библиотеку оно создаст само).',
  'Port name': 'Имя порта',
  'Libraries…': 'Библиотеки…',
  'Show the name next to the part': 'Показывать имя рядом с деталью',
  'Frequency Hz': 'Частота, Гц', 'Keyboard Shortcuts': 'Горячие клавиши', 'Library Folder': 'Папка библиотек', 'Name': 'Имя', 'Orientation': 'Ориентация', 'Part Info': 'Свойства детали',
  'Reference': 'Обозначение', 'Signal Name': 'Имя сигнала', 'Type': 'Тип', 'Value': 'Значение', 'Value / label': 'Значение / метка',
  'Import LogicCraft': 'Импорт LogicCraft', 'Print Setup': 'Параметры печати', 'Page': 'Страница', 'Get Info': 'Свойства', 'Options': 'Параметры',
  'Use the system print dialog from File > Print.': 'Используйте системный диалог печати: Файл > Печать.', 'No recent files.': 'Нет недавних файлов.', 'Landscape.': 'Альбомная.',
  'Select a part first.': 'Сначала выберите деталь.', 'This option is available for sub-circuits.': 'Эта функция доступна для подсхем.',

  'Discard unsaved changes?': 'Отбросить несохранённые изменения?',
};

let lang: Lang = 'en';
try {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('lc.lang') : null;
  if (saved === 'ru' || saved === 'en') lang = saved; // otherwise English (no guessing from the browser language)
} catch { /* storage unavailable */ }

const listeners = new Set<() => void>();

export function getLang(): Lang {
  return lang;
}

export function setLang(next: Lang): void {
  lang = next;
  try { localStorage.setItem('lc.lang', next); } catch { /* ignore */ }
  try { document.documentElement.lang = next; } catch { /* ignore */ }
  listeners.forEach((l) => l());
}

/** Translate an English UI string; unknown strings stay as they are. */
export function t(en: string): string {
  return lang === 'ru' ? RU[en] ?? en : en;
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => lang,
  );
}
