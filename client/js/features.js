// Wishlist, quick view, delivery check, custom orders, coupons.
// Needs app.js and extras.js to load first (it uses $, inr, cart, products, save, render, openCart, WHATSAPP).

// Edit these three lines so they describe your real process.
const CRAFT = {
  furniture: 'Carved and joined by hand. Joinery, polish and fittings are finished in the workshop, so grain and detail vary slightly from piece to piece.',
  clocks: 'Painted, enamelled or cut by hand before the movement is fitted. Colours and brushwork differ a little on every clock.',
  handicrafts: 'Shaped, cast or stitched by hand in small workshops, so every piece carries slight differences.'
};

/* ---------- Modal shell ---------- */
document.body.insertAdjacentHTML('beforeend',
  `<div class="fx-modal" id="fxModal" hidden><div class="fx-box" role="dialog" aria-modal="true">
   <button class="fx-x" id="fxClose" aria-label="Close">✕</button><div id="fxBody"></div></div></div>`);
const showModal = () => { $('#fxModal').hidden = false; $('#fxClose').focus(); };
const closeModal = () => { $('#fxModal').hidden = true; };
$('#fxClose').onclick = closeModal;
$('#fxModal').addEventListener('click', e => { if (e.target.id === 'fxModal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

/* ---------- Wishlist ---------- */
let wish = [];
try { wish = JSON.parse(localStorage.getItem('mehrana-wish') || '[]'); } catch {}
function saveWish() {
  try { localStorage.setItem('mehrana-wish', JSON.stringify(wish)); } catch {}
  $('#wishCount').textContent = wish.length;
}
function toggleWish(id) { wish = wish.includes(id) ? wish.filter(x => x !== id) : [...wish, id]; saveWish(); markHearts(); }

$('.cart-btn').insertAdjacentHTML('beforebegin', '<button class="saved-btn" id="openSaved">♡ Saved <span id="wishCount">0</span></button>');
document.querySelector('.nav nav').insertAdjacentHTML('beforeend', '<a href="#custom">Custom orders</a>');
$('#openSaved').onclick = openSaved;
saveWish();

function markHearts() {
  $('#grid').querySelectorAll('.card').forEach(c => {
    const id = +c.querySelector('[data-add]')?.dataset.add; if (!id) return;
    let h = c.querySelector('.heart');
    if (!h) {
      c.insertAdjacentHTML('beforeend', `<button class="heart" data-heart="${id}" aria-label="Save to wishlist"></button>`);
      h = c.querySelector('.heart');
      const t = c.querySelector('h3'); t.tabIndex = 0; t.setAttribute('role', 'button');
    }
    const on = wish.includes(id);
    h.textContent = on ? '♥' : '♡'; h.classList.toggle('on', on); h.setAttribute('aria-pressed', on);
  });
}
new MutationObserver(markHearts).observe($('#grid'), { childList: true });

function openSaved() {
  const list = products.filter(p => wish.includes(p.id));
  $('#fxBody').innerHTML = `<div class="sv"><h3>Your saved pieces</h3>` + (list.length
    ? list.map(p => `<div class="sv-row"><span class="sv-ic" style="background:${p.hue}" aria-hidden="true">${p.icon}</span>
        <span class="sv-name"><b>${p.name}</b><br><small class="muted">${inr(p.price)}</small></span>
        <button class="btn" data-qadd="${p.id}">Add to cart</button>
        <button class="ghost" data-qwish="${p.id}" aria-label="Remove ${p.name}">✕</button></div>`).join('')
    : '<p class="muted">Nothing saved yet. Tap the heart on any piece to keep it here.</p>') + '</div>';
  showModal();
}

/* ---------- Quick view and delivery check ---------- */
let quickId = null;
function openQuick(id) {
  const p = products.find(x => x.id === id); if (!p) return;
  quickId = id;
  $('#fxBody').innerHTML = `
    <div class="qv-art" style="background:${p.hue}" aria-hidden="true">${p.icon}</div>
    <div class="qv-info">
      <h3>${p.name}</h3><p class="muted">${p.tag}</p>
      <p class="qv-price">${inr(p.price)}</p>
      <h4>About the craft</h4><p>${CRAFT[p.category] || ''}</p>
      <h4>Check delivery</h4>
      <div class="pin"><input id="pin" inputmode="numeric" maxlength="6" placeholder="Your pincode" aria-label="Pincode">
        <button class="btn" id="pinBtn" type="button">Check</button></div>
      <p class="muted" id="pinMsg" role="status"></p>
      <div class="qv-actions"><button class="btn" data-qadd="${id}">Add to cart</button>
        <button class="ghost" data-qwish="${id}">${wish.includes(id) ? '♥ Saved' : '♡ Save'}</button></div>
      <a class="wa-link" target="_blank" rel="noopener" href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent('Hello Mehrana, I am interested in: ' + p.name)}">Ask about this piece on WhatsApp</a>
    </div>`;
  showModal();
}
async function checkPin() {
  const p = products.find(x => x.id === quickId), m = $('#pinMsg');
  m.textContent = 'Checking…';
  try {
    const r = await fetch(`/api/delivery/${encodeURIComponent($('#pin').value.trim())}?category=${p.category}`);
    const d = await r.json(); m.textContent = r.ok ? d.text : d.error;
  } catch { m.textContent = 'Could not check right now. Please try again.'; }
}
$('#fxBody').addEventListener('click', e => {
  const a = e.target.closest('[data-qadd]');
  if (a) {
    const id = +a.dataset.qadd, l = cart.find(i => i.id === id);
    l ? l.qty++ : cart.push({ id, qty: 1 });
    save(); closeModal(); openCart(true); return;
  }
  const w = e.target.closest('[data-qwish]');
  if (w) {
    const id = +w.dataset.qwish; toggleWish(id);
    if ($('#fxBody .sv')) openSaved(); else w.textContent = wish.includes(id) ? '♥ Saved' : '♡ Save';
    return;
  }
  if (e.target.id === 'pinBtn') checkPin();
});
$('#grid').addEventListener('click', e => {
  const h = e.target.closest('.heart'); if (h) return toggleWish(+h.dataset.heart);
  const t = e.target.closest('.thumb, h3'); if (!t) return;
  const b = t.closest('.card')?.querySelector('[data-add]'); if (b) openQuick(+b.dataset.add);
});
$('#grid').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('h3')) e.target.click();
});

/* ---------- Made to your size ---------- */
$('.story').insertAdjacentHTML('beforebegin', `
<section class="custom" id="custom">
  <div class="custom-text"><h2>Made to your size</h2>
    <p>Need a bed that fits your room, or a cabinet in a different finish? Tell us what you have in mind and we will get back to you with options and a price.</p></div>
  <form id="enquiry">
    <input name="name" placeholder="Your name" required autocomplete="name">
    <input name="phone" placeholder="Phone number" required inputmode="tel" autocomplete="tel">
    <select name="piece" aria-label="What do you need"><option>Bed</option><option>Cabinet</option><option>Console or table</option>
      <option>Dining set</option><option>Wall clock</option><option>Something else</option></select>
    <textarea name="notes" rows="4" placeholder="Size, wood or colour, anything that helps" required></textarea>
    <button class="btn" type="submit">Send request</button>
    <p class="muted" id="enqMsg" role="status"></p>
  </form>
</section>`);
$('#enquiry').onsubmit = async e => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector('button'), m = $('#enqMsg');
  btn.disabled = true; m.textContent = '';
  try {
    const r = await fetch('/api/enquiries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(f))) });
    const d = await r.json();
    if (!r.ok) { m.textContent = d.error; return; }
    f.reset(); m.textContent = `Request ${d.id} received. We will contact you on the number you gave.`;
  } catch { m.textContent = 'Network problem. Please try again.'; }
  finally { btn.disabled = false; }
};

/* ---------- Coupons ---------- */
let coupon = null;
$('#checkout button[type=submit]').insertAdjacentHTML('beforebegin',
  `<div class="coupon"><input name="coupon" id="couponIn" placeholder="Coupon code" autocomplete="off" aria-label="Coupon code">
   <button type="button" class="ghost" id="applyCoupon">Apply</button></div><p class="muted" id="couponMsg" role="status"></p>`);
$('#applyCoupon').onclick = async () => {
  const code = $('#couponIn').value.trim(), m = $('#couponMsg');
  if (!code) { coupon = null; m.textContent = ''; return render(); }
  try {
    const r = await fetch('/api/coupon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
    const d = await r.json();
    if (r.ok) { coupon = d; m.textContent = `${d.percent}% off applied.`; } else { coupon = null; m.textContent = d.error; }
  } catch { m.textContent = 'Could not check the code. Please try again.'; }
  render();
};
const _renderFx = render;
render = function () {
  _renderFx();
  if (coupon && $('#couponIn').value.trim().toUpperCase() !== coupon.code) coupon = null;
  if (!coupon) return;
  const t = cart.reduce((a, i) => { const p = products.find(x => x.id === i.id); return a + (p ? p.price * i.qty : 0); }, 0);
  if (t) $('#cartTotal').textContent = `${inr(t - Math.round(t * coupon.percent / 100))} (${coupon.percent}% off)`;
};