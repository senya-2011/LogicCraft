import puppeteer from 'puppeteer-core';
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function start() {
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, defaultViewport: { width: 1360, height: 860 } });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.type() + ' ' + m.text()); });
  await page.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('qa')) { sessionStorage.setItem('qa', '1'); localStorage.clear(); } localStorage.setItem('lc.lang', 'en'); });
  await page.goto('http://127.0.0.1:5173/');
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
  const open = async (file) => {
    await page.mouse.click(5, 500); await wait(80);
    await page.evaluate(() => [...document.querySelectorAll('.menu-title')].find((b) => b.textContent.includes('File'))?.click());
    await wait(120);
    const [chooser] = await Promise.all([page.waitForFileChooser(), page.evaluate(() => [...document.querySelectorAll('.menu-item')].find((x) => x.textContent.includes('Open'))?.click())]);
    await chooser.accept([file]); await wait(1500);
  };
  const shot = (n) => page.screenshot({ path: `/tmp/qa-${n}.png` });
  const btn = (txt) => page.evaluate((t) => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === t || x.textContent.includes(t)); b?.click(); return !!b; }, txt);
  const text = () => page.evaluate(() => document.body.innerText);
  return { browser, page, errors, menu, open, shot, btn, text };
}
export async function makeAdder(q) {
  const { page } = q;
  await q.open('/Users/Apple/arsenii/logi/native/examples/full-adder.lcraft');
  await page.mouse.move(345,170); await page.mouse.down(); await page.mouse.move(600,350,{steps:5}); await page.mouse.move(870,550,{steps:5}); await page.mouse.up(); await wait(300);
  await q.menu('Schematic','New Part from');
  await q.btn('Make ports from switches'); await wait(400);
  await page.focus('fieldset input.classic-input'); await page.keyboard.type('MyAdder'); await wait(200);
  await page.evaluate(()=>[...document.querySelectorAll('.win-btn.default')].pop().click()); await wait(800);
}
export async function newDoc(q){ await q.menu('File','New'); await wait(600); }
export async function placeFromPalette(q, name, x, y) {
  const { page } = q;
  const ok = await page.evaluate((n) => { const b = [...document.querySelectorAll('.lib-list .lib-item')].find((e) => e.textContent.trim() === n); b?.click(); return !!b; }, name);
  if (!ok) return false;
  await wait(150);
  await page.mouse.click(x, y); await wait(300);
  return true;
}
export async function setLib(q, name) {
  const { page } = q;
  await page.click('.lib-dd-btn'); await wait(150);
  const ok = await page.evaluate((n) => { const b = [...document.querySelectorAll('.lib-dd-item')].find((e) => e.textContent.replace('★','').trim() === n); b?.click(); return !!b; }, name);
  await wait(200); return ok;
}
export async function pins(page) {
  return page.evaluate(() => [...document.querySelectorAll('svg.canvas [data-part-id]')].map((g) => ({ id: g.getAttribute('data-part-id'), pins: [...g.querySelectorAll('[data-pin]')].map((p) => { const l = p.querySelector('line'); const r = (l ?? p).getBoundingClientRect(); const body = g.getBoundingClientRect(); const left = r.x + r.width / 2 < body.x + body.width / 2; return { name: p.getAttribute('data-pin'), x: left ? r.left + 1 : r.right - 1, y: r.top + r.height / 2 }; }), box: g.getBoundingClientRect().toJSON() })));
}
export async function wire(page, a, b) {
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up(); await wait(250);
}
export const probeVals = (page) => page.evaluate(() => [...document.querySelectorAll('svg.canvas [data-part-id] text')].map((t) => t.textContent).filter((t) => /^[01XZ]$/.test(t)).join(''));
export async function buildAdderSim(q) {
  const { page } = q;
  await makeAdder(q); await newDoc(q);
  await placeFromPalette(q, 'MyAdder', 700, 300);
  await setLib(q, 'Simulation IO.clf');
  await placeFromPalette(q, 'Binary Switch', 300, 150);
  await placeFromPalette(q, 'Binary Switch', 300, 300);
  await placeFromPalette(q, 'Binary Switch', 300, 450);
  await placeFromPalette(q, 'Binary Probe', 1000, 300);
  await placeFromPalette(q, 'Binary Probe', 1000, 450);
  await page.keyboard.press('Escape');
  const P = await pins(page);
  const g = (i, n) => P[i].pins.find((x) => x.name === n);
  await wire(page, g(1, 'OUT'), g(0, 'Cin')); await wire(page, g(2, 'OUT'), g(0, 'A')); await wire(page, g(3, 'OUT'), g(0, 'B')); await wire(page, g(0, 'Cout'), g(5, 'IN'));
  await page.mouse.click(5, 600); await wait(200);
  return P;
}
export async function ctx(page, x, y, label) {
  await page.mouse.click(x, y, { button: 'right' }); await wait(200);
  const ok = await page.evaluate((l) => { const b = [...document.querySelectorAll('.context-menu button')].find((e) => e.textContent.includes(l)); b?.click(); return !!b; }, label);
  await wait(500); return ok;
}
export const sigs = (page) => page.evaluate(() => [...document.querySelectorAll('svg.canvas [data-part-id]')].filter((g) => g.querySelector('rect[width]') === null || true).length);
