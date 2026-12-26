// Minimal RFC6455 WebSocket server (no dependencies).
// Sirf utna jitna Exotel AgentStream ko chahiye: text JSON frames,
// ping->pong, close. Client frames masked hote hain (spec), server ke nahi.
const crypto = require('crypto');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function acceptKey(key) {
  return crypto.createHash('sha1').update(key + GUID).digest('base64');
}

function encodeFrame(opcode, payload) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload));
  let header;
  if (data.length < 126) { header = Buffer.alloc(2); header[1] = data.length; }
  else if (data.length < 65536) { header = Buffer.alloc(4); header[1] = 126; header.writeUInt16BE(data.length, 2); }
  else { header = Buffer.alloc(10); header[1] = 127; header.writeBigUInt64BE(BigInt(data.length), 2); }
  header[0] = 0x80 | opcode;
  return Buffer.concat([header, data]);
}

// Incremental frame parser. push(chunk) -> [{opcode, payload:Buffer}]
class FrameParser {
  constructor() { this.buf = Buffer.alloc(0); this.fragments = []; this.fragmentOpcode = null; }
  push(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    const out = [];
    for (;;) {
      if (this.buf.length < 2) break;
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = Boolean(b0 & 0x80), opcode = b0 & 0x0f, masked = Boolean(b1 & 0x80);
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < off + 2) break; len = this.buf.readUInt16BE(off); off += 2; }
      else if (len === 127) {
        if (this.buf.length < off + 8) break;
        len = Number(this.buf.readBigUInt64BE(off)); off += 8;
      }
      let mask = null;
      if (masked) { if (this.buf.length < off + 4) break; mask = this.buf.subarray(off, off + 4); off += 4; }
      if (this.buf.length < off + len) break;
      let payload = Buffer.from(this.buf.subarray(off, off + len));
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      this.buf = this.buf.subarray(off + len);
      if (opcode === 0) { // continuation
        this.fragments.push(payload);
        if (fin) { out.push({ opcode: this.fragmentOpcode ?? 1, payload: Buffer.concat(this.fragments) }); this.fragments = []; this.fragmentOpcode = null; }
      } else if (!fin && (opcode === 1 || opcode === 2)) {
        this.fragmentOpcode = opcode; this.fragments = [payload];
      } else out.push({ opcode, payload });
    }
    return out;
  }
}

class WsConnection {
  constructor(socket) {
    this.socket = socket; this.parser = new FrameParser(); this.closed = false;
    this.onmessage = null; this.onclose = null;
    socket.on('data', chunk => {
      for (const f of this.parser.push(chunk)) {
        if (f.opcode === 9) this.raw(encodeFrame(10, f.payload)); // ping->pong
        else if (f.opcode === 8) { this.close(); }
        else if (f.opcode === 1 || f.opcode === 2) { try { this.onmessage?.(f.payload.toString('utf8')); } catch (e) { console.error('ws handler:', e.message); } }
      }
    });
    socket.on('close', () => this.emitClose());
    socket.on('error', () => this.emitClose());
  }
  emitClose() { if (!this.closed) { this.closed = true; try { this.onclose?.(); } catch {} } }
  raw(buf) { if (!this.closed && !this.socket.destroyed) this.socket.write(buf); }
  send(text) { this.raw(encodeFrame(1, text)); }
  ping() { this.raw(encodeFrame(9, Buffer.alloc(0))); }
  close() {
    if (this.closed) return;
    try { this.socket.write(encodeFrame(8, Buffer.alloc(0))); } catch {}
    try { this.socket.end(); } catch {}
    this.emitClose();
  }
}

// HTTP upgrade handler. Returns WsConnection ya null (reject).
function handleUpgrade(req, socket, head) {
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade || '').toLowerCase() !== 'websocket') {
    socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return null;
  }
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`);
  socket.setNoDelay(true);
  const ws = new WsConnection(socket);
  if (head && head.length) socket.unshift(head);
  return ws;
}

module.exports = { acceptKey, encodeFrame, FrameParser, WsConnection, handleUpgrade };
