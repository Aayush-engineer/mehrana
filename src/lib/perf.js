const fs = require('fs'), path = require('path');
let compression = null; try { compression = require('compression'); } catch {}
const PUBLIC = path.resolve(__dirname, '../../public');
// Compression, cache headers and a health check. Must run before express.static.
module.exports = function (app) {
  app.get('/healthz', (req, res) => res.json({ ok: true }));
  if (compression) app.use(compression());
  app.use((req, res, next) => {
    const p = req.path, file = path.normalize(path.join(PUBLIC, p));
    if (p.startsWith('/assets/') && file.startsWith(PUBLIC) && fs.existsSync(file)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
    else if (p.startsWith('/img/')) res.set('Cache-Control', 'public, max-age=3600');
    else if (p.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    else if (p === '/' || p.endsWith('.html')) res.set('Cache-Control', 'no-cache');
    if (p === '/admin.html') res.set('X-Robots-Tag', 'noindex');
    next();
  });
};
