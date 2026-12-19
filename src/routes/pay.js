// Online payment with Razorpay: the customer pays first, and the order only counts once the payment is confirmed on the server.
// All of this is OFF unless PAY_ONLINE=1 and the Razorpay keys are set (see src/lib/razorpay.js).
const express = require('express'), fs = require('fs'), path = require('path');
const rz = require('../lib/razorpay');
const { priceCart } = require('../lib/cart');
const { writeJSON } = require('../lib/atomic');
const { newOrderId } = require('../lib/ids');
const notify = require('../lib/notify');
const limiter = require('../lib/ratelimit');

const dir = path.join(path.resolve(__dirname, '../..'), 'data'), file = path.join(dir, 'orders.json');
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return d; } };
const WINDOW = 30 * 60e3;
const inr = n => '\u20B9' + Number(n).toLocaleString('en-IN');
const logError = (message, extra) => console.error(JSON.stringify({ level: 'error', at: new Date().toISOString(), message, ...extra }));

// Marks an order paid exactly once, whichever confirmation arrives first (browser, webhook or the safety check).
// paidPaise is null when the signature itself proves the payment (browser path); otherwise the amount must match the order.
function markPaid(orderId, paymentId, paidPaise, source) {
  const orders = read('orders.json', []), o = orders.find(x => x.id === orderId && x.provider === 'razorpay');
  if (!o) return { ok: false, reason: 'unknown' };
  if (o.paidAt) return { ok: true, changed: false };
  if (paidPaise !== null && paidPaise !== o.total * 100) {
    notify.ops('pay-amount-' + o.id, 'A payment for order ' + o.id + ' did not match the order total (' + paidPaise / 100 + ' paid, ' + o.total + ' expected). Check the Razorpay dashboard.', 6 * 3600e3);
    return { ok: false, reason: 'amount' };
  }
  const late = o.status === 'payment_expired' || (o.expiresAt && Date.now() > o.expiresAt + 60e3);
  o.status = 'paid'; o.paidAt = new Date().toISOString(); o.paymentId = String(paymentId).slice(0, 40); o.paidVia = source; o.updatedAt = o.paidAt;
  writeJSON(file, orders);
  notify('Payment received ' + inr(o.total) + ' for order ' + o.id
    + (late ? ' (paid after the ' + WINDOW / 60e3 + ' minute window: check stock before packing)' : '')
    + (source === 'safety-check' ? ' (found by the safety check, not by the browser or webhook)' : '') + '\n'
    + o.items.map(l => l.name + ' x' + l.qty).join('\n') + '\n' + o.name + ', ' + o.phone + '\nReady to pack.');
  return { ok: true, changed: true };
}

function expire(id) {
  const orders = read('orders.json', []), o = orders.find(x => x.id === id);
  if (o && o.status === 'awaiting_payment' && !o.paidAt) { o.status = 'payment_expired'; o.updatedAt = new Date().toISOString(); writeJSON(file, orders); }
}

const router = express.Router();
const digits = req => String((req.body && req.body.phone) || '').replace(/\D/g, '').slice(-10);
const perMinute = limiter({ windowMs: 60e3, max: 10 });
const perHour = limiter({ windowMs: 3600e3, max: 40 });
const perPhone = limiter({ windowMs: 864e5, max: 8, key: req => 'ph:' + (digits(req) || req.ip) });

router.post('/pay/create', perMinute, perHour, perPhone, async (req, res) => {
  if (!rz.enabled()) return res.status(404).json({ error: 'Not found.' });
  const c = priceCart(req.body && typeof req.body === 'object' ? req.body : {}, read('products.json', []), read('coupons.json', {}));
  if (c.error) return res.status(c.status).json({ error: c.error });
  const id = newOrderId(read('orders.json', []));
  let ro;
  try { ro = await rz.createOrder({ amountPaise: c.total * 100, receipt: id, notes: { order: id } }); }
  catch (e) {
    logError('razorpay order could not be created', { detail: e.message });
    return res.status(502).json({ error: 'Payments are unavailable right now. Please try again in a few minutes, or message us on WhatsApp.' });
  }
  const orders = read('orders.json', []); // read again: other orders may have been saved while we waited for Razorpay
  if (orders.some(o => o.id === id)) return res.status(500).json({ error: 'Please try again.' });
  const now = Date.now();
  orders.push({ id, userId: null, name: c.name, phone: c.phone, address: c.address, items: c.lines, discount: c.discount, coupon: c.coupon, total: c.total, currency: 'INR',
    status: 'awaiting_payment', provider: 'razorpay', channel: 'online', rzpOrderId: ro.id, expiresAt: now + WINDOW, createdAt: new Date(now).toISOString() });
  writeJSON(file, orders);
  res.status(201).json({ order: { id, total: c.total, currency: 'INR' }, razorpay: { keyId: rz.cfg().keyId, orderId: ro.id, amount: c.total * 100 } });
});

router.post('/pay/verify', limiter({ windowMs: 60e3, max: 20 }), (req, res) => {
  if (!rz.enabled()) return res.status(404).json({ error: 'Not found.' });
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const o = read('orders.json', []).find(x => x.id === String(b.orderId || '') && x.provider === 'razorpay');
  if (!o) return res.status(404).json({ error: 'Order not found.' });
  const pid = String(b.razorpay_payment_id || ''), sig = String(b.razorpay_signature || '');
  if (!/^pay_[A-Za-z0-9]{6,30}$/.test(pid) || !rz.verifyPayment(o.rzpOrderId, pid, sig))
    return res.status(400).json({ error: 'We could not verify that payment. If you were charged, please message us on WhatsApp with your order number and we will sort it out.' });
  const r = markPaid(o.id, pid, null, 'browser');
  res.json({ paid: r.ok, order: { id: o.id, total: o.total } });
});

router.post('/webhooks/razorpay', (req, res) => {
  if (!rz.enabled() || !rz.cfg().webhookSecret) return res.status(404).json({ error: 'Not found.' });
  if (!rz.verifyWebhook(req.rawBody, req.get('x-razorpay-signature'))) return res.status(400).json({ error: 'Invalid signature.' });
  try {
    const ev = req.body || {}, pay = ev.payload && ev.payload.payment && ev.payload.payment.entity, ord = ev.payload && ev.payload.order && ev.payload.order.entity;
    if ((ev.event === 'order.paid' || ev.event === 'payment.captured') && pay && pay.id) {
      const rzId = (ord && ord.id) || pay.order_id, o = read('orders.json', []).find(x => x.rzpOrderId === rzId);
      if (o) markPaid(o.id, pay.id, Number(pay.amount), 'webhook');
    }
  } catch (e) { logError('webhook handling failed', { detail: e.message }); }
  res.json({ ok: true }); // always answer quickly so Razorpay does not keep retrying
});

// Safety check: ask Razorpay about unpaid orders, so a payment is never missed while the laptop was down or a webhook failed.
const lastLook = new Map(); let running = false;
async function sweep() {
  if (running || !rz.enabled()) return;
  running = true;
  try {
    const now = Date.now(), recheck = Number(process.env.PAY_RECHECK_MS) || 30 * 60e3;
    const todo = read('orders.json', []).filter(o => o.provider === 'razorpay' && !o.paidAt && o.rzpOrderId && (o.status === 'awaiting_payment'
      || (o.status === 'payment_expired' && now - Date.parse(o.createdAt) < 2 * 864e5 && now - (lastLook.get(o.id) || 0) >= recheck))).slice(0, 20);
    for (const o of todo) {
      lastLook.set(o.id, now);
      try {
        const ro = await rz.fetchOrder(o.rzpOrderId);
        if (ro.status === 'paid') {
          const pays = await rz.fetchOrderPayments(o.rzpOrderId), pay = (pays.items || []).find(x => x.status === 'captured');
          if (pay) markPaid(o.id, pay.id, Number(pay.amount), 'safety-check');
        } else if (o.status === 'awaiting_payment' && now > o.expiresAt) expire(o.id);
      } catch { /* try again on the next round */ }
    }
  } finally { running = false; }
}
function startPoller() {
  if (!rz.enabled()) return;
  const every = Math.max(Number(process.env.PAY_POLL_MS) || 120000, 200);
  setTimeout(sweep, Math.min(15000, every)).unref();
  setInterval(sweep, every).unref();
}

module.exports = { router, startPoller, markPaid, sweep };
