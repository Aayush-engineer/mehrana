const express = require('express'), fs = require('fs'), path = require('path');
const r = express.Router(), dir = path.resolve(__dirname, '../../public/img');
// Lists the real photo files for each product: { "1": ["/img/p1.jpg", "/img/p1-2.jpg"] }
r.get('/photos', (q, s) => {
  let files = []; try { files = fs.readdirSync(dir); } catch {}
  const out = {};
  files.forEach(f => {
    const m = /^p(\d+)(?:-(\d))?\.jpe?g$/i.exec(f); if (!m) return;
    (out[m[1]] = out[m[1]] || []).push({ n: m[2] ? +m[2] : 1, u: '/img/' + f });
  });
  Object.keys(out).forEach(k => { out[k] = out[k].sort((a, b) => a.n - b.n).map(x => x.u); });
  const site = {}; files.forEach(f => { const m = /^(hero-m|cat-[a-z-]+)\.jpe?g$/i.exec(f); if (m) site[m[1].toLowerCase()] = '/img/' + f; }); out._site = site;
  s.json(out);
});
module.exports = r;
