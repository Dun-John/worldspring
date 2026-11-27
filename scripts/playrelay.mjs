// Dev relay for online play: every connection to /r/<room> gets every other connection's messages in
// that room. A minimal WebSocket server (text frames, any size), no dependencies, no accounts.
// Usage: node scripts/playrelay.mjs [port=7781]
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

const port = Number(process.argv[2] ?? 7781);
const MAX = 256 * 1024 * 1024;
const rooms = new Map();

function frame(opcode, payload) {
  const n = payload.length;
  const head = n < 126 ? Buffer.from([0x80 | opcode, n]) : n < 65536 ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255]) : Buffer.alloc(10);
  if (n >= 65536) {
    head[0] = 0x80 | opcode;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(n), 2);
  }
  return Buffer.concat([head, payload]);
}

const server = createServer((_req, res) => {
  res.writeHead(426).end('WebSocket only');
});

server.on('upgrade', (req, sock) => {
  const m = /^\/r\/([\w.-]{1,64})$/.exec((req.url ?? '').split('?')[0]);
  const key = req.headers['sec-websocket-key'];
  if (!m || !key) return void sock.destroy();
  const room = m[1];
  const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sock.setNoDelay(true);
  if (!rooms.has(room)) rooms.set(room, new Set());
  const peers = rooms.get(room);
  peers.add(sock);
  let buf = Buffer.alloc(0);
  let parts = [];
  let size = 0;
  let op = 0;
  const drop = () => {
    peers.delete(sock);
    if (!peers.size) rooms.delete(room);
    sock.destroy();
  };
  sock.on('data', (d) => {
    buf = buf.length ? Buffer.concat([buf, d]) : d;
    for (;;) {
      if (buf.length < 2) return;
      const fin = buf[0] & 0x80;
      const opcode = buf[0] & 15;
      const masked = buf[1] & 0x80;
      let len = buf[1] & 127;
      let at = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        at = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        at = 10;
      }
      if (len > MAX) return drop();
      if (buf.length < at + (masked ? 4 : 0) + len) return;
      const mask = masked ? buf.subarray(at, at + 4) : null;
      at += masked ? 4 : 0;
      const body = Buffer.from(buf.subarray(at, at + len));
      if (mask) for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
      buf = buf.subarray(at + len);
      if (opcode === 8) {
        sock.end(frame(8, Buffer.alloc(0)));
        return drop();
      }
      if (opcode === 9) {
        sock.write(frame(10, body));
        continue;
      }
      if (opcode === 10) continue;
      if (opcode !== 0) {
        op = opcode;
        parts = [];
        size = 0;
      }
      parts.push(body);
      size += body.length;
      if (size > MAX) return drop();
      if (!fin) continue;
      const out = frame(op, parts.length === 1 ? parts[0] : Buffer.concat(parts));
      parts = [];
      for (const p of peers) if (p !== sock && !p.destroyed) p.write(out);
    }
  });
  sock.on('close', drop);
  sock.on('error', drop);
});

server.listen(port, () => console.log(`playrelay on :${port} (ws://localhost:${port}/r/<room>)`));
