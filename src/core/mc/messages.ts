import { getLang } from '../../i18n';

/** Russian versions of the messages of the Minecraft export (the core produces English text). */
export function trMc(line: string): string {
  if (getLang() !== 'ru') return line;
  let m: RegExpMatchArray | null;
  if ((m = line.match(/^(.*): an unconnected pin is treated as 0$/))) return `${m[1]}: неподключённый вывод считается нулём`;
  if ((m = line.match(/^(.*): unknown part "(.*)"$/))) return `${m[1]}: неизвестная деталь «${m[2]}»`;
  if ((m = line.match(/^(.*) \((.*)\): this kind of part cannot be built from redstone yet$/))) return `${m[1]} (${m[2]}): такую деталь пока нельзя построить из редстоуна`;
  if ((m = line.match(/^two outputs drive the same wire \((.*) and (.*)\)$/))) return `два выхода подключены к одному проводу (${m[1]} и ${m[2]})`;
  if (line.startsWith('The sheet has no switches')) return 'На листе нет переключателей, кнопок или пробников: строить нечего.';
  if ((m = line.match(/^The circuit could not be routed \((.*)\)\. Try a smaller circuit\.$/))) return `Не удалось проложить провода (${m[1]}). Попробуйте схему поменьше.`;
  if (line.startsWith('The build is very large')) return 'Постройка очень большая, поэтому пустота в файл не записана: ставьте её на пустом месте (ничего не расчищается).';
  return line;
}
