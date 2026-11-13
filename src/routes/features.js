const express = require('express'), fs = require('fs'), path = require('path');
const r = express.Router();
const dir = path.join(require('path').resolve(__dirname, '../..'), 'data');
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return []; } };

// Coupon check (the order endpoint re-checks the code, so this is only for showing the discount)
r.post('/coupon', (q, s) => {
  const code = String(q.body?.code || '').trim().toUpperCase();
  const pct = read('coupons.json')[code];
  pct ? s.json({ valid: true, percent: pct, code }) : s.status(404).json({ valid: false, error: 'This code is not valid.' });
});

// Delivery estimate. These day ranges are placeholders: change them to match your real shipping times.
r.get('/delivery/:pin', (q, s) => {
  const pin = q.params.pin;
  if (!/^[1-9]\d{5}$/.test(pin)) return s.status(400).json({ error: 'Enter a 6-digit pincode.' });
  const raj = /^3[0-4]/.test(pin); // Rajasthan pincodes start 30 to 34
  const furniture = q.query.category === 'furniture';
  const [a, b] = furniture ? (raj ? [7, 12] : [10, 18]) : (raj ? [3, 5] : [5, 9]);
  const d = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  s.json({ text: `Estimated delivery ${d(a)} to ${d(b)}`, days: [a, b] });
});

// Custom order requests
r.post('/enquiries', (q, s) => {
  const { name, phone, piece, notes } = q.body || {};
  if (!name || !phone || !notes) return s.status(400).json({ error: 'Please add your name, phone and what you want made.' });
  const all = read('enquiries.json');
  const e = { id: 'ENQ' + String(Date.now()).slice(-6) + String(require('crypto').randomInt(100, 1000)), name: String(name).slice(0, 80), phone: String(phone).slice(0, 20),
    piece: String(piece || '').slice(0, 40), notes: String(notes).slice(0, 1000), createdAt: new Date().toISOString() };
  all.push(e);
  fs.writeFileSync(path.join(dir, 'enquiries.json'), JSON.stringify(all, null, 2));
  s.status(201).json({ id: e.id });
});

module.exports = r;