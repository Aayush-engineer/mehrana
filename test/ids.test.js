const test = require('node:test'), assert = require('node:assert/strict');
const { newOrderId } = require('../src/lib/ids');
test('order numbers look right and do not repeat', () => {
  const seen = []; 
  for (let i = 0; i < 1500; i++) { const id = newOrderId(seen); assert.match(id, /^MEH[A-HJKMNP-Z2-9]{6}$/); assert.ok(!seen.some(o => o.id === id)); seen.push({ id }); }
});
