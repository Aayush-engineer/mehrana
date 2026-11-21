// WhatsApp ordering mode. Loaded last. Does nothing unless the server says ORDER_MODE=whatsapp.
(() => {
  let mode = 'online';
  const q = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  fetch('/api/config').then(r => r.json()).then(c => {
    mode = c.orderMode === 'whatsapp' ? 'whatsapp' : 'online';
    if (mode !== 'whatsapp') return;
    const st = document.createElement('style');
    st.textContent = '#siStrip,#siBtn,.si-hbtn{display:none!important}';   // hide the mobile sign-in prompts
    document.head.appendChild(st);
    const b = q('#checkout button[type=submit]'); if (b) b.textContent = 'Place order on WhatsApp';
  }).catch(() => {});

  // window + capture phase runs before the sign-in script and the normal checkout handler
  window.addEventListener('submit', async e => {
    if (mode !== 'whatsapp' || !e.target || e.target.id !== 'checkout') return;
    e.preventDefault(); e.stopImmediatePropagation();
    const msg = q('#msg'), btn = e.target.querySelector('button[type=submit]');
    if (!cart.length) { msg.textContent = 'Your cart is empty.'; return; }
    btn.disabled = true; msg.textContent = '';
    try {
      const body = { ...Object.fromEntries(new FormData(e.target)), items: cart };
      const res = await fetch('/api/orders/whatsapp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { msg.textContent = data.error || 'Could not place the order. Please try again.'; return; }
      done(data);
    } catch { msg.textContent = 'Network problem. Please try again.'; }
    finally { btn.disabled = false; }
  }, true);

  function done({ order, message }) {
    const url = 'https://wa.me/' + (typeof WHATSAPP !== 'undefined' ? WHATSAPP : '') + '?text=' + encodeURIComponent(message);
    q('#payForm').hidden = true;
    const r = q('#payResult'); r.hidden = false;
    r.innerHTML = `<div class="pay-ok">\u2713</div><h3>One last step</h3>
      <p>Your order number is <strong>${esc(order.id)}</strong> (${esc(inr(order.total))}).<br>Tap below to send it to us on WhatsApp. We will confirm availability, delivery and payment there.</p>
      <a class="btn" id="waSend" href="${url}" target="_blank" rel="noopener">Send order on WhatsApp</a>
      <button class="btn" id="payDone" type="button" style="margin-top:.6rem">Continue shopping</button>`;
    q('#payModal').hidden = false;
    cart = []; save(); q('#checkout').reset();
    q('#payDone').onclick = () => { q('#payModal').hidden = true; openCart(false); };
  }
})();