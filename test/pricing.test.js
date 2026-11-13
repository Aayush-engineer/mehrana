const test = require('node:test'), assert = require('node:assert/strict');
const { priceOf, view } = require('../src/lib/pricing');
test('price is the listed price without a discount', () => { assert.equal(priceOf({ price: 1000 }), 1000); assert.equal(priceOf({ price: 1000, discount: 0 }), 1000); });
test('discounts are applied and rounded to the rupee', () => { assert.equal(priceOf({ price: 1000, discount: 20 }), 800); assert.equal(priceOf({ price: 999, discount: 33 }), 669); });
test('invalid discounts are ignored', () => { assert.equal(priceOf({ price: 1000, discount: 95 }), 1000); assert.equal(priceOf({ price: 1000, discount: -5 }), 1000); });
test('the customer view keeps the original price as mrp', () => { const v = view({ price: 1000, discount: 20 }); assert.equal(v.price, 800); assert.equal(v.mrp, 1000); assert.equal(view({ price: 500 }).mrp, undefined); });
