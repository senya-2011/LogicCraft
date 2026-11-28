import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'ru';

const RU: Record<string, string> = {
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
  'Timing: zoom in': 'Timing: приблизить', 'Timing: zoom out': 'Timing: отдалить', 'Timing: show all': 'Timing: показать всё', 'S&top': '&Стоп',
  'Color Wires by Signal Level': 'Красить провода по уровню сигнала',
  '&Simulation': '&Симуляция', '&Run': '&Запуск', '&Pause': '&Пауза', '&Step': '&Шаг', 'Re&set': '&Сброс', '&Faster': '&Быстрее', 'S&lower': '&Медленнее',
  'Delete branch to junction': 'Удалить участок до узла', 'Delete entire wire': 'Удалить весь провод', 'Wire color': 'Цвет провода', 'Automatic color': 'Авто-цвет', 'Whole net': 'Вся цепь',
  'OK': 'ОК', 'Cancel': 'Отмена', 'Apply': 'Применить', 'Close': 'Закрыть',
  'About LogicCraft': 'О программе LogicCraft', 'Add Text': 'Добавить текст', 'Description': 'Описание', 'Design Attributes': 'Атрибуты проекта', 'Designer': 'Разработчик',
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
  if (saved === 'ru' || saved === 'en') lang = saved;
  else if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ru')) lang = 'ru';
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
