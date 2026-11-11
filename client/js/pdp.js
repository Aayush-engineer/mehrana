(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // EDIT: care text per category, and shipping and returns wording, so they match your real policies
  const CARE = {
    'wall-clocks': 'Dust with a soft dry brush. Avoid water and harsh cleaners on painted, enamelled or brass faces.', 'table-clocks': 'Dust with a soft dry brush. Keep on a dry, stable surface away from water.', 'home-decor': 'Dust gently with a soft dry cloth. Keep away from damp and direct sun.', bajots: 'Wipe with a soft dry cloth. Keep away from standing water and strong sun.',
    furniture: 'Wipe with a soft dry cloth. Keep away from standing water and strong direct sun. Polish lightly once or twice a year.',
    clocks: 'Dust with a soft dry brush. Avoid water and harsh cleaners on painted or enamelled faces.',
    handicrafts: 'Dust gently with a soft cloth. Keep brass, leather and mirror work dry.'
  };
  const SHIP = 'Estimated delivery is shown above once you enter your pincode. Read our full shipping and returns policy before ordering.';
  let list = [], cur = null;
  const root = document.createElement('div'); root.className = 'pdp'; root.id = 'pdp'; root.hidden = true; document.body.append(root);

  const probe = n => new Promise(ok => { const i = new Image(); i.onload = () => ok(i.src); i.onerror = () => ok(null); i.src = `/img/${n}.jpg`; });
  const recent = () => { try { return JSON.parse(localStorage.getItem('mehrana-recent') || '[]'); } catch { return []; } };
  const bg = u => u ? `background-image:url('${u}')` : '';

  fetch('/api/products').then(r => r.json()).then(l => { list = l; route(); });
  addEventListener('hashchange', route);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !root.hidden) closePdp(); });

  // Open the product page instead of the pop-up
  document.addEventListener('click', e => {
    if (e.target.closest('#pdp') && !e.target.closest('[data-go]')) return;
    const t = e.target.closest('.card .thumb,.card h3,[data-view],.bs-img,.hc,[data-go]');
    if (!t || e.target.closest('.heart')) return;
    const id = t.dataset.go || t.dataset.view || (t.closest('.card') && t.closest('.card').querySelector('[data-add]').dataset.add);
    if (!id) return;
    e.preventDefault(); e.stopPropagation(); location.hash = 'product-' + id;
  }, true);

  function closePdp() { history.pushState(null, '', location.pathname + location.search); route(); }
  function route() {
    const m = /^#product-(\d+)$/.exec(location.hash);
    if (!m || !list.length) { root.hidden = true; if (!document.querySelector('.fx-modal:not([hidden])')) document.body.style.overflow = ''; return; }
    show(+m[1]);
  }

  async function show(id) {
    const p = list.find(x => x.id === id);
    if (!p) return closePdp();
    cur = id;
    const r = [id, ...recent().filter(x => x !== id)].slice(0, 8);
    try { localStorage.setItem('mehrana-recent', JSON.stringify(r)); } catch {}
    const imgs = (await Promise.all([`p${id}`, `p${id}-2`, `p${id}-3`, `p${id}-4`].map(probe))).filter(Boolean);
    if (cur !== id) return;
    const rows = [['Dimensions', p.dimensions], ['Material', p.material], ['Finish', p.finish], ['Made in', p.madeIn || 'Jodhpur, Rajasthan'], ['Weight', p.weight], ['Time to make', p.makeTime], ['Usage', p.usage]].filter(x => x[1]);
    const same = list.filter(x => x.category === p.category && x.id !== id), others = list.filter(x => x.category !== p.category);
    const rel = [...same, ...others].slice(0, 4);
    const seen = recent().filter(x => x !== id).map(x => list.find(y => y.id === x)).filter(Boolean).slice(0, 4);
    const card = q => `<button type="button" data-go="${q.id}"><span class="ri" data-ph="${q.id}"></span><b>${esc(q.name)}</b><span class="pr">${inr(q.price)}</span></button>`;
    const sold = !!p.soldOut;
    root.innerHTML = `<div class="pdp-bar"><button type="button" id="pdpBack">&larr; Back to shop</button><span class="logo">Mehrana</span><span style="width:90px"></span></div>
    <div class="pdp-main"><div><div class="pz" id="pz" style="${bg(imgs[0])}">${imgs.length ? '' : 'Photograph coming soon'}</div>
      ${imgs.length > 1 ? `<div class="pth">${imgs.map((u, i) => `<button type="button" data-u="${u}" class="${i ? '' : 'on'}" style="${bg(u)}" aria-label="Photo ${i + 1}"></button>`).join('')}</div>` : ''}</div>
    <div class="pi"><p class="eyebrow">${esc(String(p.category).replace(/-/g, ' '))}</p><h1>${esc(p.name)}</h1><p class="muted">${esc(p.tag || '')}</p>
      <p class="pp">${inr(p.price)}</p><p class="pav ${sold ? 'no' : ''}">${sold ? 'Currently sold out' : 'Available to order'}</p>
      ${rows.length ? `<table class="spec">${rows.map(x => `<tr><th>${x[0]}</th><td>${esc(x[1])}</td></tr>`).join('')}</table>` : ''}
      <div class="pbtns"><button class="btn dark" id="pdpAdd" type="button" ${sold ? 'disabled' : ''}>${sold ? 'Sold out' : 'Add to cart'}</button>
        <button class="btn2 ghost" id="pdpWish" type="button" style="color:var(--night);border-color:var(--night);margin:0">${typeof wish !== 'undefined' && wish.includes(id) ? '♥ Saved' : '♡ Save'}</button></div>
      <div class="pdel"><input id="pdpPin" inputmode="numeric" maxlength="6" placeholder="Pincode for delivery estimate" aria-label="Pincode"><button class="btn dark" id="pdpPinBtn" type="button">Check</button></div>
      <p class="muted" id="pdpPinMsg" role="status"></p>
      ${p.story ? `<details open><summary>The story of this piece</summary><p>${esc(p.story)}</p></details>` : ''}
      <details><summary>Care instructions</summary><p>${esc(p.care || CARE[p.category] || '')}</p></details>
      <details><summary>Shipping and returns</summary><p>${SHIP} <a href="/policies.html">Policies</a></p></details>
      <a class="wa-link" target="_blank" rel="noopener" href="https://wa.me/${typeof WHATSAPP !== 'undefined' ? WHATSAPP : ''}?text=${encodeURIComponent('Hello Mehrana, I am interested in: ' + p.name)}">Ask about this piece on WhatsApp</a></div></div>
    <div class="pdp-rel"><h2>You may also like</h2><div class="rl">${rel.map(card).join('')}</div>${seen.length ? `<h2>Recently viewed</h2><div class="rl">${seen.map(card).join('')}</div>` : ''}</div>`;
    root.hidden = false; root.scrollTop = 0; document.body.style.overflow = 'hidden';
    root.querySelectorAll('[data-ph]').forEach(el => probe('p' + el.dataset.ph).then(u => { if (u) el.style.backgroundImage = `url('${u}')`; }));
    const z = root.querySelector('#pz');
    z.onmousemove = e => { if (!imgs.length || innerWidth < 900) return; const b = z.getBoundingClientRect(); z.classList.add('zoom'); z.style.backgroundPosition = `${(e.clientX - b.left) / b.width * 100}% ${(e.clientY - b.top) / b.height * 100}%`; };
    z.onmouseleave = () => { z.classList.remove('zoom'); z.style.backgroundPosition = 'center'; };
    root.querySelectorAll('.pth button').forEach(b => b.onclick = () => { z.style.backgroundImage = `url('${b.dataset.u}')`; root.querySelectorAll('.pth button').forEach(x => x.classList.toggle('on', x === b)); });
    root.querySelector('#pdpBack').onclick = closePdp;
    root.querySelector('#pdpAdd').onclick = () => { const l = cart.find(i => i.id === id); l ? l.qty++ : cart.push({ id, qty: 1 }); save(); openCart(true); };
    root.querySelector('#pdpWish').onclick = e => { if (typeof toggleWish === 'function') { toggleWish(id); e.target.textContent = wish.includes(id) ? '♥ Saved' : '♡ Save'; } };
    root.querySelector('#pdpPinBtn').onclick = async () => {
      const m = root.querySelector('#pdpPinMsg'); m.textContent = 'Checking…';
      try { const rr = await fetch(`/api/delivery/${encodeURIComponent(root.querySelector('#pdpPin').value.trim())}?category=${p.category}`); const d = await rr.json(); m.textContent = rr.ok ? d.text : d.error; }
      catch { m.textContent = 'Could not check right now.'; }
    };
  }

  // Cart: delivery, payment and returns, stated plainly
  const tot = document.querySelector('#drawer .total');
  if (tot) tot.insertAdjacentHTML('afterend', `<p class="cart-note">Free delivery above ${inr(typeof FREE_SHIP !== 'undefined' ? FREE_SHIP : 10000)}. Pay by card, UPI or cash on delivery. Read our <a href="/policies.html#shipping">shipping</a> and <a href="/policies.html#returns">returns</a> policies.</p>`);
})();