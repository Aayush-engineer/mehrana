#!/usr/bin/env python3
"""Mehrana motion system. Backs up first; restores everything if the build or self-test fails."""
import json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
say = lambda m='': print(m, flush=True)
read = lambda p: open(p, encoding='utf8').read()
def write(p, t):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True); open(p, 'w', encoding='utf8').write(t)
def run(c):
    r = subprocess.run(c, shell=True, capture_output=True, text=True); return r.returncode, (r.stdout + r.stderr).strip()

def delays(sel, step, n, start=0):
    return ''.join(sel.replace('N', str(i)) + '{animation-delay:' + format(start + (i - 1) * step, '.2f') + 's}\n' for i in range(2, n + 1))

CSS = r'''/* Motion system. One easing, three speeds. Everything is inside no-preference, so reduce-motion visitors get a still site. */
:root{--m-ease:cubic-bezier(.22,.61,.36,1)}
@media(prefers-reduced-motion:no-preference){
@keyframes m-up{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@keyframes m-fade{from{opacity:0}to{opacity:1}}
@keyframes m-settle{from{transform:scale(1.06)}to{transform:scale(1)}}
@keyframes m-img{from{opacity:.35}to{opacity:1}}

/* Hero: gentle sequence on first load (CSS only, so there is no flash and nothing hidden if scripts fail) */
.hero .hero-text>.kicker{animation:m-up .8s var(--m-ease) both}
.hero .hero-text>h1{animation:m-up .9s .08s var(--m-ease) both}
.hero .hero-text>p:not(.kicker){animation:m-up .9s .18s var(--m-ease) both}
.hero .hero-text>.btn{animation:m-up .9s .3s var(--m-ease) both}
.hero .hero-text>.lnk{animation:m-up .9s .4s var(--m-ease) both}
.hero .hm{animation:m-up .9s .15s var(--m-ease) both}
.hero .hm:nth-child(2){animation-delay:.3s}
.hero .hm:nth-child(3){animation-delay:.45s}
.mh{animation:m-fade .6s ease both}
.mh .mh-s:first-child img{animation:m-settle 1.4s var(--m-ease) both}

/* Photos ease in as they load */
.thumb.has-img,.bs-img.has-img,.cat-img.has-img,.art-ph.has-img,.split-photo.has-img{animation:m-img .5s ease both}

/* Scroll reveal (classes are added by motion.js only to blocks below the fold) */
.m-rv{opacity:0;transform:translateY(18px);transition:opacity .7s var(--m-ease),transform .7s var(--m-ease)}
.m-rv.m-in{opacity:1;transform:none}

/* Filter and sort: new cards rise in sequence */
#grid.m-swap .card{animation:m-up .5s var(--m-ease) both}
__GRID__
/* Cart lines rise in when the drawer opens */
.drawer.m-lines .line,.drawer.m-lines .ship{animation:m-up .4s var(--m-ease) both}
__LINES__
/* Mobile menu links rise in when it opens */
.mm.open a,.mm.open .mm-act{animation:m-up .4s .12s var(--m-ease) both}
__MENU__
/* Product page enters softly */
.pdp:not([hidden]){animation:m-up .35s var(--m-ease)}

/* Flying photo (mobile product page add to cart) */
.m-fly{position:fixed;z-index:70;pointer-events:none;background:#EEE6D4 center/cover no-repeat;box-shadow:0 8px 24px rgba(18,31,59,.25);will-change:transform,opacity}

/* Desktop: gold fill sweeps across the hero button */
@media(hover:hover) and (pointer:fine){
  .hero .hero-text>.btn.dark{background-image:linear-gradient(var(--gold),var(--gold));background-repeat:no-repeat;background-size:0% 100%;transition:background-size .45s var(--m-ease),color .3s}
  .hero .hero-text>.btn.dark:hover{background-size:100% 100%;color:var(--night)}
}
}
'''
CSS = (CSS.replace('__GRID__', delays('#grid.m-swap .card:nth-child(N)', .05, 8))
          .replace('__LINES__', delays('.drawer.m-lines>#cartItems>:nth-child(N)', .05, 6))
          .replace('__MENU__', delays('.mm.open>:nth-child(N)', .03, 14, .12)))

JS = r'''(function () {
  // Quiet motion. Does nothing at all for visitors who ask for reduced motion.
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];

  // 1. Scroll reveal, in small staggered groups
  let io = null;
  if ('IntersectionObserver' in window) io = new IntersectionObserver(es => {
    let i = 0;
    es.forEach(e => {
      if (!e.isIntersecting) return;
      const el = e.target; io.unobserve(el);
      el.style.transitionDelay = Math.min(i++, 5) * 80 + 'ms'; el.classList.add('m-in');
      setTimeout(() => { el.classList.remove('m-rv', 'm-in'); el.style.transitionDelay = ''; }, 1500);
    });
  }, { threshold: .12, rootMargin: '0px 0px -6% 0px' });
  function reveal(els) {
    if (!io) return;
    els.forEach(el => {
      if (el.dataset.rv || el.classList.contains('rv') || el.getBoundingClientRect().top < innerHeight) return;  // already shown, or handled by an older script
      el.dataset.rv = 1; el.classList.add('m-rv'); io.observe(el);
    });
  }
  const BLOCKS = '.sec-head,.shop h2,.cats .cat,.row .bs,.rev,.art figure,.split-text,.split-photo,.trust>div,.jd-card,#custom .custom-text,#custom form,#bulk .bulk-left,#bulk form,#insta .ig-grid,.foot>div';
  const sweep = () => reveal($$(BLOCKS));
  sweep(); [800, 2000, 3500].forEach(t => setTimeout(sweep, t));

  // 2. Collection grid: the first render reveals on scroll; later new cards (filters) rise in sequence
  const grid = $('#grid');
  if (grid) {
    let first = true, t;
    const pulse = () => { grid.classList.remove('m-swap'); void grid.offsetWidth; grid.classList.add('m-swap'); clearTimeout(t); t = setTimeout(() => grid.classList.remove('m-swap'), 1000); };
    const seen = () => {
      const cards = $$('#grid .card'); if (!cards.length) return;
      const fresh = cards.some(c => !c.dataset.seen); cards.forEach(c => { c.dataset.seen = 1; });
      if (!fresh) return;                                   // re-sorting or searching does not re-animate
      if (first) { first = false; reveal(cards); } else pulse();
    };
    new MutationObserver(seen).observe(grid, { childList: true }); seen();
  }

  // 3. Cart drawer: lines rise in when it opens
  const dr = $('#drawer');
  if (dr) { let was = false, t2; new MutationObserver(() => { const on = dr.classList.contains('open'); if (on && !was) { dr.classList.add('m-lines'); clearTimeout(t2); t2 = setTimeout(() => dr.classList.remove('m-lines'), 900); } was = on; }).observe(dr, { attributes: true, attributeFilter: ['class'] }); }

  // 4. Mobile product page: the photo flies into the cart icon (the drawer does not open there, so this is the feedback)
  let flying = 0;
  document.addEventListener('click', e => {
    const b = e.target.closest('.buy-a'); if (!b || b.disabled || /enquire|sold out|added/i.test(b.textContent) || Date.now() - flying < 700) return;
    const src = $('#pdp:not([hidden]) .gal-s') || $('#pdp:not([hidden]) #pz'); if (!src) return;
    let url = src.tagName === 'IMG' ? src.currentSrc : ((getComputedStyle(src).backgroundImage.match(/url\(["']?(.*?)["']?\)/) || [])[1] || '');
    const tgt = [$('#bbCart'), $('.cartb'), $('#openCart')].find(x => x && x.offsetParent !== null); if (!url || !tgt) return;
    flying = Date.now();
    const s = src.getBoundingClientRect(), t = tgt.getBoundingClientRect(), w = 72, h = 90, f = document.createElement('div');
    const x0 = s.left + s.width / 2 - w / 2, y0 = Math.max(8, Math.min(s.top + s.height / 2 - h / 2, innerHeight - h - 8));
    f.className = 'm-fly'; f.style.cssText = 'left:' + x0 + 'px;top:' + y0 + 'px;width:' + w + 'px;height:' + h + 'px;background-image:url("' + url + '")';
    document.body.append(f);
    const dx = t.left + t.width / 2 - (x0 + w / 2), dy = t.top + t.height / 2 - (y0 + h / 2);
    const a = f.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: 'translate(' + dx * .5 + 'px,' + (dy * .3 - 40) + 'px) scale(.7)', opacity: 1, offset: .45 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.12)', opacity: .2 }], { duration: 650, easing: 'cubic-bezier(.5,0,.2,1)' });
    a.onfinish = a.oncancel = () => f.remove();
  }, true);
})();
'''

for need in ('client/manifest.json', 'scripts/build.js', 'scripts/check.js', 'client/css', 'client/js'):
    if not os.path.exists(need): sys.exit('Missing ' + need + '. Run this from the mehrana folder after the earlier scripts.')
man = json.loads(read('client/manifest.json'))
if 'motion.css' in man['css']: sys.exit('The motion system is already applied. Nothing was changed.')

BK = tempfile.mkdtemp(prefix='mehrana_motion_')
shutil.copytree('client', os.path.join(BK, 'client'))
if os.path.exists('README.md'): shutil.copy2('README.md', os.path.join(BK, 'README.md'))
say('Backup saved: ' + BK)

def rollback(why):
    say('\nROLLING BACK: ' + why)
    shutil.rmtree('client'); shutil.copytree(os.path.join(BK, 'client'), 'client')
    if os.path.exists(os.path.join(BK, 'README.md')): shutil.copy2(os.path.join(BK, 'README.md'), 'README.md')
    run('node scripts/build.js'); say('Your previous files are restored and rebuilt.'); sys.exit(1)

try:
    say('1/3 Adding the motion files (loaded last)')
    write('client/css/motion.css', CSS); write('client/js/motion.js', JS)
    man['css'].append('motion.css'); man['js'].append('motion.js'); write('client/manifest.json', json.dumps(man, indent=2))
    if os.path.exists('README.md') and 'motion.css' not in read('README.md'):
        write('README.md', read('README.md').rstrip('\n') + '\n\n## Motion (client/css/motion.css, client/js/motion.js)\n- One easing (`--m-ease`), reveals and hero intro. Everything is inside `prefers-reduced-motion: no-preference`, and the script exits early for reduce-motion visitors. To remove all of it, delete both files from `client/manifest.json` and run `npm run build`.\n')
    say('2/3 Build and self-test')
    rc, out = run('node scripts/build.js'); say('      ' + (out.splitlines()[-1] if out else 'built'))
    if rc != 0: raise RuntimeError('build failed:\n' + out)
    if run('node --check client/js/motion.js')[0] != 0: raise RuntimeError('syntax error in motion.js')
    built = ''.join(read('public/assets/' + f) for f in os.listdir('public/assets') if f.endswith('.css'))
    if 'm-rv' not in built or 'm-settle' not in built: raise RuntimeError('the motion styles are missing from the built stylesheet')
    rc, out = run('node scripts/check.js'); say(out)
    if rc != 0: raise RuntimeError('the route self-test failed')
except SystemExit: raise
except Exception as e: rollback(str(e))

say('3/3 Version history')
if shutil.which('git') and os.path.exists('.git'): run('git add -A'); run('git -c user.name=Mehrana -c user.email=owner@localhost commit -qm "Motion system"')
say('\nDONE. No restart needed. Turn animations on in your system (see the notes), then hard-refresh with Ctrl+Shift+R.')