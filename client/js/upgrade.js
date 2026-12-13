(function () {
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
    if (await fetch('/img/hero1.jpg', { method: 'HEAD' }).then(r => r.ok).catch(() => false)) return;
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
