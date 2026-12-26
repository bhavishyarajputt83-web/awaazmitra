// Conversation brain: rule-based Hindi/Hinglish fallback + optional LLM.
const persona = require('../persona.json');

const FRAUD = /\b(otp|bank|account|pin|cvv|password|kyc|aadhaar|aadhar|debit|credit card|upi pin|verification code)\b/i;
const PROMOTION = /\b(promotion|collab|collaboration|sponsor|sponsorship|brand|advertis|paid|rate|price|charge|youtube|instagram promotion)\b/i;
const URGENT = /\b(urgent|emergency|turant|jaldi|hospital|accident|pareshan|mushkil)\b/i;
const DELIVERY = /\b(delivery|courier|parcel|order|address|location|ghar kahan|pata)\b/i;

function newSession(callId, from) {
  return { callId, from: from || 'unknown', stage: 'greeting', name: null, work: null, urgent: false, fraud: false, promotion: false, turns: [], startedAt: new Date().toISOString() };
}

// Returns { reply, action: 'continue'|'hangup'|'escalate', session }
function fallbackReply(session, userText) {
  const text = (userText || '').trim();
  session.turns.push({ who: 'caller', text });
  let reply, action = 'continue';

  if (FRAUD.test(text)) {
    session.fraud = true; reply = persona.fraudReply; action = 'hangup';
  } else if (session.stage === 'greeting') {
    session.stage = 'askName'; reply = persona.greeting + ' ' + persona.askName;
    if (text) { session.work = text; }
  } else if (session.stage === 'askName') {
    session.name = text || null; session.stage = 'askWork';
    if (PROMOTION.test(text)) { session.promotion = true; reply = persona.promotionReply; session.stage = 'closing'; }
    else if (URGENT.test(text)) { session.urgent = true; reply = persona.urgentReply; action = 'escalate'; session.stage = 'closing'; }
    else reply = persona.askWork;
  } else if (session.stage === 'askWork') {
    session.work = text; session.stage = 'closing';
    if (PROMOTION.test(text)) { session.promotion = true; reply = persona.promotionReply; }
    else if (URGENT.test(text)) { session.urgent = true; reply = persona.urgentReply; action = 'escalate'; }
    else if (DELIVERY.test(text)) { reply = persona.deliveryReply; }
    else reply = persona.fallbackReply;
  } else {
    reply = persona.closing; action = 'hangup';
  }
  session.turns.push({ who: 'bot', text: reply });
  return { reply, action, session };
}

async function llmReply(session, userText) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  // Safety first: fraud check always rule-based, LLM never sees OTP requests.
  if (FRAUD.test(userText || '')) return fallbackReply(session, userText);
  const system = `Tum ${persona.ownerName} (${persona.brand}) ke AI call assistant ho. Hindi/Hinglish me chhota, natural jawab do (max 2 line). Rules: ${persona.rules.join('; ')}. Caller ka naam aur kaam poochho, message lene ka bolo.`;
  const messages = [{ role: 'system', content: system },
    ...session.turns.map(t => ({ role: t.who === 'caller' ? 'user' : 'assistant', content: t.text })),
    { role: 'user', content: userText || '(call start)' }];
  const res = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ model, messages, max_tokens: 120, temperature: 0.6 })
  });
  if (!res.ok) throw new Error('LLM HTTP ' + res.status);
  const data = await res.json();
  const reply = data.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new Error('LLM empty reply');
  session.turns.push({ who: 'caller', text: userText || '' }, { who: 'bot', text: reply });
  if (session.stage === 'greeting') session.stage = 'askName';
  else if (session.stage === 'askName') { session.name = userText; session.stage = 'askWork'; }
  else if (session.stage === 'askWork') { session.work = userText; session.stage = 'closing'; }
  const action = URGENT.test(userText || '') ? 'escalate' : 'continue';
  if (action === 'escalate') session.urgent = true;
  return { reply, action, session };
}

async function reply(session, userText) {
  try {
    const r = await llmReply(session, userText);
    if (r) return r;
  } catch (e) { console.error('LLM fallback:', e.message); }
  return fallbackReply(session, userText);
}

module.exports = { newSession, fallbackReply, reply, FRAUD, PROMOTION, URGENT };
