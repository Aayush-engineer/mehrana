const priceOf = p => {
  const d = Number(p.discount) || 0;
  return d > 0 && d <= 90 ? Math.max(1, Math.round(p.price * (1 - d / 100))) : p.price;
};
// What customers see: price is the discounted price, mrp is the original
const view = p => {
  const d = Number(p.discount) || 0;
  return d > 0 ? { ...p, mrp: p.price, price: priceOf(p), discount: d } : p;
};
module.exports = { priceOf, view };