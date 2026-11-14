(function () {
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
