#!/usr/bin/env python3
"""Mehrana mobile UI upgrade. Backs up first; restores everything if the build or self-test fails."""
import json, os, re, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
say = lambda m='': print(m, flush=True)
read = lambda p: open(p, encoding='utf8').read()
def write(p, t):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True); open(p, 'w', encoding='utf8').write(t)
def run(c):
    r = subprocess.run(c, shell=True, capture_output=True, text=True); return r.returncode, (r.stdout + r.stderr).strip()

CSS = r'''/* Mobile UI upgrade: product rails, product page, bottom nav, section order */
:root{--ease:cubic-bezier(.2,.7,.2,1);--buyh:76px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.heart2,.mp-toast{display:none}

@media(max-width:900px){
/* Section order */
body{display:flex;flex-direction:column}
body>*{order:20;min-width:0;max-width:100%}
body>.nav{order:0}body>.hero{order:1}body>.ph-cats{order:2}body>.host-feat{order:3}body>.host-cats{order:4}
body>#shop{order:5}body>.trust{order:6}body>#story{order:7}body>#art{order:8}body>#craft{order:9}body>#reviews{order:10}
body>#custom{order:11}body>#bulk{order:12}body>#insta{order:13}body>footer{order:30}
.announce{display:none!important}

/* Press feedback */
.btn,.buy-a,.buy-w,.bb a,.bb button,.heart2,.mm-btn{transition:transform .15s var(--ease),background-color .2s,color .2s}
.btn:active,.buy-a:active,.buy-w:active,.bb a:active,.bb button:active,.heart2:active,.mm-btn:active{transform:scale(.96)}

/* Hero */
.hero .hero-text{padding:1.5rem 0 1.1rem}
.hero h1{font-size:clamp(2rem,9.2vw,2.6rem);line-height:1.06;letter-spacing:-.012em;text-wrap:balance;margin:0 0 .75rem}
.hero .hero-text p:not(.kicker){display:block!important;-webkit-line-clamp:unset;overflow:visible;font-size:1rem;line-height:1.55;max-width:38ch;margin:0 0 1.25rem;color:var(--mute)}
.hero .hero-text .btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:52px;letter-spacing:.14em;font-size:.78rem}
.ph-s{flex:0 0 min(74vw,300px);max-width:none}

/* Product rails: one card width, snap scrolling, a deliberate peek of the next card */
.row .bs-grid{display:grid;grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:min(74vw,300px);gap:.85rem;overflow-x:auto;overscroll-behavior-x:contain;
  scroll-snap-type:x mandatory;scroll-padding-inline:var(--pad);-webkit-overflow-scrolling:touch;margin-inline:calc(var(--pad)*-1);padding:0 var(--pad) .8rem;scrollbar-width:none}
.row .bs-grid::-webkit-scrollbar{display:none}
.row .bs{position:relative;scroll-snap-align:start;min-width:0}
.row .bs-img{display:block;width:100%;aspect-ratio:4/5;background-color:var(--sand2);background-size:cover;background-position:center}
.row .bs h3{font-size:1.12rem;line-height:1.2;margin:.7rem 0 .15rem;min-height:2.4em;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.row .bs .price{font-size:1.1rem;padding:0}
.heart2{position:absolute;top:.55rem;right:.55rem;z-index:2;width:42px;height:42px;display:grid;place-items:center;padding:0;border:0;border-radius:50%;background:rgba(251,248,241,.92);color:var(--night);cursor:pointer}
.heart2 svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7}
.heart2.on svg{fill:var(--lac);stroke:var(--lac);animation:hpop .35s var(--ease)}
@keyframes hpop{40%{transform:scale(1.25)}}
.card h3{overflow-wrap:anywhere}

/* Loading shimmer on photos (first moments only) */
@media(prefers-reduced-motion:no-preference){
  body.mp-loading .bs-img:not(.has-img),body.mp-loading .thumb:not(.has-img),.gal-s.ld{background-image:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.55) 50%,transparent 70%);background-size:200% 100%;animation:shim 1.4s linear infinite}
  @keyframes shim{from{background-position:200% 0}to{background-position:-200% 0}}
  .pdp{animation:pdpIn .28s var(--ease)}
  @keyframes pdpIn{from{opacity:0;transform:translateY(12px)}}
}

/* Why Mehrana, compact */
body .trust{display:grid!important;grid-template-columns:1fr 1fr;padding:1.4rem var(--pad)}
body .trust div{padding:1rem .8rem 1rem 0!important;border:0!important;border-top:1px solid rgba(189,150,73,.25)!important}
body .trust div:nth-child(-n+2){border-top:0!important}
body .trust div:nth-child(even){padding-left:1rem!important;border-left:1px solid rgba(189,150,73,.3)!important}
body .trust h3{font-size:1.05rem}body .trust p{font-size:.8rem;line-height:1.45}

/* Bottom navigation */
.bb{height:calc(var(--bb) + env(safe-area-inset-bottom));background:rgba(251,248,241,.97);border-top:1px solid var(--line)}
.bb a,.bb button{position:relative;min-height:48px;color:#5E6275;font:600 .62rem 'DM Sans',sans-serif;letter-spacing:.1em;gap:4px}
.bb a.on,.bb button.on{color:var(--night)}
.bb a.on::before{content:"";position:absolute;top:0;left:30%;right:30%;height:2px;background:var(--gold)}
.bb svg{width:22px;height:22px}

/* Product page: gallery */
.pdp-bar{padding:.3rem 3vw}
.pdp-bar #pdpBack{width:44px;height:44px;padding:0;font-size:1.5rem;letter-spacing:0}
.pdp-bar .lk{width:176px}
.cartb{position:relative;width:44px;height:44px;display:grid;place-items:center;background:none;border:0;color:var(--night);cursor:pointer}
.cartb svg{width:22px;height:22px}
.cartb i{position:absolute;top:4px;right:1px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:var(--lac);color:#fff;font:700 .65rem/17px 'DM Sans',sans-serif;text-align:center;font-style:normal}
.cartb i[data-n="0"]{display:none}
.gal{position:relative;background:var(--sand2)}
.gal-track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;scrollbar-width:none}
.gal-track::-webkit-scrollbar{display:none}
.gal-s{flex:0 0 100%;width:100%;display:block;aspect-ratio:4/5;max-height:62vh;object-fit:contain;background-color:var(--sand2);scroll-snap-align:center;scroll-snap-stop:always}
@supports(height:1svh){.gal-s{max-height:62svh}}
.gal-dots{position:absolute;left:0;right:0;bottom:.8rem;display:flex;justify-content:center;gap:6px;pointer-events:none}
.gal-dots i{width:6px;height:6px;border-radius:3px;background:rgba(18,31,59,.28);transition:width .25s var(--ease),background-color .25s}
.gal-dots i.on{width:20px;background:var(--gold)}
.gal-n{position:absolute;top:.7rem;right:.7rem;padding:.15rem .55rem;font-size:.72rem;letter-spacing:.06em;background:rgba(251,248,241,.92);color:var(--night)}

/* Product page: information */
.pi{padding:1.2rem var(--pad) 0}
.crumb{display:flex;flex-wrap:wrap;align-items:center;gap:.45rem;margin:0 0 .5rem;font-size:.74rem;letter-spacing:.08em;text-transform:uppercase;color:var(--mute)}
.crumb a{padding:.4rem 0;color:var(--mute);text-decoration:none}.crumb a:last-child{color:var(--night)}
.pi h1{font-size:clamp(1.8rem,7.4vw,2.2rem);line-height:1.1;margin:.1rem 0 .4rem;overflow-wrap:anywhere}
.pi .pp{font:600 1.7rem var(--serif);margin:.6rem 0 .2rem}
.pav{display:flex;align-items:center;gap:.45rem;font-size:.82rem;letter-spacing:.04em}
.pav::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
.spec{font-size:.92rem}.spec th{width:34%}
.pi summary{display:flex;align-items:center;justify-content:space-between;min-height:48px;list-style:none;font-size:1.15rem}
.pi summary::-webkit-details-marker{display:none}
.pi summary::after{content:"+";font:400 1.4rem 'DM Sans',sans-serif;color:var(--gtext)}
.pi details[open] summary::after{content:"\2212"}
.pdel{display:grid;grid-template-columns:1fr auto;gap:.5rem}
.pdp-rel{padding-bottom:calc(var(--buyh) + env(safe-area-inset-bottom) + 1.5rem)}

/* Product page: purchase bar (fixed, with matching space reserved above) */
.buy{position:fixed;left:0;right:0;bottom:0;z-index:5;display:grid;grid-template-columns:1fr 1.7fr;gap:.6rem;padding:.65rem var(--pad) calc(.65rem + env(safe-area-inset-bottom));background:rgba(251,248,241,.98);border-top:1px solid var(--line)}
.buy-a,.buy-w{min-height:50px;padding:0 .6rem;border-radius:2px;font:700 .78rem 'DM Sans',sans-serif;letter-spacing:.12em;text-transform:uppercase;cursor:pointer}
.buy-a{background:var(--night);color:var(--sand);border:1px solid var(--night)}
.buy-a.ok{background:#2E6B45;border-color:#2E6B45}
.buy-a:disabled{opacity:.55;cursor:not-allowed}
.buy-w{background:transparent;color:var(--night);border:1px solid var(--night);font-weight:600}
.buy-w.on{color:var(--lac);border-color:var(--lac)}
.buy-w.pop{animation:hpop .35s var(--ease)}
.mp-toast{position:fixed;left:50%;bottom:calc(var(--buyh) + env(safe-area-inset-bottom) + .9rem);z-index:19;display:flex;align-items:center;gap:1rem;max-width:calc(100vw - 2rem);padding:.7rem 1rem;background:var(--night);color:var(--sand);font-size:.88rem;
  opacity:0;pointer-events:none;transform:translate(-50%,12px);transition:opacity .25s,transform .25s var(--ease)}
.mp-toast.show{opacity:1;pointer-events:auto;transform:translate(-50%,0)}
.mp-toast button{min-height:36px;padding:.4rem .2rem;background:none;border:0;color:var(--gold-soft);font:700 .8rem 'DM Sans',sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer}
.heart2{display:grid}.mp-toast{display:flex}
}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
'''

JS = r'''(function () {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const mq = matchMedia('(max-width:900px)');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAMES = { 'wall-clocks': 'Wall Clocks', 'table-clocks': 'Table Clocks', furniture: 'Furniture', handicrafts: 'Handicrafts', 'home-decor': 'Home Décor', bajots: 'Traditional Bajots', clocks: 'Wall Clocks' };
  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>';
  const BAG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/></svg>';
  const wished = id => typeof wish !== 'undefined' && wish.includes(id);
  let products = [], photoMap = null;
  fetch('/api/products').then(r => (r.ok ? r.json() : [])).then(l => { products = l; }).catch(() => {});
  const photos = () => (photoMap ? Promise.resolve(photoMap) : fetch('/api/photos').then(r => (r.ok ? r.json() : {})).catch(() => ({})).then(m => (photoMap = m)));

  // Toast
  const toastEl = document.createElement('div'); toastEl.className = 'mp-toast'; toastEl.setAttribute('role', 'status'); document.body.append(toastEl);
  let tt;
  function toast(msg, label, fn) {
    toastEl.innerHTML = '<span>' + esc(msg) + '</span>';
    if (label) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => { toastEl.classList.remove('show'); if (fn) fn(); }; toastEl.append(b); }
    toastEl.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove('show'), 3200);
  }

  document.body.classList.add('mp-loading'); setTimeout(() => document.body.classList.remove('mp-loading'), 2600);

  // Tag the wrappers around product rows so CSS can order them
  function tagHosts() {
    $$('.row[id$="-row"]').forEach(el => {
      const h = el.parentElement === document.body ? el : el.parentElement;
      if (h && (h === document.body || h.parentElement !== document.body)) return;
      h.classList.add(/^(bestseller|newArrival)-row$/.test(el.id) ? 'host-feat' : 'host-cats');
    });
  }

  // Product rails: heart on every card, and the whole card opens the product
  const syncHearts = () => $$('.heart2').forEach(h => { const on = wished(+h.dataset.id); h.classList.toggle('on', on); h.setAttribute('aria-pressed', on); });
  function rails() {
    $$('.row .bs').forEach(c => {
      if (c.dataset.mp) return;
      const v = c.querySelector('[data-view]'), id = v && +v.dataset.view; if (!id) return;
      c.dataset.mp = '1'; c.classList.add('mp-card');
      const nm = (c.querySelector('h3') || {}).textContent || 'this piece', on = wished(id);
      c.insertAdjacentHTML('afterbegin', '<button type="button" class="heart2' + (on ? ' on' : '') + '" data-id="' + id + '" aria-pressed="' + on + '" aria-label="Save ' + esc(nm) + ' to wishlist">' + HEART + '</button>');
    });
  }
  const refresh = () => { tagHosts(); rails(); };
  new MutationObserver(refresh).observe(document.body, { childList: true });
  [0, 600, 1500, 3000].forEach(t => setTimeout(refresh, t));
  const wc = $('#wishCount'); if (wc) new MutationObserver(syncHearts).observe(wc, { childList: true, characterData: true, subtree: true });
  document.addEventListener('click', e => {
    const h = e.target.closest('.heart2');
    if (h) { e.preventDefault(); e.stopPropagation(); if (typeof toggleWish === 'function') { toggleWish(+h.dataset.id); syncHearts(); } return; }
    const c = e.target.closest('.mp-card');
    if (c && !e.target.closest('button,a,input')) { const v = c.querySelector('[data-view]'); if (v) location.hash = 'product-' + v.dataset.view; }
  }, true);

  // Bottom navigation: active state
  const bb = $('.bb');
  function nav() {
    if (!bb) return;
    const s = $('#shop'); let k = 'home';
    if (s) { const r = s.getBoundingClientRect(); if (r.top < innerHeight * .5 && r.bottom > innerHeight * .3) k = 'shop'; }
    bb.querySelectorAll('a').forEach(a => {
      const on = (a.getAttribute('href') === '#top' ? 'home' : 'shop') === k;
      a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
    });
  }
  let raf; addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(nav); }, { passive: true }); nav();

  // Cart count in the product page header
  const mirror = () => { const n = (($('#cartCount') || {}).textContent || '0').trim(); $$('.cartb i').forEach(i => { i.textContent = n; i.dataset.n = n; }); };
  const cc = $('#cartCount'); if (cc) new MutationObserver(mirror).observe(cc, { childList: true, characterData: true, subtree: true });

  // Product page
  const root = document.getElementById('pdp');
  if (!root) return;
  root.addEventListener('click', e => {
    const a = e.target.closest('[data-crumb]'); if (!a) return;
    e.preventDefault(); const back = $('#pdpBack'); if (back) back.click();
    setTimeout(() => {
      if (a.dataset.crumb === 'home') return scrollTo({ top: 0, behavior: 'smooth' });
      const b = $('#filters button[data-c="' + a.dataset.cat + '"]'); if (b) b.click();
      const s = $('#shop'); if (s) s.scrollIntoView({ behavior: 'smooth' });
    }, 120);
  });

  async function gallery(id, name) {
    const pz = root.querySelector('#pz'); if (!pz) return;
    const ph = (await photos())[id] || [];
    if (!ph.length || location.hash !== '#product-' + id || !root.contains(pz)) return;
    const g = document.createElement('div'); g.className = 'gal'; g.setAttribute('role', 'group'); g.setAttribute('aria-roledescription', 'carousel'); g.setAttribute('aria-label', name + ' photos');
    g.innerHTML = '<div class="gal-track" tabindex="0">' + ph.map((u, i) => '<img class="gal-s ld" src="' + u + '" alt="' + esc(name) + ', photo ' + (i + 1) + ' of ' + ph.length + '" width="1000" height="1250" decoding="async" ' + (i ? 'loading="lazy"' : 'fetchpriority="high"') + '>').join('') + '</div>'
      + (ph.length > 1 ? '<span class="gal-n" aria-hidden="true">1 / ' + ph.length + '</span><div class="gal-dots" aria-hidden="true">' + ph.map((_, i) => '<i' + (i ? '' : ' class="on"') + '></i>').join('') + '</div>' : '');
    pz.parentElement.replaceChildren(g);
    g.querySelectorAll('img').forEach(im => { const done = () => im.classList.remove('ld'); im.complete ? done() : (im.addEventListener('load', done, { once: true }), im.addEventListener('error', done, { once: true })); });
    const tr = g.querySelector('.gal-track'), dots = g.querySelectorAll('.gal-dots i'), n = g.querySelector('.gal-n'); let r2;
    tr.addEventListener('scroll', () => { cancelAnimationFrame(r2); r2 = requestAnimationFrame(() => { const i = Math.round(tr.scrollLeft / tr.clientWidth); dots.forEach((d, k) => d.classList.toggle('on', k === i)); if (n) n.textContent = (i + 1) + ' / ' + ph.length; }); }, { passive: true });
    tr.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); tr.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * tr.clientWidth, behavior: 'smooth' }); } });
  }

  function enhance() {
    if (!mq.matches) return;
    const pi = root.querySelector('.pi'); if (!pi || pi.dataset.mp) return; pi.dataset.mp = '1';
    const m = /^#product-(\d+)$/.exec(location.hash); if (!m) return;
    const id = +m[1], name = (pi.querySelector('h1') || {}).textContent || 'Product', p = products.find(x => x.id === id);

    const ey = pi.querySelector('.eyebrow');
    if (ey) { const cat = p ? p.category : ey.textContent.trim().toLowerCase().replace(/\s+/g, '-'); ey.outerHTML = '<nav class="crumb" aria-label="Breadcrumb"><a href="#top" data-crumb="home">Home</a><span aria-hidden="true">/</span><a href="#shop" data-crumb="cat" data-cat="' + esc(cat) + '">' + esc(NAMES[cat] || cat) + '</a></nav>'; }

    const back = root.querySelector('#pdpBack'); if (back) { back.setAttribute('aria-label', 'Back to shop'); back.innerHTML = '<span aria-hidden="true">&larr;</span><span class="sr">Back to shop</span>'; }
    const bar = root.querySelector('.pdp-bar'), end = bar && bar.lastElementChild;
    if (end && end.tagName === 'SPAN' && !end.classList.contains('logo')) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'cartb'; b.setAttribute('aria-label', 'Open cart'); b.innerHTML = BAG + '<i data-n="0">0</i>'; b.onclick = () => openCart(true);
      end.replaceWith(b); mirror();
    }

    const add = root.querySelector('#pdpAdd'), wb = root.querySelector('#pdpWish'), pb = root.querySelector('.pbtns');
    if (add && wb) {
      add.className = 'buy-a'; add.removeAttribute('style'); wb.className = 'buy-w'; wb.removeAttribute('style');
      const buy = document.createElement('div'); buy.className = 'buy'; buy.append(wb, add); root.append(buy); if (pb) pb.remove();
      const sync = () => { const on = /^\u2665/.test(wb.textContent.trim()); wb.classList.toggle('on', on); wb.setAttribute('aria-pressed', on); };
      sync(); new MutationObserver(sync).observe(wb, { childList: true, characterData: true, subtree: true });
      wb.addEventListener('click', () => { wb.classList.remove('pop'); void wb.offsetWidth; wb.classList.add('pop'); });
      let busy = false, t0;
      buy.addEventListener('click', e => {
        const a = e.target.closest('.buy-a'); if (!a) return;
        const pr = products.find(x => x.id === id);
        if (!pr || pr.soldOut || pr.madeToOrder) return;           // enquiry and sold-out keep their own behaviour
        e.stopPropagation(); if (busy) return; busy = true; setTimeout(() => { busy = false; }, 700);
        const l = cart.find(i => i.id === id); l ? l.qty++ : cart.push({ id, qty: 1 }); save();
        const orig = a.dataset.t || (a.dataset.t = a.textContent); a.classList.add('ok'); a.textContent = 'Added \u2713';
        clearTimeout(t0); t0 = setTimeout(() => { a.textContent = orig; a.classList.remove('ok'); }, 1700);
        toast('Added to your cart', 'View cart', () => openCart(true));
      }, true);
    }
    gallery(id, name.trim());
  }
  new MutationObserver(enhance).observe(root, { childList: true });
})();
'''

README_ADD = '''
## Mobile UI (client/css/mobile-pro.css, client/js/mobile-pro.js)
- Phone layout order, product rails, the product-page gallery and the fixed buy bar live in these two files.
- Product photos come from `/api/photos`; the gallery shows every `p{id}.jpg` and `p{id}-2..4.jpg` that exists.
- Edit in `client/`, then run `npm run build`.
'''

for need in ('client/manifest.json', 'scripts/build.js', 'scripts/check.js', 'public/index.html', 'client/js/pdp.js'):
    if not os.path.exists(need): sys.exit('Missing ' + need + '. Run this from the mehrana folder after the earlier optimiser and stage scripts.')
man = json.loads(read('client/manifest.json'))
if 'mobile-pro.css' in man['css']: sys.exit('Mobile UI upgrade is already applied. Nothing was changed.')

BK = tempfile.mkdtemp(prefix='mehrana_mobilepro_')
shutil.copytree('client', os.path.join(BK, 'client'))
for f in ('public/index.html', 'public/policies.html', 'README.md'):
    if os.path.exists(f): os.makedirs(os.path.join(BK, os.path.dirname(f)), exist_ok=True); shutil.copy2(f, os.path.join(BK, f))
say('Backup saved: ' + BK)

def rollback(why):
    say('\nROLLING BACK: ' + why)
    shutil.rmtree('client'); shutil.copytree(os.path.join(BK, 'client'), 'client')
    for f in ('public/index.html', 'public/policies.html', 'README.md'):
        if os.path.exists(os.path.join(BK, f)): shutil.copy2(os.path.join(BK, f), f)
    run('node scripts/build.js'); say('Your previous files are restored and rebuilt.'); sys.exit(1)

try:
    say('1/4 Adding files')
    write('client/css/mobile-pro.css', CSS); write('client/js/mobile-pro.js', JS)
    man['css'].append('mobile-pro.css'); man['js'].append('mobile-pro.js'); write('client/manifest.json', json.dumps(man, indent=2))
    if os.path.exists('README.md') and 'Mobile UI' not in read('README.md'): write('README.md', read('README.md').rstrip('\n') + '\n' + README_ADD)
    say('2/4 Building')
    rc, out = run('node scripts/build.js'); say('      ' + (out.splitlines()[-1] if out else 'built'))
    if rc != 0: raise RuntimeError('build failed:\n' + out)
    if run('node --check client/js/mobile-pro.js')[0] != 0: raise RuntimeError('syntax error in mobile-pro.js')
    built = ''.join(read('public/assets/' + f) for f in os.listdir('public/assets') if f.endswith('.css'))
    if '.mp-toast' not in built or '.gal-track' not in built: raise RuntimeError('the new styles are missing from the built stylesheet')
    say('3/4 Self-test')
    rc, out = run('node scripts/check.js'); say(out)
    if rc != 0: raise RuntimeError('the route self-test failed')
except SystemExit: raise
except Exception as e: rollback(str(e))

say('4/4 Version history')
if shutil.which('git') and os.path.exists('.git'): run('git add -A'); run('git -c user.name=Mehrana -c user.email=owner@localhost commit -qm "Mobile UI upgrade"')
say('\nDONE. Restart:  npm start   then hard-refresh (Ctrl+Shift+R); on your phone close the tab and reopen it.')