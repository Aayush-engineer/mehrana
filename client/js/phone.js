(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAMES = { 'wall-clocks': 'Wall Clocks', 'table-clocks': 'Table Clocks', furniture: 'Furniture', handicrafts: 'Handicrafts', 'home-decor': 'Home Décor', bajots: 'Traditional Bajots', clocks: 'Wall Clocks' };
  const probe = n => new Promise(ok => { const i = new Image(); i.onload = () => ok(i.src); i.onerror = () => ok(null); i.src = '/img/' + n + '.jpg'; });

  // Menu: chat and WhatsApp live here now that the floating button is hidden on phones
  const mm = $('.mm');
  if (mm) {
    const wa = typeof WHATSAPP !== 'undefined' ? WHATSAPP : '';
    mm.insertAdjacentHTML('beforeend', `<p class="mm-sub">Help</p>
      <button type="button" class="mm-act" id="mmChat">Chat with us</button>
      <a href="https://wa.me/${wa}?text=${encodeURIComponent('Hello Mehrana')}" target="_blank" rel="noopener">WhatsApp</a>`);
    $('#mmChat').onclick = () => { const x = $('#mmClose'); if (x) x.click(); setTimeout(() => { const f = $('#botFab'); if (f) f.click(); }, 150); };
  }

  const hero = $('#top'); if (!hero) return;
  fetch('/api/products').then(r => r.json()).then(async list => {
    const found = (await Promise.all(list.map(async p => ({ p, u: await probe('p' + p.id) })))).filter(x => x.u);
    if (!found.length) return;

    // Slides: one piece from each category first, then more up to five
    const seen = new Set(), slides = [];
    found.forEach(x => { if (!seen.has(x.p.category)) { seen.add(x.p.category); slides.push(x); } });
    found.forEach(x => { if (slides.length < 5 && !slides.includes(x)) slides.push(x); });
    const strip = document.createElement('div');
    strip.className = 'ph-slides';
    strip.innerHTML = slides.slice(0, 5).map(({ p, u }) => `<button type="button" class="ph-s" data-go="${p.id}" style="background-image:url('${u}')" aria-label="View ${esc(p.name)}">
      <span class="ph-n"><b>${esc(p.name)}</b><i>${inr(p.price)}</i></span></button>`).join('');
    hero.prepend(strip);

    // Category photo tiles
    const tiles = [...seen].map(c => {
      const first = found.find(x => x.p.category === c);
      return `<a class="ph-c" href="#shop" data-c="${esc(c)}" style="background-image:url('${first.u}')"><span>${esc(NAMES[c] || c)}</span></a>`;
    }).join('');
    const cats = document.createElement('div');
    cats.className = 'ph-cats'; cats.innerHTML = tiles;
    hero.after(cats);
  }).catch(() => {});
})();