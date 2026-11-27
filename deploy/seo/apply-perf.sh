#!/bin/bash
# SEO pack 3: speed. WebP photos in several sizes, responsive images on product and collection pages,
# a faster home page product grid, a guard against stale photos, and a page-weight report.
#   bash deploy/seo/apply-perf.sh          (project only)
#   bash deploy/seo/apply-perf.sh --live   (also updates the running site)
set -euo pipefail
trap 'echo "Stopped at line $LINENO of apply-perf.sh"' ERR
cd "$(dirname "$0")/../.."
LIVEFLAG=${1:-}
[ -f src/routes/shop-pages.js ] && [ -f client/js/images.js ] && [ -d public/img ] || { echo "Run this inside ~/projects/mehrana (the earlier SEO installers must be installed first)"; exit 1; }
grep -q 'google-products.xml' src/routes/shop-pages.js || { echo "Install the SEO pack 1 installer (apply-seo2.sh) first"; exit 1; }
mkdir -p scripts

cat > scripts/optimize-images.js << '__MEHRANA_EOF__'
// Makes WebP copies of your photos in several sizes (public/img/opt/). Safe to run again.
// Run it after you add or change photos:  npm run optimize
const fs = require('fs'), path = require('path');
let sharp; try { sharp = require('sharp'); } catch { console.error('sharp is not installed. Run: npm install --save-dev sharp'); process.exit(1); }
const IMG = path.resolve(__dirname, '..', 'public', 'img'), OUT = path.join(IMG, 'opt');
const wanted = f => /^p\d+(-\d)?\.jpe?g$/i.test(f) || /^(cat-[a-z-]+|hero-m|workshop|bulk)\.jpe?g$/i.test(f);
const kb = n => (n / 1024).toFixed(0).padStart(4) + ' KB';
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let totalJpg = 0, totalWebp = 0, made = 0, kept = 0;
  for (const f of fs.readdirSync(IMG).filter(wanted).sort()) {
    const src = path.join(IMG, f), base = f.replace(/\.jpe?g$/i, ''), st = fs.statSync(src), meta = await sharp(src).metadata();
    const widths = [...new Set([480, 800].filter(w => w < meta.width).concat(Math.min(meta.width, 1200)))];
    let mid = 0;
    for (const w of widths) {
      const out = path.join(OUT, base + '-' + w + '.webp');
      if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= st.mtimeMs) kept++;
      else { await sharp(src).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 78, effort: 4 }).toFile(out); made++; }
      if (w === widths.find(x => x >= 800) || w === widths[widths.length - 1]) mid = fs.statSync(out).size;
    }
    totalJpg += st.size; totalWebp += mid;
    console.log(f.padEnd(16) + ' jpg ' + kb(st.size) + '  ->  webp ' + kb(mid) + '  (' + widths.join(', ') + ' px)');
  }
  console.log('\nCreated ' + made + ' file(s), kept ' + kept + ' up to date.');
  if (totalJpg) console.log('Photos at the 800 px size: ' + kb(totalJpg) + ' as JPEG -> ' + kb(totalWebp) + ' as WebP (' + Math.round(100 - totalWebp * 100 / totalJpg) + '% smaller)');
})();
__MEHRANA_EOF__
cat > scripts/perf-report.js << '__MEHRANA_EOF__'
// Page weight and speed report.   npm run perf     (checks http://127.0.0.1:3000)
//                                 node scripts/perf-report.js https://mehrana.in
// Images that JavaScript adds after the page loads (home page product photos, hero) are not counted.
const base = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '');
const kb = n => (n / 1024).toFixed(0) + ' KB';
const get = async url => {
  const t = Date.now();
  try {
    const r = await fetch(url, { headers: { 'accept-encoding': 'gzip, br', accept: '*/*' } });
    const buf = Buffer.from(await r.arrayBuffer());
    return { status: r.status, ms: Date.now() - t, bytes: buf.length, enc: r.headers.get('content-encoding') || '', cache: r.headers.get('cache-control') || '', type: r.headers.get('content-type') || '', cf: r.headers.get('cf-cache-status') || '', text: /text|json|xml|javascript/.test(r.headers.get('content-type') || '') ? buf.toString('utf8') : '' };
  } catch { return { status: 0, ms: Date.now() - t, bytes: 0, enc: '', cache: '', type: '', cf: '', text: '' }; }
};
const maxAge = c => { const m = /max-age=(\d+)/.exec(c); return m ? +m[1] : 0; };
(async () => {
  const sm = await get(base + '/sitemap.xml');
  if (sm.status !== 200) { console.log('Cannot read ' + base + '/sitemap.xml'); process.exit(1); }
  const paths = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => { try { return new URL(m[1].replace(/&amp;/g, '&')).pathname; } catch { return null; } }).filter(Boolean);
  const pick = ['/', '/collections', paths.find(p => p.startsWith('/collections/')), paths.find(p => p.startsWith('/product/')), '/policies.html'].filter((p, i, a) => p && a.indexOf(p) === i);
  const overall = new Map(); const issues = new Set();
  console.log('Speed report for ' + base + '\n');
  for (const p of pick) {
    const page = await get(base + p);
    if (page.status !== 200) { console.log(p + '  HTTP ' + page.status + '\n'); continue; }
    const h = page.text, res = new Map();
    const add = (u, kind, extra) => { if (!u || u.startsWith('data:')) return; let abs; try { abs = new URL(u, base + p); } catch { return; } res.set(abs.href, { kind, ext: abs.origin !== new URL(base).origin, ...extra }); };
    for (const m of h.matchAll(/<link\b[^>]*>/g)) { if (/rel="stylesheet"/.test(m[0])) add((/href="([^"]+)"/.exec(m[0]) || [])[1], 'css', {}); }
    for (const m of h.matchAll(/<script\b([^>]*)>/g)) { const s = (/src="([^"]+)"/.exec(m[1]) || [])[1]; if (s) add(s, 'js', { blocking: !/\b(defer|async|type="module")\b/.test(m[1]) }); }
    for (const m of h.matchAll(/<picture>[\s\S]*?<\/picture>/g)) { const ss = /srcset="([^"]+)"/.exec(m[0]); if (ss) { const first = ss[1].split(',')[0].trim().split(/\s+/)[0]; add(first, 'img', {}); } }
    const inPicture = [...h.matchAll(/<picture>[\s\S]*?<\/picture>/g)].map(m => m[0]).join('');
    for (const m of h.matchAll(/<img\b[^>]*>/g)) { if (inPicture.includes(m[0])) continue; add((/\bsrc="([^"]+)"/.exec(m[0]) || [])[1], 'img', {}); }
    const headEnd = h.indexOf('</head>'); const headScripts = [...res.entries()].filter(([u, r]) => r.kind === 'js' && r.blocking && h.indexOf(u.replace(new URL(base).origin, '')) > -1 && h.indexOf(u.replace(new URL(base).origin, '')) < headEnd).length;
    let totals = { html: page.bytes, css: 0, js: 0, img: 0 }, n = 1; const list = [];
    for (const [u, r] of res) {
      const x = await get(u); n++; totals[r.kind] += x.bytes; list.push({ u, kind: r.kind, bytes: x.bytes, x, r });
      const name = new URL(u).pathname;
      if (r.ext) issues.add('external resource: ' + new URL(u).host + (r.kind === 'css' ? ' (stylesheet that blocks rendering)' : ''));
      else {
        if (r.kind === 'img' && x.bytes > 150 * 1024) issues.add('large image: ' + name + ' ' + kb(x.bytes));
        if ((r.kind === 'css' || r.kind === 'js') && !x.enc && x.bytes > 2048) issues.add('not compressed: ' + name);
        if (maxAge(x.cache) < 86400 && (name.startsWith('/assets/') || name.startsWith('/img/'))) issues.add('short browser cache (' + (x.cache || 'none') + '): ' + name);
      }
      if (x.status !== 200) issues.add('HTTP ' + x.status + ': ' + name);
      overall.set(name, x.bytes);
    }
    if (headScripts) issues.add(p + ': ' + headScripts + ' script(s) in the head block rendering');
    const total = Object.values(totals).reduce((a, b) => a + b, 0);
    console.log(p.padEnd(44) + ' ' + String(n).padStart(3) + ' requests  ' + kb(total).padStart(7) + ' total   (html ' + kb(totals.html) + ', css ' + kb(totals.css) + ', js ' + kb(totals.js) + ', images ' + kb(totals.img) + ')   html ' + page.ms + ' ms' + (page.cf ? ', cloudflare ' + page.cf : ''));
  }
  const top = [...overall.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  console.log('\nHeaviest files seen:'); top.forEach(([n, b]) => console.log('  ' + kb(b).padStart(7) + '  ' + n));
  console.log('\nThings to improve:'); if (issues.size) [...issues].slice(0, 25).forEach(i => console.log('  - ' + i)); else console.log('  none found');
})();
__MEHRANA_EOF__
cat > /tmp/mehrana_pic_helper.js << '__MEHRANA_EOF__'
// ---------- optimized images (WebP copies made by: npm run optimize) ----------
const OPT = path.join(IMG, 'opt');
let optCache = { t: -1, set: new Set() };
const optFiles = () => { try { const t = fs.statSync(OPT).mtimeMs; if (t !== optCache.t) optCache = { t, set: new Set(fs.readdirSync(OPT)) }; } catch { optCache = { t: -1, set: new Set() }; } return optCache.set; };
const fresh = (jpg, webp) => { try { return fs.statSync(path.join(OPT, webp)).mtimeMs + 2000 >= fs.statSync(path.join(IMG, jpg)).mtimeMs; } catch { return false; } };
function pic(url, alt, sizes, mode) {
  const jpg = path.basename(url), base = jpg.replace(/\.jpe?g$/i, ''), re = new RegExp('^' + base + '-(\\d+)\\.webp$');
  const ws = [...optFiles()].map(f => { const m = re.exec(f); return m && fresh(jpg, f) ? +m[1] : 0; }).filter(Boolean).sort((a, b) => a - b);
  const img = '<img src="' + esc(url) + '" alt="' + esc(alt) + '" width="800" height="1000" decoding="async"' + (mode === 'lazy' ? ' loading="lazy"' : mode === 'high' ? ' fetchpriority="high"' : '') + '>';
  if (!ws.length) return img;
  return '<picture><source type="image/webp" srcset="' + ws.map(w => '/img/opt/' + base + '-' + w + '.webp ' + w + 'w').join(', ') + '" sizes="' + esc(sizes) + '">' + img + '</picture>';
}
__MEHRANA_EOF__
cat > /tmp/mehrana_perf.css << '__MEHRANA_EOF__'

/* responsive photos */
.pd-gal picture,.pd-card picture{display:block}
__MEHRANA_EOF__

if ! node -e "require.resolve('sharp')" 2>/dev/null; then
  echo "Installing sharp (the image tool)..."
  npm install --save-dev sharp
fi

python3 - << 'PY'
import json
helper = open('/tmp/mehrana_pic_helper.js').read(); css = open('/tmp/mehrana_perf.css').read()

f = 'src/routes/shop-pages.js'
s = open(f).read()
if 'function pic(' in s: print('  already done: responsive image helper')
else:
    marker = '// ---------- html pieces ----------'
    reps = [
     ("'<img src=\"' + im + '\" alt=\"' + esc(p.name) + '\" width=\"800\" height=\"1000\" loading=\"lazy\" decoding=\"async\">'",
      "pic(im, p.name, '(min-width: 860px) 25vw, 50vw', 'lazy')"),
     ("'<img src=\"' + photos[0] + '\" alt=\"' + esc(p.name) + '\" width=\"800\" height=\"1000\" decoding=\"async\" fetchpriority=\"high\">'",
      "pic(photos[0], p.name, '(min-width: 860px) 55vw, 100vw', 'high')"),
     ("'<img src=\"' + u + '\" alt=\"' + esc(p.name + ', view ' + (i + 2)) + '\" width=\"800\" height=\"1000\" loading=\"lazy\" decoding=\"async\">'",
      "pic(u, p.name + ', view ' + (i + 2), '(min-width: 860px) 14vw, 30vw', 'lazy')"),
    ]
    ok = s.count(marker) == 1 and all(s.count(o) == 1 for o, n in reps)
    if not ok: print('  SKIPPED: shop-pages.js does not look as expected (nothing changed)'); raise SystemExit(1)
    s = s.replace(marker, helper + marker)
    for o, n in reps: s = s.replace(o, n)
    print('  patched: product and collection pages use responsive WebP images')
if "return res.status(404).type('text').send('stale')" in s: print('  already done: stale photo guard')
else:
    anchor = "    const f = path.join(IMG, decodeURIComponent(req.path));"
    if s.count(anchor) != 1: print('  SKIPPED: could not find the image middleware'); raise SystemExit(1)
    guard = "    const om = /^\\/opt\\/([A-Za-z0-9-]+)-\\d+\\.webp$/.exec(req.path);\n    if (om && !fresh(om[1] + '.jpg', path.basename(req.path))) return res.status(404).type('text').send('stale');\n"
    s = s.replace(anchor, guard + anchor); print('  patched: stale photo guard')
open(f, 'w').write(s)

c = open('client/css/shop-pages.css').read()
if 'responsive photos' in c: print('  already done: image styles')
else: open('client/css/shop-pages.css', 'w').write(c.rstrip('\n') + '\n' + css); print('  patched: image styles')

f = 'client/js/images.js'
s = open(f).read()
old = "load('p' + id, u => { bg(t, '', u, 'center 30%'); t.textContent = ''; t.classList.add('has-img'); });"
new = ("const done = u => { bg(t, '', u, 'center 30%'); t.textContent = ''; t.classList.add('has-img'); };\n"
       "      const wp = new Image(); wp.onload = () => done(wp.src); wp.onerror = () => load('p' + id, done); wp.src = '/img/opt/p' + id + '-800.webp';")
if 'wp.src' in s: print('  already done: home page product photos try WebP first')
elif s.count(old) == 1: open(f, 'w').write(s.replace(old, new)); print('  patched: home page product photos try WebP first')
else: print('  SKIPPED: could not find the product photo line in client/js/images.js')

pk = json.load(open('package.json')); sc = pk.setdefault('scripts', {}); ch = False
for k, v in (('optimize', 'node scripts/optimize-images.js'), ('perf', 'node scripts/perf-report.js')):
    if sc.get(k) != v: sc[k] = v; ch = True
if ch: open('package.json', 'w').write(json.dumps(pk, indent=2) + '\n'); print('  patched: package.json (npm run optimize, npm run perf)')
else: print('  already done: package.json scripts')
PY
rm -f /tmp/mehrana_pic_helper.js /tmp/mehrana_perf.css

node --check src/routes/shop-pages.js && node --check client/js/images.js
echo; echo "Making WebP photos..."; node scripts/optimize-images.js
if [ -z "${SKIP_CHECKS:-}" ]; then
  npm run build && npm test && npm run check | tail -4
fi

if [ "$LIVEFLAG" = "--live" ]; then
  [ -d "$HOME/mehrana-live" ] || { echo "No live site at ~/mehrana-live"; exit 1; }
  bash deploy/home/live-deploy.sh
  sleep 1
  echo; echo "Speed report (this PC):"; node scripts/perf-report.js
fi
echo; echo "Done. Commit with:  git add -A && git commit -m 'SEO pack 3: WebP images, speed report'"