const express = require('express'), fs = require('fs'), path = require('path');
const { requireAdmin } = require('./auth');
const r = express.Router();
const dir = path.join(require('path').resolve(__dirname, '../..'), 'data'), imgDir = path.join(require('path').resolve(__dirname, '../..'), 'public', 'img');
const pf = path.join(dir, 'products.json'), cf = path.join(dir, 'next-id.json');
const readP = () => JSON.parse(fs.readFileSync(pf, 'utf8'));
const writeP = d => { const t = pf + '.tmp'; fs.writeFileSync(t, JSON.stringify(d, null, 2)); fs.renameSync(t, pf); };
const clean = (s, n) => String(s || '').replace(/[<>"`]/g, '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const fail = m => { throw Object.assign(new Error(m), { status: 400 }); };
const LOOK = { 'wall-clocks': { icon: '🕰️', hue: '#7A1F2B' }, 'table-clocks': { icon: '🕰️', hue: '#7A1F2B' }, furniture: { icon: '🪑', hue: '#1F3A6B' }, handicrafts: { icon: '🪔', hue: '#C98A0B' }, 'home-decor': { icon: '🏺', hue: '#2A5C8A' }, bajots: { icon: '🪵', hue: '#713B3D' }, clocks: { icon: '🕰️', hue: '#7A1F2B' } };

function fields(b) {
  const name = clean(b.name, 80), tag = clean(b.tag, 80), category = String(b.category), price = Math.round(Number(b.price));
  if (name.length < 2) fail('Enter a product name.');
  if (!LOOK[category]) fail('Choose a category.');
  if (!(price >= 1 && price <= 10000000)) fail('Enter a price in rupees, like 4200.');
  const discount = Math.round(Number(b.discount || 0));
  if (!(discount >= 0 && discount <= 90)) fail('Discount must be between 0 and 90 percent.');
  return { name, tag, category, price, discount, soldOut: !!b.soldOut, madeToOrder: !!b.madeToOrder };
}
function imageBuf(data) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(data || '');
  if (!m) fail('The photo must be a JPG or PNG image.');
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > 1.5 * 1024 * 1024) fail('That photo is too large. Use one under 1.5 MB.');
  if (!(buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF)) fail('That file is not a valid photo.');
  return buf;
}
const putImage = (id, buf) => { fs.mkdirSync(imgDir, { recursive: true }); fs.writeFileSync(path.join(imgDir, `p${id}.jpg`), buf); };
function nextId(all) {
  let last = 0; try { last = JSON.parse(fs.readFileSync(cf, 'utf8')).last || 0; } catch {}
  const id = Math.max(last, ...all.map(p => p.id), 0) + 1;
  require('../lib/atomic').writeJSON(cf, { last: id }); return id;
}
const handle = (s, e) => { if (!e.status) console.error(e); s.status(e.status || 500).json({ error: e.status ? e.message : 'Could not save the product.' }); };

r.post('/admin/products', requireAdmin, (q, s) => {
  try {
    const f = fields(q.body || {}), buf = q.body.image ? imageBuf(q.body.image) : null;
    const all = readP(), id = nextId(all), L = LOOK[f.category];
    const p = { id, ...f, icon: L.icon, hue: L.hue };
    all.push(p); writeP(all); if (buf) putImage(id, buf);
    s.status(201).json(p);
  } catch (e) { handle(s, e); }
});

r.put('/admin/products/:id', requireAdmin, (q, s) => {
  try {
    const all = readP(), p = all.find(x => x.id === Number(q.params.id));
    if (!p) return s.status(404).json({ error: 'Product not found.' });
    const f = fields(q.body || {}), buf = q.body.image ? imageBuf(q.body.image) : null;
    if (f.category !== p.category) Object.assign(p, LOOK[f.category]);
    Object.assign(p, f); writeP(all); if (buf) putImage(p.id, buf);
    s.json(p);
  } catch (e) { handle(s, e); }
});

r.delete('/admin/products/:id', requireAdmin, (q, s) => {
  try {
    const id = Number(q.params.id), all = readP();
    if (!all.some(x => x.id === id)) return s.status(404).json({ error: 'Product not found.' });
    writeP(all.filter(x => x.id !== id));
    for (const n of [`p${id}`, `p${id}-2`, `p${id}-3`, `p${id}-4`]) { try { fs.unlinkSync(path.join(imgDir, n + '.jpg')); } catch {} }
    s.json({ deleted: id });
  } catch (e) { handle(s, e); }
});

module.exports = r;