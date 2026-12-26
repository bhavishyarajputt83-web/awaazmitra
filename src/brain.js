// Conversation brain: rule-based Hindi/Hinglish fallback + optional LLM.
const persona = require('../persona.json');

const FRAUD = /\b(otp|bank|account|pin|cvv|password|kyc|aadhaar|aadhar|debit|credit card|upi pin|verification code)\b/i;
const PROMOTION = /\b(promotion|collab|collaboration|sponsor|sponsorship|brand|advertis|paid|rate|price|charge|youtube|instagram promotion)\b/i;
const URGENT = /\b(urgent|emergency|turant|jaldi|hospital|accident|pareshan|mushkil)\b/i;
const DELIVERY = /\b(delivery|courier|parcel|order|address|location|ghar kahan|pata)\b/i;

const BYE = /\b(bye|dhanyavaad|dhanyavad|thank you|thanks|theek hai|thik hai|bas itna|rakhta hoon|rakhti hoon)\b|धन्यवाद|ठीक है|बस इतना/i;

function newSession(callId, from) {
  return { callId, from: from || 'unknown', stage: 'greeting', name: null, work: null, urgent: false, fraud: false, promotion: false, turns: [], retries: 0, startedAt: new Date().toISOString(), lastSeenAt: Date.now() };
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
    // Promotion/urgent par bhi caller ko brand/number bolne ka mauka do,
    // turant mat kaato — agla turn closing hoga.
    if (PROMOTION.test(text)) { session.promotion = true; reply = persona.promotionReply; session.stage = 'chat'; }
    else if (URGENT.test(text)) { session.urgent = true; reply = persona.urgentReply; action = 'escalate'; session.stage = 'chat'; }
    else reply = persona.askWork;
  } else if (session.stage === 'askWork') {
    session.work = text;
    if (PROMOTION.test(text)) { session.promotion = true; reply = persona.promotionReply; session.stage = 'chat'; }
    else if (URGENT.test(text)) { session.urgent = true; reply = persona.urgentReply; action = 'escalate'; session.stage = 'chat'; }
    else if (DELIVERY.test(text)) { reply = persona.deliveryReply; session.stage = 'chat'; }
    else { reply = persona.fallbackReply; session.stage = 'chat'; }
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
  const maxTurns = Number(process.env.MAX_TURNS || 8);
  const callerTurns = session.turns.filter(t => t.who === 'caller' && t.text).length;
  const system = [
    `Tum ${persona.ownerName} (${persona.brand}, Instagram ${persona.instagram}) ke AI call assistant "AwaazMitra" ho.`,
    'Caller se phone par natural Hindi/Hinglish me baat karo, jaise ek samajhdar insaan receptionist.',
    'Jawab Devanagari Hindi me do (brand/Instagram jaise English shabd waise hi chalenge), kyunki Hindi TTS Devanagari sabse saaf padhta hai.',
    'Har jawab chhota rakho: zyada se zyada 2 chhote vaakya, kyunki ye phone call hai, chat nahi.',
    'Pehle caller ka naam poochho, phir kaam, phir contact number. Ek baar me ek hi sawaal.',
    `Sakht rules: ${persona.rules.join('; ')}. Rate/price kabhi mat bolo, chahe caller kitna bhi poochhe — bolo Bhavishya khud batayenge.`,
    'OTP, bank, password, address kabhi mat do aur mat maango. Aisi baat aaye to vinamrata se mana karke call band karne ko bolo.',
    'Urgent/emergency lage to bolo ki Bhavishya ko turant alert bhej rahe ho.',
    'Jo jaankari pakki nahi hai wo mat banao. Caller ko saaf batao tum AI assistant ho, Bhavishya khud nahi.',
    callerTurns >= maxTurns - 1
      ? 'Ye aakhri turn hai: dhanyavaad bolkar baat samapt karo, message pahuncha dene ka bolo.'
      : 'Baat tab tak jaari rakho jab tak naam + kaam + number na mil jaye ya caller bye na bole.'
  ].join(' ');
  const messages = [{ role: 'system', content: system },
    ...session.turns.filter(t => t.text).map(t => ({ role: t.who === 'caller' ? 'user' : 'assistant', content: t.text })),
    { role: 'user', content: userText || '(call start hui hai, greeting bolo aur naam poochho)' }];
  const res = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ model, messages, max_tokens: 160, temperature: 0.6 }),
    signal: AbortSignal.timeout(Number(process.env.LLM_TIMEOUT_MS || 15000))
  });
  if (!res.ok) throw new Error('LLM HTTP ' + res.status);
  const data = await res.json();
  const replyText = data.choices?.[0]?.message?.content?.trim();
  if (!replyText) throw new Error('LLM empty reply');
  session.turns.push({ who: 'caller', text: userText || '' }, { who: 'bot', text: replyText });
  session.lastSeenAt = Date.now();
  if (PROMOTION.test(userText || '')) session.promotion = true;
  if (URGENT.test(userText || '')) session.urgent = true;
  if (session.stage === 'greeting') session.stage = 'askName';
  else if (session.stage === 'askName') { session.name = userText; session.stage = 'askWork'; }
  else if (session.stage === 'askWork') { session.work = userText; session.stage = 'chat'; }
  // Multi-turn: chat stage me baat chalti rehti hai; bye ya max turns par closing.
  let action = session.urgent && URGENT.test(userText || '') ? 'escalate' : 'continue';
  if ((userText && BYE.test(userText) && session.stage === 'chat') || callerTurns + 1 >= maxTurns) {
    session.stage = 'closing';
    if (action !== 'escalate') action = 'continue'; // server closing dekh kar hangup karega
  }
  return { reply: replyText, action, session };
}

async function reply(session, userText) {
  try {
    const r = await llmReply(session, userText);
    if (r) return r;
  } catch (e) { console.error('LLM fallback:', e.message); }
  return fallbackReply(session, userText);
}

module.exports = { newSession, fallbackReply, llmReply, reply, FRAUD, PROMOTION, URGENT, BYE };
