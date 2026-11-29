// Reads the circuits stored in the original libraries and writes public/lwdevices.json:
// every part with a circuit inside becomes a part definition (PartDef.inner) that our simulator runs.
//   npm run build:devices
import { readFileSync, writeFileSync } from 'node:fs';
import { parseClfDevices } from '../src/core/io/clfLogic';
import { buildDeviceDef } from '../src/core/io/clfBuild';
import type { PartDef } from '../src/core/model';
import { lwLogicDef } from '../src/core/parts/lwLogic';

const LIBS = ['7400DEVS.CLF', 'DemoLib.clf'];
const out: { version: 1; libs: { name: string; devices: PartDef[] }[]; unsupported: { lib: string; name: string; reason: string }[] } = { version: 1, libs: [], unsupported: [] };
for (const lib of LIBS) {
  const text = readFileSync(`src-tauri/resources/LIBS/${lib}`).toString('latin1');
  const devices: PartDef[] = [];
  const seen = new Set<string>();
  for (const dev of parseClfDevices(text)) {
    const r = buildDeviceDef(dev, `lw:${lib}`, lib);
    if (r.def && !seen.has(r.def.id)) {
      seen.add(r.def.id);
      devices.push(r.def);
    } else if (!r.def) out.unsupported.push({ lib, name: dev.name, reason: r.unsupported.join('; ') });
  }
  out.libs.push({ name: lib, devices });
  console.log(lib, devices.length, 'devices converted');
}
// exact "Simulation Logic" parts (pins and polarity of the original symbols)
{
  const db = JSON.parse(readFileSync('public/lwsymbols.json', 'utf-8')) as { symbols: { name: string; lib: string; pins: { name: string; io: number }[] }[] };
  const devices: PartDef[] = [];
  for (const sym of db.symbols.filter((x) => x.lib === 'Simulation Logic.clf')) {
    const d = lwLogicDef(sym, 'lw:Simulation Logic.clf', 'Simulation Logic.clf');
    if (d) devices.push(d);
  }
  out.libs.push({ name: 'Simulation Logic.clf', devices });
  console.log('Simulation Logic.clf', devices.length, 'parts with the original pins and polarity');
}
const json = JSON.stringify(out);
writeFileSync('public/lwdevices.json', json);
console.log('public/lwdevices.json', Math.round(json.length / 1024), 'KB; not converted:', out.unsupported.length);
