import { start, wait, setLib } from './_qa_lib.mjs';
const q = await start(); const { page } = q;
for (const l of ['Simulation IO.clf','Simulation Logic.clf','7400DEVS.CLF','Ports']) {
await setLib(q, l);
console.log(l, await page.evaluate(()=>[...document.querySelectorAll('.lib-list .lib-item')].map(e=>e.textContent).join(' | ')));
}
await q.browser.close();
