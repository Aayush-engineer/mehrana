// Quote pricing. Prices always come from the product list, never from the request.
// The bulk tier is chosen by the TOTAL number of pieces across all lines. Extras are not discounted.
const { priceOf } = require('./pricing');
const int = (v, lo, hi) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const label = v => String(v == null ? '' : v).replace(/[\u0000-\u001f<>"`]/g, ' ').trim().slice(0, 60);

function tierPercent(tiers, qty) {
  const sorted = (Array.isArray(tiers) ? tiers : []).filter(t => t && Number(t.min) > 0).sort((a, b) => a.min - b.min);
  const p = sorted.reduce((best, t) => (qty >= t.min ? Number(t.percent) || 0 : best), 0);
  return Math.min(Math.max(p, 0), 90);
}

function buildQuote({ items, extras, products, tiers, days = 7, now = Date.now() }) {
  if (!Array.isArray(items) || !items.length || items.length > 10) return { error: 'Add between 1 and 10 pieces.' };
  const picked = []; let qtyTotal = 0;
  for (const i of items) {
    const p = (products || []).find(x => x.id === Number(i && i.id)), qty = int(i && i.qty, 1, 100000);
    if (!p || qty === null) return { error: 'Each piece needs a valid product and quantity.' };
    picked.push({ p, qty, list: priceOf(p) }); qtyTotal += qty;
  }
  const d = int(days, 1, 60);
  if (d === null) return { error: 'Validity must be between 1 and 60 days.' };
  const percent = tierPercent(tiers, qtyTotal);
  let listTotal = 0, pieceTotal = 0;
  const lines = picked.map(({ p, qty, list }) => {
    const unit = Math.round(list * (1 - percent / 100));
    listTotal += list * qty; pieceTotal += unit * qty;
    return { kind: 'piece', id: p.id, name: p.name, qty, list, unit, amount: unit * qty };
  });
  let total = pieceTotal;
  const ex = Array.isArray(extras) ? extras : [];
  if (ex.length > 5) return { error: 'At most 5 extras.' };
  for (const e of ex) {
    const name = label(e && e.label), unit = int(e && e.unit, 0, 1000000), qty = int(e && e.qty, 1, 100000);
    if (!name || unit === null || qty === null) return { error: 'Each extra needs a name, a price and a quantity.' };
    lines.push({ kind: 'extra', name, qty, unit, amount: unit * qty }); total += unit * qty;
  }
  return { lines, qtyTotal, percent, discount: listTotal - pieceTotal, total, validUntil: now + d * 864e5 };
}
module.exports = { buildQuote, tierPercent };
