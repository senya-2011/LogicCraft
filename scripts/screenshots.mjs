// Снимает актуальные скриншоты в docs/screenshots/ (нужен Google Chrome и собранный dist).
//   npm run build && node scripts/screenshots.mjs
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 4173;
mkdirSync('docs/screenshots', { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, defaultViewport: { width: 1280, height: 860, deviceScaleFactor: 1 } });
try {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => localStorage.setItem('lc.lang', 'en'));
  const click = async (title) => {
    const ok = await page.evaluate((t) => {
      const b = [...document.querySelectorAll('button')].find((x) => x.title === t);
      if (b) b.click();
      return !!b;
    }, title);
    if (!ok) console.warn('кнопка не найдена:', title);
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // 1) главное окно
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle0' });
  await wait(500);
  await page.screenshot({ path: 'docs/screenshots/main.png' });

  // 2) импортированная схема, симуляция идёт, сигналы в Timing
  await page.goto(`http://127.0.0.1:${PORT}/?sample=nand`, { waitUntil: 'networkidle0' });
  await wait(800);
  await click('Reduce to fit');
  await wait(300);
  await click('Run / stop simulation');
  await wait(2500);
  await click('Run / stop simulation');
  await wait(300);
  await page.screenshot({ path: 'docs/screenshots/nand-simulation.png' });

  // 3) меню Simulation
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle0' });
  await wait(400);
  await page.evaluate(() => [...document.querySelectorAll('.menu-title')].find((b) => b.textContent.includes('Simulation'))?.click());
  await wait(300);
  await page.screenshot({ path: 'docs/screenshots/menu-simulation.png', clip: { x: 0, y: 0, width: 640, height: 480 } });
} finally {
  await browser.close();
  server.kill();
}
console.log('скриншоты: docs/screenshots/');
