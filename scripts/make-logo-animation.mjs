// Генерирует анимированный логотип: сигнал идёт по схеме NOT + OR -> AND -> лампочка.
//   node scripts/make-logo-animation.mjs
// Результат:
//   branding/logo-animated.svg   самостоятельный SVG (надпись встроена), его можно вставлять в README и сайт;
//   index.html                   между маркерами <!--LC-SPLASH--> обновляется заставка загрузки.
// Геометрия совпадает с branding/logo-source.png (холст 1254x1254).
import { readFileSync, writeFileSync } from 'node:fs';

const T = 2.8; // длительность цикла, с

// [начало, конец] появления сигнала на проводе, в % цикла
const FLOW = {
  in1: [2, 12], // вход инвертора: 0 (синий)
  in2a: [2, 12], // вход OR: 0 (синий)
  in2b: [2, 12], // вход OR: 1 (красный)
  inv: [16, 28], // выход инвертора: 1
  or: [22, 34], // выход OR: 1
  out: [42, 52], // выход AND: 1
};
const LAMP = [54, 60];

const WIRES = {
  in1: { d: 'M130 319 H264', color: '#2563eb' },
  in2a: { d: 'M130 663 H295', color: '#2563eb' },
  in2b: { d: 'M130 758 H295', color: '#2563eb' },
  inv: { d: 'M530 319 H644 Q680 319 680 355 V404 Q680 440 716 440 H742', color: '#ef2b1f' },
  or: { d: 'M545 700 H644 Q680 700 680 664 V626 Q680 590 716 590 H742', color: '#ef2b1f' },
  out: { d: 'M1000 516 H1052', color: '#ef2b1f' },
};
WIRES.in2b.color = '#ef2b1f'; // во второй вход OR идёт 1

function css(prefix) {
  const k = (name, [a, b]) =>
    `@keyframes ${prefix}-${name}{0%,${a}%{opacity:0;stroke-dashoffset:1}${a + 0.01}%{opacity:1;stroke-dashoffset:1}${b}%,92%{opacity:1;stroke-dashoffset:0}97%{opacity:0;stroke-dashoffset:0}97.01%,100%{opacity:0;stroke-dashoffset:1}}`;
  const lamp = (name, from, to) =>
    `@keyframes ${prefix}-${name}{0%,${LAMP[0]}%{${from}}${LAMP[1]}%,92%{${to}}97%,100%{${from}}}`;
  let out = '';
  for (const [name, range] of Object.entries(FLOW)) out += k(name, range);
  out += lamp('glow', 'opacity:0', 'opacity:1');
  out += lamp('glass', 'fill:#f1eedc', 'fill:#ffe66d');
  out += lamp('fil', 'stroke:#9a9684', 'stroke:#000');
  out += `.${prefix}-sig{fill:none;stroke-width:15;stroke-linecap:butt;stroke-dasharray:1 1;stroke-dashoffset:1;opacity:0}`;
  for (const name of Object.keys(FLOW)) out += `.${prefix}-${name}{animation:${prefix}-${name} ${T}s linear infinite}`;
  out += `.${prefix}-glow{opacity:0;animation:${prefix}-glow ${T}s linear infinite}`;
  out += `.${prefix}-glass{fill:#f1eedc;animation:${prefix}-glass ${T}s linear infinite}`;
  out += `.${prefix}-fil{stroke:#9a9684;animation:${prefix}-fil ${T}s linear infinite}`;
  out += `@media (prefers-reduced-motion:reduce){.${prefix}-sig{animation:none;opacity:1;stroke-dashoffset:0}.${prefix}-glow{animation:none;opacity:1}.${prefix}-glass{animation:none;fill:#ffe66d}.${prefix}-fil{animation:none;stroke:#000}}`;
  return out;
}

/** Схема без надписи; viewBox "90 170 1170 690". */
function circuit(prefix) {
  const wires = Object.entries(WIRES)
    .map(([n, w]) => `<path d="${w.d}" fill="none" stroke="#000" stroke-width="32" stroke-linecap="round" stroke-linejoin="round"/><path d="${w.d}" fill="none" stroke="#f3f4f6" stroke-width="15"/><path class="${prefix}-sig ${prefix}-${n}" pathLength="1" d="${w.d}" stroke="${w.color}"/>`)
    .join('');
  const stroke = 'stroke="#000" stroke-width="32" stroke-linejoin="round" stroke-linecap="round"';
  return `<style>${css(prefix)}</style>${wires}
<path d="M270 205 L270 433 L478 319 Z" fill="#2afa7a" ${stroke}/>
<path d="M286 232 L286 406 L446 319 Z" fill="#1fd46a" opacity=".0"/>
<circle cx="500" cy="319" r="33" fill="#ececfa" stroke="#000" stroke-width="19"/>
<path d="M270 590 C380 578 480 620 540 700 C480 790 380 832 270 812 C322 760 322 640 270 590 Z" fill="#c822ff" ${stroke}/>
<path d="M750 400 H870 A117 117 0 0 1 870 634 H750 Z" fill="#ffd004" ${stroke}/>
<path d="M766 416 H790 V618 H766 Z" fill="#ffa500"/>
<rect x="1040" y="484" width="50" height="64" rx="10" fill="#c7cdd6" stroke="#000" stroke-width="20"/>
<circle class="${prefix}-glow" cx="1156" cy="516" r="92" fill="#ffe66d" fill-opacity=".45"/>
<circle class="${prefix}-glass" cx="1156" cy="516" r="66" stroke="#000" stroke-width="20"/>
<path class="${prefix}-fil" d="M1114 516 L1132 484 L1156 548 L1180 484 L1198 516" fill="none" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`;
}

const SPLASH_START = '<!--LC-SPLASH-->';
const SPLASH_END = '<!--/LC-SPLASH-->';

// 1) автономный SVG с надписью
const word = readFileSync(new URL('../branding/wordmark.png', import.meta.url)).toString('base64');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="90 170 1170 940" width="600" role="img" aria-label="LogicCraft: NOT and OR feed an AND gate that lights a lamp">${circuit('lc')}<image href="data:image/png;base64,${word}" x="80" y="860" width="1100" height="250"/></svg>\n`;
writeFileSync(new URL('../branding/logo-animated.svg', import.meta.url), svg);

// 1b) разметка для индикатора занятости внутри приложения (src/ui/BusyOverlay.tsx)
const overlay = `<svg viewBox="90 170 1170 690" role="img" aria-label="LogicCraft">${circuit('bz')}</svg><img src="./wordmark.png" alt="LogicCraft" />`;
writeFileSync(
  new URL('../src/ui/logoAnimation.generated.ts', import.meta.url),
  `// Сгенерировано scripts/make-logo-animation.mjs, руками не править.\nexport const LOGO_CYCLE_MS = ${T * 1000};\nexport const LOGO_ANIM_HTML = ${JSON.stringify(overlay)};\n`,
);

// 2) заставка в index.html
const htmlUrl = new URL('../index.html', import.meta.url);
let html = readFileSync(htmlUrl, 'utf-8');
const splash = `${SPLASH_START}<div id="splash"><svg viewBox="90 170 1170 690" width="320" role="img" aria-label="LogicCraft">${circuit('sp')}</svg><img src="./wordmark.png" alt="LogicCraft" width="300" /></div>${SPLASH_END}`;
if (!html.includes(SPLASH_START)) throw new Error('в index.html нет маркеров <!--LC-SPLASH-->');
html = html.replace(new RegExp(`${SPLASH_START}[\\s\\S]*?${SPLASH_END}`), splash);
writeFileSync(htmlUrl, html);
console.log('готово: branding/logo-animated.svg, index.html, src/ui/logoAnimation.generated.ts');
