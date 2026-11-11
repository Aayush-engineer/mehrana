const express = require('express'), fs = require('fs'), path = require('path');
const r = express.Router();
const f = path.join(require('path').resolve(__dirname, '../..'), 'data', 'orders.json');
const digits = s => String(s || '').replace(/\D/g, '').slice(-10);

// Customers need the order number AND the phone number used on the order.
r.post('/track', (q, s) => {
  let orders = []; try { orders = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  const id = String(q.body?.id || '').trim().toUpperCase(), ph = digits(q.body?.phone);
  const o = ph.length === 10 && orders.find(x => x.id === id && digits(x.phone) === ph);
  if (!o) return s.status(404).json({ error: 'We could not find an order with that number and phone. Check both and try again.' });
  s.json({ id: o.id, status: o.status, total: o.total, items: o.items.map(i => ({ name: i.name, qty: i.qty })) });
});
module.exports = r;