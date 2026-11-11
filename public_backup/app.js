const $ = s => document.querySelector(s);
const inr = n => '₹' + n.toLocaleString('en-IN');
let products = [], cart = JSON.parse(localStorage.getItem('mehrana-cart') || '[]');

// Shop
async function load(cat = 'all') {
  const res = await fetch('/api/products?category=' + cat);
  products = cat === 'all' ? await res.json() : products;
  if (cat !== 'all') products = await (await fetch('/api/products')).json();
  const list = cat === 'all' ? products : products.filter(p => p.category === cat);
  $('#grid').innerHTML = list.map(p => `
    <article class="card">
      <div class="thumb" style="background:${p.hue}" aria-hidden="true">${p.icon}</div>
      <div class="card-body"><h3>${p.name}</h3><p class="muted">${p.tag}</p>
        <div class="price">${inr(p.price)}</div>
        <button class="btn" data-add="${p.id}">Add to cart</button></div>
    </article>`).join('');
}
$('#filters').onclick = e => {
  if (!e.target.dataset.c) return;
  document.querySelectorAll('#filters button').forEach(b => b.classList.toggle('on', b === e.target));
  load(e.target.dataset.c);
};
$('#grid').onclick = e => {
  const id = +e.target.dataset.add; if (!id) return;
  const l = cart.find(i => i.id === id); l ? l.qty++ : cart.push({ id, qty: 1 });
  save(); openCart(true);
};

// Cart
function save() { localStorage.setItem('mehrana-cart', JSON.stringify(cart)); render(); }
function render() {
  $('#cartCount').textContent = cart.reduce((a, i) => a + i.qty, 0);
  let total = 0;
  $('#cartItems').innerHTML = cart.length ? cart.map(i => {
    const p = products.find(x => x.id === i.id); if (!p) return '';
    total += p.price * i.qty;
    return `<div class="line"><span>${p.name}<br><small class="muted">${inr(p.price)}</small></span>
      <span><button data-q="${i.id}" data-d="-1">−</button> ${i.qty} <button data-q="${i.id}" data-d="1">+</button></span></div>`;
  }).join('') : '<p class="muted">Your cart is empty. Add a piece from the collection.</p>';
  $('#cartTotal').textContent = inr(total);
}
$('#cartItems').onclick = e => {
  const id = +e.target.dataset.q; if (!id) return;
  const l = cart.find(i => i.id === id); l.qty += +e.target.dataset.d;
  cart = cart.filter(i => i.qty > 0); save();
};
function openCart(open) {
  $('#drawer').classList.toggle('open', open); $('#scrim').classList.toggle('show', open);
  $('#drawer').setAttribute('aria-hidden', !open);
}
$('#openCart').onclick = () => openCart(true);
$('#closeCart').onclick = $('#scrim').onclick = () => openCart(false);

// ---------- Checkout and payment ----------
let currentOrder = null, payMethod = 'card';

$('#checkout').onsubmit = async e => {
  e.preventDefault();
  if (!cart.length) { $('#msg').textContent = 'Your cart is empty.'; return; }
  const btn = e.target.querySelector('button[type=submit]');
  btn.disabled = true; $('#msg').textContent = '';
  try {
    const body = { ...Object.fromEntries(new FormData(e.target)), items: cart };
    const res = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) { $('#msg').textContent = data.error; return; }
    startPayment(data);
  } catch { $('#msg').textContent = 'Network problem. Please try again.'; }
  finally { btn.disabled = false; }
};

// One place that knows which provider is active.
function startPayment({ order, payment }) {
  currentOrder = order;
  if (payment.provider === 'mock') return openPayModal(order);
  // FUTURE: Razorpay opens its own checkout here using payment.paymentId, then calls /api/orders/:id/pay
  $('#msg').textContent = 'This payment provider is not connected on the page yet.';
}

function openPayModal(order) {
  $('#payAmt').textContent = inr(order.total);
  $('#payOrder').textContent = order.id;
  $('#payErr').textContent = '';
  $('#payResult').hidden = true; $('#payForm').hidden = false;
  $('#payModal').hidden = false;
}
const closePayModal = () => { $('#payModal').hidden = true; };

$('#payTabs').onclick = e => {
  const m = e.target.dataset.m; if (!m) return;
  payMethod = m;
  document.querySelectorAll('#payTabs button').forEach(b => b.classList.toggle('on', b === e.target));
  document.querySelectorAll('.pay-pane').forEach(p => p.hidden = p.dataset.pane !== m);
  $('#payBtn').textContent = m === 'cod' ? 'Confirm order' : 'Pay now';
  $('#payErr').textContent = '';
};

$('#payCancel').onclick = closePayModal;

$('#payBtn').onclick = async () => {
  const btn = $('#payBtn');
  btn.disabled = true; btn.textContent = 'Processing…'; $('#payErr').textContent = '';
  try {
    const res = await fetch(`/api/orders/${currentOrder.id}/pay`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: payMethod, card: { number: $('#cardNo').value, exp: $('#cardExp').value, cvv: $('#cardCvv').value }, upi: $('#upiId').value })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    if (data.status === 'paid' || data.status === 'cod') return showResult(true, data);
    $('#payErr').textContent = data.reason || 'Payment failed. Please try again.';
  } catch (err) { $('#payErr').textContent = err.message || 'Something went wrong. You have not been charged.'; }
  finally { btn.disabled = false; btn.textContent = payMethod === 'cod' ? 'Confirm order' : 'Pay now'; }
};

function showResult(ok, data) {
  $('#payForm').hidden = true;
  const r = $('#payResult'); r.hidden = false;
  r.innerHTML = `<div class="pay-ok">✓</div><h3>${data.status === 'cod' ? 'Order confirmed' : 'Payment received'}</h3>
    <p>Your order number is <strong>${data.orderId}</strong>.<br>${data.status === 'cod' ? 'Please keep cash ready on delivery.' : 'Thank you. We will pack your pieces with care.'}</p>
    <button class="btn" id="payDone" type="button">Continue shopping</button>`;
  cart = []; save(); $('#checkout').reset();
  $('#payDone').onclick = () => { closePayModal(); openCart(false); };
}

load().then(render);// Hero arches filter the shop
document.querySelectorAll('.arch').forEach(a =>
  a.addEventListener('click', () => {
    const b = document.querySelector(`#filters button[data-c="${a.dataset.c}"]`);
    if (b) b.click();
  })
);


