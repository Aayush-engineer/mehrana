// Self-contained quick sign-in (mobile number + one-time code). Needs nothing from other scripts.
(function () {
  if (window.__mehranaSignin) return; window.__mehranaSignin = 1;
  const g = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inr = n => '₹' + Number(n).toLocaleString('en-IN');
  const STATUS = { pending_payment: 'Awaiting payment', paid: 'Paid', confirmed_cod: 'Confirmed (cash on delivery)', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
  const _fetch = window.fetch.bind(window);
  const post = (url, body) => _fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
    .then(async r => ({ ok: r.ok, d: await r.json().catch(() => ({})) }));
  let user = null, after = null, timer = null, busy = false, box;
  const phoneVal = () => (document.querySelector('#checkout [name=phone]') || {}).value || '';
  const retry = () => { const f = g('checkout'); if (f) f.requestSubmit(); };

  function init() {
    const css = document.createElement('style');
    css.textContent = `
.si-back{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:1rem;background:rgba(11,21,48,.75);backdrop-filter:blur(4px)}
.si-back[hidden]{display:none}
.si-box{position:relative;width:min(440px,100%);max-height:92vh;overflow:auto;background:#FFFDF9;color:#1A2036;border-top:4px solid #C8A24E;border-radius:0 0 10px 10px;padding:1.6rem;font-family:'DM Sans',sans-serif}
.si-x{position:absolute;top:.5rem;right:.7rem;background:none;border:0;font-size:1.3rem;cursor:pointer;min-width:40px;min-height:40px}
.si-box h3{font:400 1.5rem 'Gloock',serif;color:#0B1530;margin:0 2rem .5rem 0}
.si-muted{color:#66708a;font-size:.93rem}
.si-row{display:flex;gap:.6rem;flex-wrap:wrap;margin:1rem 0 .4rem}
.si-row[hidden]{display:none}
.si-row input{flex:1;min-width:180px;padding:.85rem;border:1px solid #DDD4C8;border-radius:4px;font:inherit;font-size:16px;background:#fff}
.si-row input:focus{border-color:#C8A24E;outline:none}
.si-go{background:linear-gradient(135deg,#E6CD8F,#C8A24E);color:#0B1530;border:0;border-radius:2px;padding:.85rem 1.3rem;font:700 .95rem 'DM Sans',sans-serif;cursor:pointer;min-height:44px}
.si-ghost{background:transparent;border:1px solid #0B1530;color:#0B1530;border-radius:2px;padding:.7rem 1rem;font:500 .9rem 'DM Sans',sans-serif;cursor:pointer;min-height:40px}
.si-ghost:disabled{opacity:.5;cursor:default}
.si-hbtn{background:transparent;border:1px solid #C8A24E;border-radius:999px;color:#E6CD8F;padding:.5rem 1.1rem;font:700 .92rem 'DM Sans',sans-serif;cursor:pointer;white-space:nowrap;min-height:40px}
.si-hbtn:hover{background:#C8A24E;color:#0B1530}
.si-float{position:fixed;top:12px;right:12px;z-index:50;background:#0B1530}
.si-strip{display:flex;gap:.7rem;align-items:center;justify-content:space-between;flex-wrap:wrap;background:#FFF6DD;border:1px dashed #C8A24E;border-radius:6px;padding:.8rem}
.si-strip[hidden]{display:none}
.si-strip span{flex:1;min-width:180px;font-size:.92rem;color:#6B5120}
.si-ord{padding:.8rem 0;border-bottom:1px solid #DDD4C8;display:grid;gap:.15rem}
.si-tag{padding:.1rem .6rem;border-radius:99px;background:#EEE8E1;font-size:.8rem}
#checkout input[readonly]{background:#F2F4F7;color:#66708a}`;
    document.head.append(css);

    document.body.insertAdjacentHTML('beforeend',
      '<div class="si-back" id="siModal" hidden><div class="si-box" role="dialog" aria-modal="true" aria-labelledby="siTitle"><button class="si-x" type="button" aria-label="Close">✕</button><div id="siBody"></div></div></div>');
    box = g('siBody');
    g('siModal').addEventListener('click', e => { if (e.target.id === 'siModal' || e.target.closest('.si-x')) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

    const cartBtn = document.querySelector('.cart-btn'), b = '<button class="si-hbtn" id="siBtn" type="button">Sign in</button>';
    if (cartBtn) cartBtn.insertAdjacentHTML('beforebegin', b);
    else document.body.insertAdjacentHTML('beforeend', b.replace('si-hbtn', 'si-hbtn si-float'));
    g('siBtn').onclick = () => (user ? openAccount() : openLogin(null, phoneVal()));

    const form = g('checkout');
    if (form) {
      form.insertAdjacentHTML('afterbegin', '<div class="si-strip" id="siStrip"><span>Sign in with your mobile number to place your order. It takes about 10 seconds.</span><button class="si-go" id="siStripBtn" type="button">Sign in</button></div>');
      g('siStripBtn').onclick = () => openLogin(retry, phoneVal());
      form.addEventListener('reset', () => setTimeout(paint));
    }

    document.addEventListener('submit', e => {
      if (e.target.id !== 'checkout' || user) return;
      e.preventDefault(); e.stopPropagation(); openLogin(retry, phoneVal());
    }, true);

    window.fetch = async (...a) => {
      const r = await _fetch(...a);
      try {
        const u = typeof a[0] === 'string' ? a[0] : (a[0] && a[0].url) || '';
        if (r.status === 401 && /^(https?:\/\/[^/]+)?\/api\/orders(\?|$)/.test(u)) {
          const d = await r.clone().json().catch(() => ({}));
          if (d.login) { user = null; paint(); openLogin(retry, phoneVal()); }
        }
      } catch {}
      return r;
    };

    _fetch('/api/auth/me').then(r => r.json()).then(d => { user = d.user; paint(); }).catch(() => {});
    paint();
  }

  function paint() {
    if (g('siBtn')) g('siBtn').textContent = user ? 'My orders' : 'Sign in';
    if (g('siStrip')) g('siStrip').hidden = !!user;
    const ph = document.querySelector('#checkout [name=phone]');
    if (ph) { if (user) { ph.value = user.phone; ph.readOnly = true; } else ph.readOnly = false; }
  }
  function close() { clearInterval(timer); if (g('siModal')) g('siModal').hidden = true; }

  function openLogin(next, phone) {
    after = next || null;
    box.innerHTML = `<h3 id="siTitle">Sign in to place your order</h3>
      <p class="si-muted">Browsing needs no account. We only ask for your mobile number when you order.</p>
      <form class="si-row" id="siPF"><input id="siPhone" inputmode="tel" autocomplete="tel" placeholder="10-digit mobile number" aria-label="Mobile number" required><button class="si-go" type="submit">Send code</button></form>
      <form class="si-row" id="siCF" hidden><input id="siCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6-digit code" aria-label="Code" required>
        <button class="si-go" type="submit">Verify and continue</button>
        <button class="si-ghost" type="button" id="siResend" disabled>Send a new code</button>
        <button class="si-ghost" type="button" id="siBack">Change number</button></form>
      <p class="si-muted" id="siMsg" role="status"></p>`;
    g('siModal').hidden = false;
    const ph = g('siPhone'); ph.value = phone || ''; ph.focus();
    g('siPF').onsubmit = send; g('siCF').onsubmit = verify; g('siResend').onclick = send;
    g('siBack').onclick = () => { clearInterval(timer); g('siCF').hidden = true; g('siPF').hidden = false; g('siMsg').textContent = ''; ph.focus(); };
    g('siCode').oninput = e => { e.target.value = e.target.value.replace(/\D/g, ''); if (e.target.value.length === 6) verify(); };
  }

  async function send(e) {
    if (e) e.preventDefault();
    const m = g('siMsg'); m.textContent = 'Sending…';
    const { ok, d } = await post('/api/auth/otp/send', { phone: g('siPhone').value }).catch(() => ({ ok: false, d: { error: 'Network problem. Please try again.' } }));
    if (!ok) { m.textContent = d.error || 'Could not send the code.'; return; }
    g('siPF').hidden = true; g('siCF').hidden = false; g('siCode').value = ''; g('siCode').focus();
    m.textContent = 'We sent a 6-digit code to your mobile number.' + (d.devCode ? ` Test mode: your code is ${d.devCode}.` : '');
    cooldown();
  }
  function cooldown() {
    clearInterval(timer); let n = 30;
    const tick = () => { const b = g('siResend'); if (!b) return clearInterval(timer); b.disabled = n > 0; b.textContent = n > 0 ? `Send a new code in ${n}s` : 'Send a new code'; n--; if (n < -1) clearInterval(timer); };
    tick(); timer = setInterval(tick, 1000);
  }
  async function verify(e) {
    if (e) e.preventDefault();
    if (busy) return; busy = true;
    const m = g('siMsg'); m.textContent = 'Checking…';
    try {
      const { ok, d } = await post('/api/auth/otp/verify', { phone: g('siPhone').value, code: g('siCode').value });
      if (!ok) { m.textContent = d.error || 'That code is not right.'; return; }
      user = d.user; paint(); close();
      const go = after; after = null; if (go) go();
    } catch { m.textContent = 'Network problem. Please try again.'; }
    finally { busy = false; }
  }

  async function openAccount() {
    box.innerHTML = `<h3 id="siTitle">My orders</h3><p class="si-muted">Signed in as +91 ${esc(user.phone)}</p>
      <div id="siOrders"><p class="si-muted">Loading…</p></div><button class="si-ghost" id="siOut" type="button" style="margin-top:1rem">Sign out</button>`;
    g('siModal').hidden = false;
    g('siOut').onclick = async () => { await post('/api/auth/logout'); user = null; paint(); close(); };
    try {
      const list = await (await _fetch('/api/my/orders')).json();
      g('siOrders').innerHTML = list.length ? list.map(o => `<div class="si-ord"><div><b>${esc(o.id)}</b> <span class="si-tag">${esc(STATUS[o.status] || o.status)}</span></div>
        <div class="si-muted">${new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · ${inr(o.total)}</div>
        <div class="si-muted">${o.items.map(i => esc(i.name) + ' ×' + i.qty).join(', ')}</div></div>`).join('')
        : '<p class="si-muted">No orders yet. Pick something you love from the collection.</p>';
    } catch { g('siOrders').innerHTML = '<p class="si-muted">Could not load your orders.</p>'; }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();