(function () {
  const $ = s => document.querySelector(s);
  const post = (u, b) => fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(async r => ({ ok: r.ok, d: await r.json().catch(() => ({})) }));
  const STF = `<div class="stf">
    <div class="rs2"><button type="button" class="on" data-m="in">Sign in</button><button type="button" data-m="up">Create admin account</button></div>
    <form id="stfForm" class="stf-f">
      <input name="name" placeholder="Your name" autocomplete="name" data-up>
      <input name="email" type="email" placeholder="Email" autocomplete="email" required>
      <input name="password" type="password" placeholder="Password" autocomplete="current-password" required>
      <input name="code" placeholder="Setup code or invite code" autocomplete="off" data-up>
      <button class="si-go" type="submit">Sign in</button>
      <p class="si-muted" data-up>Admin accounts need a code from the store owner. The first admin uses the setup code the server was started with.</p>
      <p class="si-muted" id="stfMsg" role="status"></p>
    </form></div>`;

  function start() {
    const body = $('#siBody');
    if (!body) return setTimeout(start, 300);

    function inject() {
      if (!body.querySelector('#siPF') || body.querySelector('.rs')) return;
      body.classList.remove('as-admin');
      body.querySelector('#siTitle').insertAdjacentHTML('afterend',
        '<div class="rs" role="group" aria-label="Account type"><button type="button" class="on" data-r="c">Customer</button><button type="button" data-r="a">Admin</button></div>');
      body.insertAdjacentHTML('beforeend', STF);
    }
    new MutationObserver(inject).observe(body, { childList: true }); inject();

    body.addEventListener('click', e => {
      const r = e.target.closest('[data-r]');
      if (r) {
        const admin = r.dataset.r === 'a';
        body.classList.toggle('as-admin', admin);
        body.querySelectorAll('.rs button').forEach(b => b.classList.toggle('on', b === r));
        body.querySelector('#siTitle').textContent = admin ? 'Admin access' : 'Sign in to place your order';
        const f = admin ? body.querySelector('#stfForm [name=email]') : body.querySelector('#siPhone'); if (f) f.focus();
      }
      const m = e.target.closest('[data-m]');
      if (m) {
        const up = m.dataset.m === 'up', f = body.querySelector('#stfForm');
        body.querySelectorAll('.rs2 button').forEach(b => b.classList.toggle('on', b === m));
        f.classList.toggle('up', up);
        f.querySelector('[name=name]').required = up; f.querySelector('[name=code]').required = up;
        f.querySelector('[name=password]').autocomplete = up ? 'new-password' : 'current-password';
        f.querySelector('button[type=submit]').textContent = up ? 'Create admin account' : 'Sign in';
        body.querySelector('#stfMsg').textContent = '';
      }
    });

    body.addEventListener('submit', async e => {
      if (e.target.id !== 'stfForm') return;
      e.preventDefault();
      const f = e.target, up = f.classList.contains('up'), msg = body.querySelector('#stfMsg'), btn = f.querySelector('button[type=submit]');
      msg.textContent = 'Please wait…'; btn.disabled = true;
      try {
        const { ok, d } = await post(up ? '/api/staff/signup' : '/api/staff/login', Object.fromEntries(new FormData(f)));
        if (!ok) { msg.textContent = d.error || 'Something went wrong.'; return; }
        location.href = '/admin.html';
      } catch { msg.textContent = 'Network problem. Please try again.'; }
      finally { btn.disabled = false; }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  // Sale prices: show the original price crossed out and the % off
  fetch('/api/products').then(r => r.json()).then(list => {
    const sale = new Map(list.filter(p => p.discount > 0 && p.mrp).map(p => [p.id, p]));
    if (!sale.size) return;
    const mark = () => {
      document.querySelectorAll('.card,.bs').forEach(c => {
        if (c.dataset.sale) return;
        const el = c.querySelector('[data-add],[data-add2],[data-enq],[data-view]');
        const id = +(c.dataset.id || (el && (el.dataset.add || el.dataset.add2 || el.dataset.enq || el.dataset.view)));
        const p = sale.get(id), pr = c.querySelector('.price');
        if (!p || !pr) return;
        c.dataset.sale = '1';
        pr.insertAdjacentHTML('beforeend', `<s class="mrp">${inr(p.mrp)}</s><b class="off">${p.discount}% off</b>`);
      });
      const m = /^#product-(\d+)$/.exec(location.hash), pp = document.querySelector('#pdp .pp'), p = m && sale.get(+m[1]);
      if (p && pp && !pp.dataset.sale) { pp.dataset.sale = '1'; pp.insertAdjacentHTML('beforeend', `<s class="mrp">${inr(p.mrp)}</s><b class="off">${p.discount}% off</b>`); }
    };
    const watch = s => { const el = $(s); if (el) new MutationObserver(mark).observe(el, { childList: true, subtree: true }); };
    watch('#grid'); watch('#pdp'); mark(); setTimeout(mark, 1200); setTimeout(mark, 3000);
  }).catch(() => {});
})();