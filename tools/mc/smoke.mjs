import { startServer } from './server.mjs';
const s = await startServer();
console.log(await s.rcon.cmd('list'));
console.log(await s.rcon.cmd('version'));
console.log(await s.rcon.cmd('tick query'));
await s.stop();
