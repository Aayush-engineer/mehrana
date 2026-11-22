#!/bin/bash
# SEO pack 1: Google Shopping feed, business structured data, homepage "About" section, image caching,
# robots fix and an SEO health-check tool.
#   bash deploy/seo/apply-seo2.sh          (project only)
#   bash deploy/seo/apply-seo2.sh --live   (also updates the running site)
set -euo pipefail
trap 'echo "Stopped at line $LINENO of apply-seo2.sh"' ERR
cd "$(dirname "$0")/../.."
LIVEFLAG=${1:-}
[ -f src/routes/shop-pages.js ] && [ -f client/css/shop-pages.css ] && [ -f public/index.html ] || { echo "Run this inside ~/projects/mehrana (the product pages installer must be installed first)"; exit 1; }
mkdir -p scripts

cat > scripts/seo-home.js << '__MEHRANA_EOF__'
// Regenerates the SEO parts of public/index.html from content/seo.json:
// the page title, business structured data, and a visible "About Mehrana" section with links and FAQ.
// Safe to run again any time:  npm run seo
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const htmlFile = path.join(root, 'public', 'index.html'), seoFile = path.join(root, 'content', 'seo.json');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const unesc = s => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const list = v => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map(x => clean(x, 600)).filter(Boolean);
let seo = {}; try { seo = JSON.parse(fs.readFileSync(seoFile, 'utf8')); } catch {}
const biz = seo.business || {}, home = seo.home || {};
const original = fs.readFileSync(htmlFile, 'utf8');
let html = original;
const site = (process.env.SITE_URL || (/<link rel="canonical" href="([^"]+?)\/?">/.exec(html) || [])[1] || '').replace(/\/$/, '');
if (!site || /yourdomain\.com/.test(site)) { console.error('Stopped: no real site address found. Run deploy/set-domain.sh first.'); process.exit(1); }

// 1. title and language
const title = clean(home.title, 70) || 'Mehrana | Wall Clocks, Furniture & Handicrafts from Jodhpur';
html = html.replace(/<title>[\s\S]*?<\/title>/, () => '<title>' + esc(title) + '</title>').replace('<html lang="en">', '<html lang="en-IN">');

// 2. business structured data
const metaDesc = unesc((/<meta name="description" content="([^"]*)"/.exec(html) || [])[1] || '');
const phone = (/href="tel:(\+?\d{10,14})"/.exec(html) || [])[1];
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hours = (Array.isArray(biz.hours) ? biz.hours : []).map(h => ({ '@type': 'OpeningHoursSpecification',
  dayOfWeek: (Array.isArray(h && h.days) ? h.days : []).filter(d => days.includes(d)), opens: clean(h && h.opens, 5), closes: clean(h && h.closes, 5) }))
  .filter(h => h.dayOfWeek.length && /^\d\d:\d\d$/.test(h.opens) && /^\d\d:\d\d$/.test(h.closes));
const num = v => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : null);
const ld = { '@context': 'https://schema.org', '@type': 'Store', '@id': site + '/#store', name: 'Mehrana', url: site + '/',
  logo: site + '/img/icon-512.png', image: site + '/img/og.jpg', description: clean(home.description, 300) || metaDesc,
  ...(phone ? { telephone: phone } : {}), ...(clean(biz.email, 100) ? { email: clean(biz.email, 100) } : {}),
  address: { '@type': 'PostalAddress', addressLocality: 'Jodhpur', addressRegion: 'Rajasthan', addressCountry: 'IN',
    ...(clean(biz.streetAddress, 200) ? { streetAddress: clean(biz.streetAddress, 200) } : {}), ...(clean(biz.postalCode, 10) ? { postalCode: clean(biz.postalCode, 10) } : {}) },
  areaServed: 'IN', ...(hours.length ? { openingHoursSpecification: hours } : {}),
  ...(num(biz.latitude) != null && num(biz.longitude) != null ? { geo: { '@type': 'GeoCoordinates', latitude: num(biz.latitude), longitude: num(biz.longitude) } } : {}),
  ...(list(biz.sameAs).filter(u => /^https:\/\//.test(u)).length ? { sameAs: list(biz.sameAs).filter(u => /^https:\/\//.test(u)) } : {}) };
const ldBlock = '<!-- seo:ld -->\n<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, '\\u003c') + '</script>\n<!-- /seo:ld -->';
if (html.includes('<!-- seo:ld -->')) html = html.replace(/<!-- seo:ld -->[\s\S]*?<!-- \/seo:ld -->/, () => ldBlock);
else if (/<script type="application\/ld\+json">[\s\S]*?<\/script>/.test(html)) html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => ldBlock);
else html = html.replace('</head>', () => ldBlock + '\n</head>');

// 3. visible "About Mehrana" section with links and FAQ (real text for search engines and visitors)
const heading = clean(home.heading, 120) || 'Handcrafted wall clocks, furniture and handicrafts from Jodhpur';
const intro = list(home.intro).length ? list(home.intro) : [
  'Mehrana is a home d\u00e9cor and handicraft brand based in Jodhpur, Rajasthan. Our collection includes Sheesham furniture, wall clocks, and brass and mirror-work pieces made by artisans of the Marwar region.',
  'Explore our wall clocks, furniture and handicrafts, or message us on WhatsApp to ask about sizes and finishes. We also take custom-size, bulk and corporate gifting enquiries.'];
let faq = (Array.isArray(home.faq) ? home.faq : []).filter(x => x && clean(x.q, 200) && clean(x.a, 800)).slice(0, 8);
if (!faq.length) faq = [
  { q: 'Where is Mehrana based?', a: 'Mehrana is based in Jodhpur, Rajasthan.' },
  { q: 'Do you take custom-size, bulk or corporate gifting orders?', a: 'Yes. Message us on WhatsApp with what you need and we will confirm what is possible.' },
  { q: 'How do I place an order?', a: 'Add pieces to your cart and place your order. We confirm availability, delivery and payment with you on WhatsApp.' }];
const cats = [['wall-clocks', 'Wall clocks'], ['furniture', 'Furniture'], ['handicrafts', 'Handicrafts']];
const block = '<!-- seo:intro -->\n<section class="sec seo-intro" id="about-mehrana"><div class="seo-wrap"><p class="eyebrow">About Mehrana</p><h2>' + esc(heading) + '</h2>' +
  intro.map(p => '<p>' + esc(p) + '</p>').join('') +
  '<nav class="seo-links" aria-label="Collections">' + cats.map(c => '<a href="/collections/' + c[0] + '">' + c[1] + '</a>').join('') + '<a href="/collections">All pieces</a></nav>' +
  '<h3>Questions we are often asked</h3>' + faq.map(f => '<details><summary>' + esc(clean(f.q, 200)) + '</summary><p>' + esc(clean(f.a, 800)) + '</p></details>').join('') +
  '</div></section>\n<!-- /seo:intro -->';
if (html.includes('<!-- seo:intro -->')) html = html.replace(/<!-- seo:intro -->[\s\S]*?<!-- \/seo:intro -->/, () => block);
else if (html.split('<footer id="contact">').length === 2) html = html.replace('<footer id="contact">', () => block + '\n<footer id="contact">');
else { console.error('Stopped: could not find the footer in public/index.html'); process.exit(1); }

if (html === original) console.log('public/index.html already up to date');
else { fs.writeFileSync(htmlFile, html); console.log('public/index.html updated: title, business data' + (hours.length ? ', opening hours' : '') + ', About section with ' + faq.length + ' questions'); }
__MEHRANA_EOF__
cat > scripts/seo-check.js << '__MEHRANA_EOF__'
// SEO health check of every page in your sitemap.
//   npm run seo:check                         checks http://127.0.0.1:3000
//   node scripts/seo-check.js https://mehrana.in
const base = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '');
const dec = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const get = async url => { const r = await fetch(url, { redirect: 'manual', headers: { accept: 'text/html' } }); return { status: r.status, text: await r.text() }; };
(async () => {
  let errors = 0, warns = 0;
  const say = (lvl, url, msg) => { if (lvl === 'x') errors++; if (lvl === '!') warns++; console.log((lvl === 'x' ? 'ERROR  ' : lvl === '!' ? 'warn   ' : 'ok     ') + url + (msg ? '   ' + msg : '')); };
  const sm = await get(base + '/sitemap.xml').catch(() => null);
  if (!sm || sm.status !== 200) { console.log('ERROR  cannot read ' + base + '/sitemap.xml'); process.exit(1); }
  const paths = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => { try { return new URL(dec(m[1])).pathname; } catch { return null; } }).filter(Boolean);
  console.log('Checking ' + paths.length + ' pages from the sitemap on ' + base + '\n');
  const titles = new Map(), descs = new Map(), links = new Map();
  for (const p of paths) {
    const { status, text: h } = await get(base + p).catch(() => ({ status: 0, text: '' }));
    if (status !== 200) { say('x', p, 'HTTP ' + status); continue; }
    const issues = [], bad = [];
    const title = dec(((/<title>([\s\S]*?)<\/title>/.exec(h) || [])[1] || '').trim());
    const desc = dec((/<meta name="description" content="([^"]*)"/.exec(h) || [])[1] || '');
    if (!title) bad.push('no <title>'); else if (title.length > 65) issues.push('title is ' + title.length + ' characters (aim for 65 or fewer)'); else if (title.length < 20) issues.push('title is very short');
    if (!desc) bad.push('no meta description'); else if (desc.length > 160) issues.push('description is ' + desc.length + ' characters (aim for 160 or fewer)'); else if (desc.length < 70) issues.push('description is short (' + desc.length + ')');
    const h1 = (h.match(/<h1[\s>]/g) || []).length; if (h1 !== 1) bad.push(h1 + ' <h1> tags (need exactly 1)');
    const canon = (/<link rel="canonical" href="([^"]+)"/.exec(h) || [])[1]; if (!canon) bad.push('no canonical link');
    if (!/<meta property="og:image"/.test(h)) issues.push('no share image (og:image)');
    const imgs = h.match(/<img\b[^>]*>/g) || [];
    const noAlt = imgs.filter(i => !/\balt="[^"]+"/.test(i)).length, noDim = imgs.filter(i => !/\bwidth="/.test(i) || !/\bheight="/.test(i)).length;
    if (noAlt) issues.push(noAlt + ' image(s) without alt text'); if (noDim) issues.push(noDim + ' image(s) without width/height');
    for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { JSON.parse(m[1]); } catch { bad.push('invalid JSON-LD structured data'); } }
    const words = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(w => w.length > 1).length;
    if (/^\/(product|collections)/.test(p) && words < 150) issues.push('only ' + words + ' words on the page (add a real description)');
    titles.set(title, (titles.get(title) || []).concat(p)); descs.set(desc, (descs.get(desc) || []).concat(p));
    for (const m of h.matchAll(/<a\b[^>]*\bhref="(\/[^"#]*)/g)) if (!m[1].startsWith('//') && !/^\/(api|admin)/.test(m[1]) && !/[?]add=/.test(m[1])) links.set(m[1], p);
    say(bad.length ? 'x' : issues.length ? '!' : 'o', p, bad.concat(issues).join('; '));
  }
  for (const [t, ps] of titles) if (t && ps.length > 1) say('!', ps.join(', '), 'same title on several pages: ' + t);
  for (const [d, ps] of descs) if (d && ps.length > 1) say('!', ps.join(', '), 'same description on several pages');
  const checked = new Set(paths); let n = 0;
  for (const [l, from] of links) { if (checked.has(l) || n++ > 300) continue; const r = await get(base + l).catch(() => ({ status: 0 })); if (![200, 301, 302].includes(r.status)) say('x', l, 'broken link (HTTP ' + r.status + ') found on ' + from); }
  console.log('\n' + (errors ? errors + ' error(s), ' : 'No errors, ') + warns + ' warning(s) on ' + paths.length + ' pages.');
  process.exit(errors ? 1 : 0);
})();
__MEHRANA_EOF__
cat > /tmp/mehrana_feed_patch.js << '__MEHRANA_EOF__'
// ---------- Google Merchant Center feed (free product listings) and image caching ----------
r.use('/img', (req, res, next) => {
  try {
    const f = path.join(IMG, decodeURIComponent(req.path));
    if (f.startsWith(IMG + path.sep) && /\.(jpe?g|png|webp|avif|svg|ico|gif)$/i.test(f) && fs.existsSync(f)) res.set('Cache-Control', 'public, max-age=86400');
  } catch {}
  next();
});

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
__MEHRANA_EOF__
cat > /tmp/mehrana_seo_css.css << '__MEHRANA_EOF__'

/* Homepage "About Mehrana" section */
.seo-intro{padding:3rem 1.25rem}
.seo-wrap{max-width:760px;margin:0 auto}
.seo-wrap p{line-height:1.7}
.seo-links{display:flex;flex-wrap:wrap;gap:.6rem;margin:1.2rem 0 1.8rem}
.seo-links a{padding:.45rem 1rem;border:1px solid currentColor;border-radius:999px;text-decoration:none;color:inherit;font-size:.9rem}
.seo-wrap h3{margin:1.6rem 0 .6rem;font-size:1.05rem}
.seo-wrap details{border-bottom:1px solid rgba(0,0,0,.12);padding:.7rem 0}
.seo-wrap summary{cursor:pointer;font-weight:600}
.seo-wrap details p{margin:.6rem 0 0}
__MEHRANA_EOF__

python3 - << 'PY'
import json, re
feed = open('/tmp/mehrana_feed_patch.js').read(); css = open('/tmp/mehrana_seo_css.css').read()

s = open('src/routes/shop-pages.js').read()
if 'google-products.xml' in s: print('  already done: product feed and image caching')
elif s.count('\nmodule.exports = r;') == 1:
    open('src/routes/shop-pages.js', 'w').write(s.replace('\nmodule.exports = r;', '\n' + feed + 'module.exports = r;')); print('  patched: product feed + image caching')
else: print('  SKIPPED: could not find the end of shop-pages.js'); raise SystemExit(1)

c = open('client/css/shop-pages.css').read()
if '.seo-intro' in c: print('  already done: homepage section styles')
else: open('client/css/shop-pages.css', 'w').write(c.rstrip('\n') + '\n' + css); print('  patched: homepage section styles')

pk = json.load(open('package.json')); sc = pk.setdefault('scripts', {}); ch = False
for k, v in (('seo', 'node scripts/seo-home.js'), ('seo:check', 'node scripts/seo-check.js')):
    if sc.get(k) != v: sc[k] = v; ch = True
if ch: open('package.json', 'w').write(json.dumps(pk, indent=2) + '\n'); print('  patched: package.json (npm run seo, npm run seo:check)')
else: print('  already done: package.json scripts')

try:
    rb = open('public/robots.txt').read()
    if '/*?add=' in rb: print('  already done: robots.txt')
    else:
        new = re.sub(r'(Disallow: /api/[ \t]*\r?\n)', lambda m: m.group(1) + 'Disallow: /*?add=\n', rb, count=1)
        if new == rb: new = rb.rstrip('\n') + '\nDisallow: /*?add=\n'
        open('public/robots.txt', 'w').write(new); print('  patched: robots.txt')
except FileNotFoundError: print('  SKIPPED: public/robots.txt not found')

try: seo = json.load(open('content/seo.json'))
except Exception: seo = {}
b = seo.setdefault('business', {}); add = []
for k, v in (('whatsapp', ''), ('email', ''), ('streetAddress', ''), ('postalCode', ''), ('latitude', ''), ('longitude', ''), ('sameAs', []), ('hours', [])):
    if k not in b: b[k] = v; add.append(k)
if 'home' not in seo: seo['home'] = {'title': '', 'heading': '', 'intro': [], 'faq': []}; add.append('home')
if add: open('content/seo.json', 'w').write(json.dumps(seo, indent=2, ensure_ascii=False) + '\n'); print('  patched: content/seo.json (new optional fields: ' + ', '.join(add) + ')')
else: print('  already done: content/seo.json fields')
PY
rm -f /tmp/mehrana_feed_patch.js /tmp/mehrana_seo_css.css

node --check src/routes/shop-pages.js
node scripts/seo-home.js
if [ -z "${SKIP_CHECKS:-}" ]; then
  npm run build && npm test && npm run check | tail -4
fi

if [ "$LIVEFLAG" = "--live" ]; then
  [ -d "$HOME/mehrana-live" ] || { echo "No live site at ~/mehrana-live"; exit 1; }
  bash deploy/home/live-deploy.sh
  sleep 1
  for u in /feeds/google-products.xml /sitemap.xml /; do printf '%s -> HTTP %s\n' "$u" "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000$u)"; done
  echo; npm run seo:check || true
fi
echo; echo "Done. Commit with:  git add -A && git commit -m 'SEO pack 1: feed, structured data, homepage text, checker'"