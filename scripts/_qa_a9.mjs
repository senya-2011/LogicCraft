import { start, wait, buildAdderSim, pins, ctx, probeVals } from './_qa_lib.mjs';
const q = await start(); const { page } = q;
const R = (k, v) => console.log('RESULT', k, v);
const P = await buildAdderSim(q);
const cx = P[0].box.x + P[0].box.width/2, cy = P[0].box.y + P[0].box.height/2;
await page.mouse.click(cx, cy); await wait(200);
await ctx(page, cx, cy, 'Expand into circuit');
let P2 = await pins(page); console.log('after expand', P2.length);
await page.keyboard.down('Meta'); await page.keyboard.press('z'); await page.keyboard.up('Meta'); await wait(400);
P2 = await pins(page); console.log('after undo (stopped)', P2.length);
await page.keyboard.down('Meta'); await page.keyboard.down('Shift'); await page.keyboard.press('z'); await page.keyboard.up('Shift'); await page.keyboard.up('Meta'); await wait(400);
P2 = await pins(page); console.log('after redo', P2.length);
await q.menu('Simulation','Run'); await wait(800);
const sw = P2.filter(p=>p.pins.length===1 && p.pins[0].name==='OUT');
console.log('switches', sw.length);
for (const s of sw) { await page.mouse.click(s.box.x+s.box.width/2, s.box.y+s.box.height/2); await wait(600); console.log('probes', await probeVals(page)); }
console.log(q.errors);
await q.browser.close();
