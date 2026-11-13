const express = require('express'), fs = require('fs'), path = require('path');
const r = express.Router();
const dir = path.join(require('path').resolve(__dirname, '../..'), 'data');
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return d; } };
const clip = (v, n) => String(v || '').trim().slice(0, n);

// Discount tiers shown on the site (edit data/bulk-tiers.json)
r.get('/bulk/tiers', (q, s) => s.json(read('bulk-tiers.json', [])));

// Save a bulk enquiry
r.post('/bulk/enquiries', (q, s) => {
  const b = q.body || {};
  const name = clip(b.name, 80), phone = clip(b.phone, 20), qty = Math.floor(Number(b.quantity));
  if (!name || !phone || !(qty > 0))
    return s.status(400).json({ error: 'Please add your name, phone number and the quantity you need.' });
  const email = clip(b.email, 120);
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return s.status(400).json({ error: 'That email address does not look right.' });

  const all = read('bulk.json', []);
  const e = {
    id: 'BLK' + String(Date.now()).slice(-6) + String(require('crypto').randomInt(100, 1000)), name, phone, email,
    company: clip(b.company, 100), occasion: clip(b.occasion, 60), quantity: Math.min(qty, 100000),
    neededBy: clip(b.neededBy, 20), budget: clip(b.budget, 40), interest: clip(b.interest, 200),
    extras: Array.isArray(b.extras) ? b.extras.slice(0, 5).map(x => clip(x, 40)) : [],
    notes: clip(b.notes, 1000), createdAt: new Date().toISOString()
  };
  all.push(e);
  fs.writeFileSync(path.join(dir, 'bulk.json'), JSON.stringify(all, null, 2));
  s.status(201).json({ id: e.id });
});

module.exports = r;