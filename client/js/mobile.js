(function () {
  const $ = s => document.querySelector(s);
  const nav = $('.nav'); if (!nav) return;

  nav.insertAdjacentHTML('afterbegin', '<button class="mm-btn" id="mmBtn" type="button" aria-label="Open menu" aria-expanded="false"><span></span><span></span><span></span></button>');
  document.body.insertAdjacentHTML('beforeend', `
<div class="mm-scrim" id="mmScrim"></div>
<aside class="mm" id="mm" aria-label="Menu" aria-hidden="true">
  <div class="mm-head"><b>Mehrana</b><button type="button" id="mmClose" aria-label="Close menu">&#10005;</button></div>
  <p class="mm-sub">Shop</p>
  <a href="#shop" data-c="wall-clocks">Wall Clocks</a><a href="#shop" data-c="table-clocks">Table Clocks</a><a href="#shop" data-c="furniture">Furniture</a><a href="#shop" data-c="handicrafts">Handicrafts</a><a href="#shop" data-c="home-decor">Home Décor</a><a href="#shop" data-c="bajots">Traditional Bajots</a>
  <p class="mm-sub">Explore</p>
  <a href="#story">Our story</a><a href="#art">The Art of Marwar</a><a href="#craft">Craftsmanship</a><a href="#bulk">Bulk &amp; gifting</a><a href="#custom">Made to your size</a>
  <p class="mm-sub">Account</p>
  <button type="button" class="mm-act" data-act="account" id="mmAcct">Sign in</button>
  <button type="button" class="mm-act" data-act="track">Track your order</button>
  <a href="#contact">Contact</a>
</aside>
<nav class="bb" aria-label="Quick navigation">
  <a href="#top"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>Home</a>
  <a href="#shop"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>Shop</a>
  <button type="button" id="bbSaved"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>Saved<i id="bbWish" data-n="0">0</i></button>
  <button type="button" id="bbCart"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/></svg>Cart<i id="bbCount" data-n="0">0</i></button>
</nav>`);

  const menu = $('#mm'), scrim = $('#mmScrim'), btn = $('#mmBtn');
  const set = open => {
    menu.classList.toggle('open', open); scrim.classList.toggle('show', open);
    menu.setAttribute('aria-hidden', !open); btn.setAttribute('aria-expanded', open);
  };
  btn.onclick = () => set(true);
  $('#mmClose').onclick = scrim.onclick = () => set(false);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') set(false); });
  addEventListener('resize', () => { if (innerWidth > 900) set(false); });

  // Menu actions reuse the existing buttons
  menu.addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (act) {
      const id = act.dataset.act === 'track' ? 'trackLink' : 'siBtn', t = document.getElementById(id);
      set(false); if (t) setTimeout(() => t.click(), 120); return;
    }
    if (e.target.closest('a')) set(false);
  });
  $('#bbSaved').onclick = () => { const b = $('#openSaved'); if (b) b.click(); };
  $('#bbCart').onclick = () => { const b = $('#openCart'); if (b) b.click(); };

  // Keep counts and the sign-in label in step with the real ones
  const mirror = (from, to) => {
    const a = document.getElementById(from), b = document.getElementById(to); if (!a || !b) return;
    const f = () => { const n = (a.textContent || '0').trim(); b.textContent = n; b.dataset.n = n; };
    f(); new MutationObserver(f).observe(a, { childList: true, characterData: true, subtree: true });
  };
  mirror('cartCount', 'bbCount');
  mirror('wishCount', 'bbWish');
  const syncAcct = () => { const s = document.getElementById('siBtn'); if (s) $('#mmAcct').textContent = s.textContent.trim() || 'Sign in'; };
  setInterval(syncAcct, 1000); syncAcct();
})();