(function () {
  const INSTAGRAM_URL = 'https://www.instagram.com/mehrana.jodhpur/';
  const INSTAGRAM_HANDLE = '@mehrana.jodhpur';
  const REVIEWS = [];                // real reviews only: { name:'', city:'', rating:5, text:'', product:'' }

  const q = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const img = (u, ok, no) => { const i = new Image(); i.onload = () => ok(u); if (no) i.onerror = no; i.src = u; };
  const setBg = (el, u) => { el.style.backgroundImage = `url("${u}")`; el.classList.add('has-img'); };

  // Photos by file name. Missing ones keep a plain placeholder.
  document.querySelectorAll('[data-photo]').forEach(el => { if (el.dataset.photo === 'hero1') return el.classList.add('has-img'); img(`/img/${el.dataset.photo}.jpg`, u => setBg(el, u)); });

  document.addEventListener('click', e => {
    const c = e.target.closest('a[data-c]');
    if (c) { const b = q(`#filters button[data-c="${c.dataset.c}"]`); if (b) b.click(); }
    if (e.target.closest('[data-track]')) { e.preventDefault(); const t = document.getElementById('trackLink'); if (t) t.click(); }
    const v = e.target.closest('[data-view]');
    if (v && typeof openQuick === 'function') openQuick(+v.dataset.view);
    const a = e.target.closest('[data-add2]');
    if (a) { const id = +a.dataset.add2, l = cart.find(i => i.id === id); l ? l.qty++ : cart.push({ id, qty: 1 }); save(); openCart(true); }
  });

  const sb = q('#navSearch');
  if (sb) sb.onclick = () => { q('#shop').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => { const s = q('#q'); if (s) s.focus(); }, 500); };

  // Bestsellers: products flagged "bestseller": true, otherwise the first four
  fetch('/api/products').then(r => r.json()).then(list => {
    let pick = list.filter(p => p.bestseller).slice(0, 4);
    const flagged = pick.length > 0;
    if (!flagged) pick = list.slice(0, 4);
    q('#bsTitle').textContent = flagged ? 'Bestsellers' : 'Featured pieces';
    q('#bsEye').textContent = flagged ? 'Most loved' : 'Our collection';
    q('#bsGrid').innerHTML = pick.map(p => `<article class="bs">
      <button class="bs-img" type="button" data-view="${p.id}" aria-label="View ${esc(p.name)}"></button>
      <h3>${esc(p.name)}</h3><span class="price">${inr(p.price)}</span>
      <button class="btn dark" type="button" data-add2="${p.id}" style="width:100%">Add to cart</button></article>`).join('');
    document.querySelectorAll('.bs-img').forEach(el => img(`/img/p${el.dataset.view}.jpg`, u => setBg(el, u)));
  }).catch(() => {});

  // Reviews: shows real reviews only
  q('#rvGrid').innerHTML = REVIEWS.length ? REVIEWS.map(r => `<div class="rev"><div class="st" aria-label="${+r.rating} out of 5">${'★'.repeat(Math.min(5, Math.max(1, +r.rating || 5)))}</div>
    <p>${esc(r.text)}</p><small>${esc(r.name)}${r.city ? ', ' + esc(r.city) : ''}${r.product ? ' · ' + esc(r.product) : ''}</small></div>`).join('')
    : `<div class="rev-empty"><p>We are collecting reviews from our first customers. Bought from Mehrana? <a href="https://wa.me/${typeof WHATSAPP !== 'undefined' ? WHATSAPP : ''}?text=${encodeURIComponent('Hello Mehrana, I would like to share a review.')}" target="_blank" rel="noopener">Share yours on WhatsApp</a>.</p></div>`;

  // Instagram gallery: appears only when ig1.jpg onwards exist
  const ig = q('#igGrid'); let shown = 0;
  for (let n = 1; n <= 6; n++) img(`/img/ig${n}.jpg`, u => {
    const a = document.createElement('a'); a.style.backgroundImage = `url("${u}")`; a.setAttribute('aria-label', 'Instagram photo ' + n);
    if (INSTAGRAM_URL) { a.href = INSTAGRAM_URL; a.target = '_blank'; a.rel = 'noopener'; }
    ig.append(a); if (!shown++) q('#insta').hidden = false;
  });
  if (INSTAGRAM_URL) { const f = q('#igFollow'); f.href = INSTAGRAM_URL; f.textContent = 'Follow ' + INSTAGRAM_HANDLE; f.hidden = false; }
})();