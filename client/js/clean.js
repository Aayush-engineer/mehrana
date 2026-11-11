(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const GROUPS = [['wall-clocks', 'Wall Clocks'], ['table-clocks', 'Table Clocks'], ['furniture', 'Furniture'], ['handicrafts', 'Handicrafts'], ['home-decor', 'Home Décor'], ['bajots', 'Traditional Bajots']];

  // Header search pill feeds the shop search box
  const nq = document.getElementById('navQ');
  if (nq) {
    const go = () => { const q = document.getElementById('q'); if (q) { q.value = nq.value; q.dispatchEvent(new Event('input')); } };
    nq.addEventListener('input', go);
    nq.addEventListener('keydown', e => { if (e.key === 'Enter') { go(); document.getElementById('shop').scrollIntoView({ behavior: 'smooth' }); } });
  }

  // Product rows by category
  fetch('/api/products').then(r => r.json()).then(list => {
    const card = p => `<article class="bs">
      <button class="bs-img" type="button" data-view="${p.id}" aria-label="View ${esc(p.name)}"></button>
      <h3>${esc(p.name)}</h3><span class="tg">${esc(p.tag || '')}</span><span class="price">${inr(p.price)}</span>
      <button class="btn dark" type="button" data-add2="${p.id}" style="width:100%">Add to cart</button></article>`;
    const host = document.createElement('div');
    host.innerHTML = GROUPS.map(([c, t]) => {
      const items = list.filter(p => p.category === c).slice(0, 4);
      return items.length ? `<section class="sec row" id="${c}-row"><div class="sec-head"><h2>${t}</h2><a class="more" href="#shop" data-c="${c}">View all &rarr;</a></div><div class="bs-grid">${items.map(card).join('')}</div></section>` : '';
    }).join('');
    document.getElementById('categories').before(host);
    host.querySelectorAll('.bs-img').forEach(el => {
      const i = new Image();
      i.onload = () => { el.style.backgroundImage = `url("${i.src}")`; el.classList.add('has-img'); };
      i.src = `/img/p${el.dataset.view}.jpg`;
    });
  }).catch(() => {});
})();