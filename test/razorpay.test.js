const test = require('node:test'), assert = require('node:assert/strict');
const crypto = require('crypto');
const rz = require('../src/lib/razorpay');
const { priceCart } = require('../src/lib/cart');
const H = (s, t) => crypto.createHmac('sha256', s).update(t).digest('hex');

test('payment signature: the right one passes, anything else fails', () => {
  const s = 'k', good = H(s, 'order_1|pay_1');
  assert.equal(rz.verifyPayment('order_1', 'pay_1', good, s), true);
  assert.equal(rz.verifyPayment('order_2', 'pay_1', good, s), false);
  assert.equal(rz.verifyPayment('order_1', 'pay_2', good, s), false);
  assert.equal(rz.verifyPayment('order_1', 'pay_1', good.replace(/.$/, c => (c === '0' ? '1' : '0')), s), false);
  assert.equal(rz.verifyPayment('order_1', 'pay_1', 'short', s), false);
  assert.equal(rz.verifyPayment('order_1', 'pay_1', good, ''), false);
});
test('webhook signature is checked on the raw bytes', () => {
  const raw = Buffer.from('{"event":"order.paid"}'), s = 'w';
  assert.equal(rz.verifyWebhook(raw, H(s, raw), s), true);
  assert.equal(rz.verifyWebhook(Buffer.from('{"event": "order.paid"}'), H(s, raw), s), false);
  assert.equal(rz.verifyWebhook(raw, H('other', raw), s), false);
  assert.equal(rz.verifyWebhook('not a buffer', H(s, raw), s), false);
  assert.equal(rz.verifyWebhook(raw, undefined, s), false);
});
test('online payments stay off unless switched on and the keys are set', () => {
  const keys = ['PAY_ONLINE', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'], keep = {};
  keys.forEach(k => { keep[k] = process.env[k]; });
  try {
    delete process.env.PAY_ONLINE; process.env.RAZORPAY_KEY_ID = 'a'; process.env.RAZORPAY_KEY_SECRET = 'b';
    assert.equal(rz.enabled(), false);
    process.env.PAY_ONLINE = '1'; assert.equal(rz.enabled(), true);
    process.env.RAZORPAY_KEY_SECRET = ''; assert.equal(rz.enabled(), false);
  } finally { keys.forEach(k => { if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k]; }); }
});

const P = [{ id: 1, name: 'Clock', price: 4000 }, { id: 2, name: 'Lamp', price: 2400, discount: 10 }, { id: 3, name: 'Gone', price: 100, soldOut: true }, { id: 4, name: 'Custom', price: 500, madeToOrder: true }];
const body = (items, extra = {}) => ({ name: 'A B', address: 'Somewhere 1', phone: '98765 00001', items, ...extra });
test('cart: prices come from the data, browser prices are ignored', () => {
  const r = priceCart(body([{ id: 1, qty: 2, price: 1 }]), P, {});
  assert.equal(r.total, 8000); assert.equal(r.lines[0].price, 4000); assert.equal(r.phone, '9876500001');
});
test('cart: product discount first, then the coupon', () => {
  const r = priceCart(body([{ id: 2, qty: 10 }], { coupon: 'welcome10' }), P, { WELCOME10: 10 });
  assert.equal(r.total, 19440); assert.equal(r.coupon, 'WELCOME10');
});
test('cart: unknown coupons give nothing', () => {
  assert.equal(priceCart(body([{ id: 1, qty: 1 }], { coupon: 'nope' }), P, { WELCOME10: 10 }).total, 4000);
  assert.equal(priceCart(body([{ id: 1, qty: 1 }], { coupon: 'constructor' }), P, {}).total, 4000);
});
test('cart: bad requests are refused', () => {
  for (const b of [body([]), body([{ id: 99, qty: 1 }]), body([{ id: 3, qty: 1 }]), body([{ id: 4, qty: 1 }]), body([{ id: 1, qty: 99 }]),
    body([{ id: 1, qty: 1 }], { phone: '123' }), body([{ id: 1, qty: 1 }], { address: '' })]) assert.ok(priceCart(b, P, {}).error);
  assert.ok(priceCart(body([{ id: 1, qty: 1 }], { coupon: 'FREE' }), P, { FREE: 100 }).error);
});
