#!/bin/bash
# SEO pack 5: measure, then speed up. PageSpeed runner, image audit, AVIF images, self-hosted fonts.
#   bash deploy/seo/apply-speed2.sh          (project only)
#   bash deploy/seo/apply-speed2.sh --live   (also updates the running site)
set -euo pipefail
trap 'echo "Stopped at line $LINENO of apply-speed2.sh"' ERR
cd "$(dirname "$0")/../.."
LIVEFLAG=${1:-}
[ -f src/routes/shop-pages.js ] && [ -f client/manifest.json ] && [ -d public/img ] || { echo "Run this inside ~/projects/mehrana (the earlier SEO installers must be installed first)"; exit 1; }
grep -q 'google-products.xml' src/routes/shop-pages.js || { echo "Install the SEO pack 1 installer (apply-seo2.sh) first"; exit 1; }
mkdir -p scripts

cat > scripts/psi.js << '__MEHRANA_EOF__'
// Runs Google's PageSpeed Insights (the same test as pagespeed.web.dev) on your live pages and prints the important parts.
//   npm run psi                              home page, one collection page and one product page, on a phone
//   node scripts/psi.js --desktop            also test on a desktop
//   node scripts/psi.js https://mehrana.in/  test one address
// If Google says the quota is used up, wait a few minutes, or set a free key:  PSI_KEY=yourkey npm run psi
const args = process.argv.slice(2), desktop = args.includes('--desktop'), urls = args.filter(a => /^https?:\/\//.test(a));
const ENDPOINT = process.env.PSI_ENDPOINT || 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const SITE = (process.env.SITE_URL || 'https://mehrana.in').replace(/\/$/, '');
const kb = n => (n / 1024).toFixed(0) + ' KB';
const find = (o, key) => { if (!o || typeof o !== 'object') return null; if (o[key]) return o[key]; for (const v of Object.values(o)) { const r = find(v, key); if (r) return r; } return null; };
const run = async (url, strategy) => {
  const q = new URLSearchParams({ url, strategy, category: 'performance' }); if (process.env.PSI_KEY) q.set('key', process.env.PSI_KEY);
  const r = await fetch(ENDPOINT + '?' + q, { signal: AbortSignal.timeout(120000) });
  if (r.status === 429 || r.status === 403) throw new Error('Google says the free quota is used up (HTTP ' + r.status + '). Wait a few minutes, or use a free key: PSI_KEY=yourkey npm run psi');
  if (!r.ok) throw new Error('PageSpeed returned HTTP ' + r.status);
  return r.json();
};
const report = (url, strategy, j) => {
  const lh = j.lighthouseResult || {}, a = lh.audits || {}, score = lh.categories && lh.categories.performance ? Math.round(lh.categories.performance.score * 100) : '?';
  const v = id => (a[id] && a[id].displayValue) || 'n/a';
  console.log('\n=== ' + url + '  [' + strategy + '] ===');
  console.log('Score ' + score + '/100');
  console.log('  First paint (FCP) ' + v('first-contentful-paint') + '   Largest paint (LCP) ' + v('largest-contentful-paint') + '   Blocking time (TBT) ' + v('total-blocking-time') + '   Layout shift (CLS) ' + v('cumulative-layout-shift') + '   Speed index ' + v('speed-index'));
  console.log('  Server response ' + v('server-response-time') + '   ' + v('total-byte-weight') + '   Page elements: ' + v('dom-size'));
  const el = a['largest-contentful-paint-element'], n = el && find(el.details, 'node');
  if (n) console.log('  Biggest visible element: ' + String(n.snippet || n.selector || n.nodeLabel || '').slice(0, 150));
  const opp = Object.values(a).filter(x => x && x.details && x.details.type === 'opportunity' && (x.details.overallSavingsMs > 50 || x.details.overallSavingsBytes > 10240))
    .sort((x, y) => (y.details.overallSavingsMs || 0) - (x.details.overallSavingsMs || 0)).slice(0, 7);
  if (opp.length) { console.log('  What would help most:'); opp.forEach(x => console.log('    - ' + x.title + ': save about ' + Math.round(x.details.overallSavingsMs || 0) + ' ms' + (x.details.overallSavingsBytes ? ', ' + kb(x.details.overallSavingsBytes) : ''))); }
  const reqs = a['network-requests'] && a['network-requests'].details && a['network-requests'].details.items;
  if (reqs) { console.log('  Heaviest downloads (' + reqs.length + ' requests in total):'); [...reqs].sort((x, y) => (y.transferSize || 0) - (x.transferSize || 0)).slice(0, 6).forEach(x => console.log('    ' + kb(x.transferSize || 0).padStart(7) + '  ' + String(x.url).replace(/^https?:\/\/[^/]+/, '').slice(0, 70) + '   (' + (x.resourceType || '') + ')')); }
  const field = j.loadingExperience && j.loadingExperience.metrics;
  if (field && field.LARGEST_CONTENTFUL_PAINT_MS) console.log('  Real visitors (last 28 days): LCP ' + Math.round(field.LARGEST_CONTENTFUL_PAINT_MS.percentile) + ' ms, ' + (j.loadingExperience.overall_category || ''));
};
(async () => {
  let targets = urls;
  if (!targets.length) {
    targets = [SITE + '/'];
    try { const sm = await (await fetch(SITE + '/sitemap.xml')).text(), locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
      for (const p of ['/collections/', '/product/']) { const f = locs.find(l => l.includes(p)); if (f) targets.push(f); } } catch {}
  }
  for (const u of targets) for (const s of desktop ? ['mobile', 'desktop'] : ['mobile']) {
    try { report(u, s, await run(u, s)); } catch (e) { console.log('\n' + u + ' [' + s + ']: ' + e.message); if (/quota/.test(e.message)) return; }
  }
  console.log('\nNote: the phone test simulates a mid-range phone on a slow mobile connection, so it is stricter than most real visits.');
})();
__MEHRANA_EOF__
cat > scripts/image-audit.js << '__MEHRANA_EOF__'
// Lists your photos with a size and shape check, and estimates how small each could be.
//   npm run image:audit            just the report
//   npm run image:audit -- --write saves improved copies in ~/mehrana-optimized (your originals are NOT changed)
// Then look at the copies, and if you are happy, copy them over the originals in public/img and run: npm run optimize
const fs = require('fs'), path = require('path'), os = require('os');
let sharp; try { sharp = require('sharp'); } catch { console.error('sharp is not installed. Run: npm install --save-dev sharp'); process.exit(1); }
const IMG = path.resolve(__dirname, '..', 'public', 'img'), OUT = path.join(os.homedir(), 'mehrana-optimized'), write = process.argv.includes('--write');
const kb = n => (n / 1024).toFixed(0).padStart(5) + ' KB';
const rule = f => /^p\d+(-\d)?\.jpe?g$/i.test(f) ? { max: 1200, kb: 180, label: 'product photo' }
  : /^(hero-m|cat-[a-z-]+|workshop|bulk|hero)\.jpe?g$/i.test(f) ? { max: 1600, kb: 250, label: 'large banner' }
  : /^og\.jpe?g$/i.test(f) ? { max: 1200, kb: 150, label: 'share image (aim for 1200x630)', ratio: [1200, 630] }
  : /\.jpe?g$/i.test(f) ? { max: 1600, kb: 250, label: 'photo' } : /\.png$/i.test(f) ? { max: 1200, kb: 60, label: 'logo or icon (png)' } : null;
(async () => {
  if (write) fs.mkdirSync(OUT, { recursive: true });
  let before = 0, after = 0, flagged = 0;
  console.log('File'.padEnd(26) + 'Size'.padEnd(11) + 'Pixels'.padEnd(12) + 'Could be   Advice');
  for (const f of fs.readdirSync(IMG).sort()) {
    const r = rule(f); if (!r) continue;
    const src = path.join(IMG, f), size = fs.statSync(src).size; let m, img, out;
    try { m = await sharp(src).metadata(); } catch (e) { console.log(f.padEnd(26) + 'NOT A READABLE IMAGE: replace this file'); flagged++; continue; }
    img = sharp(src).rotate().resize({ width: r.max, withoutEnlargement: true });
    if (/\.png$/i.test(f)) out = await img.png({ palette: true, quality: 80, compressionLevel: 9 }).toBuffer();
    else out = await img.jpeg({ quality: 80, mozjpeg: true }).toBuffer();
    const better = Math.min(out.length, size), advice = [];
    if (m.width > r.max) advice.push('resize to ' + r.max + ' px wide (now ' + m.width + ')');
    if (size > r.kb * 1024) advice.push('aim for under ' + r.kb + ' KB');
    if (r.ratio && Math.abs(m.width / m.height - r.ratio[0] / r.ratio[1]) > 0.05) advice.push('share image should be about 1200x630');
    if (out.length < size * 0.85 && size > 40 * 1024) advice.push('re-export at quality 80 saves ' + Math.round(100 - out.length * 100 / size) + '%');
    before += size; after += better; if (advice.length) flagged++;
    console.log(f.padEnd(26) + kb(size).padEnd(11) + (m.width + 'x' + m.height).padEnd(12) + kb(better).padEnd(11) + (advice.join('; ') || 'ok') + '  [' + r.label + ']');
    if (write && out.length < size) fs.writeFileSync(path.join(OUT, f), out);
  }
  console.log('\n' + flagged + ' file(s) could be improved. All photos together: ' + kb(before).trim() + ' now, about ' + kb(after).trim() + ' after.');
  if (write) console.log('Improved copies saved in ' + OUT + ' (only files that got smaller).');
  else console.log('Run  npm run image:audit -- --write  to save improved copies for you to review.');
})();
__MEHRANA_EOF__
cat > scripts/self-host-fonts.js << '__MEHRANA_EOF__'
// Downloads your two Google fonts once and serves them from your own site, so pages stop waiting on Google.
// Safe to run again.  Run:  npm run fonts      (needs internet; changes nothing if any download fails)
const fs = require('fs'), path = require('path'), os = require('os');
const root = path.resolve(__dirname, '..');
const URL_CSS = process.env.FONTS_CSS_URL || 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Cormorant+Garamond:wght@500;600;700&display=swap';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const KEEP = new Set(['latin', 'latin-ext']);   // latin-ext contains the rupee sign
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const read = f => fs.readFileSync(path.join(root, f), 'utf8'), write = (f, s) => fs.writeFileSync(path.join(root, f), s);
const exists = f => fs.existsSync(path.join(root, f));
(async () => {
  const css = await (await fetch(URL_CSS, { headers: { 'user-agent': UA, accept: 'text/css' } })).text();
  const faces = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)].map(m => {
    const b = m[2], g = re => (re.exec(b) || [])[1];
    return { subset: m[1], family: g(/font-family:\s*'?([^';]+)'?/), style: g(/font-style:\s*([^;]+)/) || 'normal', weight: (g(/font-weight:\s*([^;]+)/) || '400').trim(), src: g(/url\(([^)]+\.woff2)\)/), range: (g(/unicode-range:\s*([^;]+)/) || '').trim() };
  }).filter(f => f.family && f.src && KEEP.has(f.subset));
  if (!faces.length) throw new Error('Could not read any fonts from Google (nothing was changed).');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fonts-')), done = [];
  for (const f of faces) {
    f.file = slug(f.family) + '-' + f.subset + '-' + f.weight.replace(/\s+/g, '-') + (f.style === 'italic' ? '-italic' : '') + '.woff2';
    const buf = Buffer.from(await (await fetch(f.src, { headers: { 'user-agent': UA } })).arrayBuffer());
    if (buf.length < 1000 || buf.slice(0, 4).toString() !== 'wOF2') throw new Error('Download of ' + f.file + ' looks wrong (nothing was changed).');
    fs.writeFileSync(path.join(tmp, f.file), buf); done.push(f);
  }
  fs.mkdirSync(path.join(root, 'public', 'fonts'), { recursive: true });
  for (const f of done) fs.copyFileSync(path.join(tmp, f.file), path.join(root, 'public', 'fonts', f.file));
  write('client/css/fonts.css', '/* Self-hosted fonts (made by: npm run fonts). */\n' + done.map(f => "@font-face{font-family:'" + f.family + "';font-style:" + f.style + ';font-weight:' + f.weight + ';font-display:swap;src:url(/fonts/' + f.file + ") format('woff2');" + (f.range ? 'unicode-range:' + f.range + ';' : '') + '}').join('\n') + '\n');
  const body = done.find(f => /manrope/i.test(f.family) && f.subset === 'latin') || done.find(f => f.subset === 'latin');
  const preload = body ? '<link rel="preload" href="/fonts/' + body.file + '" as="font" type="font/woff2" crossorigin>' : '';
  const notes = [];
  // manifest: fonts.css first
  const man = JSON.parse(read('client/manifest.json'));
  if (!man.css.includes('fonts.css')) { man.css.unshift('fonts.css'); write('client/manifest.json', JSON.stringify(man, null, 2) + '\n'); notes.push('added fonts.css to the build list'); }
  // pages: remove Google font links, add one preload
  for (const f of ['public/index.html', 'public/policies.html', 'public/404.html']) {
    if (!exists(f)) continue;
    let s = read(f); const o = s;
    s = s.replace(/<link\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*/g, '').replace(/<link rel="preload" href="\/fonts\/[^"]+" as="font"[^>]*>\s*/g, '');
    if (preload) s = s.includes('<!-- build:css -->') ? s.replace('<!-- build:css -->', () => preload + '\n<!-- build:css -->') : s.replace('</head>', () => preload + '\n</head>');
    if (s !== o) { write(f, s); notes.push('updated ' + f); }
  }
  // brand pages, product pages (they share one page template)
  if (exists('src/lib/render.js')) {
    let s = read('src/lib/render.js'); const o = s;
    s = s.replace(/'<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com"><link rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin>' \+/, () => (preload ? "'" + preload + "' +" : "'' +"))
         .replace(/'<link href="https:\/\/fonts\.googleapis\.com\/css2[^']*" rel="stylesheet">' \+/, () => "'' +");
    if (s !== o) { write('src/lib/render.js', s); notes.push('updated the shared page template (src/lib/render.js)'); }
  }
  // anything still pointing at Google fonts?
  const left = [];
  for (const d of ['client/css', 'public']) { const dir = path.join(root, d); for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (/\.(css|html)$/.test(f) && /fonts\.(googleapis|gstatic)\.com/.test(fs.readFileSync(path.join(dir, f), 'utf8'))) left.push(d + '/' + f); }
  console.log('Self-hosted ' + done.length + ' font file(s): ' + done.map(f => f.family + ' ' + f.subset).join(', '));
  notes.forEach(n => console.log('  ' + n));
  if (left.length) console.log('Still mentions Google fonts (check these by hand): ' + left.join(', '));
  console.log('Next: npm run build, then deploy.');
})().catch(e => { console.error('Stopped: ' + e.message); process.exit(1); });
__MEHRANA_EOF__
cat > scripts/optimize-images.js << '__MEHRANA_EOF__'
// Makes WebP and AVIF copies of your photos in several sizes (public/img/opt/). Safe to run again.
// Run it after you add or change photos:  npm run optimize
const fs = require('fs'), path = require('path');
let sharp; try { sharp = require('sharp'); } catch { console.error('sharp is not installed. Run: npm install --save-dev sharp'); process.exit(1); }
const IMG = path.resolve(__dirname, '..', 'public', 'img'), OUT = path.join(IMG, 'opt');
const wanted = f => /^p\d+(-\d)?\.jpe?g$/i.test(f) || /^(cat-[a-z-]+|hero-m|workshop|bulk)\.jpe?g$/i.test(f);
const kb = n => (n / 1024).toFixed(0).padStart(4) + ' KB';
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let totalJpg = 0, totalWebp = 0, totalAvif = 0, made = 0, kept = 0, skipped = 0;
  for (const f of fs.readdirSync(IMG).filter(wanted).sort()) {
    const src = path.join(IMG, f), base = f.replace(/\.jpe?g$/i, ''), st = fs.statSync(src);
    let meta; try { meta = await sharp(src).metadata(); } catch (e) { console.log(f.padEnd(16) + ' SKIPPED: this is not a readable image (' + e.message.split('\n')[0] + ')'); skipped++; continue; }
    const widths = [...new Set([480, 800].filter(w => w < meta.width).concat(Math.min(meta.width, 1200)))];
    const pickW = widths.find(x => x >= 800) || widths[widths.length - 1];
    let webp = 0, avif = 0;
    for (const w of widths) for (const fmt of ['webp', 'avif']) {
      const out = path.join(OUT, base + '-' + w + '.' + fmt);
      if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= st.mtimeMs) kept++;
      else { const s = sharp(src).rotate().resize({ width: w, withoutEnlargement: true }); await (fmt === 'webp' ? s.webp({ quality: 78, effort: 4 }) : s.avif({ quality: 50, effort: 4 })).toFile(out); made++; }
      if (w === pickW) { if (fmt === 'webp') webp = fs.statSync(out).size; else avif = fs.statSync(out).size; }
    }
    totalJpg += st.size; totalWebp += webp; totalAvif += avif;
    console.log(f.padEnd(16) + ' jpg ' + kb(st.size) + '  webp ' + kb(webp) + '  avif ' + kb(avif) + '  (' + widths.join(', ') + ' px)');
  }
  console.log('\nCreated ' + made + ' file(s), kept ' + kept + ' up to date' + (skipped ? ', skipped ' + skipped + ' damaged file(s) (replace them with real photos)' : '') + '.');
  if (totalJpg) console.log('Photos at about 800 px: ' + kb(totalJpg) + ' JPEG -> ' + kb(totalWebp) + ' WebP (' + Math.round(100 - totalWebp * 100 / totalJpg) + '% smaller) -> ' + kb(totalAvif) + ' AVIF (' + Math.round(100 - totalAvif * 100 / totalJpg) + '% smaller)');
})();
__MEHRANA_EOF__

if ! node -e "require.resolve('sharp')" 2>/dev/null; then
  echo "Installing sharp (the image tool)..."
  npm install --save-dev sharp
fi

python3 - << 'PY'
import json, re
f = 'src/routes/shop-pages.js'
s = open(f).read(); changed = False

NEW_PIC = r"""function pic(url, alt, sizes, mode) {
  const jpg = path.basename(url), base = jpg.replace(/\.jpe?g$/i, ''), set = optFiles();
  const widths = ext => [...set].map(f => { const m = new RegExp('^' + base + '-(\\d+)\\.' + ext + '$').exec(f); return m && fresh(jpg, f) ? +m[1] : 0; }).filter(Boolean).sort((a, b) => a - b);
  const list = ext => widths(ext).map(w => '/img/opt/' + base + '-' + w + '.' + ext + ' ' + w + 'w').join(', ');
  const img = '<img src="' + esc(url) + '" alt="' + esc(alt) + '" width="800" height="1000" decoding="async"' + (mode === 'lazy' ? ' loading="lazy"' : mode === 'high' ? ' fetchpriority="high"' : '') + '>';
  const av = list('avif'), wp = list('webp');
  if (!av && !wp) return img;
  return '<picture>' + (av ? '<source type="image/avif" srcset="' + av + '" sizes="' + esc(sizes) + '">' : '') + (wp ? '<source type="image/webp" srcset="' + wp + '" sizes="' + esc(sizes) + '">' : '') + img + '</picture>';
}
"""
if "type=\"image/avif\"" in s: print('  already done: AVIF images on product and collection pages')
elif 'function pic(' in s:
    new, n = re.subn(r'function pic\(url, alt, sizes, mode\) \{[\s\S]*?\n\}\n', lambda m: NEW_PIC, s, count=1)
    if n: s = new; changed = True; print('  patched: product and collection pages offer AVIF, then WebP, then JPEG')
    else: print('  SKIPPED: could not find the image helper')
else: print('  SKIPPED: AVIF pages need the speed pack 3 installer (apply-perf.sh) first')

old = r"/^\/opt\/([A-Za-z0-9-]+)-\d+\.webp$/.exec(req.path)"
new = r"/^\/opt\/([A-Za-z0-9-]+)-\d+\.(?:webp|avif)$/.exec(req.path)"
if new in s: print('  already done: stale photo guard covers AVIF')
elif s.count(old) == 1: s = s.replace(old, new); changed = True; print('  patched: stale photo guard covers AVIF')
else: print('  SKIPPED: stale photo guard not found (needs the speed pack 3 installer)')

old = "fs.existsSync(f)) res.set('Cache-Control', 'public, max-age=86400');"
new = "fs.existsSync(f)) { res.set('Cache-Control', 'public, max-age=86400'); if (/\\.avif$/i.test(f)) res.set('Content-Type', 'image/avif'); }"
if "image/avif'); }" in s: print('  already done: AVIF files are served with the right type')
elif s.count(old) == 1: s = s.replace(old, new); changed = True; print('  patched: AVIF files are served with the right type')
else: print('  SKIPPED: image middleware not found')

anchor = "r.get('/feeds/google-products.xml', wrap((req, res) => {"
mw = "r.use('/fonts', (req, res, next) => { if (/\\.woff2$/i.test(req.path)) { res.set('Cache-Control', 'public, max-age=31536000, immutable'); res.set('Content-Type', 'font/woff2'); } next(); });\n\n"
if "r.use('/fonts'" in s: print('  already done: fonts are cached for a year')
elif s.count(anchor) == 1: s = s.replace(anchor, mw + anchor); changed = True; print('  patched: fonts are cached for a year')
else: print('  SKIPPED: could not find the place to add the font cache rule')
if changed: open(f, 'w').write(s)

pk = json.load(open('package.json')); sc = pk.setdefault('scripts', {}); ch = False
for k, v in (('psi', 'node scripts/psi.js'), ('image:audit', 'node scripts/image-audit.js'), ('fonts', 'node scripts/self-host-fonts.js'), ('optimize', 'node scripts/optimize-images.js')):
    if sc.get(k) != v: sc[k] = v; ch = True
if ch: open('package.json', 'w').write(json.dumps(pk, indent=2) + '\n'); print('  patched: package.json (psi, image:audit, fonts, optimize)')
else: print('  already done: package.json scripts')
PY

node --check src/routes/shop-pages.js
echo; echo "Making WebP and AVIF photos..."; node scripts/optimize-images.js
echo; echo "Hosting the fonts yourself..."
if ! node scripts/self-host-fonts.js; then echo "  Fonts step skipped (it needs internet). Nothing was changed. Try later with: npm run fonts"; fi
if [ -z "${SKIP_CHECKS:-}" ]; then
  npm run build && npm test && npm run check | tail -4
fi

if [ "$LIVEFLAG" = "--live" ]; then
  [ -d "$HOME/mehrana-live" ] || { echo "No live site at ~/mehrana-live"; exit 1; }
  bash deploy/home/live-deploy.sh
  sleep 1
  echo; echo "Your photos, with advice:"; node scripts/image-audit.js || true
  [ -f scripts/perf-report.js ] && { echo; node scripts/perf-report.js || true; }
fi
echo; echo "Done. Commit with:  git add -A && git commit -m 'SEO pack 5: AVIF images, self-hosted fonts, measuring tools'"
echo "Then measure the live site:  npm run psi"