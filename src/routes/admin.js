const express = require('express'), fs = require('fs'), path = require('path');
const r = express.Router();
const f = path.join(require('path').resolve(__dirname, '../..'), 'data', 'orders.json');
const KEY = process.env.ADMIN_KEY || require('crypto').randomBytes(24).toString('hex');
const OK = ['pending_payment','awaiting_payment','payment_expired','confirmed','paid','confirmed_cod','packed','shipped','delivered','cancelled'];
const load = () => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []);

r.use(require('./auth').requireAdmin);
r.get('/orders', (q, s) => s.json(load().reverse()));
r.patch('/orders/:id', (q, s) => {
  const all = load(), o = all.find(x => x.id === q.params.id);
  if (!o) return s.status(404).json({ error: 'Order not found.' });
  if (!OK.includes(q.body.status)) return s.status(400).json({ error: 'Invalid status.' });
  o.status = q.body.status; o.updatedAt = new Date().toISOString();
  require('../lib/atomic').writeJSON(f, all);
  s.json(o);
});
module.exports = r;
