const express = require('express'), fs = require('fs'), path = require('path');
const { requireAdmin } = require('./auth');
const limiter = require('../lib/ratelimit');
const FILE = path.resolve(__dirname, '../../data/newsletter.json');
const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return []; } };
const write = v => { const t = FILE + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, FILE); };
const EMAIL = /^[^\s@<>",;:\\]+@[^\s@<>",;:\\]+\.[^\s@<>",;:\\]{2,}$/;

// Real limits: 8 sign-ups per visitor per hour, 3 per minute, 300 per hour for the whole site, 3 per address per day
const perIp = limiter({ windowMs: 3600e3, max: 8 }), burst = limiter({ windowMs: 60e3, max: 3 });
const wholeSite = limiter({ windowMs: 3600e3, max: 300, key: () => 'all' }), perEmail = limiter({ windowMs: 86400e3, max: 3 });
const r = express.Router();

// Collects email addresses only. Nothing here sends email.
r.post('/newsletter', perIp, burst, wholeSite, (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const bad = () => res.status(400).json({ error: 'Please enter a valid email address.' });
  if (typeof b.email !== 'string') return bad();
  const email = b.email.trim().toLowerCase();
  if (email.length > 120 || !EMAIL.test(email)) return bad();
  const age = Date.now() - Number(b.ts);
  // A filled-in trap field, or a form "submitted" within 1.2 seconds of loading, looks automated: pretend it worked, store nothing
  if (b.hp_note || !(age >= 1200 && age <= 864e5)) return res.status(201).json({ ok: true });
  if (!perEmail.check(email).ok) return res.status(201).json({ ok: true });
  const list = read();
  if (list.length >= 50000) return res.status(503).json({ error: 'Please try again later.' });
  if (!list.some(x => x.email === email)) { list.push({ email, at: new Date().toISOString(), source: 'footer' }); write(list); }
  res.status(201).json({ ok: true });                    // same answer for new and existing addresses
});

const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
r.get('/admin/newsletter.csv', requireAdmin, (req, res) => {
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="newsletter.csv"' });
  res.send('\ufeff' + [['Email', 'Subscribed at', 'Source'], ...read().map(x => [x.email, x.at, x.source])].map(a => a.map(cell).join(',')).join('\r\n'));
});
module.exports = r;
