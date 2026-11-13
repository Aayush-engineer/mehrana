// Content-Security-Policy (report-only until CSP_ENFORCE=1) and HSTS (production over HTTPS only).
module.exports = function (app) {
  const prod = process.env.NODE_ENV === 'production', enforce = process.env.CSP_ENFORCE === '1';
  const base = ["default-src 'self'", "img-src 'self' data: blob:", "font-src 'self' https://fonts.gstatic.com", "connect-src 'self'",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'"];
  const site = [...base, "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com"].join('; ');
  const admin = [...base, "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com"].join('; ');
  const name = enforce ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';
  app.use((req, res, next) => {
    res.set(name, req.path === '/admin.html' ? admin : site);
    if (prod && req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
};
