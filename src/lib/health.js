// /healthz: "ok" only if the server can read its data and the disk is not nearly full.
const fs = require('fs'), path = require('path');
const dir = path.resolve(__dirname, '../../data');
const bad = (res, problem) => res.status(503).json({ ok: false, problem });
module.exports = function health(req, res) {
  res.set('Cache-Control', 'no-store');
  try {
    const p = JSON.parse(fs.readFileSync(path.join(dir, 'products.json'), 'utf8'));
    if (!Array.isArray(p) || !p.length) return bad(res, 'products');
  } catch { return bad(res, 'products'); }
  try {
    const f = path.join(dir, 'orders.json');
    if (fs.existsSync(f) && !Array.isArray(JSON.parse(fs.readFileSync(f, 'utf8')))) return bad(res, 'orders');
  } catch { return bad(res, 'orders'); }
  try { const s = fs.statfsSync(dir); if (s.bavail * s.bsize < 200 * 1024 * 1024) return bad(res, 'disk'); } catch {}
  res.json({ ok: true });
};
