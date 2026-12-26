// AwaazMitra — webhook server (no dependencies, Node >= 18).
//
// Endpoints:
// - POST /twilio/voice, /twilio/respond   Twilio TwiML Say+Gather (speech)
// - GET|POST /exotel/voice                Exotel Passthru JSON (sirf greeting
//                                         type flow ke liye; baat-cheet nahi)
// - GET|POST /exotel/voicebot             Exotel ExoML: <Say> + <Record> loop.
//                                         Caller ki recording RecordingUrl se
//                                         aati hai, transcribe hokar brain
//                                         (LLM ya rules) jawab deta hai,
//                                         phir agla <Say>+<Record>. Yahi
//                                         bolne + sunne wala raasta hai.
// - GET /exotel/voicebot/resolver         Voicebot applet ke liye dynamic
//                                         resolver: apne WSS bot ka URL deta hai.
// - WSS /exotel/voicebot/ws               AgentStream bidirectional bot:
//                                         caller ki PCM awaaz sunta hai (VAD +
//                                         self-hosted STT, bina paid key),
//                                         rule brain jawab deta hai, TTS ya
//                                         prerecorded audio wapas bajta hai.
// - GET /health
const http = require('http');
const persona = require('./persona');
const { newSession, reply } = require('./brain');
const { sayGather, sayHangup } = require('./twiml');
const { sayRecord, playRecord, sayGatherDtmf, sayHangupExoml } = require('./exoml');
const { transcribeRecording, transcribeConfigured } = require('./transcribe');
const { saveSummary } = require('./summary');
const { handleUpgrade } = require('./ws');
const { VoicebotSession } = require('./voicebot');
const speech = require('./speech');

const sessions = new Map();
const PORT = process.env.PORT || 3000;
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MS || 15 * 60 * 1000);

function readBody(req) {
  return new Promise(resolve => {
    let b = ''; req.on('data', c => b += c);
    req.on('end', () => {
      const ct = req.headers['content-type'] || '';
      if (ct.includes('application/json')) { try { return resolve(JSON.parse(b || '{}')); } catch { return resolve({}); } }
      resolve(Object.fromEntries(new URLSearchParams(b)));
    });
  });
}
const send = (res, code, type, body) => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
const sendXml = (res, body) => send(res, 200, 'text/xml', body);

function getSession(callId, from) {
  const now = Date.now();
  for (const [id, s] of sessions) if (now - (s.lastSeenAt || now) > SESSION_TTL_MS) sessions.delete(id);
  let s = sessions.get(callId);
  if (!s) { s = newSession(callId, from); sessions.set(callId, s); }
  s.lastSeenAt = now;
  if (from && s.from === 'unknown') s.from = from;
  return s;
}

async function handleTurn(callId, from, speech) {
  const s = getSession(callId, from);
  return reply(s, speech || '');
}

async function finishSession(session) {
  try { await saveSummary(session); } catch (e) { console.error('summary failed:', e.message); }
  sessions.delete(session.callId);
}

function dtmfToText(digit) {
  return { '1': 'Brand promotion collaboration ke liye call kiya hai',
           '2': 'Bahut urgent kaam hai',
           '3': 'Message chhodna hai' }[digit] || '';
}

async function handleExotelVoicebot(req, res, url) {
  const p = req.method === 'POST' ? await readBody(req) : Object.fromEntries(url.searchParams);
  const callId = p.CallSid || p.call_sid || p.CallUUID || 'ex-' + Date.now();
  const from = p.CallFrom || p.From || p.from;
  const session = getSession(callId, from);
  const isFirstHit = session.turns.length === 0 && !p.RecordingUrl && !p.DigitsPressed && !p.SpeechResult && !p.speech && !p.text;

  if (isFirstHit) {
    session.stage = 'askName';
    session.turns.push({ who: 'bot', text: persona.greetingHi || persona.greeting });
    if (process.env.GREETING_AUDIO_URL) {
      return sendXml(res, playRecord(process.env.GREETING_AUDIO_URL, persona.greetingHi));
    }
    if (!transcribeConfigured() && process.env.EXOTEL_DTMF_FALLBACK !== 'false') {
      return sendXml(res, sayGatherDtmf(persona.dtmfMenu));
    }
    return sendXml(res, sayRecord(persona.greetingHi || persona.greeting));
  }

  let speech = p.SpeechResult || p.speech || p.text || '';
  if (!speech && p.DigitsPressed) speech = dtmfToText(String(p.DigitsPressed).trim());
  if (!speech && p.RecordingUrl) {
    try { speech = (await transcribeRecording(p.RecordingUrl)) || ''; }
    catch (e) { console.error('transcribe failed:', e.message); speech = ''; }
    if (speech) session.recordingUrl = p.RecordingUrl;
  }

  if (!speech) {
    session.retries = (session.retries || 0) + 1;
    if (session.retries <= 2 && transcribeConfigured()) {
      return sendXml(res, sayRecord(persona.retryReply));
    }
    session.work = session.work || '(caller ka message record hua, transcription nahi hua)';
    if (p.RecordingUrl) session.recordingUrl = p.RecordingUrl;
    await finishSession(session);
    return sendXml(res, sayHangupExoml(persona.closing));
  }
  session.retries = 0;

  const r = await reply(session, speech);
  if (r.action === 'hangup' || session.stage === 'closing') {
    await finishSession(session);
    return sendXml(res, sayHangupExoml(r.reply));
  }
  return sendXml(res, sayRecord(r.reply));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/health') {
      return send(res, 200, 'application/json', JSON.stringify({
        ok: true, service: 'awaazmitra',
        llm: Boolean(process.env.OPENAI_API_KEY),
        transcription: transcribeConfigured(),
        voicebotWss: true, stt: speech.sttConfigured(), tts: speech.ttsConfigured(),
        greetingAudio: Boolean(process.env.GREETING_AUDIO_URL)
      }));
    }
    if (url.pathname === '/twilio/voice' && req.method === 'POST') {
      const p = await readBody(req);
      const r = await handleTurn(p.CallSid || 'tw-' + Date.now(), p.From, '');
      return sendXml(res, sayGather(r.reply, '/twilio/respond'));
    }
    if (url.pathname === '/twilio/respond' && req.method === 'POST') {
      const p = await readBody(req);
      const r = await handleTurn(p.CallSid, p.From, p.SpeechResult || '');
      if (r.action === 'hangup' || r.session.stage === 'closing') {
        await finishSession(r.session);
        return sendXml(res, sayHangup(r.reply));
      }
      return sendXml(res, sayGather(r.reply, '/twilio/respond'));
    }
    if (url.pathname === '/exotel/voicebot/resolver') {
      // Apna hi WSS bot: PUBLIC_BASE_URL ya request host se banao.
      // VOICEBOT_WSS_URL set ho to wahi (alag bot server) use hota hai.
      if (process.env.VOICEBOT_WSS_URL) {
        return send(res, 200, 'application/json', JSON.stringify({ url: process.env.VOICEBOT_WSS_URL }));
      }
      const base = (process.env.PUBLIC_BASE_URL || ('https://' + req.headers.host)).replace(/\/$/, '');
      const wss = base.replace(/^http/, 'ws') + '/exotel/voicebot/ws?sample-rate=' +
        (process.env.VOICEBOT_SAMPLE_RATE || '16000');
      return send(res, 200, 'application/json', JSON.stringify({ url: wss }));
    }
    if (url.pathname === '/exotel/voicebot') {
      return handleExotelVoicebot(req, res, url);
    }
    if (url.pathname === '/exotel/voice') {
      const p = req.method === 'POST' ? await readBody(req) : Object.fromEntries(url.searchParams);
      const r = await handleTurn(p.CallSid || p.call_sid || 'ex-' + Date.now(), p.CallFrom || p.From || p.from, p.SpeechResult || p.speech || p.text || '');
      if (r.action === 'hangup' || r.session.stage === 'closing') await finishSession(r.session);
      return send(res, 200, 'application/json', JSON.stringify({
        say: r.reply, language: 'hi-IN', action: r.action,
        gather: r.action !== 'hangup' && r.session.stage !== 'closing',
        next: '/exotel/voicebot'
      }));
    }
    return send(res, 404, 'text/plain', 'not found');
  } catch (e) {
    console.error(e);
    return sendXml(res, sayHangupExoml('माफ़ कीजिए, कुछ तकनीकी दिक्कत है। कृपया बाद में कॉल करें।'));
  }
});

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/exotel/voicebot/ws') { socket.destroy(); return; }
  const ws = handleUpgrade(req, socket, head);
  if (ws) new VoicebotSession(ws);
});

if (require.main === module) server.listen(PORT, () => console.log('AwaazMitra listening on :' + PORT));
module.exports = server;
