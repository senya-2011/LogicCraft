// Starts the vanilla test server in .mc-test/ and gives an RCON handle. Used by tools/mc/*.mjs.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { Rcon } from './rcon.mjs';

export const DIR = new URL('../../.mc-test/', import.meta.url).pathname;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startServer({ fresh = true, xmx = process.env.MC_XMX || '1500M', noWatchdog = false } = {}) {
  const jar = readdirSync(DIR).find((f) => /^server-.*\.jar$/.test(f));
  if (!jar) throw new Error('no server jar in .mc-test/ (see docs/MINECRAFT.md)');
  if (fresh) rmSync(DIR + 'world', { recursive: true, force: true });
  if (noWatchdog) writeFileSync(DIR + 'server.properties', readFileSync(DIR + 'server.properties', 'utf8').replace(/max-tick-time=.*/, 'max-tick-time=-1'));
  const proc = spawn('java', [`-Xmx${xmx}`, '-jar', jar, 'nogui'], { cwd: DIR, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  let ready = false;
  proc.stdout.on('data', (d) => { log += d; if (/Done \(/.test(log)) ready = true; });
  proc.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 300 && !ready; i++) await sleep(200);
  if (!ready) { proc.kill(); throw new Error('server did not start:\n' + log.slice(-2000)); }
  const rcon = new Rcon();
  await rcon.connect();
  const stop = async () => {
    try { await rcon.cmd('stop'); } catch {}
    rcon.close();
    await new Promise((r) => { proc.on('exit', r); setTimeout(() => { proc.kill(); r(); }, 8000); });
  };
  return { rcon, proc, stop, log: () => log };
}
