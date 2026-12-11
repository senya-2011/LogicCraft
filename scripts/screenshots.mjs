// Снимает актуальные скриншоты в docs/screenshots/ (нужен Google Chrome и собранный dist).
//   npm run build && npm run examples && node scripts/screenshots.mjs
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 4173;
mkdirSync('docs/screenshots', { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, defaultViewport: { width: 1280, height: 760, deviceScaleFactor: 1.5 } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => localStorage.setItem('lc.lang', 'en'));
  const url = `http://127.0.0.1:${PORT}/`;

  const openMenu = async (title) => {
    await page.mouse.click(5, 400); // close anything open
    await wait(80);
    await page.evaluate((t) => [...document.querySelectorAll('.menu-title')].find((b) => b.textContent.includes(t))?.click(), title);
    await wait(120);
  };
  const menuItem = async (text) => {
    const ok = await page.evaluate((t) => { const b = [...document.querySelectorAll('.menu-item')].find((x) => x.textContent.includes(t)); b?.click(); return !!b; }, text);
    await wait(250);
    return ok;
  };
  const openExample = async (file) => {
    await openMenu('File');
    const [chooser] = await Promise.all([page.waitForFileChooser(), menuItem('Open')]);
    await chooser.accept([file]);
    await wait(1200);
  };
  const levelColors = async () => {
    for (const m of ['Schematic', 'Simulation', 'View', 'Edit', 'File']) {
      await openMenu(m);
      if (await menuItem('Color Wires by Signal Level')) return;
    }
  };
  const run = () => page.evaluate(() => document.querySelector('button[title="Run / stop simulation"]')?.click());

  // 1) полный сумматор: A=1, B=0, Cin=1 -> Sum=0, Cout=1
  await page.goto(url, { waitUntil: 'networkidle0' });
  await wait(3700); // заставка (доигрывает цикл до конца)
  await openExample('examples/full-adder.lcraft');
  await levelColors();
  await page.mouse.click(5, 400);
  await wait(300);
  await page.screenshot({ path: 'docs/screenshots/adder.png', clip: { x: 0, y: 0, width: 1280, height: 572 } });

  // 2) счётчик 0..F с индикатором, диаграмма Timing
  await page.goto(url, { waitUntil: 'networkidle0' });
  await wait(3700);
  await openExample('examples/counter.lcraft');
  await levelColors();
  await run();
  await wait(2400);
  await run();
  await wait(300);
  await page.screenshot({ path: 'docs/screenshots/counter.png' });

  // 3) меню Simulation
  await page.goto(url, { waitUntil: 'networkidle0' });
  await wait(3700);
  await openMenu('Simulation');
  await page.screenshot({ path: 'docs/screenshots/menu-simulation.png', clip: { x: 0, y: 0, width: 640, height: 480 } });

  // 4) код схемы: редактор с симуляцией
  await page.goto(url, { waitUntil: 'networkidle0' });
  await wait(3700);
  await openMenu('Code');
  await menuItem('Circuit Code Editor');
  const code = [
    'circuit full adder',
    'in a, b, cin          # switches',
    'out sum, cout         # lamps',
    '',
    '# ~ not   & and   ^ xor   | or',
    'sum  = a ^ b ^ cin',
    'cout = (a & b) | (cin & (a ^ b))',
  ].join('\n');
  await page.evaluate((text) => {
    const area = document.querySelector('[data-floating] textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, text);
    area.dispatchEvent(new Event('input', { bubbles: true }));
  }, code);
  const press = (label) => page.evaluate((t) => [...document.querySelectorAll('[data-floating] button')].find((b) => b.textContent.trim().startsWith(t))?.click(), label);
  await wait(300);
  await press('a =');
  await wait(100);
  await press('cin =');
  await wait(100);
  await press('▶');
  await wait(1200);
  await page.screenshot({ path: 'docs/screenshots/code-editor.png' });

  // 5) редактор слева, нарисованная из кода схема справа
  await page.setViewport({ width: 1600, height: 860, deviceScaleFactor: 1.25 });
  await wait(300);
  const title = await page.$('[data-floating] .win-title');
  const box = await title.boundingBox();
  await page.mouse.move(box.x + 60, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(300, 200, { steps: 5 });
  await page.mouse.move(1, 300, { steps: 10 });
  await page.mouse.up();
  await wait(300);
  await press('Draw on this sheet');
  await wait(900);
  await levelColors();
  await page.evaluate(() => document.querySelector('button[title="Reduce to fit"]')?.click());
  await wait(600);
  await page.screenshot({ path: 'docs/screenshots/code-to-schematic.png' });
} finally {
  await browser.close();
  server.kill();
}
console.log('скриншоты: docs/screenshots/');
