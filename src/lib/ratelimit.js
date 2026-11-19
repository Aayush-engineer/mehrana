// Small in-memory rate limiter. Per process: counts reset when the server restarts.
// Behind a proxy or load balancer set TRUST_PROXY=1, otherwise every visitor looks like the same IP.
module.exports = function limiter({ windowMs, max, key }) {
  const hits = new Map();
  setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (!v.some(t => n - t < windowMs)) hits.delete(k); }, Math.min(windowMs, 60000)).unref();
  function check(k) {
    const now = Date.now(), list = (hits.get(k) || []).filter(t => now - t < windowMs);
    if (list.length >= max) { hits.set(k, list); return { ok: false, retry: Math.max(1, Math.ceil((windowMs - (now - list[0])) / 1000)) }; }
    list.push(now); hits.set(k, list); return { ok: true, retry: 0 };
  }
  const mw = (req, res, next) => {
    const r = check(key ? key(req) : req.ip);
    if (r.ok) return next();
    res.set('Retry-After', String(r.retry)); res.status(429).json({ error: 'Too many requests. Please try again later.' });
  };
  mw.check = check;
  return mw;
};
