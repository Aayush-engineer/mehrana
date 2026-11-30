// Product pages (/product/<slug>), collection pages (/collections/<category>) and a live /sitemap.xml.
// Rendered on the server so Google can read them. Optional text for each product lives in content/seo.json.
const express = require('express'), fs = require('fs'), path = require('path');
const { shell, esc } = require('../lib/render');
const { view } = require('../lib/pricing');

const ROOT = path.resolve(__dirname, '../..');
const IMG = path.join(ROOT, 'public', 'img'), CONTENT = path.join(ROOT, 'content');
const PRODUCTS = path.join(ROOT, 'data', 'products.json'), SEO = path.join(CONTENT, 'seo.json'), PAGES = path.join(CONTENT, 'pages.json');
const prod = () => process.env.NODE_ENV === 'production';
const inr = n => '\u20B9' + Number(n).toLocaleString('en-IN');
const BRAND_SLUGS = ['our-story', 'art-of-marwar', 'artisans', 'bespoke', 'corporate-gifting', 'journal'];
const SAFE = /^[a-z0-9-]{1,90}$/;

// ---------- small helpers ----------
const cache = new Map();
function loadJSON(file, fallback) {
  try {
    const t = fs.statSync(file).mtimeMs, c = cache.get(file);
    if (c && c.t === t) return c.d;
    const d = JSON.parse(fs.readFileSync(file, 'utf8')); cache.set(file, { t, d }); return d;
  } catch { return fallback; }
}
const seo = () => { const s = loadJSON(SEO, {}); return s && typeof s === 'object' ? s : {}; };
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const paraList = v => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map(x => text(x, 1200)).filter(Boolean).slice(0, 8);
const hue = p => (/^#[0-9a-fA-F]{3,8}$/.test(p.hue || '') ? p.hue : '#14213D');
const ld = o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';
const slugify = s => String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'product';

let imgCache = { t: -1, set: new Set() };
function imgs() {
  try { const t = fs.statSync(IMG).mtimeMs; if (t !== imgCache.t) imgCache = { t, set: new Set(fs.readdirSync(IMG)) }; } catch {}
  return imgCache.set;
}
function photosOf(id) {
  const s = imgs(), out = [];
  if (s.has('p' + id + '.jpg')) out.push('/img/p' + id + '.jpg');
  for (let n = 2; n <= 6; n++) if (s.has('p' + id + '-' + n + '.jpg')) out.push('/img/p' + id + '-' + n + '.jpg');
  return out;
}

let waCache = null;
function waNumber() {
  const n = String((seo().business || {}).whatsapp || '').replace(/\D/g, '');
  if (n.length >= 11) return n;
  if (waCache === null) {
    try { const m = /const WHATSAPP = '(\d+)'/.exec(fs.readFileSync(path.join(ROOT, 'client/js/extras.js'), 'utf8')); waCache = m ? m[1] : ''; } catch { waCache = ''; }
  }
  return waCache.length >= 11 && !/^910{8,}/.test(waCache) ? waCache : '';
}

// ---------- catalogue ----------
let memo = { k: '', list: [] };
function catalog() {
  let k = '';
  try { k = fs.statSync(PRODUCTS).mtimeMs + ':' + (fs.existsSync(SEO) ? fs.statSync(SEO).mtimeMs : 0); } catch {}
  if (k && memo.k === k) return memo.list;
  const raw = loadJSON(PRODUCTS, []), extra = seo().products && typeof seo().products === 'object' ? seo().products : {}, used = new Set();
  const list = (Array.isArray(raw) ? raw : []).filter(p => p && typeof p === 'object' && p.id != null && p.name).map(p => {
    const e = extra[p.id] && typeof extra[p.id] === 'object' ? extra[p.id] : {};
    let slug = SAFE.test(e.slug || '') ? e.slug : slugify(p.name);
    if (/^\d+$/.test(slug)) slug = 'product-' + slug;
    if (used.has(slug)) slug += '-' + p.id;
    used.add(slug);
    return { ...view(p), slug, soldOut: !!p.soldOut, madeToOrder: !!p.madeToOrder, extra: e };
  });
  memo = { k, list }; return list;
}

const CAT_DEFAULT = {
  'wall-clocks': { title: 'Wall Clocks', h1: 'Handcrafted Wall Clocks from Jodhpur', intro: 'Wall clocks inspired by Rajasthani craft, from Mehrana in Jodhpur. Choose a design, then order online or message us on WhatsApp.' },
  'furniture': { title: 'Furniture', h1: 'Rajasthani Furniture from Jodhpur', intro: 'Carved and finished furniture from Mehrana in Jodhpur. Browse the collection, then ask us on WhatsApp about sizes and finishes.' },
  'handicrafts': { title: 'Handicrafts', h1: 'Rajasthani Handicrafts from Jodhpur', intro: 'Brass, leather and mirror-work pieces from Mehrana in Jodhpur, Rajasthan. Order online or message us on WhatsApp.' }
};
function catInfo(slug) {
  const d = CAT_DEFAULT[slug] || {}, o = (seo().categories || {})[slug] || {}, own = paraList(o.intro);
  const title = text(o.title, 60) || d.title || slug.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  return { slug, title, h1: text(o.h1, 100) || d.h1 || title + ' from Jodhpur',
    intro: own.length ? own : [d.intro || 'Browse our ' + title.toLowerCase() + ' from Mehrana in Jodhpur, Rajasthan.'], meta: text(o.meta, 160) };
}
const cats = () => { const seen = new Set(); catalog().forEach(p => { if (SAFE.test(String(p.category || ''))) seen.add(p.category); }); return [...seen].map(catInfo); };
function brandPages() {
  const d = loadJSON(PAGES, null);
  return BRAND_SLUGS.filter(s => d && d[s] && typeof d[s] === 'object' && (d[s].status === 'live' || !prod())).map(s => ({ slug: s, title: String(d[s].title || s).slice(0, 60) }));
}
const navPages = () => cats().map(c => ({ slug: 'collections/' + c.slug, title: c.title })).concat(brandPages());
const site = req => (process.env.SITE_URL || req.protocol + '://' + req.get('host')).replace(/\/$/, '');

// ---------- optimized images (WebP copies made by: npm run optimize) ----------
const OPT = path.join(IMG, 'opt');
let optCache = { t: -1, set: new Set() };
const optFiles = () => { try { const t = fs.statSync(OPT).mtimeMs; if (t !== optCache.t) optCache = { t, set: new Set(fs.readdirSync(OPT)) }; } catch { optCache = { t: -1, set: new Set() }; } return optCache.set; };
const fresh = (jpg, webp) => { try { return fs.statSync(path.join(OPT, webp)).mtimeMs + 2000 >= fs.statSync(path.join(IMG, jpg)).mtimeMs; } catch { return false; } };
function pic(url, alt, sizes, mode) {
  const jpg = path.basename(url), base = jpg.replace(/\.jpe?g$/i, ''), set = optFiles();
  const widths = ext => [...set].map(f => { const m = new RegExp('^' + base + '-(\\d+)\\.' + ext + '$').exec(f); return m && fresh(jpg, f) ? +m[1] : 0; }).filter(Boolean).sort((a, b) => a - b);
  const list = ext => widths(ext).map(w => '/img/opt/' + base + '-' + w + '.' + ext + ' ' + w + 'w').join(', ');
  const img = '<img src="' + esc(url) + '" alt="' + esc(alt) + '" width="800" height="1000" decoding="async"' + (mode === 'lazy' ? ' loading="lazy"' : mode === 'high' ? ' fetchpriority="high"' : '') + '>';
  const av = list('avif'), wp = list('webp');
  if (!av && !wp) return img;
  return '<picture>' + (av ? '<source type="image/avif" srcset="' + av + '" sizes="' + esc(sizes) + '">' : '') + (wp ? '<source type="image/webp" srcset="' + wp + '" sizes="' + esc(sizes) + '">' : '') + img + '</picture>';
}
// ---------- html pieces ----------
const priceHtml = p => '<p class="pd-price">' + inr(p.price) + (p.mrp ? '<s>' + inr(p.mrp) + '</s>' : '') + '</p>';
function card(p) {
  const im = photosOf(p.id)[0];
  const media = im ? pic(im, p.name, '(min-width: 860px) 25vw, 50vw', 'lazy')
    : '<div class="pd-ph" style="background:' + hue(p) + '" aria-hidden="true"><span>' + esc(p.icon || '') + '</span></div>';
  return '<a class="pd-card" href="/product/' + esc(p.slug) + '">' + media + '<h3>' + esc(p.name) + '</h3>' + (p.tag ? '<p>' + esc(p.tag) + '</p>' : '') +
    priceHtml(p) + (p.soldOut ? '<span class="pd-badge">Sold out</span>' : '') + '</a>';
}
const crumbs = list => '<nav class="pd-crumbs" aria-label="Breadcrumb">' + list.map((c, i) => (i ? '<span aria-hidden="true">/</span>' : '') +
  (c[1] ? '<a href="' + esc(c[1]) + '">' + esc(c[0]) + '</a>' : '<span aria-current="page">' + esc(c[0]) + '</span>')).join('') + '</nav>';
const crumbLd = (base, list) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: list.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c[0], ...(c[1] ? { item: base + c[1] } : {}) })) });
const head = (base, image) => (image ? '<meta property="og:image" content="' + esc(base + image) + '"><meta name="twitter:card" content="summary_large_image">' : '<meta name="twitter:card" content="summary">');
const hero = (kicker, title, intro) => '<section class="pg-hero"><p class="eyebrow">' + esc(kicker) + '</p><h1>' + esc(title) + '</h1>' +
  intro.map(t => '<p class="pg-lead">' + esc(t) + '</p>').join('') + '</section>';

function productPage(req, p) {
  const base = site(req), e = p.extra, ci = catInfo(p.category), url = base + '/product/' + p.slug, photos = photosOf(p.id), wa = waNumber();
  const desc = paraList(e.description).length ? paraList(e.description)
    : [p.name + ' from Mehrana, Jodhpur.' + (p.tag ? ' ' + String(p.tag).replace(/\.$/, '') + '.' : ''), 'Message us on WhatsApp to ask about size, finish or delivery to your city.'];
  const specs = Object.entries(e.specs && typeof e.specs === 'object' ? e.specs : {}).map(([k, v]) => [text(k, 40), text(v, 200)]).filter(s => s[0] && s[1]).slice(0, 12);
  const meta = text(e.meta, 160) || (p.name + (p.tag ? ' - ' + p.tag : '') + '. ' + inr(p.price) + '. From Mehrana, Jodhpur. Order online or on WhatsApp.').slice(0, 160);
  const path2 = [['Home', '/'], [ci.title, '/collections/' + ci.slug], [p.name, null]];
  const gallery = photos.length
    ? pic(photos[0], p.name, '(min-width: 860px) 55vw, 100vw', 'high') +
      (photos.length > 1 ? '<div class="pd-thumbs">' + photos.slice(1).map((u, i) => pic(u, p.name + ', view ' + (i + 2), '(min-width: 860px) 14vw, 30vw', 'lazy')).join('') + '</div>' : '')
    : '<div class="pd-ph" style="background:' + hue(p) + '" role="img" aria-label="' + esc(p.name) + '"><span>' + esc(p.icon || '') + '</span></div>';
  const msg = 'Hello Mehrana, I am interested in ' + p.name + ' (' + inr(p.price) + '). ' + url;
  const actions = (p.soldOut || p.madeToOrder ? '' : '<a class="btn dark" href="/?add=' + encodeURIComponent(p.id) + '">Add to cart</a>') +
    (wa ? '<a class="btn" href="https://wa.me/' + wa + '?text=' + encodeURIComponent(msg) + '" rel="noopener">' + (p.soldOut ? 'Ask about similar pieces' : p.madeToOrder ? 'Enquire on WhatsApp' : 'Ask on WhatsApp') + '</a>' : '');
  const more = catalog().filter(x => x.category === p.category && x.id !== p.id).slice(0, 4);
  const body = crumbs(path2) + '<article class="pd"><div class="pd-gal">' + gallery + '</div><div class="pd-info"><p class="eyebrow">' + esc(ci.title) + '</p><h1>' + esc(p.name) + '</h1>' +
    (p.tag ? '<p class="pd-tag">' + esc(p.tag) + '</p>' : '') + priceHtml(p) +
    (p.soldOut ? '<span class="pd-badge">Sold out</span>' : p.madeToOrder ? '<span class="pd-badge">Made to order</span>' : '') +
    desc.map(t => '<p>' + esc(t) + '</p>').join('') +
    (specs.length ? '<dl class="pd-specs">' + specs.map(s => '<div><dt>' + esc(s[0]) + '</dt><dd>' + esc(s[1]) + '</dd></div>').join('') + '</dl>' : '') +
    '<div class="pd-act">' + actions + '</div></div></article>' +
    (more.length ? '<section class="pg-sec"><h2>More from ' + esc(ci.title) + '</h2><div class="pd-grid">' + more.map(card).join('') + '</div></section>' : '');
  const product = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: String(p.id), url, category: ci.title, description: desc.join(' ').slice(0, 500),
    ...(photos.length ? { image: photos.map(u => base + u) } : {}), brand: { '@type': 'Brand', name: 'Mehrana' },
    offers: { '@type': 'Offer', url, priceCurrency: 'INR', price: String(p.price), itemCondition: 'https://schema.org/NewCondition',
      availability: p.soldOut ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock', seller: { '@type': 'Organization', name: 'Mehrana' } } };
  return shell({ title: (t => (t.length > 65 ? p.name + ' | Mehrana, Jodhpur' : t))(p.name + ' | ' + ci.title + ' from Jodhpur | Mehrana'), desc: meta, path: '/product/' + p.slug, pages: navPages(), live: true,
    head: head(base, photos[0]) + ld(product) + ld(crumbLd(base, path2)), body });
}

function listPage(req, info, list) {
  const base = site(req), all = !info, lo = Math.min(...list.map(p => p.price));
  const title = all ? 'The Mehrana Collection' : info.h1, intro = all ? ['Handcrafted furniture, wall clocks and handicrafts from Mehrana in Jodhpur, Rajasthan.'] : info.intro;
  const here = all ? '/collections' : '/collections/' + info.slug, path2 = all ? [['Home', '/'], ['Collection', null]] : [['Home', '/'], [info.title, null]];
  const meta = (!all && info.meta) || (title + '. ' + list.length + ' piece' + (list.length > 1 ? 's' : '') + ' from ' + inr(lo) + '. Order online or on WhatsApp.').slice(0, 160);
  const body = crumbs(path2) + hero(all ? 'Mehrana' : info.title, title, intro) +
    (all ? '<nav class="pd-cats pg-sec" aria-label="Collections">' + cats().map(c => '<a href="/collections/' + esc(c.slug) + '">' + esc(c.title) + '</a>').join('') + '</nav>' : '') +
    '<section class="pg-sec"><div class="pd-grid">' + list.map(card).join('') + '</div></section>';
  const itemList = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, url: base + here,
    mainEntity: { '@type': 'ItemList', itemListElement: list.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: base + '/product/' + p.slug, name: p.name })) } };
  return shell({ title: title + ' | Mehrana', desc: meta, path: here, pages: navPages(), live: true,
    head: head(base, photosOf(list[0].id)[0]) + ld(itemList) + ld(crumbLd(base, path2.map((c, i) => (i === path2.length - 1 ? [c[0], here] : c)))), body });
}

// ---------- routes ----------
const r = express.Router();
const send = (res, html) => res.set('Cache-Control', 'no-cache').type('html').send(html);
const wrap = fn => (req, res, next) => { try { fn(req, res, next); } catch (e) { next(e); } };

r.get('/collections', wrap((req, res, next) => { const l = catalog(); if (!l.length) return next(); send(res, listPage(req, null, l)); }));
r.get('/collections/:cat', wrap((req, res, next) => {
  if (!SAFE.test(req.params.cat)) return next();
  const l = catalog().filter(p => p.category === req.params.cat); if (!l.length) return next();
  send(res, listPage(req, catInfo(req.params.cat), l));
}));
r.get('/product/:slug', wrap((req, res, next) => {
  const s = req.params.slug, l = catalog();
  if (/^\d{1,9}$/.test(s)) { const p = l.find(x => String(x.id) === s); return p ? res.redirect(301, '/product/' + p.slug) : next(); }
  if (!SAFE.test(s)) return next();
  const p = l.find(x => x.slug === s); if (!p) return next();
  send(res, productPage(req, p));
}));

r.get('/sitemap.xml', wrap((req, res) => {
  const base = site(req), urls = [], day = f => { try { return fs.statSync(f).mtime.toISOString().slice(0, 10); } catch { return null; } };
  const add = (loc, lastmod, images) => urls.push('<url><loc>' + esc(base + loc) + '</loc>' + (lastmod ? '<lastmod>' + lastmod + '</lastmod>' : '') +
    (images || []).map(u => '<image:image><image:loc>' + esc(base + u) + '</image:loc></image:image>').join('') + '</url>');
  const pd = day(PRODUCTS), list = catalog();
  add('/', day(path.join(ROOT, 'public', 'index.html'))); add('/policies.html', day(path.join(ROOT, 'public', 'policies.html')));
  if (list.length) add('/collections', pd);
  cats().forEach(c => add('/collections/' + c.slug, pd));
  (r.extraUrls ? r.extraUrls() : []).forEach(u => add(u.loc, u.lastmod));
  list.forEach(p => add('/product/' + p.slug, pd, photosOf(p.id)));
  const d = loadJSON(PAGES, null);
  BRAND_SLUGS.forEach(s => { if (d && d[s] && d[s].status === 'live') add('/' + s, day(PAGES)); });
  if (d && d.journal && d.journal.status === 'live' && Array.isArray(d.journal.articles))
    d.journal.articles.forEach(a => { if (a && /^[a-z0-9-]{1,80}$/.test(a.slug || '')) add('/journal/' + a.slug, day(PAGES)); });
  res.set('Cache-Control', 'public, max-age=3600').type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' + urls.join('\n') + '\n</urlset>\n');
}));

// ---------- Google Merchant Center feed (free product listings) and image caching ----------
r.use('/img', (req, res, next) => {
  try {
    const om = /^\/opt\/([A-Za-z0-9-]+)-\d+\.(?:webp|avif)$/.exec(req.path);
    if (om && !fresh(om[1] + '.jpg', path.basename(req.path))) return res.status(404).type('text').send('stale');
    const f = path.join(IMG, decodeURIComponent(req.path));
    if (f.startsWith(IMG + path.sep) && /\.(jpe?g|png|webp|avif|svg|ico|gif)$/i.test(f) && fs.existsSync(f)) { res.set('Cache-Control', 'public, max-age=86400'); if (/\.avif$/i.test(f)) res.set('Content-Type', 'image/avif'); }
  } catch {}
  next();
});

r.use('/fonts', (req, res, next) => { if (/\.woff2$/i.test(req.path)) { res.set('Cache-Control', 'public, max-age=31536000, immutable'); res.set('Content-Type', 'font/woff2'); } next(); });

r.get('/feeds/google-products.xml', wrap((req, res) => {
  const base = site(req), money = n => Number(n).toFixed(2) + ' INR';
  const items = catalog().map(p => {
    const photos = photosOf(p.id); if (!photos.length) return '';
    const desc = (paraList(p.extra.description).length ? paraList(p.extra.description)
      : [p.name + ' from Mehrana, Jodhpur.' + (p.tag ? ' ' + String(p.tag).replace(/\.$/, '') + '.' : '')]).join(' ').slice(0, 4900);
    return '<item><g:id>' + esc(p.id) + '</g:id><title>' + esc(String(p.name).slice(0, 150)) + '</title><description>' + esc(desc) + '</description>' +
      '<link>' + esc(base + '/product/' + p.slug) + '</link><g:image_link>' + esc(base + photos[0]) + '</g:image_link>' +
      photos.slice(1, 6).map(u => '<g:additional_image_link>' + esc(base + u) + '</g:additional_image_link>').join('') +
      '<g:availability>' + (p.soldOut ? 'out_of_stock' : 'in_stock') + '</g:availability>' +
      '<g:price>' + money(p.mrp || p.price) + '</g:price>' + (p.mrp ? '<g:sale_price>' + money(p.price) + '</g:sale_price>' : '') +
      '<g:brand>Mehrana</g:brand><g:condition>new</g:condition><g:identifier_exists>no</g:identifier_exists><g:product_type>' + esc(catInfo(p.category).title) + '</g:product_type></item>';
  }).filter(Boolean);
  res.set('X-Robots-Tag', 'noindex').set('Cache-Control', 'no-cache').type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>\n<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0"><channel><title>Mehrana</title><link>' + esc(base) + '</link><description>Mehrana products</description>\n' + items.join('\n') + '\n</channel></rss>\n');
}));
Object.assign(r, { catalog, card, crumbs, crumbLd, hero, head, ld, navPages, site, waNumber, photosOf });
module.exports = r;
