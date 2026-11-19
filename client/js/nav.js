(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAMES = { 'wall-clocks': 'Wall Clocks', 'table-clocks': 'Table Clocks', furniture: 'Furniture', handicrafts: 'Handicrafts', 'home-decor': 'Home Décor', bajots: 'Traditional Bajots', clocks: 'Wall Clocks' };
  const getJ = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const navl = $('.nav-l'), shopDd = navl && navl.querySelector('.dd');
  if (!shopDd) return;
  const ctrls = [];

  // Hover or focus opens a panel, Escape or leaving closes it; a short delay lets the pointer cross the gap
  function menu(box, build) {
    const a = box.querySelector(':scope > a'), p = box.querySelector(':scope > .mega'); if (!a || !p) return;
    let t, built = false;
    a.setAttribute('aria-haspopup', 'true'); a.setAttribute('aria-expanded', 'false');
    const shut = d => { clearTimeout(t); const run = () => { p.classList.remove('open'); a.setAttribute('aria-expanded', 'false'); }; d ? (t = setTimeout(run, d)) : run(); };
    const open = () => { clearTimeout(t); ctrls.forEach(c => c.box !== box && c.shut(0)); if (!built) { built = true; build(p); } p.classList.add('open'); a.setAttribute('aria-expanded', 'true'); };
    box.addEventListener('mouseenter', open); box.addEventListener('mouseleave', () => shut(140)); box.addEventListener('focusin', open);
    box.addEventListener('focusout', e => { if (!box.contains(e.relatedTarget)) shut(0); });
    box.addEventListener('keydown', e => { if (e.key === 'Escape') { shut(0); a.focus(); } });
    p.addEventListener('click', e => { if (e.target.closest('a')) shut(0); });
    ctrls.push({ box, shut });
  }

  // Shop: categories with counts, and photo cards
  shopDd.insertAdjacentHTML('beforeend', '<div class="mega mega-s" role="region" aria-label="Shop"></div>');
  menu(shopDd, p => {
    p.innerHTML = '<div class="mega-in"><p class="mega-e">Loading\u2026</p></div>';
    Promise.all([getJ('/api/products'), getJ('/api/photos')]).then(([prods, ph]) => {
      ph = ph || {}; const site = ph._site || {}, cats = [];
      (prods || []).forEach(x => {
        let c = cats.find(k => k.key === x.category); if (!c) cats.push(c = { key: x.category, n: 0, img: site['cat-' + x.category] || null });
        c.n++; if (!c.img && (ph[x.id] || [])[0]) c.img = ph[x.id][0];
      });
      if (!cats.length) { p.innerHTML = '<div class="mega-in"><p class="mega-e">No pieces yet.</p></div>'; return; }
      p.innerHTML = '<div class="mega-in"><div class="mega-l"><p class="eyebrow">Shop</p><ul>' +
        cats.map(c => '<li><a href="#shop" data-c="' + esc(c.key) + '">' + esc(NAMES[c.key] || c.key) + '<small>' + c.n + '</small></a></li>').join('') +
        '</ul><a class="mega-x" href="#shop" data-c="all">View all pieces</a><a class="mega-x" href="#custom">Made to your size</a><a class="mega-x" href="#bulk">Bulk and gifting</a></div>' +
        '<div class="mega-g">' + cats.slice(0, 4).map(c => '<a class="mega-c" href="#shop" data-c="' + esc(c.key) + '"><span class="mega-im"><i' + (c.img ? ' style="background-image:url(' + esc(c.img) + ')"' : '') +
          '></i></span><b>' + esc(NAMES[c.key] || c.key) + '</b><small>' + c.n + (c.n > 1 ? ' pieces' : ' piece') + '</small></a>').join('') + '</div></div>';
    });
  });

  // Heritage: the brand pages (draft pages appear only while the server is not in production)
  getJ('/api/pages').then(pages => {
    if (!Array.isArray(pages) || !pages.length) return;
    navl.querySelectorAll('a[href="#story"],a[href="#art"]').forEach(a => a.remove());
    const h = document.createElement('div'); h.className = 'dd dd-h';
    h.innerHTML = '<a href="/' + esc(pages[0].slug) + '">Heritage</a><div class="mega mega-h" role="region" aria-label="Heritage"></div>';
    shopDd.after(h);
    menu(h, p => {
      p.innerHTML = '<div class="mega-in"><div class="hl">' + pages.map(x => '<a href="/' + esc(x.slug) + '"><b>' + esc(x.title) + (x.status === 'draft' ? ' <em>Draft</em>' : '') + '</b><span>' + esc(x.blurb) + '</span></a>').join('') + '</div></div>';
    });
    const mm = $('.mm');
    if (mm) {
      const html = '<p class="mm-sub">Heritage</p>' + pages.map(x => '<a href="/' + esc(x.slug) + '">' + esc(x.title) + '</a>').join('');
      const acct = [...mm.querySelectorAll('.mm-sub')].find(x => /account/i.test(x.textContent));
      acct ? acct.insertAdjacentHTML('beforebegin', html) : mm.insertAdjacentHTML('beforeend', html);
    }
  });
})();
