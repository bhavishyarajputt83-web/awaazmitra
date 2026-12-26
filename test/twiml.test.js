const test = require('node:test'); const assert = require('node:assert');
const { sayGather, sayHangup } = require('../src/twiml');

test('TwiML Gather Hindi speech ke saath', () => {
  const x = sayGather('Namaste <bhai> & dost', '/twilio/respond');
  assert.match(x, /<Gather input="speech" language="hi-IN"/);
  assert.match(x, /&lt;bhai&gt; &amp; dost/);
  assert.match(x, /action="\/twilio\/respond"/);
});
test('TwiML Hangup', () => {
  const x = sayHangup('Namaste');
  assert.match(x, /<Hangup\/>/); assert.match(x, /hi-IN/);
});
