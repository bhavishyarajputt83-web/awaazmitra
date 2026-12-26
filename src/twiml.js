// TwiML generation for Twilio Voice (Say + Gather speech, Hindi).
const persona = require('./persona');
// null/undefined kabhi literal "undefined" bankar na bole.
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function sayGather(text, actionUrl) {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Gather input="speech" language="${persona.language}" speechTimeout="auto" action="${esc(actionUrl)}" method="POST">` +
    `<Say voice="${persona.voice}" language="${persona.language}">${esc(text)}</Say></Gather>` +
    `<Say voice="${persona.voice}" language="${persona.language}">${esc(persona.closing)}</Say><Hangup/></Response>`;
}
function sayHangup(text) {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Say voice="${persona.voice}" language="${persona.language}">${esc(text)}</Say><Hangup/></Response>`;
}
module.exports = { sayGather, sayHangup, esc };
