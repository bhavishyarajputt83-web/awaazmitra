// Shera CallBot — webhook server (no dependencies, Node >= 18).
// Twilio Voice: POST /twilio/voice  then /twilio/respond
// Exotel passthru/applet: POST /exotel/voice (returns JSON/text for applet flow)
const http = require('http');
const { newSession, reply } = require('./brain');
const { sayGather, sayHangup } = require('./twiml');
const { saveSummary } = require('./summary');

const sessions = new Map();
const PORT = process.env.PORT || 3000;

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

async function handleTurn(callId, from, speech) {
  let s = sessions.get(callId);
  if (!s) { s = newSession(callId, from); sessions.set(callId, s); }
  const r = await reply(s, speech || '');
  if (r.action === 'hangup' || s.stage === 'closing' && r.action !== 'escalate' && speech) {
    // one closing turn then hang up next time; fraud hangs up immediately
  }
  return r;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/health') return send(res, 200, 'application/json', JSON.stringify({ ok: true, service: 'shera-callbot' }));
    if (url.pathname === '/twilio/voice' && req.method === 'POST') {
      const p = await readBody(req);
      const r = await handleTurn(p.CallSid || 'tw-' + Date.now(), p.From, '');
      return send(res, 200, 'text/xml', sayGather(r.reply, '/twilio/respond'));
    }
    if (url.pathname === '/twilio/respond' && req.method === 'POST') {
      const p = await readBody(req);
      const r = await handleTurn(p.CallSid, p.From, p.SpeechResult || '');
      if (r.action === 'hangup') { await saveSummary(r.session); sessions.delete(p.CallSid); return send(res, 200, 'text/xml', sayHangup(r.reply)); }
      if (r.session.stage === 'closing') { await saveSummary(r.session); sessions.delete(p.CallSid); return send(res, 200, 'text/xml', sayHangup(r.reply)); }
      return send(res, 200, 'text/xml', sayGather(r.reply, '/twilio/respond'));
    }
    if (url.pathname === '/exotel/voice') {
      // Exotel passthru/applet style: query/body params CallSid, From, speech/text.
      const p = req.method === 'POST' ? await readBody(req) : Object.fromEntries(url.searchParams);
      const r = await handleTurn(p.CallSid || p.call_sid || 'ex-' + Date.now(), p.From || p.from, p.SpeechResult || p.speech || p.text || '');
      if (r.action === 'hangup' || r.session.stage === 'closing') { await saveSummary(r.session); sessions.delete(r.session.callId); }
      return send(res, 200, 'application/json', JSON.stringify({
        say: r.reply, language: 'hi-IN', action: r.action,
        gather: r.action !== 'hangup' && r.session.stage !== 'closing',
        next: '/exotel/voice'
      }));
    }
    return send(res, 404, 'text/plain', 'not found');
  } catch (e) {
    console.error(e);
    return send(res, 500, 'text/xml', sayHangup('Maaf kijiye, kuch takneeki dikkat hai. Kripya baad mein call karein.'));
  }
});

if (require.main === module) server.listen(PORT, () => console.log('Shera CallBot listening on :' + PORT));
module.exports = server;
