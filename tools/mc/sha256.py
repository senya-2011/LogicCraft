#!/usr/bin/env python3
"""SHA-256 on the redstone machine in YOUR Minecraft world: type a word, get the hash in the chat.

Needs a dedicated Java Edition server with RCON on (server.properties: enable-rcon=true, rcon.password=...).
A single-player world has no RCON.

  1. npm run sha:mc                      builds .mc-test/out/sha256.zip and sha256.json
  2. put sha256.zip into <world>/datapacks and run /reload on the server
  3. stand on flat ground (the machine is 321 x 145 x 309 blocks) and run /function logiccraft:place_sha256
  4. python3 tools/mc/sha256.py "abc" --password YOUR_RCON_PASSWORD

The script finds the machine by the marker that place_sha256 leaves in its corner, sets the message levers,
drives the clock, and writes the progress and the hash to the chat. The console compares it with hashlib.
While it runs the world's ticks are frozen and sprinted by the script (about 30 minutes per 64-byte block).
No third-party packages.
"""
import argparse
import hashlib
import json
import math
import os
import re
import socket
import struct
import sys
import time

K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]
IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]


class Rcon:
    def __init__(self, host, port, password):
        self.sock = socket.create_connection((host, port), timeout=600)
        self.next_id = 1
        if self._send(3, password)[0] == -1:
            raise SystemExit('RCON: wrong password')

    def _read(self, n):
        data = b''
        while len(data) < n:
            part = self.sock.recv(n - len(data))
            if not part:
                raise SystemExit('RCON: the server closed the connection')
            data += part
        return data

    def _send(self, kind, text):
        request = self.next_id
        self.next_id += 1
        payload = struct.pack('<ii', request, kind) + text.encode('utf-8') + b'\0\0'
        self.sock.sendall(struct.pack('<i', len(payload)) + payload)
        length = struct.unpack('<i', self._read(4))[0]
        body = self._read(length)
        return struct.unpack('<i', body[:4])[0], body[8:-2].decode('utf-8', 'replace')

    def cmd(self, command):
        return self._send(2, command)[1]


def pad(message):
    """The SHA-256 padding: a list of blocks of 16 32-bit words."""
    data = message + b'\x80' + b'\0' * ((55 - len(message)) % 64) + struct.pack('>Q', len(message) * 8)
    return [list(struct.unpack('>16I', data[i:i + 64])) for i in range(0, len(data), 64)]


def reference_after(block, rounds):
    """What the machine must show after only `rounds` rounds of the first block (for a quick partial check)."""
    def rr(x, n):
        return ((x >> n) | (x << (32 - n))) & 0xffffffff

    w = list(block)
    for t in range(16, 64):
        s0 = rr(w[t - 15], 7) ^ rr(w[t - 15], 18) ^ (w[t - 15] >> 3)
        s1 = rr(w[t - 2], 17) ^ rr(w[t - 2], 19) ^ (w[t - 2] >> 10)
        w.append((s1 + w[t - 7] + s0 + w[t - 16]) & 0xffffffff)
    a, b, c, d, e, f, g, h = IV
    for t in range(rounds):
        t1 = (h + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + w[t]) & 0xffffffff
        t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) & 0xffffffff
        a, b, c, d, e, f, g, h = (t1 + t2) & 0xffffffff, a, b, c, (d + t1) & 0xffffffff, e, f, g
    return ''.join('%08x' % ((x + iv) & 0xffffffff) for x, iv in zip([a, b, c, d, e, f, g, h], IV))


class Machine:
    GAP = 1500  # ticks between the two clock phases: longer than the difference of the arrival times on the long clock wires

    def __init__(self, rcon, info):
        self.rcon = rcon
        self.info = info
        self.map = info['map']
        self.levers = {i['id']: i for i in self.map['inputs']}
        self.lamps = {o['id']: o for o in self.map['outputs']}
        self.settle = math.ceil(self.map['stats']['criticalPathTicks'] * 0.8)
        self.origin = self._find()

    def _find(self):
        tag = 'lc_' + self.info['name']
        answer = self.rcon.cmd('data get entity @e[type=minecraft:marker,tag=%s,limit=1] Pos' % tag)
        found = re.search(r'\[(-?[\d.]+)d, (-?[\d.]+)d, (-?[\d.]+)d\]', answer)
        if not found:
            raise SystemExit('The machine was not found. In the game stand where it should be built and run '
                             '/function %s:place_%s (server answered: %s)' % (self.info['namespace'], self.info['name'], answer))
        return [math.floor(float(v)) for v in found.groups()]

    def pos(self, p):
        x, y, z = self.origin
        return '%d %d %d' % (x + p[0], y - 1 + p[1], z + p[2])

    def test(self, p, block):
        return 'passed' in self.rcon.cmd('execute if block %s %s' % (self.pos(p), block))

    def load_chunks(self):
        x, _, z = self.origin
        size_x, _, size_z = self.map['size']
        x0, x1, z0, z1 = x - 8, x + size_x + 8, z - 8, z + size_z + 8
        z_chunks = math.ceil((z1 - z0 + 1) / 16) + 1
        width = max(16, (240 // z_chunks) * 16)  # one forceload command takes at most 256 chunks
        for start in range(x0, x1 + 1, width):
            self.rcon.cmd('forceload add %d %d %d %d' % (start, z0, min(start + width - 1, x1), z1))

    def sprint(self, ticks):
        self.rcon.cmd('tick sprint %d' % ticks)
        while True:
            time.sleep(0.03)
            if 'sprinting' not in self.rcon.cmd('tick query').lower():
                return

    def lever(self, name, on):
        lever = self.levers[name]
        self.rcon.cmd('setblock %s minecraft:lever[%s,powered=%s]' % (self.pos(lever['pos']), lever['mount'], 'true' if on else 'false'))
        # setblock does not update the block the lever hangs on (a real click does): change it and put it back
        wall = [lever['pos'][0] + 1, lever['pos'][1], lever['pos'][2]]
        self.rcon.cmd('setblock %s minecraft:stone' % self.pos(wall))
        self.rcon.cmd('setblock %s minecraft:dirt' % self.pos(wall))

    def unsettled(self):
        """How many NOR cells do not agree with their inputs yet (0 = the signals have arrived everywhere)."""
        value = {}
        for i in self.info['netInputs']:
            if i['kind'] == 'block':
                value[i['net']] = 1
            else:
                value[i['net']] = int(self.test(self.levers[i['id']]['pos'], 'minecraft:lever[powered=true]'))
        for t in self.info['torches']:
            value[t['net']] = int(self.test([t['x'], t['y'], t['z']], 'minecraft:redstone_wall_torch[lit=true]'))
        return sum(1 for inputs, out in self.info['gates']
                   if value.get(out) != (0 if any(value.get(n) == 1 for n in inputs) else 1))

    def wait_settled(self):
        for _ in range(12):
            if self.unsettled() == 0:
                return
            self.sprint(2000)
        raise SystemExit('The circuit did not settle: is the whole machine built and its area loaded?')

    def clock(self):
        """One cycle: phi1 high (the masters take the new values), then phi2 (the slaves copy them)."""
        self.lever('phi1', True)
        self.sprint(self.settle)
        self.wait_settled()
        self.lever('phi1', False)
        self.sprint(self.GAP)
        self.lever('phi2', True)
        self.sprint(self.GAP)
        self.lever('phi2', False)
        self.sprint(self.GAP)
        self.wait_settled()

    def say(self, text, color='green'):
        self.rcon.cmd('tellraw @a ' + json.dumps({'text': '[LogicCraft] ' + text, 'color': color}, ensure_ascii=False))

    def read_hash(self):
        out = ''
        for i in range(8):
            word = 0
            for bit in range(31, -1, -1):
                word = word * 2 + int(self.test(self.lamps['H%d[%d]' % (i, bit)]['pos'], 'minecraft:redstone_lamp[lit=true]'))
            out += '%08x' % word
        return out

    def run(self, blocks, rounds, label):
        started = time.time()

        def log(text):
            print('[%ds] %s' % (time.time() - started, text), flush=True)

        self.say('SHA-256 «%s»: %d блок(ов), ставлю сообщение...' % (label, len(blocks)))
        for lever in self.map['inputs']:
            self.rcon.cmd('setblock %s minecraft:lever[%s,powered=false]' % (self.pos(lever['pos']), lever['mount']))
        for lever in self.map['inputs']:
            wall = [lever['pos'][0] + 1, lever['pos'][1], lever['pos'][2]]
            self.rcon.cmd('setblock %s minecraft:stone' % self.pos(wall))
            self.rcon.cmd('setblock %s minecraft:dirt' % self.pos(wall))
        self.sprint(self.settle)
        self.lever('initH', True)
        self.clock()
        self.lever('initH', False)
        log('H = IV')
        for number, block in enumerate(blocks, 1):
            ones = ['M%d[%d]' % (w, b) for w in range(16) for b in range(32) if (block[w] >> b) & 1]
            for name in ones:
                self.lever(name, True)
            self.lever('load', True)
            self.clock()
            self.lever('load', False)
            for name in ones:
                self.lever(name, False)
            log('block %d: message loaded' % number)
            first = time.time()
            for r in range(1, rounds + 1):
                self.clock()
                if r == 1 or r % 4 == 0 or r == rounds:
                    self.say('блок %d: раунд %d из 64' % (number, r), 'yellow')
                    per = (time.time() - first) / r
                    log('round %d/64  (%.1f s per round, about %d min left)' % (r, per, round(per * (rounds - r) / 60)))
            self.lever('fin', True)
            for _ in range(4):
                self.clock()
            self.lever('fin', False)
            log('block %d: done' % number)
        return self.read_hash()


def main():
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    p = argparse.ArgumentParser(description='SHA-256 on the redstone machine in Minecraft')
    p.add_argument('word', nargs='?', help='the text to hash')
    p.add_argument('--hex', help='the message as hex bytes instead of text')
    p.add_argument('--host', default='127.0.0.1')
    p.add_argument('--port', type=int, default=25575, help='RCON port')
    p.add_argument('--password', default=os.environ.get('MC_RCON_PASSWORD'), help='RCON password (or MC_RCON_PASSWORD)')
    p.add_argument('--info', default=os.path.join(root, '.mc-test', 'out', 'sha256.json'), help='written by npm run sha:mc')
    p.add_argument('--rounds', type=int, default=64, help='stop early: a quick check of the first block')
    args = p.parse_args()
    if args.hex is None and args.word is None:
        word = input('Слово для хеширования: ')
    else:
        word = args.word
    message = bytes.fromhex(args.hex) if args.hex is not None else word.encode('utf-8')
    if not args.password:
        raise SystemExit('Give the RCON password: --password ... or MC_RCON_PASSWORD=...')
    if not os.path.exists(args.info):
        raise SystemExit('No %s: run  npm run sha:mc  first' % args.info)
    with open(args.info, encoding='utf-8') as f:
        info = json.load(f)
    blocks = pad(message)
    partial = args.rounds != 64
    if partial:
        blocks = blocks[:1]

    machine = Machine(Rcon(args.host, args.port, args.password), info)
    print('The machine is at %d %d %d' % tuple(machine.origin))
    machine.load_chunks()
    machine.rcon.cmd('tick freeze')
    try:
        label = message.decode('utf-8', 'replace')
        result = machine.run(blocks, args.rounds, label[:20] + ('...' if len(label) > 20 else ''))
        spaced = ' '.join(result[i:i + 8] for i in range(0, 64, 8))
        machine.say('ХЕШ: ' + spaced, 'aqua')
    finally:
        machine.rcon.cmd('tick unfreeze')

    expected = reference_after(blocks[0], args.rounds) if partial else hashlib.sha256(message).hexdigest()
    print('\nMinecraft: ' + result)
    print('Python:    ' + expected)
    print('СОВПАЛО ✔' if result == expected else 'НЕ СОВПАЛО ✘')
    sys.exit(0 if result == expected else 1)


if __name__ == '__main__':
    main()
