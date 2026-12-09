// "Help me choose": suggests products for a customer's question using only data/products.json.
// Names and prices always come from the product data, so nothing can be made up.
const express = require('express'), fs = require('fs'), path = require('path');
const limiter = require('../lib/ratelimit');
const { priceOf } = require('../lib/pricing');

const file = path.join(path.resolve(__dirname, '../..'), 'data', 'products.json');
const load = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return []; } };

const CATS = {
  furniture: ['furniture', 'cabinet', 'bed', 'bedroom', 'table', 'console', 'chair', 'sofa', 'wardrobe', 'almirah', 'shelf', 'storage', 'sheesham'],
  'wall-clocks': ['clock', 'watch'],
  handicrafts: ['handicraft', 'gift', 'brass', 'leather', 'mirror', 'decor', 'showpiece']
};
const STOP = new Set(['for', 'the', 'and', 'with', 'that', 'this', 'under', 'below', 'within', 'upto', 'want', 'need', 'looking', 'something', 'some', 'any', 'you', 'can', 'have', 'get', 'buy', 'please', 'show', 'best', 'good', 'nice', 'new', 'home', 'budget', 'around', 'about', 'less', 'than', 'max', 'rupees', 'inr', 'piece', 'item']);
const norm = w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const tokens = s => String(s).toLowerCase().replace(/,/g, '').split(/[^a-z0-9]+/).filter(Boolean).map(norm);

// "under 10,000", "below 5k", "budget of 20000", "₹8000"
function budget(q) {
  const s = String(q).toLowerCase().replace(/,/g, '');
  const m = s.match(/(?:under|below|less than|within|up ?to|max(?:imum)?|budget(?: of)?)\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(k|thousand|lakh|lac)?/)
    || s.match(/(?:rs\.?|inr|₹)\s*(\d+(?:\.\d+)?)\s*(k|thousand|lakh|lac)?/);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (m[2] === 'k' || m[2] === 'thousand') n *= 1000; else if (m[2]) n *= 100000;
  return n >= 100 ? Math.round(n) : null;
}

function suggest(q, list = load()) {
  const max = budget(q);
  const words = [...new Set(tokens(q).filter(w => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)))];
  const wanted = Object.keys(CATS).filter(c => CATS[c].some(k => words.includes(k)));
  const found = list
    .filter(p => p && !p.soldOut && (!wanted.length || wanted.includes(p.category)))
    .map(p => {
      const price = priceOf(p), t = new Set(tokens(p.name + ' ' + (p.tag || '') + ' ' + p.category));
      return { p, price, score: (wanted.includes(p.category) ? 3 : 0) + words.filter(w => t.has(w)).length };
    })
    .filter(x => (!max || x.price <= max) && (x.score > 0 || (max && !words.length)))
    .sort((a, b) => b.score - a.score || b.price - a.price)
    .slice(0, 3);
  const items = found.map(({ p, price }) => ({ id: p.id, name: p.name, price, category: p.category, tag: p.tag || '', madeToOrder: !!p.madeToOrder }));
  const cap = max ? ' within ₹' + max.toLocaleString('en-IN') : '';
  const reply = items.length
    ? (items.length === 1 ? 'Here is a piece that may suit you' : 'Here are some pieces that may suit you') + cap + ':'
    : 'I could not find a match' + cap + '. Tell us what you are looking for and our team will suggest something.';
  return { reply, items, source: 'rules' };
}

const router = express.Router();
const perMinute = limiter({ windowMs: 60e3, max: 6 }), perHour = limiter({ windowMs: 3600e3, max: 30 });
router.post('/assist', perMinute, perHour, (req, res) => {
  const q = typeof (req.body && req.body.q) === 'string' ? req.body.q.replace(/[\u0000-\u001f<>"`]/g, ' ').trim().slice(0, 200) : '';
  if (q.length < 2) return res.status(400).json({ error: 'Please type your question.' });
  res.json(suggest(q));
});
module.exports = router;
module.exports.suggest = suggest;
module.exports.budget = budget;
