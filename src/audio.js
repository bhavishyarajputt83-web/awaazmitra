// Audio helpers for Exotel AgentStream: raw PCM16 mono little-endian.
// Exotel frames: 20 ms each (320 bytes @8k, 640 @16k, 960 @24k), base64.
// Outgoing: ~100 ms chunks, multiple of one 20 ms frame.

function rms(pcm) {
  if (!pcm || pcm.length < 2) return 0;
  let sum = 0; const n = Math.floor(pcm.length / 2);
  for (let i = 0; i < n; i++) { const v = pcm.readInt16LE(i * 2) / 32768; sum += v * v; }
  return Math.sqrt(sum / n);
}

// Parse a WAV (RIFF) buffer -> { pcm: Buffer mono PCM16, sampleRate }.
// Supports PCM16 and float32, mono/stereo (downmix). MP3 nahi chalta —
// greeting/reply audio WAV rakho (ffmpeg: -ac 1 -ar 16000 -sample_fmt s16).
function parseWav(buf) {
  if (!buf || buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' ||
      buf.toString('ascii', 8, 12) !== 'WAVE') return null;
  let fmt = null, data = null;
  for (let off = 12; off + 8 <= buf.length;) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    const body = buf.subarray(off + 8, Math.min(buf.length, off + 8 + size));
    if (id === 'fmt ') fmt = body;
    if (id === 'data') data = body;
    off += 8 + size + (size % 2);
  }
  if (!fmt || !data || fmt.length < 16) return null;
  const format = fmt.readUInt16LE(0), channels = fmt.readUInt16LE(2) || 1;
  const sampleRate = fmt.readUInt32LE(4), bits = fmt.readUInt16LE(14);
  const bytesPer = bits / 8;
  if (![1, 3].includes(format) || ![16, 32].includes(bits)) return null;
  const frames = Math.floor(data.length / (bytesPer * channels));
  const pcm = Buffer.alloc(frames * 2);
  for (let i = 0; i < frames; i++) {
    let acc = 0;
    for (let c = 0; c < channels; c++) {
      const o = (i * channels + c) * bytesPer;
      acc += format === 3 ? data.readFloatLE(o) : data.readInt16LE(o) / 32768;
    }
    const v = Math.max(-1, Math.min(1, acc / channels));
    pcm.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  return { pcm, sampleRate };
}

function makeWav(pcm, sampleRate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22); h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

// Linear resample PCM16 mono.
function resample(pcm, fromRate, toRate) {
  if (!pcm.length || fromRate === toRate) return Buffer.from(pcm);
  const inN = Math.floor(pcm.length / 2);
  const outN = Math.max(1, Math.round(inN * toRate / fromRate));
  const out = Buffer.alloc(outN * 2);
  for (let i = 0; i < outN; i++) {
    const pos = i * fromRate / toRate;
    const j = Math.min(inN - 1, Math.floor(pos));
    const frac = pos - j;
    const a = pcm.readInt16LE(j * 2);
    const b = pcm.readInt16LE(Math.min(inN - 1, j + 1) * 2);
    out.writeInt16LE(Math.round(a + (b - a) * frac), i * 2);
  }
  return out;
}

// Split PCM into Exotel outgoing chunks: ~100 ms, multiple of 20 ms frame,
// silence-padded at end so last chunk is whole frames.
function chunkPcm(pcm, sampleRate, chunkMs = 100) {
  const frameBytes = sampleRate * 2 * 20 / 1000; // 320/640/960
  const chunkBytes = Math.max(frameBytes, Math.round(sampleRate * 2 * chunkMs / 1000 / frameBytes) * frameBytes);
  const chunks = [];
  for (let off = 0; off < pcm.length; off += chunkBytes) {
    let part = pcm.subarray(off, off + chunkBytes);
    if (part.length % frameBytes) {
      part = Buffer.concat([part, Buffer.alloc(frameBytes - (part.length % frameBytes))]);
    }
    chunks.push(Buffer.from(part));
  }
  return chunks;
}

// Voice activity: utterance khatm jab bolne ke baad kuch der chuppi ho.
class Vad {
  constructor({ threshold = 0.02, silenceMs = 900, minSpeechMs = 300, maxMs = 20000 } = {}) {
    Object.assign(this, { threshold, silenceMs, minSpeechMs, maxMs });
    this.reset();
  }
  reset() { this.buffers = []; this.speechMs = 0; this.silenceMsRun = 0; this.totalMs = 0; this.heard = false; }
  // Returns Buffer (utterance PCM) jab turn khatm, warna null.
  push(pcm, frameMs = 20) {
    const level = rms(pcm);
    this.totalMs += frameMs;
    if (level >= this.threshold) {
      this.heard = true; this.speechMs += frameMs; this.silenceMsRun = 0;
      this.buffers.push(Buffer.from(pcm));
    } else if (this.heard) {
      this.silenceMsRun += frameMs;
      this.buffers.push(Buffer.from(pcm)); // trailing chuppi bhi rakho, STT ko madad
    }
    const done = this.heard && this.speechMs >= this.minSpeechMs &&
      (this.silenceMsRun >= this.silenceMs || this.totalMs >= this.maxMs);
    if (!done) return null;
    const out = Buffer.concat(this.buffers);
    this.reset();
    return out;
  }
}

module.exports = { rms, parseWav, makeWav, resample, chunkPcm, Vad };
