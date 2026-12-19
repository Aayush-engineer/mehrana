// Prices a cart on the server for the online payment flow. Prices and coupons always come from the data files, never from the browser.
const { priceOf } = require('./pricing');
const clean = (v, max, keepNewlines) => typeof v === 'string'
  ? v.replace(keepNewlines ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f<>"`]/g : /[\u0000-\u001f<>"`]/g, ' ').trim().slice(0, max) : '';
const normPhone = v => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
};

function priceCart(body, products, coupons) {
  const items = Array.isArray(body.items) ? body.items.filter(i => i && typeof i === 'object').slice(0, 40) : [];
  const name = clean(body.name, 80, false), address = clean(body.address, 400, true), phone = normPhone(body.phone);
  if (!name || !address || !items.length) return { status: 400, error: 'Please fill in your name, address and add at least one item.' };
  if (!phone) return { status: 400, error: 'Enter a valid 10-digit mobile number.' };
  let total = 0; const lines = [];
  for (const i of items) {
    const p = (products || []).find(x => x.id === i.id), qty = Math.floor(Number(i.qty));
    if (!p || !(qty > 0) || qty > 20) continue;
    if (p.soldOut) return { status: 400, error: p.name + ' is sold out right now. Please message us to ask about it.' };
    if (p.madeToOrder) return { status: 400, error: p.name + ' is made to order. Please message us to place it.' };
    const price = priceOf(p); total += price * qty; lines.push({ id: p.id, name: p.name, qty, price });
  }
  if (!lines.length) return { status: 400, error: 'Your cart has no valid items.' };
  const code = String(body.coupon || '').trim().toUpperCase(), table = coupons && typeof coupons === 'object' ? coupons : {};
  const pct = Object.prototype.hasOwnProperty.call(table, code) ? Number(table[code]) || 0 : 0;
  const discount = pct > 0 && pct <= 100 ? Math.round(total * pct / 100) : 0;
  if (total - discount < 1) return { status: 400, error: 'This order does not need a payment. Please message us on WhatsApp.' };
  return { name, address, phone, lines, discount, coupon: discount ? code : null, total: total - discount };
}
module.exports = { priceCart, normPhone };
