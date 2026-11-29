import { start, wait, buildAdderSim, pins, ctx, probeVals } from './_qa_lib.mjs';
const q = await start(); const { page } = q;
const R = (k, v) => console.log('RESULT', k, v);
const P = await buildAdderSim(q);
const cx = P[0].box.x + P[0].box.width/2, cy = P[0].box.y + P[0].box.height/2;
await page.mouse.click(cx, cy); await wait(200);
await q.menu('Schematic','Get Info'); await wait(300);
await q.shot('a8-info');
console.log((await page.evaluate(()=>document.querySelector('.classic-dialog, .dialog, [class*=dialog]')?.innerText)||'').slice(0,500));
R('info open inside', await q.btn('Open inside')); await wait(500);
console.log('tabs', await page.evaluate(()=>[...document.querySelectorAll('.sheet-tab')].map(e=>e.innerText)));
await q.menu('Schematic','Pop Up'); await wait(400);
// expand
{ const Q=await pins(page); const b=Q.find(x=>x.pins.length===5).box; var ex=b.x+b.width/2, ey=b.y+b.height/2; }
await page.mouse.click(ex, ey); await wait(200);
R('expand', await ctx(page, ex, ey, 'Expand into circuit'));
await q.shot('a8-expanded');
const P2 = await pins(page); console.log('parts after expand', P2.length, JSON.stringify(P2.map(p=>p.pins.length)));
console.log('toast', await page.evaluate(()=>document.querySelector('.toast')?.textContent));
await q.menu('Simulation','Run'); await wait(800);
for (const i of [0,1,2]) { /* switches are first parts? */ }
console.log('probes', await probeVals(page));
await q.shot('a8-expanded-run');
// undo expand
await page.keyboard.down('Meta'); await page.keyboard.press('z'); await page.keyboard.up('Meta'); await wait(400);
await q.shot('a8-undo');
console.log('parts after undo', (await pins(page)).length);
console.log(q.errors);
await q.browser.close();
