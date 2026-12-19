(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // EDIT: this packaging line must describe how you really pack. You can also set "packaging" per product.
  const PACK = 'Every piece is packed to travel safely: clocks are padded and furniture is crated.';
  const T0 = document.title, meta = document.querySelector('meta[name=description]'), D0 = meta ? meta.content : '';
  let list = [];
  const byId = id => list.find(p => p.id === +id);
  const probe = n => new Promise(ok => { const i = new Image(); i.onload = () => ok(i.src); i.onerror = () => ok(null); i.src = '/img/' + n + '.jpg'; });
  const photo = el => probe('p' + el.dataset.view).then(u => { if (u) { el.style.backgroundImage = `url("${u}")`; el.classList.add('has-img'); } });

  fetch('/api/products').then(r => r.json()).then(l => { list = l; init(); });

  function init() {
    const have = new Set(list.map(p => p.category));
    document.querySelectorAll('#filters button[data-c]').forEach(b => { if (b.dataset.c !== 'all' && !have.has(b.dataset.c)) b.remove(); });
    document.querySelectorAll('.mm a[data-c]').forEach(a => { if (!have.has(a.dataset.c)) a.remove(); });
    document.querySelectorAll('.dd-menu a[data-c]').forEach(a => { if (!have.has(a.dataset.c)) a.remove(); });
    decorate(); rows();
    new MutationObserver(decorate).observe($('#grid'), { childList: true });
  }

  // Cards: availability, material and size, enquiry for made-to-order
  function decorate() {
    document.querySelectorAll('#grid .card').forEach(c => {
      if (c.dataset.id) return;
      const add = c.querySelector('[data-add]'); if (!add) return;
      const p = byId(add.dataset.add); if (!p) return;
      c.dataset.id = p.id; c.classList.add('click');
      const meta = [p.material, p.dimensions].filter(Boolean).join(' · ');
      const sub = c.querySelector('.muted');
      const state = p.soldOut ? ['no', 'Sold out'] : p.madeToOrder ? ['mto', 'Made to order'] : ['', 'Available to order'];
      if (sub) sub.insertAdjacentHTML('afterend', (meta ? `<p class="meta">${esc(meta)}</p>` : '') + `<p class="avl ${state[0]}">${state[1]}</p>`);
      if (p.soldOut) { add.disabled = true; add.textContent = 'Sold out'; delete add.dataset.add; }
      else if (p.madeToOrder) { add.textContent = 'Enquire'; add.dataset.enq = p.id; delete add.dataset.add; }
    });
  }
  document.addEventListener('click', e => {
    const c = e.target.closest('#grid .card');
    if (!c || !c.dataset.id || e.target.closest('button,a,input,select,textarea')) return;
    e.preventDefault(); e.stopPropagation(); location.hash = 'product-' + c.dataset.id;
  }, true);

  // Enquiry for made-to-order pieces goes to the custom order form
  function enquire(p) {
    const bk = $('#pdpBack'); if (bk && $('#pdp') && !$('#pdp').hidden) bk.click();
    const f = $('#enquiry [name=notes]');
    if (f) f.value = `I would like to enquire about: ${p.name} (${inr(p.price)}).\nSize, wood or finish: `;
    setTimeout(() => { const s = $('#custom'); if (s) s.scrollIntoView({ behavior: 'smooth' }); if (f) f.focus({ preventScroll: true }); }, 150);
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-enq]'); if (!b) return;
    e.preventDefault(); e.stopPropagation(); const p = byId(b.dataset.enq); if (p) enquire(p);
  }, true);

  // Home rows built only from products you flag in products.json
  function rows() {
    const card = p => `<article class="bs"><button class="bs-img" type="button" data-view="${p.id}" aria-label="View ${esc(p.name)}"></button>
      <h3>${esc(p.name)}</h3><span class="tg">${esc(p.tag || '')}</span><span class="price">${inr(p.price)}</span>
      ${p.soldOut ? '<button class="btn dark" disabled style="width:100%">Sold out</button>'
        : p.madeToOrder ? `<button class="btn dark" type="button" data-enq="${p.id}" style="width:100%">Enquire</button>`
        : `<button class="btn dark" type="button" data-add2="${p.id}" style="width:100%">Add to cart</button>`}</article>`;
    const defs = [['bestseller', 'Bestsellers', 'Most loved'], ['newArrival', 'New arrivals', 'Just added']];
    const host = document.createElement('div');
    host.innerHTML = defs.map(([k, t, e]) => {
      const it = list.filter(p => p[k]).slice(0, 4);
      return it.length ? `<section class="sec row" id="${k}-row"><div class="sec-head"><div><p class="eyebrow">${e}</p><h2>${t}</h2></div></div><div class="bs-grid" style="--n:${it.length}">${it.map(card).join('')}</div></section>` : '';
    }).join('');
    const shop = $('#shop');
    if (shop && host.children.length) { shop.before(host); host.querySelectorAll('.bs-img').forEach(photo); }
  }

  // Product page extras: made-to-order button, packaging, reviews, page title and structured data
  const root = $('#pdp');
  if (!root) return;
  new MutationObserver(() => {
    const m = /^#product-(\d+)$/.exec(location.hash);
    if (!m || root.hidden || !root.querySelector('.pi') || root.querySelector('.x-pack')) return;
    const p = byId(m[1]); if (p) enhance(p);
  }).observe(root, { childList: true });
  new MutationObserver(() => { if (root.hidden) reset(); }).observe(root, { attributes: true, attributeFilter: ['hidden'] });

  function enhance(p) {
    if (p.madeToOrder && !p.soldOut) {
      const b = root.querySelector('#pdpAdd');
      if (b) { b.textContent = 'Enquire about this piece'; b.onclick = () => enquire(p); }
      const av = root.querySelector('.pav'); if (av) av.textContent = 'Made to order';
    }
    const rv = (p.reviews || []).filter(r => r && r.text);
    const wa = typeof WHATSAPP !== 'undefined' ? WHATSAPP : '';
    const rvHtml = rv.length
      ? rv.map(r => `<p><b>${'★'.repeat(Math.min(5, Math.max(1, +r.rating || 5)))}</b> ${esc(r.text)}<br><small class="muted">${esc(r.name || 'Customer')}${r.city ? ', ' + esc(r.city) : ''}</small></p>`).join('')
      : `<p>No reviews yet for this piece. Bought it? <a href="https://wa.me/${wa}?text=${encodeURIComponent('Hello Mehrana, I would like to review: ' + p.name)}" target="_blank" rel="noopener">Share yours on WhatsApp</a>.</p>`;
    const wl = root.querySelector('.wa-link');
    if (wl) wl.insertAdjacentHTML('beforebegin', `<details class="x-pack"><summary>Packaging</summary><p>${esc(p.packaging || PACK)}</p></details><details><summary>Customer reviews</summary>${rvHtml}</details>`);
    seo(p);
  }
  function seo(p) {
    document.title = p.name + ' | Mehrana';
    if (meta) meta.content = (p.tag ? p.tag + '. ' : '') + p.name + ' from Mehrana, handmade in Jodhpur, Rajasthan.';
    const ld = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.story || p.tag || p.name, brand: { '@type': 'Brand', name: 'Mehrana' },
      offers: { '@type': 'Offer', priceCurrency: 'INR', price: String(p.price), url: location.href, availability: p.soldOut ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock' } };
    probe('p' + p.id).then(u => {
      if (u) ld.image = [location.origin + '/img/p' + p.id + '.jpg'];
      let s = document.getElementById('ld-product');
      if (!s) { s = document.createElement('script'); s.type = 'application/ld+json'; s.id = 'ld-product'; document.head.append(s); }
      if (!root.hidden) s.textContent = JSON.stringify(ld);
    });
  }
  function reset() {
    document.title = T0; if (meta) meta.content = D0;
    const s = document.getElementById('ld-product'); if (s) s.remove();
  }
})();