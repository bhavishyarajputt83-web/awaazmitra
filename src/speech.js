// Speech pipeline bina paid key ke:
// - STT: self-hosted Whisper-compatible server (faster-whisper / whisper.cpp
//   server / speaches) ka HTTP endpoint, ya OpenAI-compatible key ho to wahi.
//   STT_URL set karo (POST multipart file=...wav, jawab {text}).
//   Kuch na ho to null — bot DTMF par chalega aur caller ki baat summary me
//   "suni gayi, samjhi nahi" note hogi. Jhootha jawab nahi banega.
// - TTS: self-hosted Piper (Hindi voice) jaisa HTTP endpoint TTS_URL
//   (POST JSON {text, language}, jawab WAV audio). Ya prerecorded reply
//   audios: REPLY_AUDIO_DIR me stage-wise WAV (askWork.wav, closing.wav...).
//   Kuch na ho to null — bot greeting audio ke baad chup rahega, isliye
//   kam se kam GREETING_AUDIO_URL + REPLY_AUDIO_DIR zaroor rakho.
const fs = require('fs');
const path = require('path');
const { parseWav, makeWav, resample } = require('./audio');

const timeout = ms => AbortSignal.timeout(Number(ms || 15000));

function sttConfigured() { return Boolean(process.env.STT_URL || process.env.OPENAI_API_KEY); }
function ttsConfigured() { return Boolean(process.env.TTS_URL || process.env.REPLY_AUDIO_DIR); }

// PCM16 utterance -> text | null
async function transcribePcm(pcm, sampleRate) {
  const wav = makeWav(pcm, sampleRate);
  if (process.env.STT_URL) {
    const form = new FormData();
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'caller.wav');
    form.append('model', process.env.TRANSCRIBE_MODEL || 'whisper-1');
    form.append('language', process.env.TRANSCRIBE_LANGUAGE || 'hi');
    const headers = {};
    if (process.env.STT_API_KEY) headers.Authorization = 'Bearer ' + process.env.STT_API_KEY;
    const res = await fetch(process.env.STT_URL, { method: 'POST', headers, body: form, signal: timeout(process.env.STT_TIMEOUT_MS) });
    if (!res.ok) throw new Error('STT HTTP ' + res.status);
    const data = await res.json().catch(() => ({}));
    return (data.text || data.transcript || '').trim() || null;
  }
  if (process.env.OPENAI_API_KEY) {
    const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const form = new FormData();
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'caller.wav');
    form.append('model', process.env.TRANSCRIBE_MODEL || 'whisper-1');
    form.append('language', process.env.TRANSCRIBE_LANGUAGE || 'hi');
    const res = await fetch(base + '/audio/transcriptions', {
      method: 'POST', headers: { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY },
      body: form, signal: timeout(process.env.STT_TIMEOUT_MS)
    });
    if (!res.ok) throw new Error('STT HTTP ' + res.status);
    const data = await res.json();
    return (data.text || '').trim() || null;
  }
  return null;
}

const audioCache = new Map();
async function fetchAudioPcm(url, targetRate) {
  if (audioCache.has(url + '@' + targetRate)) return audioCache.get(url + '@' + targetRate);
  const res = await fetch(url, { signal: timeout(10000) });
  if (!res.ok) throw new Error('audio HTTP ' + res.status);
  const parsed = parseWav(Buffer.from(await res.arrayBuffer()));
  if (!parsed) throw new Error('audio WAV nahi hai (PCM16 WAV rakho): ' + url);
  const pcm = resample(parsed.pcm, parsed.sampleRate, targetRate);
  audioCache.set(url + '@' + targetRate, pcm);
  return pcm;
}

// Text -> PCM16 at targetRate | null. stageKey prerecorded file ke liye.
async function synthesize(text, targetRate, stageKey) {
  if (process.env.TTS_URL) {
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.TTS_API_KEY) headers.Authorization = 'Bearer ' + process.env.TTS_API_KEY;
    const res = await fetch(process.env.TTS_URL, {
      method: 'POST', headers,
      body: JSON.stringify({ text, language: process.env.TTS_LANGUAGE || 'hi-IN', voice: process.env.TTS_VOICE || undefined }),
      signal: timeout(process.env.TTS_TIMEOUT_MS)
    });
    if (!res.ok) throw new Error('TTS HTTP ' + res.status);
    const parsed = parseWav(Buffer.from(await res.arrayBuffer()));
    if (!parsed) throw new Error('TTS jawab WAV nahi hai');
    return resample(parsed.pcm, parsed.sampleRate, targetRate);
  }
  if (process.env.REPLY_AUDIO_DIR && stageKey) {
    const file = path.join(process.env.REPLY_AUDIO_DIR, stageKey + '.wav');
    if (fs.existsSync(file)) {
      const parsed = parseWav(fs.readFileSync(file));
      if (parsed) return resample(parsed.pcm, parsed.sampleRate, targetRate);
    }
  }
  return null;
}

// Natural greeting: GREETING_AUDIO_URL (WAV) sabse pehle, warna TTS se greeting text.
async function greetingPcm(targetRate, greetingText) {
  if (process.env.GREETING_AUDIO_URL) {
    try { return await fetchAudioPcm(process.env.GREETING_AUDIO_URL, targetRate); }
    catch (e) { console.error('greeting audio:', e.message); }
  }
  return synthesize(greetingText, targetRate, 'greeting');
}

module.exports = { sttConfigured, ttsConfigured, transcribePcm, synthesize, greetingPcm, fetchAudioPcm };
