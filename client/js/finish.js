(function () {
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
