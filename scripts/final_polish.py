#!/usr/bin/env python3
"""Mehrana final UI polish. Backs up first; restores everything if the build or self-test fails."""
import json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
say = lambda m='': print(m, flush=True)
read = lambda p: open(p, encoding='utf8').read()
def write(p, t):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True); open(p, 'w', encoding='utf8').write(t)
def run(c):
    r = subprocess.run(c, shell=True, capture_output=True, text=True); return r.returncode, (r.stdout + r.stderr).strip()

CSS = r'''/* Final polish: first-screen fit, hover and press feedback, strip layouts */
:root{--hdr:56px;--ease:cubic-bezier(.2,.7,.2,1)}
html{scroll-padding-top:calc(var(--hdr) + env(safe-area-inset-top,0px) + 8px)}

/* Buttons and links: smooth colour changes, small press feedback */
.btn,.btn2,.cart-btn,.si-hbtn,.saved-btn,.filters button,.chip,.more,.lnk{transition:background-color .25s ease,color .25s ease,border-color .25s ease,box-shadow .25s ease,transform .15s var(--ease)}
.btn:active,.btn2:active,.cart-btn:active{transform:scale(.98)}
.dd-menu a{transition:background-color .2s,color .2s}
.dd-menu a:hover{background:var(--sand2)}

/* Hearts */
@keyframes mpop{40%{transform:scale(1.3)}}
@media(prefers-reduced-motion:no-preference){
  .pop{animation:mpop .35s var(--ease)}
  .bs-grid,.mh-track,.gal-track,.ph-slides,.trust{scroll-behavior:smooth}
}

/* Hover effects only for devices that can hover; touch screens never get stuck hover states */
@media(hover:hover) and (pointer:fine){
  .card h3,.bs h3{transition:color .25s}
  .card:hover h3,.bs:hover h3{color:var(--lac)}
  .more:hover{border-bottom-color:var(--night)}
}
@media(hover:none){
  .card:hover .thumb,.card:hover .alt2,.cat:hover .cat-img{transform:none!important}
  .card:hover{box-shadow:none}
}

/* Desktop */
@media(min-width:901px){
  .nav-l>a,.nav-l .dd>a{display:inline-block;padding:.45rem 0;background-image:linear-gradient(var(--gold),var(--gold));background-repeat:no-repeat;background-position:left calc(100% - .15rem);background-size:0 1px;transition:background-size .3s var(--ease),color .2s}
  .nav-l>a:hover,.nav-l>a.on,.nav-l .dd>a:hover,.nav-l .dd>a.on,.nav-l .dd:focus-within>a{background-size:100% 1px}
  .hero{gap:clamp(2rem,4vw,4rem)}
  .hero-text{padding-block:clamp(3rem,8vh,5.5rem)}
  .hero h1{line-height:1.08;text-wrap:balance}
  .hero-mosaic{gap:1rem;height:clamp(420px,64vh,620px);min-height:0}
  .hm{background-position:center 40%}
  .sec-head{margin-bottom:clamp(1.4rem,3vw,2.4rem)}
}

/* Mobile and tablet */
@media(max-width:900px){
  html{scroll-padding-bottom:calc(var(--bb,60px) + env(safe-area-inset-bottom,0px) + 8px)}
  /* Carousel height leaves room for the headline and button above the bottom bar */
  .mh-s{max-height:clamp(200px,calc(100vh - var(--hdr) - var(--bb,60px) - env(safe-area-inset-bottom,0px) - 245px),72vh)}
  @supports(height:1svh){.mh-s{max-height:clamp(200px,calc(100svh - var(--hdr) - var(--bb,60px) - env(safe-area-inset-bottom,0px) - 245px),72svh)}}
  @media(orientation:landscape) and (max-height:520px){.mh-s{aspect-ratio:16/9;max-height:none}}
  .bb a::before{content:"";position:absolute;top:0;left:30%;right:30%;height:2px;background:var(--gold);transform:scaleX(0);transition:transform .3s var(--ease)}
  .bb a.on::before{transform:scaleX(1)}
  .bb a,.bb button{transition:color .25s}
}

/* Craftsmanship strip: 2x2 on tablets, swipe row on phones */
@media(min-width:601px) and (max-width:900px){
  body .trust{display:grid!important;grid-template-columns:1fr 1fr;padding:1rem var(--pad)}
  body .trust p{display:block}
  body .trust>div:nth-child(n){padding:1rem!important;border:0!important;text-align:left!important}
  body .trust>div:nth-child(even){border-left:1px solid rgba(189,150,73,.3)!important}
  body .trust>div:nth-child(n+3){border-top:1px solid rgba(189,150,73,.3)!important}
}
@media(max-width:600px){
  body .trust{display:flex!important;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding:0 0 0 var(--pad)}
  body .trust::-webkit-scrollbar{display:none}
  body .trust>div:nth-child(n){flex:0 0 min(72vw,260px);scroll-snap-align:start;margin-right:1.1rem;padding:1.1rem 1.1rem 1.1rem 0!important;text-align:left!important;border:0!important;border-right:1px solid rgba(189,150,73,.3)!important}
  body .trust>div:last-child{border-right:0!important;margin-right:var(--pad)}
  body .trust h3{font-size:1.05rem;margin:0 0 .25rem}
  body .trust p{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:.82rem;line-height:1.45}
}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
'''

JS = r'''(function () {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;

  // Measure the sticky header so anchor jumps and the mobile hero clear it exactly
  const nav = $('.nav');
  if (nav) {
    const set = () => document.documentElement.style.setProperty('--hdr', nav.offsetHeight + 'px');
    set(); if ('ResizeObserver' in window) new ResizeObserver(set).observe(nav); else addEventListener('resize', set);
  }

  // Desktop navigation: highlight the section being read
  const map = $$('.nav-l a[href^="#"]').filter(a => a.getAttribute('href').length > 1 && !a.closest('.dd-menu'))
    .map(a => ({ a, el: $(a.getAttribute('href')) })).filter(x => x.el);
  function active() {
    let cur = null;
    map.forEach(x => { const r = x.el.getBoundingClientRect(); if (r.top < innerHeight * .45 && r.bottom > innerHeight * .25) cur = x.a; });
    map.forEach(x => { const on = x.a === cur; x.a.classList.toggle('on', on); on ? x.a.setAttribute('aria-current', 'location') : x.a.removeAttribute('aria-current'); });
  }
  let raf; addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(active); }, { passive: true }); active();

  // Wishlist hearts: a small pop whenever one is tapped
  document.addEventListener('click', e => {
    const h = e.target.closest('.heart,.heart2,#pdpWish,.buy-w');
    if (!h || reduce) return;
    h.classList.remove('pop'); void h.offsetWidth; h.classList.add('pop'); setTimeout(() => h.classList.remove('pop'), 420);
  }, true);

  // A quiet reveal for the lower sections, only for blocks that start below the fold
  if (!reduce && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .1, rootMargin: '0px 0px -6% 0px' });
    const mark = () => $$('#custom .custom-text,#custom form,#bulk .bulk-left,#bulk form,#insta .ig-grid,#craft .split-photo,#story .split-photo').forEach(el => {
      if (el.dataset.rv || el.getBoundingClientRect().top < innerHeight) return;
      el.dataset.rv = 1; el.classList.add('rv'); io.observe(el);
    });
    mark(); [800, 2000, 3500].forEach(t => setTimeout(mark, t));
  }
})();
'''

for need in ('client/manifest.json', 'scripts/build.js', 'scripts/check.js', 'client/css', 'client/js'):
    if not os.path.exists(need): sys.exit('Missing ' + need + '. Run this from the mehrana folder after the earlier scripts.')
man = json.loads(read('client/manifest.json'))
if 'finish.css' in man['css']: sys.exit('The final polish is already applied. Nothing was changed.')

BK = tempfile.mkdtemp(prefix='mehrana_finish_')
shutil.copytree('client', os.path.join(BK, 'client'))
if os.path.exists('README.md'): shutil.copy2('README.md', os.path.join(BK, 'README.md'))
say('Backup saved: ' + BK)

def rollback(why):
    say('\nROLLING BACK: ' + why)
    shutil.rmtree('client'); shutil.copytree(os.path.join(BK, 'client'), 'client')
    if os.path.exists(os.path.join(BK, 'README.md')): shutil.copy2(os.path.join(BK, 'README.md'), 'README.md')
    run('node scripts/build.js'); say('Your previous files are restored and rebuilt.'); sys.exit(1)

try:
    say('1/3 Adding styles and script (loaded last, so they refine the earlier ones)')
    write('client/css/finish.css', CSS); write('client/js/finish.js', JS)
    man['css'].append('finish.css'); man['js'].append('finish.js'); write('client/manifest.json', json.dumps(man, indent=2))
    if os.path.exists('README.md') and 'finish.css' not in read('README.md'):
        write('README.md', read('README.md').rstrip('\n') + '\n\n## Final polish (client/css/finish.css, client/js/finish.js)\n- Loaded last. It sizes the mobile hero from the measured header and bottom bar, switches hover effects to mouse-only, and lays out the craftsmanship strip (2x2 on tablets, swipe row on phones).\n')
    say('2/3 Build and self-test')
    rc, out = run('node scripts/build.js'); say('      ' + (out.splitlines()[-1] if out else 'built'))
    if rc != 0: raise RuntimeError('build failed:\n' + out)
    if run('node --check client/js/finish.js')[0] != 0: raise RuntimeError('syntax error in finish.js')
    built = ''.join(read('public/assets/' + f) for f in os.listdir('public/assets') if f.endswith('.css'))
    if 'mpop' not in built: raise RuntimeError('the new styles are missing from the built stylesheet')
    rc, out = run('node scripts/check.js'); say(out)
    if rc != 0: raise RuntimeError('the route self-test failed')
except SystemExit: raise
except Exception as e: rollback(str(e))

say('3/3 Version history')
if shutil.which('git') and os.path.exists('.git'): run('git add -A'); run('git -c user.name=Mehrana -c user.email=owner@localhost commit -qm "Final UI polish"')
say('\nDONE. No restart needed (only front-end files changed). Hard-refresh with Ctrl+Shift+R; on your phone close the tab and reopen it.')