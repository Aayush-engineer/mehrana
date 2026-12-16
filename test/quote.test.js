const test = require('node:test'), assert = require('node:assert/strict');
const { buildQuote, tierPercent } = require('../src/lib/quote');
const { sign, verify } = require('../src/lib/signing');
const P = [{ id: 1, name: 'Clock', price: 4000 }, { id: 2, name: 'Elephant', price: 1900 }, { id: 3, name: 'Lamp', price: 2400, discount: 10 }];
const T = [{ min: 100, percent: 20 }, { min: 10, percent: 5 }, { min: 25, percent: 10 }, { min: 50, percent: 15 }];
const q = (items, extra = {}) => buildQuote({ items, products: P, tiers: T, ...extra });

test('tier percentages follow the table, even when it is unsorted', () => {
  assert.deepEqual([9, 10, 24, 25, 49, 50, 100, 500].map(n => tierPercent(T, n)), [0, 5, 5, 10, 10, 15, 20, 20]);
  assert.equal(tierPercent([], 50), 0);
});
test('one product: tier, unit price and totals', () => {
  const r = q([{ id: 1, qty: 30 }]);
  assert.equal(r.percent, 10); assert.equal(r.lines[0].unit, 3600); assert.equal(r.total, 108000); assert.equal(r.discount, 12000);
});
test('the tier uses the total pieces across all lines', () => {
  const r = q([{ id: 1, qty: 6 }, { id: 2, qty: 4 }]);
  assert.equal(r.qtyTotal, 10); assert.equal(r.percent, 5); assert.equal(r.total, 6 * 3800 + 4 * 1805);
});
test('product discounts apply first, then the bulk tier', () => assert.equal(q([{ id: 3, qty: 10 }]).total, 20520));
test('extras are added without a discount and may be free', () => {
  const r = q([{ id: 1, qty: 10 }], { extras: [{ label: 'Branding', unit: 150, qty: 10 }, { label: 'Gift box', unit: 0, qty: 10 }] });
  assert.equal(r.total, 10 * 3800 + 1500); assert.equal(r.lines[2].unit, 0);
});
test('prices sent by the browser are ignored', () => assert.equal(q([{ id: 1, qty: 1, price: 1, unit: 1 }]).total, 4000));
test('bad input is refused', () => {
  for (const bad of [[], [{ id: 99, qty: 1 }], [{ id: 1, qty: 0 }], [{ id: 1, qty: 1000000 }], Array(11).fill({ id: 1, qty: 1 })]) assert.ok(q(bad).error);
  assert.ok(q([{ id: 1, qty: 1 }], { extras: [{ label: 'x', unit: -5, qty: 1 }] }).error);
  assert.ok(q([{ id: 1, qty: 1 }], { extras: [{ label: '', unit: 5, qty: 1 }] }).error);
  assert.ok(q([{ id: 1, qty: 1 }], { days: 0 }).error);
});
test('validity is counted in days from now', () => assert.equal(q([{ id: 1, qty: 1 }], { days: 3, now: 1000 }).validUntil, 1000 + 3 * 864e5));
test('signed links verify, and only for the right id and secret', () => {
  const tok = sign('Q123456', 's3cret');
  assert.equal(verify(tok, 's3cret'), 'Q123456');
  assert.equal(verify(tok.replace('Q123456', 'Q123457'), 's3cret'), null);
  assert.equal(verify(tok, 'other'), null);
  assert.equal(verify('Q123456.short', 's3cret'), null);
  assert.equal(verify(tok, ''), null);
});
