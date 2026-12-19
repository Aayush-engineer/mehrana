// Online payment at checkout (Razorpay). Does nothing unless the server says payOnline is true.
// It must load BEFORE whatsapp-order.js, so that it can take over the checkout form first.
(() => {
  let payOn = false, wantWhatsApp = false, busy = false;
  const q = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const J = { 'Content-Type': 'application/json' };

  fetch('/api/config').then(r => r.json()).then(c => {
    if (!c.payOnline) return;
    payOn = true;
    const dress = () => {
      const b = q('#checkout button[type=submit]'); if (!b) return;
      b.textContent = 'Pay now';
      if (!q('#waInstead')) b.insertAdjacentHTML('afterend', '<button type="button" id="waInstead" style="display:block;margin:.8rem auto 0;background:none;border:0;text-decoration:underline;cursor:pointer;color:inherit">Prefer to order on WhatsApp instead?</button>');
    };
    dress(); setTimeout(dress, 500); setTimeout(dress, 1500); // the WhatsApp script also sets this button, so set it again shortly after
    document.addEventListener('click', e => { if (e.target.id === 'waInstead') { wantWhatsApp = true; q('#checkout').requestSubmit(); } });
  }).catch(() => {});

  window.addEventListener('submit', e => {
    if (!payOn || !e.target || e.target.id !== 'checkout') return;
    if (wantWhatsApp) { wantWhatsApp = false; return; } // leave it to the WhatsApp ordering flow
    e.preventDefault(); e.stopImmediatePropagation();
    start(e.target);
  }, true);

  const loadCheckout = () => (window.Razorpay ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = ok; s.onerror = () => no(new Error('checkout script did not load')); document.head.appendChild(s);
  }));

  async function start(form) {
    if (busy) return;
    const msg = q('#msg'), btn = form.querySelector('button[type=submit]');
    if (!cart.length) { msg.textContent = 'Your cart is empty.'; return; }
    busy = true; btn.disabled = true; msg.textContent = 'Starting the payment…';
    const release = () => { busy = false; btn.disabled = false; };
    try {
      const body = { ...Object.fromEntries(new FormData(form)), items: cart };
      const r = await fetch('/api/pay/create', { method: 'POST', headers: J, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { msg.textContent = d.error || 'Could not start the payment. Please try again.'; return release(); }
      await loadCheckout();
      msg.textContent = '';
      const rzp = new Razorpay({
        key: d.razorpay.keyId, amount: d.razorpay.amount, currency: 'INR', order_id: d.razorpay.orderId,
        name: 'Mehrana', description: 'Order ' + d.order.id,
        prefill: { name: body.name || '', contact: body.phone || '' }, theme: { color: '#0B1530' },
        handler: resp => confirmPayment(d.order, resp),
        modal: { ondismiss: () => { msg.textContent = 'The payment was not completed, so nothing is confirmed. If money left your account, please do not pay again: message us on WhatsApp with order ' + d.order.id + '.'; release(); } }
      });
      rzp.on('payment.failed', resp => { msg.textContent = 'That payment did not go through' + (resp && resp.error && resp.error.description ? ' (' + resp.error.description + ')' : '') + '. You can try again in the payment window.'; });
      rzp.open();
    } catch { msg.textContent = 'We could not reach the payment service. Please try again, or use the WhatsApp option below.'; release(); }
  }

  async function confirmPayment(order, resp) {
    q('#msg').textContent = 'Confirming your payment…';
    try {
      const r = await fetch('/api/pay/verify', { method: 'POST', headers: J, body: JSON.stringify({ orderId: order.id, razorpay_payment_id: resp.razorpay_payment_id, razorpay_signature: resp.razorpay_signature }) });
      const d = await r.json().catch(() => ({}));
      result(order, r.ok && d.paid === true);
    } catch { result(order, false); }
  }

  function result(order, confirmed) {
    const wa = 'https://wa.me/' + (typeof WHATSAPP !== 'undefined' ? WHATSAPP : '') + '?text=' + encodeURIComponent('Hello Mehrana, I paid for order ' + order.id + '.');
    q('#payForm').hidden = true;
    const r = q('#payResult'); r.hidden = false;
    r.innerHTML = confirmed
      ? `<div class="pay-ok">\u2713</div><h3>Payment received</h3><p>Your order <strong>${esc(order.id)}</strong> (${esc(inr(order.total))}) is confirmed. We will pack it and message you on WhatsApp with the delivery details.</p>`
      : `<div class="pay-ok">\u2713</div><h3>Thank you. We are confirming your payment</h3><p>Your order number is <strong>${esc(order.id)}</strong>. Please <strong>do not pay again</strong>. Payments are confirmed automatically within a few minutes, and we will message you on WhatsApp. If you do not hear from us within an hour, message us with this order number.</p><a class="btn" href="${wa}" target="_blank" rel="noopener">Message us on WhatsApp</a>`;
    r.insertAdjacentHTML('beforeend', '<button class="btn" id="payDone2" type="button" style="margin-top:.6rem">Continue shopping</button>');
    q('#payModal').hidden = false;
    cart = []; save(); q('#checkout').reset();
    busy = false; const b = q('#checkout button[type=submit]'); if (b) b.disabled = false;
    q('#payDone2').onclick = () => { q('#payModal').hidden = true; openCart(false); };
  }
})();
