// ExoML generation for Exotel Programmable Voice.
//
// Sachchai (Exotel docs ke hisaab se):
// - ExoML <Gather> sirf DTMF (keypad digits) leta hai, speech nahi.
// - Caller ki awaaz sunne ke liye <Record> use hota hai; recording khatm hone
//   par Exotel action URL par RecordingUrl POST karta hai. Us audio ko hum
//   transcription (Whisper-compatible) se text bana kar brain ko dete hain,
//   phir agla <Say> + <Record> bhej dete hain. Ye turn-based baat-cheet hai.
// - Asli "Voicebot applet" App Bazaar flow me hota hai aur bidirectional
//   WebSocket (AgentStream, wss://) kholta hai — wo HTTP/ExoML nahi hai.
//   Uske liye /exotel/voicebot/resolver endpoint WSS URL deta hai
//   (VOICEBOT_WSS_URL env), aur realtime bot alag WSS server maangta hai.
const persona = require('./persona');
const { esc } = require('./twiml');

const voice = () => process.env.EXOTEL_VOICE || persona.exotelVoice || 'woman';
const language = () => process.env.EXOTEL_LANGUAGE || persona.exotelLanguage || 'hi';
const actionUrl = (path) => {
  const base = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
  return base ? base + path : path;
};

function sayTag(text, fallback = persona.greetingHi) {
  const safe = (typeof text === 'string' && text.trim() && text.trim() !== 'undefined')
    ? text : fallback;
  return `<Say voice="${esc(voice())}" language="${esc(language())}">${esc(safe)}</Say>`;
}

// Bolta hai, phir caller ki baat record karta hai (sunne ka ExoML tareeka).
function sayRecord(text, actionPath = '/exotel/voicebot') {
  const maxLength = process.env.RECORD_MAX_SECONDS || '30';
  const timeout = process.env.RECORD_TIMEOUT_SECONDS || '5';
  // Natural awaaz ke liye prerecorded greeting audio (MP3/WAV URL) optional hai;
  // sirf pehle turn par server isse use karta hai, yahan greetingAudio diya jaye to.
  return `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    sayTag(text) +
    `<Record action="${esc(actionUrl(actionPath))}" method="POST" maxLength="${esc(maxLength)}" timeout="${esc(timeout)}" finishOnKey="#" playBeep="false"/>` +
    sayTag(persona.noInputReply || 'Awaaz nahi aayi. Kripya dobara call karein. Namaste.') +
    `<Hangup/></Response>`;
}

// Prerecorded natural-voice greeting (ElevenLabs/Sarvam/Google se bana MP3/WAV)
// + phir Record. GREETING_AUDIO_URL env se aata hai.
function playRecord(audioUrl, fallbackText, actionPath = '/exotel/voicebot') {
  const maxLength = process.env.RECORD_MAX_SECONDS || '30';
  const timeout = process.env.RECORD_TIMEOUT_SECONDS || '5';
  return `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Play>${esc(audioUrl)}</Play>` +
    (fallbackText ? '' : '') +
    `<Record action="${esc(actionUrl(actionPath))}" method="POST" maxLength="${esc(maxLength)}" timeout="${esc(timeout)}" finishOnKey="#" playBeep="false"/>` +
    sayTag(persona.noInputReply || 'Awaaz nahi aayi. Kripya dobara call karein. Namaste.') +
    `<Hangup/></Response>`;
}

// DTMF fallback menu (jab transcription/LLM key na ho): 1 = promotion,
// 2 = urgent, 3 = message chhodo (Record), 0 = band karo.
function sayGatherDtmf(text, actionPath = '/exotel/voicebot') {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Gather numDigits="1" timeout="8" action="${esc(actionUrl(actionPath))}" method="POST">` +
    sayTag(text, persona.dtmfMenu) +
    `</Gather>` +
    sayTag(persona.noInputReply || 'Koi jawab nahi mila. Namaste.') +
    `<Hangup/></Response>`;
}

function sayHangupExoml(text) {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    sayTag(text) + `<Hangup/></Response>`;
}

module.exports = { sayRecord, playRecord, sayGatherDtmf, sayHangupExoml, sayTag, actionUrl };
