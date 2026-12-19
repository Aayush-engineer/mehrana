// WhatsApp ordering (ORDER_MODE=whatsapp): no sign-in. The server re-prices the cart, saves the order,
// and returns a ready-to-send WhatsApp message. You confirm delivery and payment in the chat.
const express = require('express'), fs = require('fs'), path = require('path');
const { newOrderId } = require('../lib/ids');
const { priceOf } = require('../lib/pricing');
const { writeJSON } = require('../lib/atomic');
const notify = require('../lib/notify');

const MODE = process.env.ORDER_MODE === 'whatsapp' ? 'whatsapp' : 'online';
const dir = path.join(path.resolve(__dirname, '../..'), 'data');
const read = (f, fallback) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return fallback; } };
const inr = n => '\u20B9' + Number(n).toLocaleString('en-IN');
const clean = (v, max, keepNewlines) => typeof v === 'string'
  ? v.replace(keepNewlines ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f<>"`]/g : /[\u0000-\u001f<>"`]/g, ' ').trim().slice(0, max) : '';
const normPhone = v => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
};

// Small in-memory limiter (resets on restart): stops someone filling orders.json with junk.
const hits = new Map();
function limited(key, max, ms) {
  const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < ms);
  if (list.length >= max) { hits.set(key, list); return true; }
  list.push(now); hits.set(key, list); return false;
}
setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (!v.some(t => n - t < 864e5)) hits.delete(k); }, 36e5).unref();

const router = express.Router();

router.get('/config', (req, res) => res.json({ orderMode: MODE, payOnline: require('../lib/razorpay').enabled() }));

router.post('/orders/whatsapp', (req, res) => {
  if (MODE !== 'whatsapp') return res.status(404).json({ error: 'Not found.' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const name = clean(body.name, 80, false), address = clean(body.address, 400, true), phone = normPhone(body.phone);
  const items = Array.isArray(body.items) ? body.items.filter(i => i && typeof i === 'object').slice(0, 40) : [];
  if (!name || !address || !items.length) return res.status(400).json({ error: 'Please fill in your name, address and add at least one item.' });
  if (!phone) return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });

  const products = read('products.json', []);
  let total = 0; const lines = [];
  for (const i of items) {
    const p = products.find(x => x.id === i.id), qty = Math.floor(Number(i.qty));
    if (!p || !(qty > 0) || qty > 20) continue;
    if (p.soldOut) return res.status(400).json({ error: p.name + ' is sold out right now. Please message us to ask about it.' });
    const price = priceOf(p); total += price * qty;
    lines.push({ id: p.id, name: p.name, qty, price });
  }
  if (!lines.length) return res.status(400).json({ error: 'Your cart has no valid items.' });

  const code = String(body.coupon || '').trim().toUpperCase(), coupons = read('coupons.json', {});
  const pct = Object.prototype.hasOwnProperty.call(coupons, code) ? Number(coupons[code]) || 0 : 0;
  const discount = pct > 0 && pct <= 100 ? Math.round(total * pct / 100) : 0;
  total -= discount;

  if (limited('ip:' + req.ip, 6, 36e5) || limited('ph:' + phone, 5, 864e5) || limited('all', 150, 864e5))
    return res.status(429).json({ error: 'Too many orders from this device. Please message us on WhatsApp directly.' });

  const orders = read('orders.json', []);          // read, add and write with no await in between
  const id = newOrderId(orders);
  orders.push({ id, userId: null, name, phone, address, items: lines, discount, coupon: discount ? code : null, total, currency: 'INR',
    status: 'pending_payment', provider: 'whatsapp', channel: 'whatsapp', createdAt: new Date().toISOString() });
  writeJSON(path.join(dir, 'orders.json'), orders);
  notify(`New order ${id}\n` + lines.map(l => `${l.name} x${l.qty}`).join('\n') + `\nTotal: Rs ${total}\n${name}, ${phone}`);

  const message = ['Hello Mehrana, I would like to place an order.', '', 'Order: ' + id,
    ...lines.map(l => `- ${l.name} x${l.qty} = ${inr(l.price * l.qty)}`),
    ...(discount ? [`Coupon ${code}: -${inr(discount)}`] : []),
    'Total: ' + inr(total), '', 'Name: ' + name, 'Phone: ' + phone, 'Address: ' + address].join('\n');
  res.status(201).json({ order: { id, total, currency: 'INR' }, message });
});

module.exports = router;