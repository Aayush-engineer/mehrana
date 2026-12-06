const express = require('express'), fs = require('fs'), path = require('path');
const { requireAdmin } = require('./auth');
const ROOT = path.resolve(__dirname, '../..'), DATA = path.join(ROOT, 'data'), IMG = path.join(ROOT, 'public', 'img');
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return d; } };
const wr = (f, v) => { const p = path.join(DATA, f), t = p + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, p); };
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>"`]/g, ' ').trim().slice(0, n);
const fail = (res, c, m) => res.status(c).json({ error: m });
const PAID = ['confirmed', 'paid', 'confirmed_cod', 'packed', 'shipped', 'delivered'];
const CATS = ['wall-clocks', 'table-clocks', 'furniture', 'handicrafts', 'home-decor', 'bajots'];
const ist = t => new Date(new Date(t).getTime() + 19800000).toISOString().slice(0, 10);
const r = express.Router();

// Activity log: records who changed what (successful changes only, never passwords or photos)
r.use((req, res, next) => {
  if (req.method === 'GET') return next();
  res.on('finish', () => {
    try {
      if (!req.admin || res.statusCode >= 400) return;
      const url = req.originalUrl.split('?')[0];
      if (!/^\/api\/(admin\/|staff\/(invites|team))/.test(url)) return;
      const b = req.body || {}, bits = [];
      ['status', 'percent', 'scope', 'code', 'name', 'price', 'discount'].forEach(k => { if (b[k] !== undefined && typeof b[k] !== 'object') bits.push(k + ': ' + String(b[k]).slice(0, 40)); });
      if (!bits.length && /products\/\d+$/.test(url)) bits.push('fields: ' + Object.keys(b).filter(k => k !== 'image').slice(0, 8).join(', '));
      const log = rd('audit.json', []);
      log.push({ at: new Date().toISOString(), by: req.admin.email, action: req.method + ' ' + url.replace('/api/', ''), detail: bits.join(', ') });
      wr('audit.json', log.slice(-500));
    } catch {}
  });
  next();
});

r.get('/admin/overview', requireAdmin, (req, res) => {
  const orders = rd('orders.json', []), products = rd('products.json', []);
  const conf = orders.filter(o => PAID.includes(o.status)), sales = conf.reduce((t, o) => t + (o.total || 0), 0);
  const days = []; for (let i = 13; i >= 0; i--) days.push({ d: ist(Date.now() - i * 864e5), orders: 0, sales: 0 });
  const idx = {}; days.forEach((x, i) => { idx[x.d] = i; });
  conf.forEach(o => { const k = ist(o.createdAt); if (k in idx) { days[idx[k]].orders++; days[idx[k]].sales += o.total || 0; } });
  const status = {}; orders.forEach(o => { status[o.status] = (status[o.status] || 0) + 1; });
  const tp = {}; conf.forEach(o => (o.items || []).forEach(i => { const t = tp[i.name] = tp[i.name] || { name: i.name, qty: 0, revenue: 0 }; t.qty += i.qty; t.revenue += i.qty * i.price; }));
  const enq = [...rd('enquiries.json', []), ...rd('bulk.json', [])];
  res.json({
    sales, orders: conf.length, aov: conf.length ? Math.round(sales / conf.length) : 0,
    toShip: orders.filter(o => ['confirmed', 'paid', 'confirmed_cod', 'packed'].includes(o.status)).length,
    pendingPay: orders.filter(o => o.status === 'pending_payment').length,
    newEnq: enq.filter(e => !e.status || e.status === 'new').length,
    customers: new Set(orders.map(o => o.phone).filter(Boolean)).size,
    days, status, top: Object.values(tp).sort((a, b) => b.revenue - a.revenue).slice(0, 5),
    products: { total: products.length, soldOut: products.filter(p => p.soldOut).length, discounted: products.filter(p => p.discount > 0).length,
      noPhoto: products.filter(p => !fs.existsSync(path.join(IMG, 'p' + p.id + '.jpg'))).length }
  });
});

r.get('/admin/customers', requireAdmin, (req, res) => {
  const m = new Map();
  rd('orders.json', []).forEach(o => {
    const k = o.phone || o.userId || o.id, c = m.get(k) || { name: o.name, phone: o.phone, orders: 0, spent: 0, last: o.createdAt };
    c.orders++; if (PAID.includes(o.status)) c.spent += o.total || 0;
    if (o.createdAt >= c.last) { c.last = o.createdAt; c.name = o.name; } m.set(k, c);
  });
  res.json([...m.values()].sort((a, b) => b.spent - a.spent));
});

const ENQ = [['enquiries.json', 'custom'], ['bulk.json', 'bulk']], STATUS = ['new', 'contacted', 'quoted', 'won', 'lost'];
r.get('/admin/enquiries', requireAdmin, (req, res) => {
  res.json(ENQ.flatMap(([f, t]) => rd(f, []).map(e => ({ ...e, type: t, status: e.status || 'new' }))).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))));
});
r.patch('/admin/enquiries/:id', requireAdmin, (req, res) => {
  const id = String(req.params.id);
  if (!/^(ENQ|BLK)\d+$/.test(id)) return fail(res, 400, 'Invalid enquiry.');
  const f = id.startsWith('BLK') ? 'bulk.json' : 'enquiries.json', all = rd(f, []), e = all.find(x => x.id === id);
  if (!e) return fail(res, 404, 'Enquiry not found.');
  const b = req.body || {};
  if ('status' in b) { if (!STATUS.includes(b.status)) return fail(res, 400, 'Invalid status.'); e.status = b.status; }
  if ('note' in b) e.note = clean(b.note, 500);
  e.updatedAt = new Date().toISOString(); wr(f, all); res.json(e);
});

r.get('/admin/coupons', requireAdmin, (req, res) => res.json(Object.entries(rd('coupons.json', {})).map(([code, percent]) => ({ code, percent }))));
r.post('/admin/coupons', requireAdmin, (req, res) => {
  const code = String(req.body && req.body.code || '').trim().toUpperCase(), pct = Math.round(Number(req.body && req.body.percent));
  if (!/^[A-Z0-9]{3,20}$/.test(code)) return fail(res, 400, 'The code must be 3 to 20 letters or numbers.');
  if (!(pct >= 1 && pct <= 90)) return fail(res, 400, 'The discount must be between 1 and 90 percent.');
  const c = rd('coupons.json', {}); c[code] = pct; wr('coupons.json', c); res.status(201).json({ code, percent: pct });
});
r.delete('/admin/coupons/:code', requireAdmin, (req, res) => {
  const c = rd('coupons.json', {}), k = String(req.params.code).toUpperCase();
  if (!(k in c)) return fail(res, 404, 'Coupon not found.');
  delete c[k]; wr('coupons.json', c); res.json({ deleted: k });
});

// Partial product update: prices, discounts, switches and product-page details
const BOOL = ['soldOut', 'madeToOrder', 'bestseller', 'newArrival', 'hero'];
const TEXT = { name: 80, tag: 80, material: 80, dimensions: 80, weight: 40, finish: 80, makeTime: 60, usage: 200, story: 1200, care: 600, packaging: 400 };
r.patch('/admin/products/:id', requireAdmin, (req, res) => {
  const all = rd('products.json', []), p = all.find(x => x.id === Number(req.params.id));
  if (!p) return fail(res, 404, 'Product not found.');
  const b = req.body || {};
  if ('price' in b) { const v = Math.round(Number(b.price)); if (!(v >= 1 && v <= 10000000)) return fail(res, 400, 'Enter a price in rupees, like 4200.'); p.price = v; }
  if ('discount' in b) { const v = Math.round(Number(b.discount || 0)); if (!(v >= 0 && v <= 90)) return fail(res, 400, 'Discount must be between 0 and 90 percent.'); p.discount = v; }
  if ('category' in b) { if (!CATS.includes(b.category)) return fail(res, 400, 'Choose a category.'); p.category = b.category; }
  for (const [k, n] of Object.entries(TEXT)) if (k in b) {
    const v = clean(b[k], n);
    if (k === 'name' && v.length < 2) return fail(res, 400, 'Enter a product name.');
    if (v) p[k] = v; else if (k !== 'name') delete p[k];
  }
  BOOL.forEach(k => { if (k in b) { if (b[k]) p[k] = true; else delete p[k]; } });
  if (b.hero) all.forEach(x => { if (x.id !== p.id) delete x.hero; });
  wr('products.json', all); res.json(p);
});

// Product photos: slot 1 is the main photo, slots 2 to 4 are extra views
const photoFile = (id, n) => (n === 1 ? 'p' + id + '.jpg' : 'p' + id + '-' + n + '.jpg');
function jpeg(data) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(data || ''); if (!m) return null;
  const b = Buffer.from(m[1], 'base64');
  return b.length <= 1.5 * 1024 * 1024 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF ? b : null;
}
r.post('/admin/products/:id/photos', requireAdmin, (req, res) => {
  const id = Number(req.params.id), n = Math.round(Number(req.body && req.body.slot));
  if (!rd('products.json', []).some(p => p.id === id)) return fail(res, 404, 'Product not found.');
  if (!(n >= 1 && n <= 4)) return fail(res, 400, 'Choose a photo slot from 1 to 4.');
  const buf = jpeg(req.body.image); if (!buf) return fail(res, 400, 'Use a JPG or PNG photo under 1.5 MB.');
  fs.mkdirSync(IMG, { recursive: true }); fs.writeFileSync(path.join(IMG, photoFile(id, n)), buf);
  res.json({ ok: true, url: '/img/' + photoFile(id, n) });
});
r.delete('/admin/products/:id/photos/:slot', requireAdmin, (req, res) => {
  const id = Number(req.params.id), n = Number(req.params.slot);
  if (!(n >= 1 && n <= 4) || !Number.isInteger(id)) return fail(res, 400, 'Invalid photo.');
  try { fs.unlinkSync(path.join(IMG, photoFile(id, n))); } catch {}
  res.json({ ok: true });
});

r.patch('/admin/orders/:id/note', requireAdmin, (req, res) => {
  const all = rd('orders.json', []), o = all.find(x => x.id === req.params.id);
  if (!o) return fail(res, 404, 'Order not found.');
  o.note = clean(req.body && req.body.note, 500); o.updatedAt = new Date().toISOString(); wr('orders.json', all); res.json({ ok: true });
});

// CSV exports (cells starting with = + - @ are neutralised so spreadsheets cannot run them)
const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
r.get('/admin/export/:file', requireAdmin, (req, res) => {
  let head, rows;
  if (req.params.file === 'orders.csv') {
    head = ['Order', 'Date', 'Name', 'Phone', 'Address', 'Items', 'Total', 'Discount', 'Coupon', 'Status', 'Note'];
    rows = rd('orders.json', []).map(o => [o.id, o.createdAt, o.name, o.phone, o.address, (o.items || []).map(i => i.name + ' x' + i.qty).join('; '), o.total, o.discount || 0, o.coupon || '', o.status, o.note || '']);
  } else if (req.params.file === 'customers.csv') {
    const m = new Map();
    rd('orders.json', []).forEach(o => { const c = m.get(o.phone) || { name: o.name, phone: o.phone, orders: 0, spent: 0, last: o.createdAt }; c.orders++; if (PAID.includes(o.status)) c.spent += o.total || 0; if (o.createdAt >= c.last) c.last = o.createdAt; m.set(o.phone, c); });
    head = ['Name', 'Phone', 'Orders', 'Confirmed spend', 'Last order']; rows = [...m.values()].map(c => [c.name, c.phone, c.orders, c.spent, c.last]);
  } else return fail(res, 404, 'Unknown export.');
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + req.params.file + '"' });
  res.send('\ufeff' + [head, ...rows].map(x => x.map(cell).join(',')).join('\r\n'));
});

r.get('/admin/audit', requireAdmin, (req, res) => res.json(rd('audit.json', []).slice(-150).reverse()));
module.exports = r;
