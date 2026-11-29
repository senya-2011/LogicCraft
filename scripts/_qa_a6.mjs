import { start, wait, makeAdder, newDoc, placeFromPalette, setLib, pins, wire, probeVals } from './_qa_lib.mjs';
const q = await start(); const { page } = q;
const R = (k, v) => console.log('RESULT', k, v);
await makeAdder(q); await newDoc(q);
await placeFromPalette(q, 'MyAdder', 700, 300);
await setLib(q,'Simulation IO.clf');
await placeFromPalette(q, 'Binary Switch', 300, 150);
await placeFromPalette(q, 'Binary Switch', 300, 300);
await placeFromPalette(q, 'Binary Switch', 300, 450);
await placeFromPalette(q, 'Binary Probe', 1000, 300);
await placeFromPalette(q, 'Binary Probe', 1000, 450);
await page.keyboard.press('Escape');
let P = await pins(page);
console.log(JSON.stringify(P.map(p=>[p.id.slice(-4),p.pins.map(x=>x.name+'@'+Math.round(x.x)+','+Math.round(x.y))])));

const g=(i,n)=>P[i].pins.find(x=>x.name===n);
await wire(page,g(1,'OUT'),g(0,'Cin'));
await wire(page,g(2,'OUT'),g(0,'A'));
await wire(page,g(3,'OUT'),g(0,'B'));
await wire(page,g(0,'Cout'),g(5,'IN'));
await page.mouse.click(5,600);
await q.shot('a6-wired');
// run
await q.menu('Simulation','Run'); await wait(1000);
console.log('probes after run', await probeVals(page));
await q.shot('a6-run');
// toggle switch A (click on switch) 
const sw = P[2].box; 
for (const [i,lbl] of [[1,'Cin'],[2,'A'],[3,'B']]) { await page.mouse.click(P[i].box.x+P[i].box.width/2, P[i].box.y+P[i].box.height/2); await wait(600); console.log('toggled',lbl, await probeVals(page)); }
await q.shot('a6-toggled');
console.log(q.errors);

await q.browser.close();
