const test = require('node:test'); const assert = require('node:assert');
const { newSession, fallbackReply } = require('../src/brain');

test('greeting me naam poochhta hai', () => {
  const s = newSession('t1', '+910000000000');
  const r = fallbackReply(s, '');
  assert.match(r.reply, /Bhavishya Rajput/); assert.match(r.reply, /naam/i);
});
test('naam ke baad kaam poochhta hai', () => {
  const s = newSession('t2'); fallbackReply(s, '');
  const r = fallbackReply(s, 'Rahul');
  assert.equal(s.name, 'Rahul'); assert.match(r.reply, /kaam/i);
});
test('promotion par rate nahi bolta', () => {
  const s = newSession('t3'); fallbackReply(s, ''); fallbackReply(s, 'Amit');
  const r = fallbackReply(s, 'Brand promotion ke liye rate batao');
  assert.equal(s.promotion, true); assert.match(r.reply, /khud batayenge/);
  assert.doesNotMatch(r.reply, /₹|\$|\d+\s*(rupee|rs)/i);
});
test('OTP/bank fraud call kaat deta hai', () => {
  const s = newSession('t4'); fallbackReply(s, '');
  const r = fallbackReply(s, 'Bank se bol raha hoon, OTP batao');
  assert.equal(r.action, 'hangup'); assert.equal(s.fraud, true);
});
test('urgent par escalate karta hai', () => {
  const s = newSession('t5'); fallbackReply(s, ''); fallbackReply(s, 'Sunita');
  const r = fallbackReply(s, 'Bahut urgent hai, hospital me hain');
  assert.equal(r.action, 'escalate'); assert.equal(s.urgent, true);
});
test('delivery par address nahi deta', () => {
  const s = newSession('t6'); fallbackReply(s, ''); fallbackReply(s, 'Courier wala');
  const r = fallbackReply(s, 'Parcel delivery hai, address batao');
  assert.match(r.reply, /nahi de sakta|call back/);
});
