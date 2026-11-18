const express = require('express'), fs = require('fs'), path = require('path');
const { requireAdmin } = require('./auth');
const FILE = path.resolve(__dirname, '../../data/newsletter.json');
const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return []; } };
const write = v => { const t = FILE + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, FILE); };
const r = express.Router();

// Collects email addresses only. Nothing here sends email.
r.post('/newsletter', (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });                       // hidden field: bots fill it in, people never see it
  const email = String(b.email || '').trim().toLowerCase();
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  const list = read();
  if (list.length >= 50000) return res.status(503).json({ error: 'Please try again later.' });
  if (!list.some(x => x.email === email)) { list.push({ email, at: new Date().toISOString(), source: 'footer' }); write(list); }
  res.status(201).json({ ok: true });                                 // same answer for new and existing addresses
});

const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
r.get('/admin/newsletter.csv', requireAdmin, (req, res) => {
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="newsletter.csv"' });
  res.send('\ufeff' + [['Email', 'Subscribed at', 'Source'], ...read().map(x => [x.email, x.at, x.source])].map(a => a.map(cell).join(',')).join('\r\n'));
});
module.exports = r;
