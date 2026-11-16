(function () {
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
