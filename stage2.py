#!/usr/bin/env python3
"""Mehrana Stage 2: homepage upgrade. Full backup first; automatic rollback if the self-test fails."""
import json, os, re, shutil, subprocess, sys, time

ROOT = os.path.dirname(os.path.abspath(__file__)); os.chdir(ROOT)
say = lambda m='': print(m, flush=True)
def run(c):
    r = subprocess.run(c, shell=True, capture_output=True, text=True); return r.returncode, (r.stdout + r.stderr).strip()
def read(p): return open(p, encoding='utf8').read()
def write(p, t):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True); open(p, 'w', encoding='utf8').write(t)

PHOTOS_JS = r'''const express = require('express'), fs = require('fs'), path = require('path');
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
  s.json(out);
});
module.exports = r;
'''

CSS = r'''/* Stage 2: homepage upgrade */
:root{--night:#121F3B;--indigo:#121F3B;--gold:#BD9649;--sand:#F5EFE4;--stone:#F5EFE4;--lac:#713D3D}

/* Header: soft shadow on scroll (height never changes, so nothing jumps) */
.nav{transition:box-shadow .3s}
.nav.sm{box-shadow:0 6px 22px rgba(18,31,59,.1)}

/* Hero, desktop: one dominant image and two supporting images */
.hero .hero-collage{display:none!important}
.hero-mosaic{display:grid;grid-template-columns:1.3fr 1fr;grid-template-rows:1fr 1fr;gap:1rem;height:min(580px,66vh);min-height:420px}
.hm{border:0;padding:0;cursor:pointer;position:relative;overflow:hidden;background:var(--sand2) center/cover no-repeat}
.hm:first-child{grid-row:1/3}
.hero-mosaic.n1{grid-template-columns:1fr;grid-template-rows:1fr}
.hero-mosaic.n2{grid-template-rows:1fr}
.hero-mosaic.n1 .hm:first-child,.hero-mosaic.n2 .hm:first-child{grid-row:auto}
@media(max-width:900px){.hero-mosaic{display:none}}

/* Hero, mobile: headline and button first, photos after */
@media(max-width:900px){
  .hero .hero-text{order:0;padding:1.3rem 0 1rem}
  .ph-slides{order:2;padding-bottom:1.4rem}
  .hero h1{margin-bottom:.6rem}
  .hero .hero-text p:not(.kicker){display:-webkit-box!important;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:.95rem;margin:0 0 1rem}
}

/* Categories on desktop */
@media(min-width:901px){#categories{display:block!important}}
.cats{grid-template-columns:repeat(var(--n,4),1fr)}
.cat-w{overflow:hidden}
.cat-img:not(.has-img){display:grid;place-items:center}
.cat-img:not(.has-img)::before{content:"Photograph coming soon";font:500 .74rem 'DM Sans',sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#8F8670}

/* Product cards */
.card{overflow:hidden}
.alt2{position:absolute;top:0;left:0;right:0;aspect-ratio:4/5;z-index:1;opacity:0;pointer-events:none;background:center/cover no-repeat}
.card:hover .alt2{opacity:1}
@media(hover:none){.alt2{display:none}}
@media(hover:hover){
  .card .heart:not(.on){opacity:0;transition:opacity .25s}
  .card:hover .heart,.card .heart:focus-visible,.card .heart.on{opacity:1}
}

/* Cart lines with thumbnails */
.line{align-items:center;gap:.8rem}
.ct{flex:none;width:48px;aspect-ratio:4/5;background:var(--sand2) center/cover no-repeat}
.ct+span{flex:1;min-width:0}

/* Motion (only when the visitor has not asked for less) */
@media(prefers-reduced-motion:no-preference){
  .hm{animation:hmIn 1s cubic-bezier(.2,.7,.2,1) both}
  .hm:nth-child(2){animation-delay:.12s}.hm:nth-child(3){animation-delay:.24s}
  @keyframes hmIn{from{opacity:0;transform:scale(1.04)}}
  .card .thumb,.card .alt2,.cat-img{transition:transform .45s cubic-bezier(.2,.7,.2,1),opacity .4s}
  .card:hover .thumb,.card:hover .alt2,.cat:hover .cat-img{transform:scale(1.035)}
  .rv{opacity:0;transform:translateY(16px);transition:opacity .6s ease,transform .6s cubic-bezier(.2,.7,.2,1)}
  .rv.in{opacity:1;transform:none}
  h2.rv-h::after{content:"";display:block;height:2px;width:0;margin-top:.7rem;background:var(--gold);transition:width .9s .15s cubic-bezier(.2,.7,.2,1)}
  h2.rv-h.in::after{width:56px}
  .bump{animation:bump .35s ease}
  @keyframes bump{40%{transform:scale(1.35)}}
}
@media(prefers-reduced-motion:reduce){
  h2.rv-h::after{content:"";display:block;height:2px;width:56px;margin-top:.7rem;background:var(--gold)}
}
'''

JS = r'''(function () {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAMES = { furniture: 'Furniture', 'wall-clocks': 'Wall Clocks', 'home-decor': 'Home Décor', handicrafts: 'Artisan Crafts' };
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const probe = u => new Promise(ok => { const i = new Image(); i.onload = () => ok(u); i.onerror = () => ok(null); i.src = u; });
  const getJ = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
  let photos = {};
  const first = id => (photos[id] || [])[0] || null;

  // Header shadow on scroll
  const nav = $('.nav');
  const sc = () => nav && nav.classList.toggle('sm', scrollY > 12);
  addEventListener('scroll', sc, { passive: true }); sc();

  // Cart count bump
  ['cartCount', 'bbCount'].forEach(id => {
    const el = document.getElementById(id); if (!el) return; let last = el.textContent;
    new MutationObserver(() => { if (el.textContent !== last) { last = el.textContent; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); } })
      .observe(el, { childList: true, characterData: true, subtree: true });
  });

  // Scroll reveal and gold heading underline
  const io = ('IntersectionObserver' in window && !reduce)
    ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12, rootMargin: '0px 0px -6% 0px' }) : null;
  function reveal() {
    $$('.sec-head h2,.shop h2,.split-text h2,.art h2,.custom h2,.bulk h2').forEach(h => {
      if (h.dataset.rv) return; h.dataset.rv = 1; h.classList.add('rv-h');
      io ? io.observe(h) : h.classList.add('in');
    });
    if (!io) return;
    ['.cats .cat', '.row .bs', '.rev', '.art figure', '.split-text', '.row .sec-head', '.trust > div'].forEach(sel => $$(sel).forEach((el, i) => {
      if (el.dataset.rv) return; el.dataset.rv = 1; el.classList.add('rv');
      el.style.transitionDelay = Math.min(i % 6, 5) * 70 + 'ms'; io.observe(el);
    }));
  }

  // Desktop categories: real counts, photo cards, whole card clickable
  async function categories(list) {
    const box = $('#categories .cats'); if (!box) return;
    const keys = Object.keys(NAMES).filter(k => list.some(p => p.category === k));
    if (!keys.length) return;
    const tiles = await Promise.all(keys.map(async k => {
      const items = list.filter(p => p.category === k);
      const custom = await probe('/img/cat-' + k + '.jpg');
      const withPhoto = items.find(p => first(p.id));
      const img = custom || (withPhoto ? first(withPhoto.id) : null);
      return `<a class="cat" href="#shop" data-c="${k}"><div class="cat-w"><div class="cat-img${img ? ' has-img' : ''}"${img ? ` style="background-image:url('${img}')"` : ''}></div></div><h3>${NAMES[k]}</h3><span>${items.length} ${items.length > 1 ? 'pieces' : 'piece'}</span></a>`;
    }));
    box.style.setProperty('--n', keys.length); box.innerHTML = tiles.join('');
  }

  // Desktop hero: one dominant image and two supporting images from your own photos
  async function mosaic(list) {
    const hero = $('#top'); if (!hero || $('.hero-mosaic')) return;
    if (await probe('/img/hero.jpg')) return;
    const have = list.filter(p => first(p.id)); if (!have.length) return;
    const dom = have.find(p => p.hero) || have[0], rest = have.filter(p => p.id !== dom.id), picks = [], seen = new Set([dom.category]);
    rest.forEach(p => { if (picks.length < 2 && !seen.has(p.category)) { picks.push(p); seen.add(p.category); } });
    rest.forEach(p => { if (picks.length < 2 && !picks.includes(p)) picks.push(p); });
    const sel = [dom, ...picks], m = document.createElement('div');
    m.className = 'hero-mosaic n' + sel.length; m.setAttribute('role', 'group'); m.setAttribute('aria-label', 'Featured pieces');
    m.innerHTML = sel.map(p => `<button type="button" class="hm" data-go="${p.id}" aria-label="View ${esc(p.name)}" style="background-image:url('${first(p.id)}')"></button>`).join('');
    hero.append(m);
  }

  // Cards: second photo on hover where one exists
  function cards() {
    const grid = $('#grid'); if (!grid) return;
    const run = () => $$('#grid .card').forEach(c => {
      if (c.dataset.alt || !c.dataset.id) return; c.dataset.alt = '1';
      const ph = photos[c.dataset.id];
      if (ph && ph[1]) c.insertAdjacentHTML('afterbegin', `<span class="alt2" aria-hidden="true" style="background-image:url('${ph[1]}')"></span>`);
    });
    new MutationObserver(run).observe(grid, { childList: true }); run(); setTimeout(run, 800); setTimeout(run, 2000);
  }

  // Cart lines get a thumbnail
  function cartThumbs() {
    const box = $('#cartItems'); if (!box) return;
    const run = () => box.querySelectorAll('.line').forEach(l => {
      if (l.dataset.ct) return; l.dataset.ct = '1';
      const b = l.querySelector('[data-q]'), u = b && first(b.dataset.q);
      l.insertAdjacentHTML('afterbegin', `<span class="ct" aria-hidden="true"${u ? ` style="background-image:url('${u}')"` : ''}></span>`);
    });
    new MutationObserver(run).observe(box, { childList: true }); run();
  }

  Promise.all([getJ('/api/photos'), getJ('/api/products')]).then(async ([ph, list]) => {
    photos = ph || {}; list = list || [];
    await categories(list); await mosaic(list); cards(); cartThumbs();
    reveal(); setTimeout(reveal, 1500); setTimeout(reveal, 3500);
  });
})();
'''

COPY = [
  ("Carved sheesham furniture, enamelled wall clocks and brass, leather and mirror-work pieces from Rajasthan&rsquo;s master artisans.",
   "Discover handcrafted furniture, timeless wall clocks and distinctive home accents, created by Rajasthan&rsquo;s skilled artisans."),
  ("Shop the collection &rarr;", "Explore the collection &rarr;"),
  ("<h2>Slow work, done properly</h2>", "<h2>Every piece has a maker.</h2>"),
]

for need in ('client/manifest.json', 'src/routes', 'server.js', 'public/index.html', 'scripts/build.js'):
    if not os.path.exists(need): sys.exit('Run optimize.py first (missing ' + need + ').')
if 'upgrade.css' in read('client/manifest.json'): sys.exit('Stage 2 is already applied. Nothing was changed.')

KEEP = ('client', 'src', 'scripts', 'public', 'server.js', 'package.json')
BK = os.path.expanduser('~/mehrana_pre_stage2_' + time.strftime('%Y%m%d_%H%M%S')); os.makedirs(BK)
for n in KEEP:
    if os.path.isdir(n): shutil.copytree(n, os.path.join(BK, n), ignore=shutil.ignore_patterns('img'))
    elif os.path.exists(n): shutil.copy2(n, BK)
say('Backup saved: ' + BK)

def rollback(why):
    say('\nROLLING BACK: ' + why)
    for n in ('client', 'src', 'scripts'):
        shutil.rmtree(n, ignore_errors=True); shutil.copytree(os.path.join(BK, n), n)
    for n in ('server.js', 'package.json'): shutil.copy2(os.path.join(BK, n), n)
    for n in os.listdir('public'):
        if n == 'img': continue
        p = os.path.join('public', n); shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
    for n in os.listdir(os.path.join(BK, 'public')):
        s, d = os.path.join(BK, 'public', n), os.path.join('public', n)
        shutil.copytree(s, d) if os.path.isdir(s) else shutil.copy2(s, d)
    say('Your previous files are restored.'); sys.exit(1)

def main():
    say('1/5 Server photo list')
    write('src/routes/photos.js', PHOTOS_JS)
    s = read('server.js')
    if 'routes/photos' not in s:
        n = re.sub(r'^(app\.listen\()', lambda m: "app.use('/api', require('./src/routes/photos'));\n" + m.group(1), s, count=1, flags=re.M)
        if n == s: raise RuntimeError('could not find app.listen in server.js')
        write('server.js', n)
    if os.path.exists('scripts/check.js'):
        c = read('scripts/check.js'); mk = "ok((await get('/api/delivery/342001?category=furniture')).ok, 'delivery estimate route');"
        if mk in c and 'photo list route' not in c: write('scripts/check.js', c.replace(mk, mk + "\n    ok((await get('/api/photos')).ok, 'photo list route');"))

    say('2/5 Styles and script')
    write('client/css/upgrade.css', CSS); write('client/js/upgrade.js', JS)
    m = json.loads(read('client/manifest.json'))
    m['css'].append('upgrade.css'); m['js'].append('upgrade.js')
    write('client/manifest.json', json.dumps(m, indent=2))

    say('3/5 Copy changes')
    h = read('public/index.html')
    for old, new in COPY:
        if old in h: h = h.replace(old, new, 1); say('      done    ' + new[:60])
        else: say('      skipped (text not found): ' + old[:50])
    write('public/index.html', h)

    say('4/5 Build and syntax check')
    rc, out = run('node scripts/build.js'); say('      ' + (out.splitlines()[-1] if out else 'built'))
    if rc != 0: raise RuntimeError('build failed:\n' + out)
    for f in ('server.js', 'src/routes/photos.js', 'client/js/upgrade.js'):
        if run('node --check ' + f)[0] != 0: raise RuntimeError('syntax error in ' + f)

    say('5/5 Self-test')
    rc, out = run('node scripts/check.js'); say(out)
    if rc != 0: raise RuntimeError('the self-test failed')
    if shutil.which('git') and os.path.exists('.git'):
        run('git add -A'); run('git -c user.name=Mehrana -c user.email=owner@localhost commit -qm "Stage 2: homepage upgrade"')
    say('\nDONE. Restart the site:  ADMIN_KEY=your-private-code npm start')

try: main()
except SystemExit: raise
except Exception as e: rollback(str(e))