// End-to-end test of the symbol editor in a real browser (needs Google Chrome and a running dev server):
//   npm run dev -- --port 5173   (in another terminal)   then   node scripts/e2e-symbol.mjs
import puppeteer from 'puppeteer-core';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP = process.env.URL ?? 'http://127.0.0.1:5173/';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (label, cond) => { console.log(cond ? 'ok  ' : 'FAIL', label); if (!cond) failed++; };

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, defaultViewport: { width: 1360, height: 860 } });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.evaluateOnNewDocument(() => { localStorage.setItem('lc.lang', 'en'); localStorage.removeItem('logiccraft.libraries'); });
  await page.goto(APP);
  await page.waitForFunction(() => !document.getElementById('splash'), { timeout: 20000 });
  await wait(500);

  const menu = async (title, item) => {
    await wait(80);
    await page.evaluate((t) => [...document.querySelectorAll('.menu-title')].find((b) => b.textContent.includes(t))?.click(), title);
    await wait(120);
    const hit = await page.evaluate((t) => { const b = [...document.querySelectorAll('.menu-item')].find((x) => x.textContent.includes(t)); b?.click(); return !!b; }, item);
    await wait(300);
    return hit;
  };
  const openExample = async (file) => {
    await page.mouse.click(5, 500); await wait(80);
    await page.evaluate(() => [...document.querySelectorAll('.menu-title')].find((b) => b.textContent.includes('File'))?.click());
    await wait(120);
    const [chooser] = await Promise.all([page.waitForFileChooser(), page.evaluate(() => [...document.querySelectorAll('.menu-item')].find((x) => x.textContent.includes('Open'))?.click())]);
    await chooser.accept([file]);
    await wait(1500);
  };

  await openExample(new URL('../examples/full-adder.lcraft', import.meta.url).pathname);
  // select the AND1 gate with a marquee (the example sheet is laid out at a fixed zoom)
  await page.mouse.move(350, 465); await page.mouse.down(); await page.mouse.move(420, 510, { steps: 5 }); await page.mouse.move(505, 555, { steps: 5 }); await page.mouse.up(); await wait(300);
  await page.screenshot({ path: '/tmp/se-sel.png' });
  ok('Edit Symbol menu item exists', await menu('Schematic', 'Edit Symbol'));
  await page.screenshot({ path: '/tmp/se-pre.png' }); console.log('toast:', await page.evaluate(() => document.querySelector('.toast')?.textContent));
  await page.waitForSelector('[data-testid="symbol-editor"]', { timeout: 3000 });
  ok('symbol editor opens', true);
  await page.screenshot({ path: '/tmp/se-open.png' });

  const svg = await page.$('[data-testid="se-canvas"]');
  const sb = await svg.boundingBox();
  const count = () => page.evaluate(() => document.querySelectorAll('[data-testid="se-canvas"] > *:not(defs):not(g)').length);
  const before = await count();
  const tool = async (t) => { await page.click(`[data-tool="${t}"]`); await wait(60); };
  const drag = async (x1, y1, x2, y2) => { await page.mouse.move(sb.x + x1, sb.y + y1); await page.mouse.down(); await page.mouse.move(sb.x + (x1 + x2) / 2, sb.y + (y1 + y2) / 2); await page.mouse.move(sb.x + x2, sb.y + y2); await page.mouse.up(); await wait(100); };

  await tool('line'); await drag(40, 40, 160, 90);
  await tool('rect'); await drag(200, 40, 300, 110);
  await tool('ellipse'); await drag(350, 70, 400, 100);
  await tool('arc'); await drag(450, 80, 490, 80);
  await tool('text'); await page.mouse.click(sb.x + 100, sb.y + 300); await wait(100);
  ok('text tool selects the new text', await page.$('[data-testid="se-text"]') !== null);
  await page.focus('[data-testid="se-text"]');
  await page.$eval('[data-testid="se-text"]', (el) => el.select());
  await page.keyboard.type('HELLO');
  await wait(100);
  ok('shapes were added (5 new)', (await count()) >= before + 5);
  ok('text content is shown', await page.evaluate(() => [...document.querySelectorAll('[data-testid="se-canvas"] text')].some((t) => t.textContent === 'HELLO')));

  // polygon: 3 clicks + double click
  await tool('poly');
  for (const [x, y] of [[250, 250], [330, 250], [290, 320]]) { await page.mouse.click(sb.x + x, sb.y + y); await wait(40); }
  await page.mouse.move(sb.x + 200, sb.y + 200); await page.keyboard.press('Enter'); await wait(150);
  ok('polygon created (Enter finishes it)', await page.evaluate(() => document.querySelectorAll('[data-testid="se-canvas"] polygon').length) === 2);

  // pin
  await tool('pin'); await page.mouse.click(sb.x + 30, sb.y + 200); await wait(150);
  ok('pin added and its panel is shown', await page.$('[data-testid="se-pin-props"]') !== null);
  const pinName = await page.$eval('[data-testid="se-pin-name"]', (el) => el.value);
  ok('pin got a unique name', /^P\d*$/.test(pinName));

  // undo / redo
  const n1 = await page.evaluate(() => document.querySelectorAll('[data-pin]').length);
  await page.keyboard.down('Meta'); await page.keyboard.press('z'); await page.keyboard.up('Meta'); await wait(100);
  const n2 = await page.evaluate(() => document.querySelectorAll('[data-pin]').length);
  ok('undo removes the pin', n2 === n1 - 1);
  await page.keyboard.down('Meta'); await page.keyboard.down('Shift'); await page.keyboard.press('z'); await page.keyboard.up('Shift'); await page.keyboard.up('Meta'); await wait(100);
  ok('redo brings it back', (await page.evaluate(() => document.querySelectorAll('[data-pin]').length)) === n1);

  // select + delete a shape with the keyboard
  await tool('select');
  const shapes0 = await count();
  await page.mouse.click(sb.x + 100, sb.y + 65); await wait(100); // the line
  await page.keyboard.press('Delete'); await wait(100);
  ok('Delete removes the selected shape', (await count()) === shapes0 - 1);
  ok('the editor was not closed by the key', await page.$('[data-testid="symbol-editor"]') !== null);

  await page.screenshot({ path: '/tmp/se-edited.png' });
  await page.click('[data-testid="se-save"]'); await wait(500);
  ok('editor closes on OK', await page.$('[data-testid="symbol-editor"]') === null);
  const hasPoly = await page.evaluate(() => !!document.querySelector('polygon') || !!document.querySelector('ellipse'));
  ok('the edited drawing shows on the sheet', hasPoly);
  await page.screenshot({ path: '/tmp/se-sheet.png' });
  ok('no page errors', errors.length === 0);
  if (errors.length) console.log(errors);
} finally {
  await browser.close();
}
console.log(failed ? `${failed} FAILED` : 'all e2e checks passed');
process.exit(failed ? 1 : 0);
