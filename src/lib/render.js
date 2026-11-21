const fs = require('fs'), path = require('path');
const PUB = path.resolve(__dirname, '../../public');
const prod = () => process.env.NODE_ENV === 'production';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAFE = /^[a-z0-9-]{1,60}$/, SLUG = /^[a-z0-9-]{1,80}$/;
const paras = a => (Array.isArray(a) ? a : []).filter(x => typeof x === 'string' && x.trim()).slice(0, 12).map(x => '<p>' + esc(x) + '</p>').join('');
const list = a => (Array.isArray(a) ? a : []).filter(x => x && typeof x === 'object').slice(0, 24);
const imgUrl = n => (typeof n === 'string' && SAFE.test(n) && fs.existsSync(path.join(PUB, 'img', n + '.jpg')) ? '/img/' + n + '.jpg' : null);
const hint = n => (!prod() && typeof n === 'string' && SAFE.test(n) ? '<small>Add public/img/' + n + '.jpg</small>' : '');
const photo = (n, alt) => { const u = imgUrl(n);
  return '<div class="pg-im">' + (u ? '<img src="' + u + '" alt="' + esc(alt) + '" loading="lazy" decoding="async" width="1000" height="1250">'
    : '<div class="pg-ph"><span>Photograph coming soon</span>' + hint(n) + '</div>') + '</div>'; };
const okHref = h => typeof h === 'string' && /^\/(?!\/)[A-Za-z0-9\-._~\/#?=&%]*$/.test(h);
const LOCKUP = `<svg class="lk" viewBox="0 0 548.3 100" role="img" aria-label="Mehrana, Jodhpur · Marwar" xmlns="http://www.w3.org/2000/svg"><image href="/img/brand-mark.png" x="0" y="0" width="92.3" height="100"/><image href="/img/brand-word.png" x="118.3" y="4.3" width="430" height="72.4"/><text x="183.3" y="95.7" textLength="300" lengthAdjust="spacing" font-family="'Cormorant Garamond',Georgia,serif" font-weight="700" font-size="20" fill="#96651C">JODHPUR · MARWAR</text></svg>`;

// Stylesheet name and footer come from the live home page, so these pages always match it
let cache = { t: -1, css: null, foot: null };
function shared() {
  try {
    const f = path.join(PUB, 'index.html'), st = fs.statSync(f);
    if (st.mtimeMs !== cache.t) {
      const h = fs.readFileSync(f, 'utf8'), c = /href="(\/assets\/site\.[a-f0-9]+\.css)"/.exec(h), ft = /<footer id="contact">[\s\S]*?<\/footer>/.exec(h);
      cache = { t: st.mtimeMs, css: c ? c[1] : null, foot: ft ? ft[0] : null };
    }
  } catch {}
  return cache;
}

function shell(o) {
  const s = shared(), site = (process.env.SITE_URL || '').replace(/\/$/, '');
  const links = [['Shop', '/#shop']].concat(o.pages.map(p => [p.title, '/' + p.slug]));
  const nav = links.map(l => '<a href="' + esc(l[1]) + '"' + (l[1] === o.path ? ' aria-current="page"' : '') + '>' + esc(l[0]) + '</a>').join('');
  const foot = (s.foot || '<footer id="contact"><p class="copy">&copy; Mehrana</p></footer>').replace(/href="#/g, 'href="/#')
    .replace('<strong>Mehrana</strong>', '<img class="brand-f" src="/img/logo-stack-light.png" width="150" height="102" alt="Mehrana">');
  const desc = String(o.desc || '').slice(0, 160);
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' +
    '<title>' + esc(o.title) + '</title><meta name="description" content="' + esc(desc) + '">' + (o.live ? '' : '<meta name="robots" content="noindex">') +
    (site ? '<link rel="canonical" href="' + esc(site + o.path) + '">' : '') +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="Mehrana"><meta property="og:title" content="' + esc(o.title) + '"><meta property="og:description" content="' + esc(desc) + '">' +
    '<meta name="theme-color" content="#14213D"><link rel="icon" href="/img/favicon.ico" sizes="any"><link rel="apple-touch-icon" href="/img/apple-touch-icon.png">' +
    '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
    '<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet">' +
    (s.css ? '<link rel="stylesheet" href="' + s.css + '">' : '') + (o.head || '') + '</head><body class="pg">' +
    '<a class="skip" href="#main">Skip to content</a>' +
    '<header class="pg-nav"><a class="pg-logo" href="/" aria-label="Mehrana home">' + LOCKUP + '</a><nav class="pg-links" aria-label="Main">' + nav + '</nav>' +
    '<a class="btn dark pg-shop" href="/#shop">Shop the collection</a>' +
    '<details class="pg-m"><summary aria-label="Menu"><span></span><span></span><span></span></summary><nav aria-label="Menu">' + nav + '</nav></details></header>' +
    '<main id="main">' + o.body + '</main>' + foot + '</body></html>';
}

function block(b) {
  if (!b || typeof b !== 'object') return '';
  const h = x => (x ? '<h2>' + esc(x) + '</h2>' : ''), ey = x => (x ? '<p class="eyebrow">' + esc(x) + '</p>' : '');
  switch (b.type) {
    case 'split': return '<section class="pg-sec pg-split' + (b.side === 'right' ? ' right' : '') + '">' + photo(b.image, b.alt || b.heading || 'Mehrana') +
      '<div class="pg-tx">' + ey(b.eyebrow) + h(b.heading) + paras(b.paras) + '</div></section>';
    case 'steps': return '<section class="pg-sec pg-steps">' + ey(b.eyebrow) + h(b.heading) + '<ol>' +
      list(b.items).map(i => '<li><b>' + esc(i.title) + '</b>' + (i.text ? '<span>' + esc(i.text) + '</span>' : '') + '</li>').join('') + '</ol></section>';
    case 'values': return '<section class="pg-sec pg-values">' + ey(b.eyebrow) + h(b.heading) + '<div class="pg-vg">' +
      list(b.items).map(i => '<div><h3>' + esc(i.title) + '</h3>' + (i.text ? '<p>' + esc(i.text) + '</p>' : '') + '</div>').join('') + '</div></section>';
    case 'people': {
      const p = list(b.people);
      return '<section class="pg-sec">' + ey(b.eyebrow) + h(b.heading) + (p.length ? '<div class="pg-pp">' + p.map(x => '<article class="pg-person">' + photo(x.photo, x.name || 'Artisan') +
        '<h3>' + esc(x.name) + '</h3><p class="pg-craft">' + esc(x.craft) + '</p>' + paras(x.paras) + '</article>').join('') + '</div>'
        : '<p class="pg-soon">Profiles of the people behind our pieces are on the way.</p>') + '</section>';
    }
    case 'placeholder': return prod() ? '' : '<section class="pg-sec"><div class="pg-note"><b>To add</b><p>' + esc(b.note) + '</p></div></section>';
    default: return '';
  }
}

function articles(a) {
  const l = list(a).filter(x => SLUG.test(x.slug || '') && x.title);
  if (!l.length) return '<section class="pg-sec"><p class="pg-soon">Our first stories are being written.</p></section>';
  return '<section class="pg-sec"><div class="pg-arts">' + l.map(x => '<a class="pg-art" href="/journal/' + esc(x.slug) + '">' + photo(x.image, x.title) +
    '<span class="pg-d">' + esc(x.date) + '</span><b>' + esc(x.title) + '</b><span>' + esc(x.summary) + '</span></a>').join('') + '</div></section>';
}
const hero = (kicker, title, intro) => '<section class="pg-hero">' + (kicker ? '<p class="eyebrow">' + esc(kicker) + '</p>' : '') + '<h1>' + esc(title) + '</h1>' + (intro ? '<p class="pg-lead">' + esc(intro) + '</p>' : '') + '</section>';
const draft = live => (live || prod() ? '' : '<p class="pg-draft" role="note">Draft preview. This page is hidden from visitors and search engines until its status is "live" in content/pages.json.</p>');
const cta = c => (c && typeof c === 'object' && c.label && okHref(c.href) ? '<section class="pg-cta"><h2>' + esc(c.heading || '') + '</h2><a class="btn" href="' + esc(c.href) + '">' + esc(c.label) + '</a></section>' : '');

function renderPage(slug, p, pages) {
  const live = p.status === 'live';
  return shell({ title: String(p.title || slug) + ' | Mehrana', desc: p.meta || p.intro || p.blurb, path: '/' + slug, pages, live,
    body: draft(live) + hero(p.kicker, p.title, p.intro) + list(p.blocks).map(block).join('') + (slug === 'journal' ? articles(p.articles) : '') + cta(p.cta) });
}
function renderArticle(page, a, pages) {
  const live = page.status === 'live';
  return shell({ title: String(a.title) + ' | Mehrana Journal', desc: a.summary, path: '/journal/' + a.slug, pages, live,
    body: draft(live) + hero('Journal', a.title, a.date) + '<section class="pg-sec"><div class="pg-prose">' + (a.image ? photo(a.image, a.title) : '') + paras(a.paras) +
      '<p><a class="more" href="/journal">All stories</a></p></div></section>' });
}
module.exports = { renderPage, renderArticle, shell, esc };
