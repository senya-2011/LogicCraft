// Minimal RCON client (no dependencies) for the local Minecraft test server.
import net from 'node:net';

export class Rcon {
  constructor(host = '127.0.0.1', port = 25575, password = 'lc-test-only') {
    Object.assign(this, { host, port, password, id: 1, buf: Buffer.alloc(0), waiters: new Map() });
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.sock = net.createConnection(this.port, this.host);
      this.sock.on('data', (d) => this.onData(d));
      this.sock.on('error', reject);
      this.sock.on('connect', async () => {
        try {
          const r = await this.send(3, this.password);
          if (r.id === -1) throw new Error('RCON: wrong password');
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    });
  }
  onData(d) {
    this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 4) {
      const len = this.buf.readInt32LE(0);
      if (this.buf.length < 4 + len) break;
      const id = this.buf.readInt32LE(4);
      const type = this.buf.readInt32LE(8);
      const body = this.buf.toString('utf8', 12, 4 + len - 2);
      this.buf = this.buf.subarray(4 + len);
      const w = this.waiters.get(id) ?? this.waiters.get(-1);
      if (w && (type === 0 || type === 2)) {
        this.waiters.delete(w.id);
        w.resolve({ id, type, body });
      }
    }
  }
  send(type, body) {
    const id = this.id++;
    const payload = Buffer.from(body, 'utf8');
    const out = Buffer.alloc(14 + payload.length);
    out.writeInt32LE(10 + payload.length, 0);
    out.writeInt32LE(id, 4);
    out.writeInt32LE(type, 8);
    payload.copy(out, 12);
    return new Promise((resolve) => {
      this.waiters.set(id, { id, resolve });
      this.waiters.set(-1, { id, resolve }); // auth failure answers with id -1
      this.sock.write(out);
    });
  }
  async cmd(c) {
    return (await this.send(2, c)).body;
  }
  close() {
    this.sock?.end();
  }
}
