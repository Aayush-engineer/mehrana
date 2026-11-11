// Order tracking and scroll lock for pop-ups. Needs features.js to load first.
(function () {
  const STEPS = ['Order placed', 'Confirmed', 'Packed', 'Shipped', 'Delivered'];
  const IDX = { pending_payment: 0, paid: 1, confirmed_cod: 1, packed: 2, shipped: 3, delivered: 4 };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  document.querySelector('.nav nav')?.insertAdjacentHTML('beforeend', '<a href="#" id="trackLink">Track order</a>');
  document.addEventListener('click', e => { if (e.target.id === 'trackLink') { e.preventDefault(); openTrack(); } });

  function openTrack() {
    $('#fxBody').innerHTML = `<div class="sv"><h3>Track your order</h3>
      <form id="trackForm" class="trk"><input name="id" placeholder="Order number, like MEH123456" required autocomplete="off">
      <input name="phone" placeholder="Phone number used on the order" required inputmode="tel">
      <button class="btn" type="submit">Track order</button></form>
      <p class="muted" id="trkMsg" role="status"></p><div id="trkOut"></div></div>`;
    showModal(); $('#trackForm').onsubmit = go;
  }
  async function go(e) {
    e.preventDefault();
    const m = $('#trkMsg'), out = $('#trkOut'); out.innerHTML = ''; m.textContent = 'Looking…';
    try {
      const r = await fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
      const d = await r.json();
      if (!r.ok) { m.textContent = d.error; return; }
      m.textContent = '';
      if (d.status === 'cancelled') { out.innerHTML = `<p><b>Order ${esc(d.id)}</b> was cancelled.</p>`; return; }
      const at = IDX[d.status] ?? 0;
      out.innerHTML = `<p><b>Order ${esc(d.id)}</b> · ${inr(d.total)}</p>
        <ol class="steps">${STEPS.map((s, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}">${s}</li>`).join('')}</ol>
        ${d.status === 'pending_payment' ? '<p class="muted">Payment has not been completed for this order.</p>' : ''}
        <p class="muted">${d.items.map(i => esc(i.name) + ' ×' + i.qty).join(', ')}</p>`;
    } catch { m.textContent = 'Network problem. Please try again.'; }
  }

  // Stop the page scrolling behind open pop-ups and the cart
  const lock = () => { document.body.style.overflow = (!$('#fxModal').hidden || !$('#payModal').hidden || $('#drawer').classList.contains('open')) ? 'hidden' : ''; };
  ['#fxModal', '#payModal'].forEach(s => new MutationObserver(lock).observe($(s), { attributes: true, attributeFilter: ['hidden'] }));
  new MutationObserver(lock).observe($('#drawer'), { attributes: true, attributeFilter: ['class'] });
})();