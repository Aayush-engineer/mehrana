// Landing pages for the searches people actually make (text lives in content/guides.json),
// plus a /visit page that appears once your address is in content/seo.json.
const express = require('express'), fs = require('fs'), path = require('path');
const { shell, esc } = require('../lib/render');
const shop = require('./shop-pages');

const ROOT = path.resolve(__dirname, '../..');
const GUIDES = path.join(ROOT, 'content', 'guides.json'), SEO = path.join(ROOT, 'content', 'seo.json');
const SAFE = /^[a-z0-9-]{1,80}$/;
const RESERVED = new Set(['our-story', 'art-of-marwar', 'artisans', 'bespoke', 'corporate-gifting', 'journal', 'policies', 'collections', 'product', 'sitemap', 'robots', 'feeds', 'api', 'admin', 'img', 'assets', 'visit']);
const okHref = h => typeof h === 'string' && /^\/(?!\/)[A-Za-z0-9\-._~\/#?=&%]*$/.test(h);
const cache = new Map();
const loadJSON = (file, fb) => { try { const t = fs.statSync(file).mtimeMs, c = cache.get(file); if (c && c.t === t) return c.d; const d = JSON.parse(fs.readFileSync(file, 'utf8')); cache.set(file, { t, d }); return d; } catch { return fb; } };
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const paras = v => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map(x => text(x, 1500)).filter(Boolean).slice(0, 10);
const day = f => { try { return fs.statSync(f).mtime.toISOString().slice(0, 10); } catch { return null; } };

function guides() {
  const d = loadJSON(GUIDES, {}), out = {};
  for (const [slug, g] of Object.entries(d && typeof d === 'object' ? d : {})) {
    if (slug.startsWith('_') || !SAFE.test(slug) || RESERVED.has(slug) || !g || typeof g !== 'object' || !text(g.h1, 120) || g.status === 'draft') continue;
    out[slug] = g;
  }
  return out;
}
function pick(filter) {
  const all = shop.catalog(), f = filter && typeof filter === 'object' ? filter : {};
  let l = Array.isArray(f.ids) && f.ids.length ? f.ids.map(id => all.find(p => String(p.id) === String(id))).filter(Boolean) : all;
  if (Array.isArray(f.categories) && f.categories.length) l = l.filter(p => f.categories.includes(p.category));
  if (Number(f.maxPrice) > 0) l = l.filter(p => p.price <= Number(f.maxPrice));
  return l.filter(p => !p.soldOut).slice(0, 8);
}
const business = () => { const b = (loadJSON(SEO, {}) || {}).business; return b && typeof b === 'object' ? b : {}; };
const visitOn = () => !!text(business().streetAddress, 200);
shop.extraUrls = () => Object.keys(guides()).map(s => ({ loc: '/' + s, lastmod: day(GUIDES) })).concat(visitOn() ? [{ loc: '/visit', lastmod: day(SEO) }] : []);

function render(req, slug, g) {
  const base = shop.site(req), here = '/' + slug, h1 = text(g.h1, 120), wa = shop.waNumber();
  const crumbList = [['Home', '/'], [h1, null]];
  const sections = (Array.isArray(g.sections) ? g.sections : []).slice(0, 14).map(s => {
    if (!s || typeof s !== 'object') return '';
    const items = (Array.isArray(s.list) ? s.list : []).map(x => text(x, 300)).filter(Boolean).slice(0, 12);
    return '<section class="pg-sec"><div class="pg-prose">' + (text(s.h2, 120) ? '<h2>' + esc(text(s.h2, 120)) + '</h2>' : '') +
      paras(s.paras).map(p => '<p>' + esc(p) + '</p>').join('') + (items.length ? '<ul>' + items.map(i => '<li>' + esc(i) + '</li>').join('') + '</ul>' : '') +
      (s.link && okHref(s.link.href) && text(s.link.label, 80) ? '<p><a class="more" href="' + esc(s.link.href) + '">' + esc(text(s.link.label, 80)) + '</a></p>' : '') + '</div></section>';
  }).join('');
  const prods = pick(g.products);
  const shopBlock = prods.length ? '<section class="pg-sec"><h2>' + esc(text(g.productsHeading, 100) || 'Shop the pieces') + '</h2><div class="pd-grid">' + prods.map(shop.card).join('') + '</div></section>' : '';
  const faq = (Array.isArray(g.faq) ? g.faq : []).filter(f => f && text(f.q, 200) && text(f.a, 900)).slice(0, 10);
  const faqBlock = faq.length ? '<section class="pg-sec"><div class="pg-prose gd-faq"><h2>Questions</h2>' + faq.map(f => '<details><summary>' + esc(text(f.q, 200)) + '</summary><p>' + esc(text(f.a, 900)) + '</p></details>').join('') + '</div></section>' : '';
  const cta = wa ? '<section class="pg-cta"><h2>' + esc(text(g.ctaHeading, 120) || 'Questions about a piece?') + '</h2><a class="btn" href="https://wa.me/' + wa + '?text=' + encodeURIComponent(text(g.ctaMessage, 200) || 'Hello Mehrana') + '" rel="noopener">Message us on WhatsApp</a></section>' : '';
  const body = shop.crumbs(crumbList) + shop.hero(text(g.kicker, 60) || 'Mehrana', h1, paras(g.intro)) + sections + shopBlock + faqBlock + cta;
  const photo = prods.length ? shop.photosOf(prods[0].id)[0] : null;
  const page = { '@context': 'https://schema.org', '@type': 'WebPage', name: h1, url: base + here, description: text(g.meta, 300), isPartOf: { '@type': 'WebSite', name: 'Mehrana', url: base + '/' } };
  return shell({ title: text(g.title, 70) || h1 + ' | Mehrana', desc: text(g.meta, 160), path: here, pages: shop.navPages(), live: true,
    head: shop.head(base, photo || '/img/og.jpg') + shop.ld(page) + shop.ld(shop.crumbLd(base, [['Home', '/'], [h1, here]])), body });
}

const r = express.Router();
const send = (res, html) => res.set('Cache-Control', 'no-cache').type('html').send(html);

r.get('/visit', (req, res, next) => {
  try {
    const b = business(), street = text(b.streetAddress, 200); if (!street) return next();
    const base = shop.site(req), wa = shop.waNumber(), postal = text(b.postalCode, 10);
    const hours = (Array.isArray(b.hours) ? b.hours : []).filter(h => h && Array.isArray(h.days) && /^\d\d:\d\d$/.test(h.opens || '') && /^\d\d:\d\d$/.test(h.closes || ''))
      .map(h => '<li>' + esc(h.days.map(d => text(d, 12)).join(', ')) + ': ' + esc(h.opens) + ' to ' + esc(h.closes) + '</li>').join('');
    const map = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(street + ', ' + postal + ' Jodhpur Rajasthan');
    const body = shop.crumbs([['Home', '/'], ['Visit us', null]]) + shop.hero('Jodhpur, Rajasthan', 'Visit Mehrana in Jodhpur', ['Come and see the pieces in person. Message us on WhatsApp before you travel so we can confirm we are open.']) +
      '<section class="pg-sec"><div class="pg-prose"><h2>Address</h2><address>' + esc(street) + '<br>Jodhpur, Rajasthan' + (postal ? ' ' + esc(postal) : '') + '</address>' +
      '<p><a class="more" href="' + esc(map) + '" rel="noopener">Get directions on Google Maps</a></p>' + (hours ? '<h2>Opening hours</h2><ul>' + hours + '</ul>' : '') + '</div></section>' +
      (wa ? '<section class="pg-cta"><h2>Planning a visit?</h2><a class="btn" href="https://wa.me/' + wa + '?text=' + encodeURIComponent('Hello Mehrana, I would like to visit.') + '" rel="noopener">Message us on WhatsApp</a></section>' : '');
    send(res, shell({ title: 'Visit Mehrana in Jodhpur | Address and Hours', desc: 'Visit Mehrana in Jodhpur, Rajasthan. Address, opening hours and directions.', path: '/visit', pages: shop.navPages(), live: true,
      head: shop.head(base, '/img/og.jpg') + shop.ld(shop.crumbLd(base, [['Home', '/'], ['Visit us', '/visit']])), body }));
  } catch (e) { next(e); }
});
r.get('/:slug', (req, res, next) => {
  const g = guides()[req.params.slug]; if (!g) return next();
  try { send(res, render(req, req.params.slug, g)); } catch (e) { next(e); }
});

module.exports = r;
