// Caller ki recording ko text me badlo (speech-to-text).
// OpenAI-compatible /audio/transcriptions endpoint use hota hai, isliye
// OPENAI_BASE_URL badal kar koi bhi compatible provider chal sakta hai.
// Bina OPENAI_API_KEY ke ye null deta hai — server phir DTMF/voicemail
// fallback par chala jata hai. Key kabhi code me mat dalo, sirf env me.

function transcribeConfigured() {
  return Boolean(process.env.OPENAI_API_KEY);
}

async function downloadRecording(url) {
  const headers = {};
  // Kuch Exotel recording URLs ko API key/token basic-auth chahiye hota hai.
  if (process.env.EXOTEL_API_KEY && process.env.EXOTEL_API_TOKEN) {
    headers.Authorization = 'Basic ' + Buffer.from(
      process.env.EXOTEL_API_KEY + ':' + process.env.EXOTEL_API_TOKEN
    ).toString('base64');
  }
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error('Recording download HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  const type = res.headers.get('content-type') || 'audio/wav';
  return { buf, type };
}

function extFor(type, url) {
  if (/mp3|mpeg/.test(type) || /\.mp3(\?|$)/.test(url)) return 'mp3';
  if (/ogg/.test(type) || /\.ogg(\?|$)/.test(url)) return 'ogg';
  if (/m4a|mp4/.test(type) || /\.m4a(\?|$)/.test(url)) return 'm4a';
  return 'wav';
}

// Returns transcript string, ya null (key nahi / khaali awaaz).
async function transcribeRecording(recordingUrl) {
  if (!transcribeConfigured() || !recordingUrl) return null;
  const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.TRANSCRIBE_MODEL || 'whisper-1';
  const { buf, type } = await downloadRecording(recordingUrl);
  if (!buf.length) return null;

  const form = new FormData();
  form.append('file', new Blob([buf], { type }), 'caller.' + extFor(type, recordingUrl));
  form.append('model', model);
  form.append('language', process.env.TRANSCRIBE_LANGUAGE || 'hi');
  form.append('prompt', 'Hindi Hinglish phone call. Naam, brand, promotion, urgent, delivery jaise shabd aa sakte hain.');

  const timeoutMs = Number(process.env.TRANSCRIBE_TIMEOUT_MS || 20000);
  const res = await fetch(base + '/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY },
    body: form,
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error('Transcription HTTP ' + res.status);
  const data = await res.json();
  const text = (data.text || '').trim();
  return text || null;
}

module.exports = { transcribeRecording, transcribeConfigured, downloadRecording };
