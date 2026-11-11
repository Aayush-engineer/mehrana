// Security headers, a simple rate limit, and production safety checks.
const hits = new Map();
module.exports = function (app) {
  const prod = process.env.NODE_ENV === 'production';
  if (prod && (process.env.PAYMENT_PROVIDER || 'mock') === 'mock') {
    console.error('Stopped: the dummy payment provider marks orders as paid without taking money. Set PAYMENT_PROVIDER to a real provider.');
    process.exit(1);
  }
  if (prod && !process.env.ADMIN_KEY) {
    console.error('Stopped: set ADMIN_KEY to a long private value before running in production.');
    process.exit(1);
  }
  if (process.env.TRUST_PROXY) app.set('trust proxy', 1); // set when hosted behind a proxy
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    next();
  });
  // Max 40 requests a minute per visitor for anything that writes data, and for all admin requests
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/admin')) return next();
    const now = Date.now(), list = (hits.get(req.ip) || []).filter(t => now - t < 60000);
    list.push(now); hits.set(req.ip, list);
    if (list.length > (req.path.startsWith('/admin') ? 150 : 40)) return res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
    next();
  });
  setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (!v.some(t => n - t < 60000)) hits.delete(k); }, 60000).unref();
};