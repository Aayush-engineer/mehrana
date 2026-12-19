const express = require('express');
const { newOrderId } = require('./src/lib/ids');
const PAYING = new Set(); // order ids whose payment is in progress
const fs = require('fs');
const path = require('path');
const payments = require('./src/payments');
const { priceOf, view } = require('./src/lib/pricing');

const app = express();
app.use(require('./src/lib/canonical')); // http to https, www to the bare domain
require('./src/lib/hardening')(app);
require('./src/lib/perf')(app);
require('./src/lib/security')(app);
require('./src/lib/logger')(app);
const { requireUser } = require('./src/routes/auth');
const PORT = process.env.PORT || 3000;
const file = f => path.join(__dirname, 'data', f);
const read = f => (fs.existsSync(file(f)) ? JSON.parse(fs.readFileSync(file(f), 'utf8')) : []);
const write = (f, d) => { const p = file(f), t = p + '.tmp'; fs.writeFileSync(t, JSON.stringify(d, null, 2)); fs.renameSync(t, p); };

app.use(express.json({ limit: '2mb', verify: (req, res, buf) => { req.rawBody = buf; } })); // rawBody is needed for webhook signatures
app.use(require('./src/routes/auth').session);
app.use('/', require('./src/routes/shop-pages')); // product pages, collections, sitemap
app.use('/', require('./src/routes/guides')); // landing pages and /visit
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', require('./src/routes/wa-orders')); // WhatsApp ordering (ORDER_MODE=whatsapp)

app.get('/api/products', (req, res) => {
  const { category } = req.query;
  const all = read('products.json');
  res.json((category && category !== 'all' ? all.filter(p => p.category === category) : all).map(view));
});

// 1) Create the order (unpaid) and start a payment. Prices always come from the server.
app.post('/api/orders', requireUser, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const name = typeof body.name === 'string' ? body.name.replace(/[\u0000-\u001f<>"`]/g, ' ').trim().slice(0, 80) : '';
    const address = typeof body.address === 'string' ? body.address.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>"`]/g, ' ').trim().slice(0, 400) : '';
    const items = Array.isArray(body.items) ? body.items.filter(i => i && typeof i === 'object').slice(0, 40) : null;
    const phone = req.user.phone;
    if (!name || !phone || !address || !Array.isArray(items) || !items.length)
      return res.status(400).json({ error: 'Please fill in name, phone, address and add at least one item.' });

    const products = read('products.json');
    let total = 0;
    const lines = [];
    for (const i of items) {
      const p = products.find(x => x.id === i.id);
      const qty = Math.floor(Number(i.qty));
      if (!p || !(qty > 0) || qty > 20) continue;
      if (p.soldOut || p.madeToOrder) return res.status(400).json({ error: p.name + ' cannot be ordered online right now. Please enquire about it instead.' });
      total += priceOf(p) * qty;
      lines.push({ id: p.id, name: p.name, qty, price: priceOf(p) });
    }
    if (!lines.length) return res.status(400).json({ error: 'Your cart has no valid items.' });
    const code = String(req.body.coupon || '').trim().toUpperCase();
    const pct = read('coupons.json')[code] || 0;
    const discount = Math.round(total * pct / 100);
    total -= discount;

    const id = newOrderId(read('orders.json'));
    const payment = await payments.createPayment({ orderId: id, amount: total, currency: 'INR', customer: { name, phone } });
    const order = { id, userId: req.user.id, name, phone, address, items: lines, discount, coupon: pct ? code : null, total, currency: 'INR', status: 'pending_payment',
      provider: payment.provider, paymentId: payment.paymentId, createdAt: new Date().toISOString() };

    const orders = read('orders.json');
    orders.push(order);
    write('orders.json', orders);
    res.status(201).json({ order: { id, total, currency: 'INR' }, payment });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not start the payment. Please try again.' });
  }
});

// 2) Pay for the order. Failed payments can be retried.
app.post('/api/orders/:id/pay', requireUser, async (req, res) => {
  try {
    const orders = read('orders.json');
    const order = orders.find(o => o.id === req.params.id && o.userId === req.user.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.status !== 'pending_payment') return res.status(409).json({ error: 'This order is already completed.' });
    if (PAYING.has(order.id)) return res.status(409).json({ error: 'This payment is already being processed.' });
    PAYING.add(order.id);

    let result;
    try { result = await payments.confirmPayment({ ...req.body, paymentId: order.paymentId, amount: order.total }); } finally { PAYING.delete(order.id); }

    if (result.status === 'paid') { order.status = 'paid'; order.paidAt = new Date().toISOString(); }
    else if (result.status === 'cod') { order.status = 'confirmed_cod'; }
    else { order.lastError = result.reason; }
    if (result.transactionId) order.transactionId = result.transactionId;
    { const fresh = read('orders.json'), cur = fresh.find(o => o.id === order.id);
      if (cur) { Object.assign(cur, order); write('orders.json', fresh); } }

    res.json({ status: result.status, orderId: order.id, reason: result.reason });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Payment could not be processed. You have not been charged.' });
  }
});

// 3) Check an order's status
app.get('/api/orders/:id', requireUser, (req, res) => {
  const o = read('orders.json').find(x => x.id === req.params.id && x.userId === req.user.id);
  if (!o) return res.status(404).json({ error: 'Order not found.' });
  res.json({ id: o.id, status: o.status, total: o.total });
});

// 4) Webhook: real providers confirm payments here. Needs the raw body for signature checks later.
app.post('/api/webhooks/payment', async (req, res) => {
  try { res.json(await payments.handleWebhook(req)); }
  catch (err) { console.error(err); res.status(400).json({ error: 'Invalid webhook' }); }
});

app.use('/api', require('./src/routes/adminpro'));
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api', require('./src/routes/features'));
app.use('/api', require('./src/routes/bulk'));
app.use('/api', require('./src/routes/track'));
app.use('/api', require('./src/routes/staff').router);
app.use('/api', require('./src/routes/auth').router);
app.use('/api', require('./src/routes/catalog'));

app.use('/api', require('./src/routes/photos'));
app.use('/api', require('./src/routes/newsletter'));
app.use('/api', require('./src/routes/assist'));
app.use('/', require('./src/routes/quotes')); // shareable quote pages and the admin API that creates them
app.use('/', require('./src/routes/pages'));
app.use('/api', require('./src/routes/pay').router); // online payment, switched off unless PAY_ONLINE=1
require('./src/lib/errors')(app);

const server = app.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`Mehrana is live at http://localhost:${PORT} (payments: ${payments.name})`));
require('./src/lib/lifecycle')(server);
require('./src/lib/notify').ops('start', 'Server started at ' + new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }) + ' IST. If you did not just deploy, the PC or the service restarted.', 120e3);
require('./src/lib/watch')();
require('./src/routes/pay').startPoller();
