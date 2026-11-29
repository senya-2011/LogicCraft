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
} finally {
  await browser.close();
  server.kill();
}
console.log('скриншоты: docs/screenshots/');
