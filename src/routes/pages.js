const express = require('express'), fs = require('fs'), path = require('path');
const { renderPage, renderArticle } = require('../lib/render');
const FILE = path.resolve(__dirname, '../../content/pages.json');
const SLUGS = ['our-story', 'art-of-marwar', 'artisans', 'bespoke', 'corporate-gifting', 'journal'];
const isProd = () => process.env.NODE_ENV === 'production';
let cache = { t: -1, d: null };
function load() {
  try { const st = fs.statSync(FILE); if (st.mtimeMs !== cache.t) cache = { t: st.mtimeMs, d: JSON.parse(fs.readFileSync(FILE, 'utf8')) }; return cache.d; }
  catch { cache = { t: -1, d: null }; return null; }
}
const shown = p => !!p && typeof p === 'object' && (p.status === 'live' || !isProd());   // drafts are never shown in production
const listPages = d => SLUGS.filter(s => d && shown(d[s])).map(s => ({ slug: s, title: String(d[s].title || s).slice(0, 60), blurb: String(d[s].blurb || '').slice(0, 120), status: d[s].status === 'live' ? 'live' : 'draft' }));
const send = (res, html) => res.set('Cache-Control', 'no-cache').type('html').send(html);
const r = express.Router();

r.get('/api/pages', (req, res) => res.json(listPages(load())));
r.get(SLUGS.map(s => '/' + s), (req, res, next) => {
  const d = load(), slug = req.path.replace(/^\/|\/$/g, '');
  if (!d || !SLUGS.includes(slug) || !shown(d[slug])) return next();
  send(res, renderPage(slug, d[slug], listPages(d)));
});
r.get('/journal/:slug', (req, res, next) => {
  const d = load();
  if (!d || !shown(d.journal) || !/^[a-z0-9-]{1,80}$/.test(req.params.slug)) return next();
  const a = (Array.isArray(d.journal.articles) ? d.journal.articles : []).find(x => x && x.slug === req.params.slug);
  if (!a) return next();
  send(res, renderArticle(d.journal, a, listPages(d)));
});
module.exports = r;
