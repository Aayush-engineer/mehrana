const WHATSAPP = '916376128118'; // your number: country code + number, no + or spaces
const FREE_SHIP = 10000;         // free delivery above this amount (set your real policy)

document.body.insertAdjacentHTML('afterbegin',
  `<div class="announce"><span>Free delivery above ${inr(FREE_SHIP)}</span><span>Furniture made to your size on request</span></div>`);
document.body.insertAdjacentHTML('beforeend',
  `<a class="wa" href="https://wa.me/${WHATSAPP}?text=Hello%20Mehrana" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">💬 <span class="wt">Chat with us</span></a>`);

// Search and sort
const grid = $('#grid');
grid.insertAdjacentHTML('beforebegin',
  `<div class="tools"><input id="q" type="search" placeholder="Search a cabinet, clock, lamp…" aria-label="Search products">
   <select id="sort" aria-label="Sort products"><option value="">Featured</option><option value="lh">Price: low to high</option><option value="hl">Price: high to low</option></select></div>`);

const mo = new MutationObserver(apply);
function apply() {
  mo.disconnect();
  const cards = [...grid.querySelectorAll('.card')];
  cards.forEach((c, i) => { if (c.dataset.i === undefined) c.dataset.i = i; });
  const price = c => +c.querySelector('.price').textContent.replace(/\D/g, '');
  const s = $('#sort').value, q = $('#q').value.trim().toLowerCase();
  cards.sort(s === 'lh' ? (a, b) => price(a) - price(b) : s === 'hl' ? (a, b) => price(b) - price(a) : (a, b) => a.dataset.i - b.dataset.i);
  grid.querySelectorAll('.empty').forEach(e => e.remove());
  let shown = 0;
  cards.forEach(c => { const ok = c.textContent.toLowerCase().includes(q); c.hidden = !ok; if (ok) shown++; grid.appendChild(c); });
  if (cards.length && !shown) grid.insertAdjacentHTML('beforeend', '<p class="muted empty">No pieces match your search. Try another word.</p>');
  mo.observe(grid, { childList: true });
}
$('#q').oninput = $('#sort').onchange = apply;
mo.observe(grid, { childList: true });

// Free delivery progress in the cart
const _render = render;
render = function () {
  _render();
  const t = cart.reduce((a, i) => { const p = products.find(x => x.id === i.id); return a + (p ? p.price * i.qty : 0); }, 0);
  if (!t) return;
  const left = FREE_SHIP - t;
  $('#cartItems').insertAdjacentHTML('afterbegin',
    `<div class="ship"><p>${left > 0 ? `Add ${inr(left)} more for free delivery` : 'You have free delivery'}</p><i style="--p:${Math.min(100, t / FREE_SHIP * 100)}%"></i></div>`);
};
setTimeout(render, 800);
