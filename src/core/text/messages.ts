import { getLang } from '../../i18n';

/** Russian versions of the messages of the circuit text compiler (the core produces English text). */
export function trText(line: string): string {
  if (getLang() !== 'ru') return line;
  const rules: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/^unexpected character "(.*)"$/, (m) => `неожиданный символ «${m[1]}»`],
    [/^the expression ends too early$/, () => 'выражение закончилось слишком рано'],
    [/^only 0 and 1 are numbers here, not (.*)$/, (m) => `числами могут быть только 0 и 1, а не ${m[1]}`],
    [/^unexpected "(.*)"$/, (m) => `неожиданный символ «${m[1]}»`],
    [/^"\)" is missing$/, () => 'не хватает «)»'],
    [/^"(.*)" is declared twice$/, (m) => `«${m[1]}» объявлено дважды`],
    [/^cannot read "(.*)" in the (.*) line$/, (m) => `не удаётся прочитать «${m[1]}» в строке ${m[2]}`],
    [/^cannot read the line "(.*)"$/, (m) => `не удаётся прочитать строку «${m[1]}»`],
    [/^(.*) takes exactly one argument$/, (m) => `${m[1]} принимает ровно один аргумент`],
    [/^(.*) needs arguments$/, (m) => `${m[1]} требует аргументы`],
    [/^the signal "(.*)" is never defined$/, (m) => `сигнал «${m[1]}» нигде не определён`],
    [/^"(.*)" is defined by itself$/, (m) => `«${m[1]}» определён через самого себя`],
    [/^the output "(.*)" is never defined$/, (m) => `выход «${m[1]}» нигде не определён`],
    [/^the circuit has no inputs and no outputs$/, () => 'в схеме нет ни входов, ни выходов'],
    [/^(.*) \((.*)\) cannot be written as text and was skipped$/, (m) => `${m[1]} (${m[2]}) нельзя записать текстом, деталь пропущена`],
  ];
  for (const [re, f] of rules) {
    const m = line.match(re);
    if (m) return f(m);
  }
  return line;
}
