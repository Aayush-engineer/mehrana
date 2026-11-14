#!/usr/bin/env python3
"""Mehrana mobile home v2: image-first hero. Backs up first; restores everything if the build or self-test fails."""
import json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
say = lambda m='': print(m, flush=True)
read = lambda p: open(p, encoding='utf8').read()
def write(p, t):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True); open(p, 'w', encoding='utf8').write(t)
def run(c):
    r = subprocess.run(c, shell=True, capture_output=True, text=True); return r.returncode, (r.stdout + r.stderr).strip()

CSS = r'''/* Mobile home v2: image-first hero, less text */
.mh{display:none}
@media(max-width:900px){
.nav{min-height:52px;padding-block:.15rem}
.nav .lk{width:min(184px,100%)}

body.mh-on .hero .ph-slides,body.mh-on .hero .hero-mosaic,body.mh-on .hero .hero-collage,body.mh-on .hero .hero-photo,body.mh-on .ph-cats{display:none!important}
.hero{padding-bottom:0;background:var(--sand)}
.mh{display:block;order:-2;margin-inline:calc(var(--pad)*-1);background:var(--sand2)}
.mh-track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;scrollbar-width:none}
.mh-track::-webkit-scrollbar{display:none}
.mh-s{position:relative;flex:0 0 100%;aspect-ratio:4/5;max-height:72vh;display:block;overflow:hidden;background:var(--sand2);color:inherit;text-decoration:none;scroll-snap-align:center;scroll-snap-stop:always}
@supports(height:1svh){.mh-s{max-height:72svh}}
.mh-s img{display:block;width:100%;height:100%;object-fit:cover}
.mh-l{position:absolute;left:.9rem;bottom:.9rem;display:flex;align-items:baseline;gap:.85rem;padding:.55rem .85rem;background:rgba(251,248,241,.94);transition:transform .15s var(--ease,ease)}
.mh-s:active .mh-l{transform:scale(.97)}
.mh-l b{font:600 1.15rem var(--serif);color:var(--night)}
.mh-l i{font-style:normal;font-weight:700;font-size:.66rem;letter-spacing:.14em;text-transform:uppercase;color:var(--gtext)}
.mh-dots{display:flex;justify-content:center;gap:6px;padding:.85rem 0 0;background:var(--sand)}
.mh-dots i{width:6px;height:6px;border-radius:3px;background:rgba(18,31,59,.22);transition:width .25s,background-color .25s}
.mh-dots i.on{width:20px;background:var(--gold)}

body .hero .hero-text{order:0;padding:1.5rem 0 1.9rem;text-align:center}
body .hero .hero-text::before{content:"";display:block;width:28px;height:2px;background:var(--gold);margin:0 auto 1.1rem}
body .hero .hero-text p,body .hero .hero-text .kicker,body .hero .hero-text .lnk{display:none!important}
body .hero h1{font-size:clamp(1.7rem,7.2vw,2.15rem);line-height:1.1;font-weight:500;letter-spacing:-.01em;text-wrap:balance;margin:0 0 1.3rem}
body .hero .hero-text .btn{width:100%;min-height:52px}

/* Trust strip: short titles only */
body .trust{padding:.3rem var(--pad)}
body .trust p{display:none}
body .trust div,body .trust div:nth-child(even){padding:.85rem .5rem!important;text-align:center}
body .trust h3{margin:0;font-size:.98rem}

@media(prefers-reduced-motion:no-preference){.mh{animation:mhIn .5s ease both}@keyframes mhIn{from{opacity:0}}}
}
'''

JS = r'''(function () {
  const mq = matchMedia('(max-width:900px)');
  const NAMES = { 'wall-clocks': 'Wall Clocks', 'table-clocks': 'Table Clocks', furniture: 'Furniture', handicrafts: 'Handicrafts', 'home-decor': 'Home Décor', bajots: 'Traditional Bajots', clocks: 'Wall Clocks' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const getJ = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
  let started = false;

  async function build() {
    const hero = document.getElementById('top');
    if (started || !mq.matches || !hero) return;
    started = true;
    const box = document.createElement('section');          // reserves the space at once, so the page never jumps
    box.className = 'mh'; box.setAttribute('aria-label', 'Featured collections');
    box.innerHTML = '<div class="mh-track"><div class="mh-s"></div></div>';
    hero.prepend(box);

    const [photos, list] = await Promise.all([getJ('/api/photos'), getJ('/api/products')]);
    const ph = photos || {}, site = ph._site || {}, items = list || [], first = p => (ph[p.id] || [])[0];
    const slides = [];
    if (site['hero-m']) slides.push({ u: site['hero-m'], name: 'The collection', alt: 'Mehrana handcrafted pieces in a Jodhpur home', c: '' });
    else {
      const flagged = items.find(p => p.hero && first(p));
      const cats = [...new Set(items.map(p => p.category))];
      if (flagged) cats.sort((a, b) => (b === flagged.category) - (a === flagged.category));
      cats.forEach(c => {
        if (slides.length >= 4) return;
        const p = flagged && flagged.category === c ? flagged : items.find(x => x.category === c && first(x));
        const u = site['cat-' + c] || (p && first(p));
        if (u) slides.push({ u, name: NAMES[c] || c, alt: p ? p.name : (NAMES[c] || c), c });
      });
    }
    if (!slides.length) { box.remove(); return; }
    document.body.classList.add('mh-on');
    box.innerHTML = '<div class="mh-track" tabindex="0">' + slides.map((s, i) =>
      '<a class="mh-s" href="#shop"' + (s.c ? ' data-c="' + esc(s.c) + '"' : '') + ' aria-label="' + esc(s.name) + ': shop now">' +
      '<img src="' + s.u + '" alt="' + esc(s.alt) + '" width="1080" height="1350" decoding="async" ' + (i ? 'loading="lazy"' : 'fetchpriority="high"') + '>' +
      '<span class="mh-l"><b>' + esc(s.name) + '</b><i>Shop &rarr;</i></span></a>').join('') + '</div>' +
      (slides.length > 1 ? '<div class="mh-dots" aria-hidden="true">' + slides.map((_, i) => '<i' + (i ? '' : ' class="on"') + '></i>').join('') + '</div>' : '');
    const tr = box.querySelector('.mh-track'), dots = box.querySelectorAll('.mh-dots i'); let raf;
    tr.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const i = Math.round(tr.scrollLeft / tr.clientWidth); dots.forEach((d, k) => d.classList.toggle('on', k === i)); }); }, { passive: true });
    tr.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); tr.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * tr.clientWidth, behavior: 'smooth' }); } });
  }
  build(); mq.addEventListener('change', build);
})();
'''

PHOTO_PATCH = ("const site = {}; files.forEach(f => { const m = /^(hero-m|cat-[a-z-]+)\\.jpe?g$/i.exec(f); if (m) site[m[1].toLowerCase()] = '/img/' + f; }); out._site = site;\n  s.json(out);")

for need in ('client/manifest.json', 'scripts/build.js', 'scripts/check.js', 'src/routes/photos.js', 'client/js/mobile-pro.js'):
    if not os.path.exists(need): sys.exit('Missing ' + need + '. Run the earlier stage and mobile scripts first.')
man = json.loads(read('client/manifest.json'))
if 'mobile-home.css' in man['css']: sys.exit('Mobile home v2 is already applied. Nothing was changed.')

BK = tempfile.mkdtemp(prefix='mehrana_mobilehome_')
shutil.copytree('client', os.path.join(BK, 'client'))
shutil.copy2('src/routes/photos.js', os.path.join(BK, 'photos.js'))
if os.path.exists('README.md'): shutil.copy2('README.md', os.path.join(BK, 'README.md'))
say('Backup saved: ' + BK)

def rollback(why):
    say('\nROLLING BACK: ' + why)
    shutil.rmtree('client'); shutil.copytree(os.path.join(BK, 'client'), 'client')
    shutil.copy2(os.path.join(BK, 'photos.js'), 'src/routes/photos.js')
    if os.path.exists(os.path.join(BK, 'README.md')): shutil.copy2(os.path.join(BK, 'README.md'), 'README.md')
    run('node scripts/build.js'); say('Your previous files are restored and rebuilt.'); sys.exit(1)

try:
    say('1/4 Photo list: add the optional hero and category photos')
    p = read('src/routes/photos.js')
    if '_site' not in p:
        if 's.json(out);' not in p: raise RuntimeError('could not find where photos.js sends its list')
        write('src/routes/photos.js', p.replace('s.json(out);', PHOTO_PATCH, 1))
    say('2/4 Adding styles and script')
    write('client/css/mobile-home.css', CSS); write('client/js/mobile-home.js', JS)
    man['css'].append('mobile-home.css'); man['js'].append('mobile-home.js'); write('client/manifest.json', json.dumps(man, indent=2))
    if os.path.exists('README.md') and 'hero-m.jpg' not in read('README.md'):
        write('README.md', read('README.md').rstrip('\n') + '\n\n## Mobile home hero\n- Phones show an image-first carousel (client/js/mobile-home.js). Add `public/img/hero-m.jpg` (1080x1350) for a single hero image, or `cat-furniture.jpg`, `cat-wall-clocks.jpg`, `cat-handicrafts.jpg` for one slide per category. Without them, product photos are used.\n')
    say('3/4 Build and self-test')
    rc, out = run('node scripts/build.js'); say('      ' + (out.splitlines()[-1] if out else 'built'))
    if rc != 0: raise RuntimeError('build failed:\n' + out)
    for f in ('client/js/mobile-home.js', 'src/routes/photos.js'):
        if run('node --check ' + f)[0] != 0: raise RuntimeError('syntax error in ' + f)
    built = ''.join(read('public/assets/' + f) for f in os.listdir('public/assets') if f.endswith('.css'))
    if '.mh-track' not in built: raise RuntimeError('the new styles are missing from the built stylesheet')
    rc, out = run('node scripts/check.js'); say(out)
    if rc != 0: raise RuntimeError('the route self-test failed')
except SystemExit: raise
except Exception as e: rollback(str(e))

say('4/4 Version history')
if shutil.which('git') and os.path.exists('.git'): run('git add -A'); run('git -c user.name=Mehrana -c user.email=owner@localhost commit -qm "Mobile home v2: image-first hero"')
say('\nDONE. Restart:  npm start   then hard-refresh; on your phone close the tab and reopen it.')