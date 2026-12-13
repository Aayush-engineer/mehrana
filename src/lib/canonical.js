// Sends visitors to https://mehrana.in: http to https, and www to the bare domain.
// It only acts for our own host names, and only when Cloudflare says the visit was plain http, so it cannot loop.
let HOST = 'mehrana.in';
try { HOST = new URL(process.env.SITE_URL).hostname; } catch {}
module.exports = function canonical(req, res, next) {
  const host = String(req.headers.host || '').toLowerCase().split(':')[0];
  if (host !== HOST && host !== 'www.' + HOST) return next();
  const m = /"scheme"\s*:\s*"(https?)"/.exec(String(req.headers['cf-visitor'] || ''));
  const plain = !!m && m[1] === 'http';
  if (host === 'www.' + HOST || plain) return res.redirect(req.method === 'GET' || req.method === 'HEAD' ? 301 : 308, 'https://' + HOST + req.originalUrl);
  next();
};
