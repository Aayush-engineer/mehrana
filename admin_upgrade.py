#!/usr/bin/env python3
"""Mehrana admin upgrade: full backup, self-test, automatic rollback."""
import os, re, shutil, subprocess, sys, time

ROOT = os.path.dirname(os.path.abspath(__file__)); os.chdir(ROOT)
say = lambda m='': print(m, flush=True)
def run(c):
    r = subprocess.run(c, shell=True, capture_output=True, text=True); return r.returncode, (r.stdout + r.stderr).strip()
def read(p): return open(p, encoding='utf8').read()
def write(p, t):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True); open(p, 'w', encoding='utf8').write(t)

ADMINPRO = r'''const express = require('express'), fs = require('fs'), path = require('path');
const { requireAdmin } = require('./auth');
const ROOT = path.resolve(__dirname, '../..'), DATA = path.join(ROOT, 'data'), IMG = path.join(ROOT, 'public', 'img');
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return d; } };
const wr = (f, v) => { const p = path.join(DATA, f), t = p + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, p); };
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>"`]/g, ' ').trim().slice(0, n);
const fail = (res, c, m) => res.status(c).json({ error: m });
const PAID = ['paid', 'confirmed_cod', 'packed', 'shipped', 'delivered'];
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
    toShip: orders.filter(o => ['paid', 'confirmed_cod', 'packed'].includes(o.status)).length,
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
'''

ADMIN_HTML = r'''<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>Mehrana admin</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
<style>
:root{--night:#121F3B;--gold:#BD9649;--sand:#F5EFE4;--card:#FFFDF8;--line:#E4D9C3;--ink:#1B2236;--mute:#5E6275;--lac:#713D3D;--ok:#2E6B45;--bad:#B3261E}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 'DM Sans',system-ui,sans-serif;background:var(--sand);color:var(--ink)}
h1,h2,h3{font-family:'Cormorant Garamond',Georgia,serif;font-weight:700;margin:0}h3{font-size:1.2rem;margin-bottom:.6rem}
[hidden]{display:none!important}input,select,textarea,button{font:inherit;color:inherit}
input,select,textarea{width:100%;padding:.62rem .75rem;border:1px solid var(--line);border-radius:4px;background:#fff;min-height:42px}
input:focus,select:focus,textarea:focus,button:focus-visible,summary:focus-visible,a:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
input[type=checkbox]{width:18px;height:18px;min-height:0;accent-color:var(--gold)}
label{display:grid;gap:.3rem;font-size:.85rem;color:var(--mute)}label.chk{display:flex;gap:.5rem;align-items:center;color:var(--ink);font-size:.9rem}
.mute{color:var(--mute)}.err{color:var(--bad)}.grow{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;padding:.55rem 1rem;border:1px solid transparent;border-radius:3px;font-weight:700;font-size:.85rem;cursor:pointer;text-decoration:none;min-height:40px;background:var(--night);color:#fff}
.btn.gold{background:var(--gold);color:var(--night)}.btn.ghost{background:#fff;border-color:var(--night);color:var(--night);font-weight:500}
.btn.bad{background:#fff;border-color:var(--bad);color:var(--bad);font-weight:500}.btn:disabled{opacity:.55;cursor:wait}
.row{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center}.two{display:grid;grid-template-columns:1fr 1fr;gap:.7rem}
.tag{display:inline-block;padding:.1rem .6rem;border-radius:99px;background:#EEE6D4;font-size:.75rem;font-weight:700;white-space:nowrap}
.tag.ok{background:#DDEFE3;color:#1F5C38}.tag.warn{background:#FFF0C9;color:#7A5A00}.tag.bad{background:#FBE1DF;color:#8F1E17}.tag.info{background:#DEE7F6;color:#1F3F78}
/* sign in */
.authw{min-height:100vh;display:grid;place-items:center;padding:1rem;background:var(--night)}
.box{background:var(--card);width:min(400px,100%);padding:1.8rem;border-top:4px solid var(--gold);border-radius:0 0 8px 8px}.box h1{font-size:1.8rem;margin-bottom:.8rem}
.tabs{display:flex;gap:1.4rem;border-bottom:1px solid var(--line);margin-bottom:1rem}
.tabs button{background:none;border:0;border-bottom:2px solid transparent;padding:.6rem 0;cursor:pointer;color:var(--mute);min-height:44px}.tabs button.on{color:var(--night);border-bottom-color:var(--gold);font-weight:700}
#af{display:grid;gap:.7rem}#af [data-up]{display:none}#af.up [data-up]{display:block}.note{font-size:.85rem;color:var(--mute);margin:0}
/* layout */
.app{display:grid;grid-template-columns:240px 1fr;min-height:100vh}
.side{background:var(--night);color:#DCE1EE;position:sticky;top:0;height:100vh;display:flex;flex-direction:column;padding:1.3rem 0}
.brand{display:flex;align-items:baseline;gap:.6rem;padding:0 1.3rem 1.2rem}.brand span{font:700 1.7rem 'Cormorant Garamond',serif;color:var(--gold);letter-spacing:.1em;text-transform:uppercase}.brand small{color:#9AA3BB}
.so{display:none}.nvw{display:flex;flex-direction:column;flex:1;overflow:auto}
.nv{display:flex;justify-content:space-between;align-items:center;background:none;border:0;border-left:3px solid transparent;color:#C9D0E2;padding:.75rem 1.3rem;text-align:left;cursor:pointer;min-height:44px}
.nv:hover{background:rgba(255,255,255,.05)}.nv.on{border-left-color:var(--gold);background:rgba(189,150,73,.14);color:#fff;font-weight:700}
.nv .bd{background:var(--gold);color:var(--night);border-radius:99px;padding:0 .5rem;font-size:.72rem;font-weight:700}.nv .bd:empty{display:none}
.who{padding:1rem 1.3rem;border-top:1px solid rgba(255,255,255,.12);display:grid;gap:.2rem}.who small{color:#9AA3BB}.who .btn{margin-top:.5rem}
.main{padding:1.6rem clamp(1rem,3vw,2.4rem) 3rem;max-width:1200px;width:100%}
.mh{display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;margin-bottom:1.3rem}.mh h1{font-size:clamp(1.8rem,3vw,2.4rem)}
.card{background:var(--card);border:1px solid var(--line);padding:1.2rem;margin-bottom:1rem}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:.8rem;margin-bottom:1rem}
.kpi{background:var(--card);border:1px solid var(--line);border-top:3px solid var(--gold);padding:1rem 1.1rem;display:grid;gap:.1rem}
.kpi span{color:var(--mute);font-size:.82rem}.kpi b{font:700 1.9rem 'Cormorant Garamond',serif;color:var(--night)}.kpi small{color:var(--mute);font-size:.78rem}
.g2{display:grid;grid-template-columns:1.4fr 1fr;gap:1rem}.chart{width:100%;height:auto;display:block}
.bar{display:grid;grid-template-columns:130px 1fr 36px;gap:.6rem;align-items:center;margin:.35rem 0;font-size:.88rem}.bar i{display:block;height:8px;background:var(--gold);width:var(--w);min-width:4px}.bar b{text-align:right}
.atts{display:grid;gap:.5rem}.att{background:#fff;border:1px solid var(--line);padding:.7rem .9rem;text-align:left;cursor:pointer;min-height:44px}.att:hover{border-color:var(--gold)}.att b{color:var(--lac);margin-right:.3rem}
.tb{width:100%;border-collapse:collapse;font-size:.9rem}.tb th{text-align:left;color:var(--mute);font-weight:500;padding:.45rem .6rem .45rem 0}.tb td{padding:.45rem .6rem .45rem 0;border-top:1px solid var(--line);vertical-align:top}
.tools{display:flex;gap:.7rem;flex-wrap:wrap;margin-bottom:.8rem}.tools input{max-width:420px}.tools select{max-width:240px}
.chips{display:flex;gap:.4rem;flex-wrap:wrap;margin-bottom:1rem}.chip{background:#fff;border:1px solid var(--line);border-radius:99px;padding:.4rem .9rem;cursor:pointer;font-size:.85rem;min-height:38px}
.chip.on{background:var(--night);color:#fff;border-color:var(--night)}.chip i{font-style:normal;opacity:.7;margin-left:.2rem}
.ord{background:var(--card);border:1px solid var(--line);margin-bottom:.6rem}.ord summary{display:flex;gap:.8rem;align-items:center;padding:.8rem 1rem;cursor:pointer;list-style:none;flex-wrap:wrap}
.ord summary::-webkit-details-marker{display:none}.ord[open] summary{border-bottom:1px solid var(--line)}.ob{padding:1rem;display:grid;gap:.8rem}.ob p{margin:0}
/* products */
.pg{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:1rem}
.pc{background:var(--card);border:1px solid var(--line);display:flex;flex-direction:column}
.ph{aspect-ratio:4/5;background:#EEE6D4 center/cover no-repeat;display:grid;place-items:center;position:relative;color:var(--mute);font-size:.8rem}
.ph em{position:absolute;top:.5rem;left:.5rem;background:var(--ok);color:#fff;font-style:normal;font-size:.72rem;font-weight:700;padding:.1rem .5rem}
.pb{padding:.8rem;display:grid;gap:.4rem;flex:1;align-content:start}.pb b{font:700 1.1rem 'Cormorant Garamond',serif;line-height:1.2}.pr{margin:0}.pr s{color:var(--mute)}.pr strong{color:var(--lac);font-size:1.05rem}
.tgs{display:flex;gap:.3rem;flex-wrap:wrap}.tg{background:#fff;border:1px solid var(--line);border-radius:99px;padding:.2rem .6rem;font-size:.74rem;cursor:pointer;min-height:30px}
.tg.on{background:var(--night);color:#fff;border-color:var(--night)}
.dr{position:fixed;top:0;right:0;bottom:0;width:min(580px,100%);background:var(--card);z-index:40;overflow:auto;padding:1.2rem 1.4rem 2rem;border-left:3px solid var(--gold);box-shadow:-20px 0 50px rgba(18,31,59,.25)}
.drh{display:flex;justify-content:space-between;align-items:center;margin-bottom:.6rem}.drh h2{font-size:1.7rem}.x{background:none;border:0;font-size:1.3rem;cursor:pointer;min-width:44px;min-height:44px}
#pf{display:grid;gap:.7rem}#pf h3{margin:.8rem 0 0;padding-top:.8rem;border-top:1px solid var(--line)}#pf h3:first-child{border:0;padding:0;margin-top:0}.chks{display:grid;gap:.4rem}
.scrim{position:fixed;inset:0;background:rgba(18,31,59,.5);z-index:30}
.slots{display:grid;grid-template-columns:1fr 1fr;gap:.8rem}.slot{display:grid;gap:.4rem;font-size:.85rem}.sp{aspect-ratio:4/5;background:#EEE6D4 center/cover no-repeat;display:grid;place-items:center;color:var(--mute)}
.up{cursor:pointer}#toasts{position:fixed;bottom:1rem;right:1rem;display:grid;gap:.5rem;z-index:60}
.toast{background:var(--night);color:#fff;padding:.7rem 1rem;border-left:4px solid var(--gold);box-shadow:0 8px 24px rgba(0,0,0,.25)}.toast.bad{border-color:var(--bad)}
.code{font:700 1.4rem ui-monospace,monospace;letter-spacing:.08em;background:#FFF6DD;border:1px dashed var(--gold);padding:.8rem;text-align:center}
@media(max-width:900px){
 .app{display:block}.side{position:sticky;top:0;z-index:20;height:auto;padding:.5rem 0 0;flex-direction:column}.brand{padding:0 1rem .4rem;align-items:center}.so{display:inline-flex;margin-left:auto;min-height:34px;padding:.2rem .8rem}
 .nvw{flex-direction:row;flex:none;overflow-x:auto;scrollbar-width:none}.nv{border-left:0;border-bottom:3px solid transparent;white-space:nowrap;gap:.4rem;padding:.6rem .9rem}.nv.on{border-bottom-color:var(--gold)}
 .who{display:none}.g2{grid-template-columns:1fr}.two{grid-template-columns:1fr}.dr{padding:1rem}.bar{grid-template-columns:100px 1fr 30px}
}
@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
</style></head><body>

<div class="authw" id="auth" hidden><div class="box"><h1>Mehrana admin</h1>
 <div class="tabs" id="authTabs"><button type="button" class="on" data-m="in">Sign in</button><button type="button" data-m="up">Create account</button></div>
 <form id="af"><input id="aname" placeholder="Your name" autocomplete="name" data-up aria-label="Your name">
  <input id="aemail" type="email" placeholder="Email" autocomplete="email" required aria-label="Email">
  <input id="apw" type="password" placeholder="Password" autocomplete="current-password" required aria-label="Password">
  <input id="acode" placeholder="Setup code or invite code" autocomplete="off" data-up aria-label="Setup or invite code">
  <p class="note" data-up>Use at least 10 characters. The first admin uses the setup code; other admins need an invite code from the owner.</p>
  <button class="btn gold" id="abtn" type="submit">Sign in</button><p class="note err" id="am" role="alert"></p></form></div></div>

<div class="app" id="app" hidden>
 <aside class="side"><div class="brand"><span>Mehrana</span><small>Admin</small><button class="btn ghost so" data-out type="button">Sign out</button></div>
  <nav class="nvw" id="nav" aria-label="Admin sections">
   <button class="nv" data-v="dashboard">Dashboard</button><button class="nv" data-v="orders">Orders <span class="bd" id="bdO"></span></button>
   <button class="nv" data-v="products">Products</button><button class="nv" data-v="enquiries">Enquiries <span class="bd" id="bdE"></span></button>
   <button class="nv" data-v="customers">Customers</button><button class="nv" data-v="coupons">Coupons</button>
   <button class="nv" data-v="activity">Activity</button><button class="nv" data-v="team" id="nvTeam" hidden>Team</button></nav>
  <div class="who"><b id="whoN"></b><small id="whoR"></small><button class="btn ghost" data-out type="button">Sign out</button></div></aside>
 <main class="main"><header class="mh"><h1 id="h1"></h1><div class="row" id="hact"></div></header><div id="view"></div></main>
</div>
<div class="scrim" id="scrim" hidden data-act="drclose"></div>
<aside class="dr" id="dr" hidden aria-label="Product editor"><div class="drh"><h2 id="drT"></h2><button class="x" data-act="drclose" aria-label="Close" type="button">&#10005;</button></div><div id="drB"></div></aside>
<div id="toasts" role="status"></div>

<script>
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const inr=n=>'₹'+Number(n||0).toLocaleString('en-IN');
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=s=>s?new Date(s).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
const send=(m,b)=>({method:m,body:JSON.stringify(b||{})});
const CATS={'wall-clocks':'Wall Clocks','table-clocks':'Table Clocks',furniture:'Furniture',handicrafts:'Handicrafts','home-decor':'Home Décor',bajots:'Traditional Bajots'};
const STAT={pending_payment:'Awaiting payment',paid:'Paid',confirmed_cod:'COD confirmed',packed:'Packed',shipped:'Shipped',delivered:'Delivered',cancelled:'Cancelled'};
const SC={pending_payment:'warn',paid:'ok',confirmed_cod:'ok',packed:'info',shipped:'info',delivered:'ok',cancelled:'bad'};
const NEXT={paid:'packed',confirmed_cod:'packed',packed:'shipped',shipped:'delivered'};
const TITLES={dashboard:'Dashboard',orders:'Orders',products:'Products',enquiries:'Enquiries',customers:'Customers',coupons:'Coupons',activity:'Activity',team:'Team'};
let me=null,tok=0,D={bust:0},up=false,oFilter='all',oQ='',openO=new Set(),eFilter='all',eType='all',openE=new Set(),pQ='',pCat='all';

function toast(m,bad){const t=document.createElement('div');t.className='toast'+(bad?' bad':'');t.textContent=m;$('#toasts').append(t);setTimeout(()=>t.remove(),3400)}
async function api(p,o={}){const r=await fetch(p,{...o,headers:{'Content-Type':'application/json'}});const d=await r.json().catch(()=>({}));
 if(r.status===401&&me){me=null;gate()}if(!r.ok)throw new Error(d.error||'Something went wrong.');return d}

/* sign in and out */
function gate(){$('#app').hidden=true;$('#auth').hidden=false}
function boot(){$('#auth').hidden=true;$('#app').hidden=false;$('#whoN').textContent=me.name;$('#whoR').textContent=me.role;$('#nvTeam').hidden=me.role!=='owner';go((location.hash||'#dashboard').slice(1))}
api('/api/staff/me').then(d=>{if(d.admin){me=d.admin;boot()}else gate()}).catch(gate);
$('#authTabs').onclick=e=>{const m=e.target.dataset.m;if(!m)return;up=m==='up';$$('#authTabs button').forEach(b=>b.classList.toggle('on',b===e.target));
 $('#af').classList.toggle('up',up);$('#aname').required=up;$('#acode').required=up;$('#apw').autocomplete=up?'new-password':'current-password';$('#abtn').textContent=up?'Create admin account':'Sign in';$('#am').textContent=''};
$('#af').onsubmit=async e=>{e.preventDefault();$('#am').textContent='Please wait…';
 try{const d=await api(up?'/api/staff/signup':'/api/staff/login',send('POST',{name:$('#aname').value,email:$('#aemail').value,password:$('#apw').value,code:$('#acode').value}));
  me=d.admin;$('#apw').value='';$('#acode').value='';$('#am').textContent='';boot()}catch(err){$('#am').textContent=err.message}};
$$('[data-out]').forEach(b=>b.onclick=async()=>{try{await api('/api/auth/logout',send('POST'))}catch{}me=null;gate()});
$('#nav').onclick=e=>{const v=e.target.closest('[data-v]');if(v)go(v.dataset.v)};

/* router */
const V={dashboard:vDash,orders:vOrders,products:vProducts,enquiries:vEnq,customers:vCust,coupons:vCoup,activity:vAct,team:vTeam};
async function go(v){if(!V[v]||(v==='team'&&me.role!=='owner'))v='dashboard';const t=++tok;history.replaceState(null,'','#'+v);
 $$('.nv').forEach(b=>b.classList.toggle('on',b.dataset.v===v));$('#h1').textContent=TITLES[v];$('#hact').innerHTML='';$('#view').innerHTML='<p class="mute">Loading…</p>';scrollTo(0,0);
 try{await V[v]($('#view'),t)}catch(e){if(t===tok)$('#view').innerHTML='<p class="err">'+esc(e.message)+'</p>'}}
function badges(o){$('#bdO').textContent=o.toShip||'';$('#bdE').textContent=o.newEnq||''}
const refreshBadges=()=>api('/api/admin/overview').then(badges).catch(()=>{});

/* dashboard */
async function vDash(el,t){
 const o=await api('/api/admin/overview');if(t!==tok)return;badges(o);
 const wk=o.days.slice(-7).reduce((a,d)=>a+d.orders,0),kp=(l,v,s)=>`<div class="kpi"><span>${l}</span><b>${v}</b><small>${s}</small></div>`;
 const max=Math.max(1,...o.days.map(d=>d.sales)),W=560,H=150,bw=W/o.days.length;
 const bars=o.days.map((d,i)=>{const h=Math.round(d.sales/max*(H-26)),x=i*bw+5,w=bw-10;return `<g><title>${d.d}: ${inr(d.sales)}, ${d.orders} order(s)</title><rect x="${x}" y="${H-h-18}" width="${w}" height="${Math.max(h,2)}" fill="${d.sales?'#BD9649':'#E4D9C3'}"/><text x="${x+w/2}" y="${H-5}" font-size="9" text-anchor="middle" fill="#5E6275">${d.d.slice(8)}</text></g>`}).join('');
 const sMax=Math.max(1,...Object.values(o.status));
 const stat=Object.entries(o.status).map(([k,n])=>`<div class="bar"><span>${esc(STAT[k]||k)}</span><i style="--w:${Math.round(n/sMax*100)}%"></i><b>${n}</b></div>`).join('')||'<p class="mute">No orders yet.</p>';
 const top=o.top.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.qty}</td><td>${inr(p.revenue)}</td></tr>`).join('')||'<tr><td class="mute" colspan="3">Nothing sold yet.</td></tr>';
 const at=[[o.toShip,'order(s) waiting to be packed or shipped','orders','toship'],[o.pendingPay,'order(s) awaiting payment','orders','pending_payment'],[o.newEnq,'new enquiry(ies) to answer','enquiries',''],[o.products.soldOut,'product(s) marked sold out','products',''],[o.products.noPhoto,'product(s) without a photo','products','']]
  .filter(x=>x[0]>0).map(x=>`<button class="att" data-go="${x[2]}" data-f="${x[3]}"><b>${x[0]}</b>${x[1]}</button>`).join('')||'<p class="mute">Everything is up to date.</p>';
 el.innerHTML=`<div class="kpis">${kp('Confirmed sales',inr(o.sales),'Paid or confirmed orders')}${kp('Orders',o.orders,wk+' in the last 7 days')}${kp('To ship',o.toShip,'Paid, COD or packed')}${kp('Average order',inr(o.aov),'Confirmed orders')}${kp('New enquiries',o.newEnq,'Custom and bulk')}${kp('Customers',o.customers,'Unique phone numbers')}</div>
 <div class="g2"><div class="card"><h3>Sales, last 14 days</h3><svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Sales per day for the last 14 days">${bars}</svg></div><div class="card"><h3>Needs attention</h3><div class="atts">${at}</div></div></div>
 <div class="g2"><div class="card"><h3>Orders by status</h3>${stat}</div><div class="card"><h3>Top pieces</h3><table class="tb"><tr><th>Piece</th><th>Sold</th><th>Sales</th></tr>${top}</table></div></div>`}

/* orders */
const GROUPS={all:()=>true,toship:o=>['paid','confirmed_cod','packed'].includes(o.status),pending_payment:o=>o.status==='pending_payment',shipped:o=>o.status==='shipped',delivered:o=>o.status==='delivered',cancelled:o=>o.status==='cancelled'};
const GL={all:'All',toship:'To ship',pending_payment:'Awaiting payment',shipped:'Shipped',delivered:'Delivered',cancelled:'Cancelled'};
async function vOrders(el,t){
 D.orders=await api('/api/admin/orders');if(t!==tok)return;
 $('#hact').innerHTML='<a class="btn ghost" href="/api/admin/export/orders.csv">Export CSV</a>';
 el.innerHTML=`<div class="tools"><input id="oq" type="search" placeholder="Search order number, name or phone" value="${esc(oQ)}" aria-label="Search orders"></div><div class="chips" id="och"></div><div id="ol"></div>`;
 $('#oq').oninput=e=>{oQ=e.target.value;drawO()};drawO()}
function drawO(){const q=oQ.trim().toLowerCase(),base=D.orders.filter(o=>!q||(o.id+' '+o.name+' '+o.phone).toLowerCase().includes(q));
 $('#och').innerHTML=Object.keys(GL).map(g=>`<button class="chip${g===oFilter?' on':''}" data-g="${g}">${GL[g]}<i>${base.filter(GROUPS[g]).length}</i></button>`).join('');
 const l=base.filter(GROUPS[oFilter]);$('#ol').innerHTML=l.length?l.map(ordHtml).join(''):'<p class="mute">No orders here.</p>'}
function ordHtml(o){const ph=String(o.phone||'').replace(/\D/g,'').slice(-10),nx=NEXT[o.status];
 return `<details class="ord" data-id="${esc(o.id)}"${openO.has(o.id)?' open':''}><summary><b>${esc(o.id)}</b><span class="tag ${SC[o.status]||''}">${esc(STAT[o.status]||o.status)}</span><span class="grow">${esc(o.name)}</span><span class="mute">${dt(o.createdAt)}</span><b>${inr(o.total)}</b></summary>
 <div class="ob"><table class="tb"><tr><th>Item</th><th>Qty</th><th>Price</th></tr>${(o.items||[]).map(i=>`<tr><td>${esc(i.name)}</td><td>${i.qty}</td><td>${inr(i.price)}</td></tr>`).join('')}</table>
 ${o.discount?`<p class="mute">Coupon ${esc(o.coupon||'')}: −${inr(o.discount)}</p>`:''}
 <p><b>Deliver to</b><br>${esc(o.name)}<br>${esc(o.address).replace(/\n/g,'<br>')}<br><a href="tel:${esc(ph)}">${esc(o.phone)}</a> · <a target="_blank" rel="noopener" href="https://wa.me/91${esc(ph)}">WhatsApp</a></p>
 <p class="mute">Payment: ${esc(o.provider||'')} ${esc(o.transactionId||o.paymentId||'')}</p>
 <label>Internal note<textarea data-note rows="2" maxlength="500">${esc(o.note||'')}</textarea></label>
 <div class="row"><select data-st aria-label="Order status" style="max-width:210px">${Object.keys(STAT).map(s=>`<option value="${s}"${s===o.status?' selected':''}>${STAT[s]}</option>`).join('')}</select>
 ${nx?`<button class="btn gold" data-act="next" data-to="${nx}">Mark as ${STAT[nx].toLowerCase()}</button>`:''}<button class="btn ghost" data-act="note">Save note</button><button class="btn ghost" data-act="slip">Print packing slip</button></div></div></details>`}
async function setStatus(o,to){await api('/api/admin/orders/'+encodeURIComponent(o.id),send('PATCH',{status:to}));o.status=to;drawO();toast('Order '+o.id+' is now '+STAT[to].toLowerCase());refreshBadges()}
function slip(o){const w=window.open('','_blank');if(!w)return toast('Allow pop-ups to print.',1);
 w.document.write(`<title>${esc(o.id)}</title><body style="font:14px system-ui;padding:24px;max-width:640px"><h2>Mehrana · ${esc(o.id)}</h2><p>${dt(o.createdAt)}</p><table style="width:100%;border-collapse:collapse">${(o.items||[]).map(i=>`<tr><td style="border-top:1px solid #ccc;padding:6px 0">${esc(i.name)}</td><td style="border-top:1px solid #ccc">× ${i.qty}</td></tr>`).join('')}</table><h3>Deliver to</h3><p>${esc(o.name)}<br>${esc(o.address).replace(/\n/g,'<br>')}<br>${esc(o.phone)}</p></body>`);w.document.close();w.focus();w.print()}

/* products */
async function vProducts(el,t){
 const [p,ph]=await Promise.all([api('/api/admin/products'),fetch('/api/photos').then(r=>r.ok?r.json():{}).catch(()=>({}))]);if(t!==tok)return;D.products=p;D.photos=ph;
 $('#hact').innerHTML='<button class="btn ghost" data-act="qd">Quick discount</button><button class="btn gold" data-act="padd">Add product</button>';
 el.innerHTML=`<div class="card" id="qdp" hidden><h3>Quick discount</h3><div class="row"><select id="qdS" style="max-width:220px"><option value="all">All products</option>${Object.entries(CATS).map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select><input id="qdP" type="number" min="0" max="90" placeholder="% off" style="max-width:110px"><button class="btn gold" data-act="qdgo">Apply</button></div><p class="mute">Use 0 to remove discounts. Customers see the original price crossed out.</p></div>
 <div class="tools"><input id="pq" type="search" placeholder="Search products" value="${esc(pQ)}" aria-label="Search products"><select id="pc" aria-label="Category"><option value="all">All categories</option>${Object.entries(CATS).map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select></div><div class="pg" id="pgrid"></div>`;
 $('#pc').value=pCat;$('#pq').oninput=e=>{pQ=e.target.value;drawP()};$('#pc').onchange=e=>{pCat=e.target.value;drawP()};drawP()}
function pcard(p){const u=(D.photos[p.id]||[])[0],d=+p.discount||0,fin=d?Math.round(p.price*(1-d/100)):p.price;
 const tg=(k,l)=>`<button type="button" class="tg${p[k]?' on':''}" data-act="ptog" data-id="${p.id}" data-k="${k}" aria-pressed="${!!p[k]}">${l}</button>`;
 return `<article class="pc"><div class="ph"${u?` style="background-image:url('${u}?v=${D.bust}')"`:''}>${u?'':'<span>No photo</span>'}${d?`<em>${d}% off</em>`:''}</div>
 <div class="pb"><b>${esc(p.name)}</b><span class="mute">${esc(CATS[p.category]||p.category)}</span><p class="pr">${d?`<s>${inr(p.price)}</s> `:''}<strong>${inr(fin)}</strong></p>
 <div class="tgs">${tg('soldOut','Sold out')}${tg('madeToOrder','Made to order')}${tg('bestseller','Bestseller')}${tg('newArrival','New')}</div>
 <div class="row"><button class="btn ghost" data-act="pedit" data-id="${p.id}">Edit</button><button class="btn bad" data-act="pdel" data-id="${p.id}">Delete</button></div></div></article>`}
function drawP(){const q=pQ.trim().toLowerCase(),l=D.products.filter(p=>(pCat==='all'||p.category===pCat)&&(!q||p.name.toLowerCase().includes(q))).sort((a,b)=>a.id-b.id);
 $('#pgrid').innerHTML=l.length?l.map(pcard).join(''):'<p class="mute">No products match.</p>'}
async function reloadP(){D.products=await api('/api/admin/products');D.photos=await fetch('/api/photos').then(r=>r.json()).catch(()=>({}));if($('#pgrid'))drawP()}
function openProduct(id){const p=id?D.products.find(x=>x.id===+id):null,v=k=>esc(p&&p[k]!=null?p[k]:'');
 const f=(l,k,type,x)=>`<label>${l}<input id="f_${k}" type="${type||'text'}" value="${v(k)}" ${x||''}></label>`;
 const ta=(l,k,n)=>`<label>${l}<textarea id="f_${k}" rows="3" maxlength="${n}">${v(k)}</textarea></label>`;
 const cb=(l,k)=>`<label class="chk"><input type="checkbox" id="f_${k}"${p&&p[k]?' checked':''}> ${l}</label>`;
 $('#drT').textContent=p?'Edit product':'Add a product';
 $('#drB').innerHTML=`<form id="pf" data-id="${p?p.id:''}"><h3>Basics</h3>${f('Name','name','text','required maxlength="80"')}
 <label>Category<select id="f_category">${Object.entries(CATS).map(([k,l])=>`<option value="${k}"${p&&p.category===k?' selected':''}>${l}</option>`).join('')}</select></label>
 <div class="two">${f('Price in ₹ (before discount)','price','number','required min="1" step="1" inputmode="numeric"')}${f('Discount %','discount','number','min="0" max="90" step="1" inputmode="numeric"')}</div><p class="mute" id="fin"></p>
 ${f('One-line detail','tag','text','maxlength="80" placeholder="Hand-carved sheesham wood"')}
 <h3>Status</h3><div class="chks">${cb('Sold out','soldOut')}${cb('Made to order (customers enquire instead of buying)','madeToOrder')}${cb('Bestseller','bestseller')}${cb('New arrival','newArrival')}${cb('Hero (large image on the home page)','hero')}</div>
 <h3>Shown on the product page</h3>${f('Material','material')}${f('Dimensions','dimensions','text','placeholder="H 90 × W 60 × D 35 cm"')}<div class="two">${f('Weight','weight')}${f('Finish','finish')}</div>${f('Time to make','makeTime')}${f('Usage','usage')}${ta('Story of this piece','story',1200)}${ta('Care instructions','care',600)}${ta('Packaging','packaging',400)}
 <div class="row"><button class="btn gold" type="submit" id="pfs">${p?'Save changes':'Create product'}</button><button class="btn ghost" type="button" data-act="drclose">Close</button></div><p class="mute" id="pfm" role="status"></p></form>
 ${p?'<h3 style="margin-top:1.2rem">Photos</h3><p class="mute">Upload a JPG or PNG. Portrait 4:5 works best.</p><div class="slots" id="slots"></div>':'<p class="mute">Create the product first, then add its photos.</p>'}`;
 const upd=()=>{const a=+$('#f_price').value,d=+$('#f_discount').value||0;$('#fin').textContent=a>0&&d>0&&d<=90?'Customers pay '+inr(Math.round(a*(1-d/100))):''};
 $('#f_price').oninput=$('#f_discount').oninput=upd;upd();$('#pf').onsubmit=saveProduct;if(p)drawSlots(p.id);
 $('#dr').hidden=false;$('#scrim').hidden=false;$('#f_name').focus()}
function closeDr(){$('#dr').hidden=true;$('#scrim').hidden=true}
async function saveProduct(e){e.preventDefault();const id=e.target.dataset.id,g=k=>$('#f_'+k).value,btn=$('#pfs');
 const body={name:g('name'),category:g('category'),price:g('price'),discount:g('discount')||0,tag:g('tag'),material:g('material'),dimensions:g('dimensions'),weight:g('weight'),finish:g('finish'),makeTime:g('makeTime'),usage:g('usage'),story:g('story'),care:g('care'),packaging:g('packaging')};
 ['soldOut','madeToOrder','bestseller','newArrival','hero'].forEach(k=>body[k]=$('#f_'+k).checked);
 btn.disabled=true;$('#pfm').textContent='Saving…';
 try{let pid=id;if(id)await api('/api/admin/products/'+id,send('PATCH',body));
  else{const c=await api('/api/admin/products',send('POST',{name:body.name,category:body.category,price:body.price,discount:body.discount,tag:body.tag,soldOut:body.soldOut,madeToOrder:body.madeToOrder}));pid=c.id;await api('/api/admin/products/'+pid,send('PATCH',body))}
  await reloadP();toast(id?'Saved. It is live on the shop.':'Product created. Add its photos below.');if(!id)openProduct(pid)}
 catch(err){$('#pfm').textContent=err.message}finally{if(btn)btn.disabled=false}}
const SL=['Main photo','Close-up','Another angle','In a room'];
function drawSlots(id){const urls=D.photos[id]||[];$('#slots').innerHTML=[1,2,3,4].map(n=>{const u=n===1?`/img/p${id}.jpg`:`/img/p${id}-${n}.jpg`,has=urls.includes(u);
 return `<div class="slot"><div class="sp"${has?` style="background-image:url('${u}?v=${D.bust}')"`:''}>${has?'':'Empty'}</div><b>${SL[n-1]}</b><div class="row"><label class="btn ghost up">${has?'Replace':'Upload'}<input type="file" accept="image/*" data-slot="${n}" hidden></label>${has?`<button type="button" class="btn bad" data-act="phdel" data-id="${id}" data-slot="${n}">Remove</button>`:''}</div></div>`}).join('')}
function shrink(file){return new Promise((ok,no)=>{const url=URL.createObjectURL(file),im=new Image();
 im.onload=()=>{const k=Math.min(1,1250/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(url);ok(c.toDataURL('image/jpeg',.82))};
 im.onerror=()=>{URL.revokeObjectURL(url);no(new Error('Could not read that image. Try a JPG or PNG.'))};im.src=url})}
async function upPhoto(inp){const f=inp.files[0];if(!f)return;const id=$('#pf').dataset.id;
 try{const img=await shrink(f);await api(`/api/admin/products/${id}/photos`,send('POST',{slot:+inp.dataset.slot,image:img}));D.bust=Date.now();await reloadP();drawSlots(id);toast('Photo saved')}catch(err){toast(err.message,1)}}

/* enquiries */
const ES=['new','contacted','quoted','won','lost'];
async function vEnq(el,t){D.enq=await api('/api/admin/enquiries');if(t!==tok)return;
 el.innerHTML='<div class="tools"><select id="et" aria-label="Type"><option value="all">All types</option><option value="custom">Made to your size</option><option value="bulk">Bulk and gifting</option></select></div><div class="chips" id="ech"></div><div id="el"></div>';
 $('#et').value=eType;$('#et').onchange=e=>{eType=e.target.value;drawE()};drawE()}
function drawE(){const base=D.enq.filter(e=>eType==='all'||e.type===eType);
 $('#ech').innerHTML=['all',...ES].map(s=>`<button class="chip${s===eFilter?' on':''}" data-eg="${s}">${s==='all'?'All':s[0].toUpperCase()+s.slice(1)}<i>${base.filter(e=>s==='all'||e.status===s).length}</i></button>`).join('');
 const l=base.filter(e=>eFilter==='all'||e.status===eFilter);$('#el').innerHTML=l.length?l.map(enqHtml).join(''):'<p class="mute">Nothing here.</p>'}
function enqHtml(e){const ph=String(e.phone||'').replace(/\D/g,'').slice(-10);
 const rows=e.type==='bulk'?[['Company',e.company],['Occasion',e.occasion],['Quantity',e.quantity],['Needed by',e.neededBy],['Budget',e.budget],['Interested in',e.interest],['Add-ons',(e.extras||[]).join(', ')],['Email',e.email]]:[['Piece',e.piece]];
 const sc=e.status==='new'?'warn':e.status==='won'?'ok':e.status==='lost'?'bad':'info';
 return `<details class="ord enq" data-id="${esc(e.id)}"${openE.has(e.id)?' open':''}><summary><span class="tag">${e.type==='bulk'?'Bulk':'Custom'}</span><b>${esc(e.id)}</b><span class="grow">${esc(e.name)}</span><span class="mute">${dt(e.createdAt)}</span><span class="tag ${sc}">${esc(e.status)}</span></summary>
 <div class="ob"><table class="tb">${rows.filter(r=>r[1]).map(r=>`<tr><th>${r[0]}</th><td>${esc(r[1])}</td></tr>`).join('')}</table><p>${esc(e.notes||'').replace(/\n/g,'<br>')}</p>
 <p><a href="tel:${esc(ph)}">${esc(e.phone)}</a> · <a target="_blank" rel="noopener" href="https://wa.me/91${esc(ph)}">WhatsApp</a></p>
 <label>Internal note<textarea data-enote rows="2" maxlength="500">${esc(e.note||'')}</textarea></label>
 <div class="row"><select data-es aria-label="Status" style="max-width:180px">${ES.map(s=>`<option${s===e.status?' selected':''}>${s}</option>`).join('')}</select><button class="btn gold" data-act="esave">Save</button></div></div></details>`}

/* customers, coupons, activity, team */
async function vCust(el,t){D.cust=await api('/api/admin/customers');if(t!==tok)return;
 $('#hact').innerHTML='<a class="btn ghost" href="/api/admin/export/customers.csv">Export CSV</a>';
 el.innerHTML='<div class="tools"><input id="cq" type="search" placeholder="Search name or phone" aria-label="Search customers"></div><div class="card" style="overflow-x:auto"><table class="tb" id="ctb"></table></div>';
 const draw=()=>{const q=$('#cq').value.trim().toLowerCase(),l=D.cust.filter(c=>!q||(c.name+' '+c.phone).toLowerCase().includes(q));
  $('#ctb').innerHTML='<tr><th>Name</th><th>Phone</th><th>Orders</th><th>Confirmed spend</th><th>Last order</th></tr>'+(l.map(c=>`<tr><td>${esc(c.name)}</td><td><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a></td><td>${c.orders}</td><td>${inr(c.spent)}</td><td>${dt(c.last)}</td></tr>`).join('')||'<tr><td colspan="5" class="mute">No customers yet.</td></tr>')};
 $('#cq').oninput=draw;draw()}
async function vCoup(el,t){const c=await api('/api/admin/coupons');if(t!==tok)return;
 el.innerHTML=`<div class="card"><h3>Create a coupon</h3><p class="mute">Customers enter the code in the cart. It reduces the whole order by that percentage, on top of any product discounts.</p><div class="row"><input id="cc" placeholder="CODE, like DIWALI10" maxlength="20" style="max-width:240px" autocomplete="off" aria-label="Coupon code"><input id="cp" type="number" min="1" max="90" placeholder="% off" style="max-width:110px" aria-label="Percent off"><button class="btn gold" data-act="cadd">Add coupon</button></div></div>
 <div class="card"><table class="tb"><tr><th>Code</th><th>Discount</th><th></th></tr>${c.map(x=>`<tr><td><b>${esc(x.code)}</b></td><td>${x.percent}%</td><td><button class="btn bad" data-act="cdel" data-code="${esc(x.code)}">Delete</button></td></tr>`).join('')||'<tr><td colspan="3" class="mute">No coupons yet.</td></tr>'}</table></div>`}
const ACT=[[/photos/,'Changed a product photo'],[/^POST admin\/products$/,'Added a product'],[/^PUT admin\/products/,'Edited a product'],[/^PATCH admin\/products/,'Updated a product'],[/^DELETE admin\/products/,'Deleted a product'],[/discount/,'Applied a discount'],[/orders\/[^/]+\/note/,'Edited an order note'],[/^PATCH admin\/orders/,'Changed an order status'],[/coupons/,'Changed a coupon'],[/enquiries/,'Updated an enquiry'],[/invites/,'Created an invite code'],[/team/,'Removed an admin']];
async function vAct(el,t){const l=await api('/api/admin/audit');if(t!==tok)return;
 el.innerHTML='<div class="card" style="overflow-x:auto"><table class="tb"><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr>'+(l.map(x=>`<tr><td>${dt(x.at)}</td><td>${esc(x.by)}</td><td>${esc((ACT.find(a=>a[0].test(x.action))||[0,x.action])[1])}</td><td class="mute">${esc(x.detail)}</td></tr>`).join('')||'<tr><td colspan="4" class="mute">No changes recorded yet.</td></tr>')+'</table></div>'}
async function vTeam(el,t){const d=await api('/api/staff/team');if(t!==tok)return;
 el.innerHTML=`<div class="card"><h3>Invite another admin</h3><p class="mute">Each invite code works once and expires in 48 hours. Share it privately.</p><button class="btn gold" data-act="invite">Create invite code</button><div class="code" id="invc" hidden style="margin-top:.8rem"></div></div>
 <div class="card">${d.admins.map(a=>`<div class="row" style="justify-content:space-between;padding:.5rem 0;border-top:1px solid var(--line)"><span><b>${esc(a.name)}</b> <span class="tag">${esc(a.role)}</span><br><small class="mute">${esc(a.email)}</small></span>${a.role==='owner'?'':`<button class="btn bad" data-act="rm" data-id="${esc(a.id)}">Remove</button>`}</div>`).join('')}<p class="mute">${d.pending} unused invite code(s).</p></div>`}

/* one set of listeners for every screen */
document.addEventListener('toggle',e=>{const d=e.target;if(!d.matches||!d.matches('details.ord'))return;const s=d.classList.contains('enq')?openE:openO;d.open?s.add(d.dataset.id):s.delete(d.dataset.id)},true);
document.addEventListener('change',async e=>{
 try{if(e.target.dataset.slot)return upPhoto(e.target);
  if(e.target.matches('[data-st]')){const o=D.orders.find(x=>x.id===e.target.closest('.ord').dataset.id);if(o)await setStatus(o,e.target.value)}
  if(e.target.matches('[data-es]')){const b=e.target.closest('.enq'),x=D.enq.find(y=>y.id===b.dataset.id);if(x){await api('/api/admin/enquiries/'+x.id,send('PATCH',{status:e.target.value}));x.status=e.target.value;drawE();toast('Status updated');refreshBadges()}}
 }catch(err){toast(err.message,1)}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#dr').hidden)closeDr()});
document.addEventListener('click',async e=>{
 const g=e.target.closest('[data-g]');if(g){oFilter=g.dataset.g;return drawO()}
 const eg=e.target.closest('[data-eg]');if(eg){eFilter=eg.dataset.eg;return drawE()}
 const gt=e.target.closest('[data-go]');if(gt){if(gt.dataset.f)oFilter=gt.dataset.f;return go(gt.dataset.go)}
 const a=e.target.closest('[data-act]');if(!a)return;const act=a.dataset.act,id=a.dataset.id;
 try{
  if(act==='drclose')return closeDr();
  if(act==='padd')return openProduct(null);
  if(act==='pedit')return openProduct(id);
  if(act==='qd'){const p=$('#qdp');if(p)p.hidden=!p.hidden;return}
  if(act==='qdgo'){const pct=$('#qdP').value,sc=$('#qdS'),nm=sc.options[sc.selectedIndex].text;if(pct===''||+pct<0||+pct>90)return toast('Enter a discount from 0 to 90.',1);
   if(!confirm((+pct?'Apply '+pct+'% off to ':'Remove the discount from ')+nm+'?'))return;const d=await api('/api/admin/discount',send('POST',{scope:sc.value,percent:+pct}));toast(d.updated+' product(s) updated');return reloadP()}
  if(act==='ptog'){const p=D.products.find(x=>x.id===+id);await api('/api/admin/products/'+id,send('PATCH',{[a.dataset.k]:!p[a.dataset.k]}));p[a.dataset.k]=!p[a.dataset.k];return drawP()}
  if(act==='pdel'){const p=D.products.find(x=>x.id===+id);if(!confirm('Delete "'+p.name+'"? This also removes its photos.'))return;await api('/api/admin/products/'+id,send('DELETE'));toast('Product deleted');return reloadP()}
  if(act==='phdel'){if(!confirm('Remove this photo?'))return;await api(`/api/admin/products/${id}/photos/${a.dataset.slot}`,send('DELETE'));D.bust=Date.now();await reloadP();return drawSlots(id)}
  if(['next','note','slip'].includes(act)){const box=a.closest('.ord'),o=D.orders.find(x=>x.id===box.dataset.id);if(!o)return;
   if(act==='slip')return slip(o);
   if(act==='note'){const v=box.querySelector('[data-note]').value;await api('/api/admin/orders/'+encodeURIComponent(o.id)+'/note',send('PATCH',{note:v}));o.note=v;return toast('Note saved')}
   return setStatus(o,a.dataset.to)}
  if(act==='esave'){const b=a.closest('.enq'),x=D.enq.find(y=>y.id===b.dataset.id),n=b.querySelector('[data-enote]').value;await api('/api/admin/enquiries/'+x.id,send('PATCH',{note:n,status:b.querySelector('[data-es]').value}));x.note=n;return toast('Saved')}
  if(act==='cadd'){await api('/api/admin/coupons',send('POST',{code:$('#cc').value,percent:$('#cp').value}));toast('Coupon added');return go('coupons')}
  if(act==='cdel'){if(!confirm('Delete coupon '+a.dataset.code+'?'))return;await api('/api/admin/coupons/'+encodeURIComponent(a.dataset.code),send('DELETE'));toast('Coupon deleted');return go('coupons')}
  if(act==='invite'){const d=await api('/api/staff/invites',send('POST'));const c=$('#invc');c.hidden=false;c.textContent=d.code;return}
  if(act==='rm'){if(!confirm('Remove this admin? They will be signed out.'))return;await api('/api/staff/team/'+id,send('DELETE'));toast('Admin removed');return go('team')}
 }catch(err){toast(err.message,1)}});
</script></body></html>
'''

for need in ('src/routes/auth.js', 'src/routes/staff.js', 'src/lib/hardening.js', 'server.js', 'public/admin.html', 'scripts/check.js'):
    if not os.path.exists(need): sys.exit('Run optimize.py first (missing ' + need + ').')
if os.path.exists('src/routes/adminpro.js'): sys.exit('Admin upgrade already applied. Nothing was changed.')

FILES = ['server.js', 'public/admin.html', 'src/lib/hardening.js', 'scripts/check.js']
BK = os.path.expanduser('~/mehrana_pre_admin_' + time.strftime('%Y%m%d_%H%M%S')); os.makedirs(BK)
for f in FILES:
    os.makedirs(os.path.join(BK, os.path.dirname(f)), exist_ok=True); shutil.copy2(f, os.path.join(BK, f))
say('Backup saved: ' + BK)

def rollback(why):
    say('\nROLLING BACK: ' + why)
    for f in FILES: shutil.copy2(os.path.join(BK, f), f)
    if os.path.exists('src/routes/adminpro.js'): os.remove('src/routes/adminpro.js')
    say('Your previous admin is restored.'); sys.exit(1)

def main():
    say('1/5 New admin API')
    write('src/routes/adminpro.js', ADMINPRO)
    s = read('server.js')
    if 'routes/adminpro' not in s:
        line = "app.use('/api', require('./src/routes/adminpro'));\n"
        m = re.search(r"^app\.use\('/api/admin'", s, re.M) or re.search(r"^app\.use\('/api', require\('\./src/routes/staff'\)", s, re.M) or re.search(r'^app\.listen\(', s, re.M)
        if not m: raise RuntimeError('could not find where to add the admin routes in server.js')
        write('server.js', s[:m.start()] + line + s[m.start():])
    say('      added to server.js')

    say('2/5 Admin screen')
    write('public/admin.html', ADMIN_HTML)

    say('3/5 Rate limit for busy admin sessions')
    h = read('src/lib/hardening.js'); old = 'if (list.length > 40)'
    if old in h: write('src/lib/hardening.js', h.replace(old, "if (list.length > (req.path.startsWith('/admin') ? 150 : 40))", 1)); say('      admin limit raised to 150 requests a minute')
    else: say('      note: rate limit line not found, left unchanged (heavy admin use may be throttled)')

    say('4/5 Self-test')
    c = read('scripts/check.js'); mk = "ok((await get('/api/auth/me')).ok, 'sign-in status route');"
    if mk in c and 'admin overview' not in c:
        add = mk + "\n    ok((await get('/api/admin/overview')).status === 401, 'admin overview is locked');\n    ok((await get('/api/admin/coupons')).status === 401, 'admin coupons are locked');\n    ok((await get('/api/admin/export/orders.csv')).status === 401, 'admin export is locked');\n    ok((await (await get('/admin.html')).text()).includes('Dashboard'), 'admin screen is the new one');"
        write('scripts/check.js', c.replace(mk, add, 1))
    for f in ('server.js', 'src/routes/adminpro.js', 'src/lib/hardening.js', 'scripts/check.js'):
        if run('node --check ' + f)[0] != 0: raise RuntimeError('syntax error in ' + f)
    rc, out = run('node scripts/check.js'); say(out)
    if rc != 0: raise RuntimeError('the self-test failed')

    say('5/5 Version history')
    if shutil.which('git') and os.path.exists('.git'):
        run('git add -A'); run('git -c user.name=Mehrana -c user.email=owner@localhost commit -qm "Admin upgrade: dashboard, orders, products, enquiries, coupons, activity"')
    say('\nDONE. Restart the site:  npm start   then open http://localhost:3000/admin.html')

try: main()
except SystemExit: raise
except Exception as e: rollback(str(e))