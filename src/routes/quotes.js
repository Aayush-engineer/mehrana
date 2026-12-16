// Shareable quotes. The owner creates them in /admin-quote.html; the customer opens a private signed link.
const express = require('express'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { requireAdmin } = require('./auth');
const { esc } = require('../lib/render');
const { buildQuote } = require('../lib/quote');
const { sign, verify } = require('../lib/signing');
const { writeJSON } = require('../lib/atomic');
const limiter = require('../lib/ratelimit');
const notify = require('../lib/notify');

const ROOT = path.resolve(__dirname, '../..'), dir = path.join(ROOT, 'data');
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return d; } };
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>"`]/g, ' ').trim().slice(0, n);
const secret = () => process.env.SESSION_SECRET || (() => { try { return fs.readFileSync(path.join(dir, 'session.key'), 'utf8').trim(); } catch { return ''; } })();
const waNumber = () => { try { return /const WHATSAPP = '(\d+)'/.exec(fs.readFileSync(path.join(ROOT, 'client/js/extras.js'), 'utf8'))[1]; } catch { return ''; } };
const fmt = n => '\u20B9' + Number(n).toLocaleString('en-IN');
const day = t => new Date(t).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' });
const siteBase = req => (process.env.SITE_URL || (req.protocol + '://' + req.get('host'))).replace(/\/$/, '');

const CSS = `@font-face{font-family:MehranaSerif;src:url(/fonts/cormorant-garamond-latin-500.woff2) format("woff2");font-weight:500;font-display:swap}
*{box-sizing:border-box}body{margin:0;background:#F6F0E5;color:#1B2238;font:16px/1.55 Manrope,system-ui,sans-serif}
.qt{max-width:720px;margin:0 auto;padding:2rem 1.2rem 3rem}
.brand{letter-spacing:.2em;font-size:.78rem;color:#8A6B2A;text-transform:uppercase;margin:0 0 .4rem}
h1{font:500 2.2rem/1.1 MehranaSerif,Georgia,serif;color:#0B1530;margin:0 0 .3rem}
.meta{color:#5b6275;margin:0 0 1.4rem}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #E4DAC4}
th,td{padding:.65rem .7rem;text-align:left;border-bottom:1px solid #EFE7D6;vertical-align:top}
th{font-size:.78rem;text-transform:uppercase;letter-spacing:.08em;color:#6b6f80;font-weight:600}
td.n,th.n{text-align:right;white-space:nowrap}
s{color:#8d90a0;margin-right:.35rem}
.sum{margin:1rem 0 0;text-align:right}.sum p{margin:.2rem 0}.sum .tot{font:500 1.7rem/1.2 MehranaSerif,Georgia,serif;color:#0B1530}
.note{background:#fff;border-left:3px solid #BD9649;padding:.7rem .9rem;margin:1.2rem 0}
.warn{background:#FFF1E6;border-left:3px solid #C4622D;padding:.7rem .9rem;margin:1rem 0}
.btn{display:inline-block;background:#0B1530;color:#fff;text-decoration:none;padding:.9rem 1.4rem;letter-spacing:.08em;font-weight:600;margin-top:1.4rem}
.fine{color:#6b6f80;font-size:.85rem;margin-top:1.6rem}
@media print{.btn{display:none}body{background:#fff}}`;
const page = (title, body) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>' + esc(title) + ' | Mehrana</title><style>' + CSS + '</style></head><body><main class="qt">' + body + '</main></body></html>';

function quoteHtml(q, expired) {
  const wa = waNumber(), link = text => 'https://wa.me/' + wa + '?text=' + encodeURIComponent(text);
  const rows = q.lines.map(l => '<tr><td>' + esc(l.name) + '</td><td class="n">' + l.qty + '</td><td class="n">' +
    (l.kind === 'piece' && l.unit < l.list ? '<s>' + fmt(l.list) + '</s>' : '') + (l.unit === 0 ? 'Included' : fmt(l.unit)) +
    '</td><td class="n">' + (l.unit === 0 ? '' : fmt(l.amount)) + '</td></tr>').join('');
  const disc = q.percent ? '<p>Bulk discount (' + q.percent + '% for ' + q.qtyTotal + ' pieces): <b>&minus;' + fmt(q.discount) + '</b></p>' : '';
  const action = expired
    ? '<div class="warn">This quote has expired. Message us and we will refresh it.</div><a class="btn" href="' + esc(link('Hello Mehrana, my quote ' + q.id + ' has expired. Could you refresh it?')) + '">Ask for a fresh quote</a>'
    : '<a class="btn" href="' + esc(link('Hello Mehrana, I would like to accept quote ' + q.id + '.')) + '">Accept this quote on WhatsApp</a>';
  return page('Quote ' + q.id,
    '<p class="brand">Mehrana &middot; Jodhpur &middot; Marwar</p><h1>Quote ' + esc(q.id) + '</h1>' +
    '<p class="meta">Prepared for ' + esc(q.name) + '. ' + (expired ? 'Expired on ' : 'Valid until ') + day(q.validUntil) + '.</p>' +
    '<table><thead><tr><th>Item</th><th class="n">Qty</th><th class="n">Each</th><th class="n">Amount</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<div class="sum">' + disc + '<p class="tot">Total ' + fmt(q.total) + '</p></div>' +
    (q.note ? '<div class="note">' + esc(q.note) + '</div>' : '') + action +
    '<p class="fine">Prices are in Indian rupees. Delivery charges and taxes, if any, are confirmed with you on WhatsApp before you pay. Every piece is handmade, so small variations are part of its character.</p>');
}

const r = express.Router();

r.post('/api/admin/quotes', requireAdmin, (req, res) => {
  const b = req.body || {}, sec = secret();
  if (!sec) return res.status(500).json({ error: 'No signing key is available on the server.' });
  const name = clean(b.name, 80), phone = String(b.phone || '').replace(/\D/g, '').slice(-10);
  if (!name) return res.status(400).json({ error: 'Add the customer name.' });
  const q = buildQuote({ items: b.items, extras: b.extras, products: rd('products.json', []), tiers: rd('bulk-tiers.json', []), days: b.days });
  if (q.error) return res.status(400).json({ error: q.error });
  const all = rd('quotes.json', []);
  let id; do { id = 'Q' + crypto.randomInt(100000, 1000000); } while (all.some(x => x.id === id));
  const rec = { id, enquiryId: /^BLK\d+$/.test(String(b.enquiryId || '')) ? String(b.enquiryId) : null, name, phone, note: clean(b.note, 400), ...q, createdAt: new Date().toISOString() };
  all.push(rec); writeJSON(path.join(dir, 'quotes.json'), all);
  if (rec.enquiryId) {
    const bulk = rd('bulk.json', []), e = bulk.find(x => x.id === rec.enquiryId);
    if (e) { e.status = 'quoted'; e.quoteId = id; e.updatedAt = rec.createdAt; writeJSON(path.join(dir, 'bulk.json'), bulk); }
  }
  const url = siteBase(req) + '/quote/' + sign(id, sec);
  res.status(201).json({ id, url, total: q.total, pieces: q.qtyTotal, validUntil: q.validUntil,
    message: 'Hello ' + name + ', thank you for your interest in Mehrana. Here is your quote ' + id + ' (valid until ' + day(q.validUntil) + '): ' + url });
});

r.get('/api/admin/quotes', requireAdmin, (req, res) => {
  const sec = secret(), base = siteBase(req);
  res.json(rd('quotes.json', []).slice(-30).reverse().map(q => ({ id: q.id, name: q.name, total: q.total, createdAt: q.createdAt, validUntil: q.validUntil, viewedAt: q.viewedAt || null, url: base + '/quote/' + sign(q.id, sec) })));
});

r.get('/quote/:token', limiter({ windowMs: 60e3, max: 30 }), (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  const notFound = () => res.status(404).type('html').send(page('Quote not found', '<p class="brand">Mehrana &middot; Jodhpur &middot; Marwar</p><h1>Quote not found</h1><p>This link is not valid. Please message us on WhatsApp and we will send a fresh one.</p>'));
  const id = verify(req.params.token, secret());
  if (!id) return notFound();
  const all = rd('quotes.json', []), q = all.find(x => x.id === id);
  if (!q) return notFound();
  const ua = String(req.headers['user-agent'] || '');
  if (!q.viewedAt && !/bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|slack|curl|wget|headless/i.test(ua)) {
    q.viewedAt = new Date().toISOString(); writeJSON(path.join(dir, 'quotes.json'), all);
    notify('Quote ' + id + ' (' + q.name + ') was opened for the first time.');
  }
  res.type('html').send(quoteHtml(q, Date.now() > q.validUntil));
});

module.exports = r;
