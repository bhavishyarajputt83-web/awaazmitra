// Save call summary to JSONL + optional webhook / Telegram notify.
const fs = require('fs'); const path = require('path');
const FILE = process.env.SUMMARY_FILE || path.join(__dirname, '..', 'data', 'calls.jsonl');

async function saveSummary(session) {
  const summary = {
    callId: session.callId, from: session.from, name: session.name, work: session.work,
    urgent: session.urgent, fraud: session.fraud, promotion: session.promotion,
    startedAt: session.startedAt, endedAt: new Date().toISOString(), turns: session.turns
  };
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.appendFileSync(FILE, JSON.stringify(summary) + '\n');
  const text = `📞 Shera CallBot\nCaller: ${summary.from}\nNaam: ${summary.name || '-'}\nKaam: ${summary.work || '-'}` +
    (summary.urgent ? '\n🚨 URGENT' : '') + (summary.fraud ? '\n⚠️ Fraud/OTP call kaati gayi' : '') +
    (summary.promotion ? '\n💼 Promotion enquiry (rate nahi bola)' : '');
  try {
    if (process.env.NOTIFY_WEBHOOK_URL) {
      await fetch(process.env.NOTIFY_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, summary }) });
    }
    if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
      await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text }) });
    }
  } catch (e) { console.error('notify failed:', e.message); }
  return summary;
}
module.exports = { saveSummary };
