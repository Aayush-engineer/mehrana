const test = require('node:test'), assert = require('node:assert/strict');
const m = require('../client/manifest.json');
test('the payment script loads before the WhatsApp ordering script, so it can take over checkout first', () => {
  const a = m.js.indexOf('pay-online.js'), b = m.js.indexOf('whatsapp-order.js');
  assert.ok(a >= 0 && b >= 0 && a < b);
});
