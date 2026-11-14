(function () {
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
