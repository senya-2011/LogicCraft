import { start, wait } from './_qa_lib.mjs';
const q = await start(); const { page } = q;
await q.open('/Users/Apple/arsenii/logi/native/examples/full-adder.lcraft');
await q.shot('a1-loaded');
console.log(await page.evaluate(() => [...document.querySelectorAll('.menu-item')].length));
const info = await page.evaluate(() => ({ svg: [...document.querySelectorAll('svg')].map(s=>s.getAttribute('class')+':'+JSON.stringify(s.getBoundingClientRect())).slice(0,6), toolbar: [...document.querySelectorAll('button')].map(b=>b.title||b.textContent).slice(0,60) }));
console.log(JSON.stringify(info));
await q.browser.close();
