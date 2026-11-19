(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAMES = { 'wall-clocks': 'Wall Clocks', 'table-clocks': 'Table Clocks', furniture: 'Furniture', handicrafts: 'Handicrafts', 'home-decor': 'Home Décor', bajots: 'Traditional Bajots', clocks: 'Wall Clocks' };
  const money = n => '\u20B9' + Number(n).toLocaleString('en-IN');
  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  /* ---------- Predictive search ---------- */
  let items = [], photos = {}, ready = null;
  const load = () => ready || (ready = Promise.all([fetch('/api/products').then(r => (r.ok ? r.json() : [])), fetch('/api/photos').then(r => (r.ok ? r.json() : {}))])
    .then(([p, ph]) => { photos = ph || {}; items = p.map(x => ({ p: x, h: norm([x.name, x.tag, x.material, x.finish, NAMES[x.category] || x.category].filter(Boolean).join(' ')) })); })
    .catch(() => { ready = null; }));
  function find(q) {
    const t = norm(q).split(/\s+/).filter(Boolean); if (!t.length) return [];
    return items.filter(i => t.every(w => i.h.includes(w)))
      .map(i => { const n = norm(i.p.name); return { p: i.p, s: n.startsWith(t[0]) ? 3 : n.includes(t[0]) ? 2 : 1 }; })
      .sort((a, b) => b.s - a.s || a.p.name.localeCompare(b.p.name)).slice(0, 6).map(x => x.p);
  }
  const row = (p, i, id) => { const u = (photos[p.id] || [])[0];
    return '<li class="sx-li" role="option" id="' + id + '-' + i + '" data-id="' + p.id + '" aria-selected="false"><span class="sx-t"' + (u ? ' style="background-image:url(' + u + ')"' : '') + '></span>' +
      '<span class="sx-n"><span class="sx-nm">' + esc(p.name) + '</span><small>' + esc(NAMES[p.category] || p.category) + '</small></span><span class="sx-p">' + money(p.price) + '</span></li>'; };
  const toShop = () => { const s = $('#shop'); if (s) s.scrollIntoView({ behavior: 'smooth' }); };

  function bind(input, box, id, done, openOnFocus) {
    let act = -1;
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false');
    const opts = () => [...box.querySelectorAll('.sx-li')];
    function mark(n) {
      const o = opts(); act = o.length ? (n + o.length) % o.length : -1;
      o.forEach((el, i) => el.setAttribute('aria-selected', i === act));
      if (act >= 0) { input.setAttribute('aria-activedescendant', o[act].id); o[act].scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
    }
    async function paint() {
      await load(); const q = input.value.trim(); act = -1; input.removeAttribute('aria-activedescendant');
      if (!q) { const cats = [...new Set(items.map(i => i.p.category))]; box.innerHTML = cats.length ? '<p class="sx-h">Browse</p><div class="sx-c">' + cats.map(c => '<button type="button" data-cat="' + esc(c) + '">' + esc(NAMES[c] || c) + '</button>').join('') + '</div>' : ''; }
      else { const l = find(q); box.innerHTML = l.length ? '<ul class="sx-list" role="listbox" id="' + id + '-l" aria-label="Matching pieces">' + l.map((p, i) => row(p, i, id)).join('') + '</ul><button type="button" class="sx-all" data-all>See all results</button>' : '<p class="sx-e">No pieces match \u201C' + esc(q) + '\u201D. Try another word.</p>'; }
      const ul = box.querySelector('ul'); ul ? input.setAttribute('aria-controls', ul.id) : input.removeAttribute('aria-controls');
      box.hidden = false; input.setAttribute('aria-expanded', 'true');
    }
    const pick = el => { done(); location.hash = 'product-' + el.dataset.id; };
    const all = () => { const q = input.value.trim(), s = $('#q'); done(); if (s) { s.value = q; s.dispatchEvent(new Event('input')); } toShop(); };
    input.addEventListener('input', paint);
    if (openOnFocus) input.addEventListener('focus', paint);
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (box.hidden) paint(); else mark(act + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mark(act < 0 ? opts().length - 1 : act - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); const o = opts(); act >= 0 && o[act] ? pick(o[act]) : (input.value.trim() ? all() : 0); }
      else if (e.key === 'Escape') done();
    });
    box.addEventListener('click', e => {
      const li = e.target.closest('.sx-li'); if (li) return pick(li);
      if (e.target.closest('[data-all]')) return all();
      const c = e.target.closest('[data-cat]');
      if (c) { done(); const b = $('#filters button[data-c="' + c.dataset.cat + '"]'); if (b) b.click(); toShop(); }
    });
    return { paint };
  }

  // Desktop: dropdown under the header search box
  const nq = $('#navQ'), navr = $('.nav-r');
  if (nq && navr) {
    const dd = document.createElement('div'); dd.className = 'sx-dd'; dd.id = 'sxd'; dd.hidden = true; navr.append(dd);
    const shut = () => { dd.hidden = true; nq.setAttribute('aria-expanded', 'false'); };
    bind(nq, dd, 'sxd', shut, true);
    document.addEventListener('pointerdown', e => { if (!dd.hidden && !e.target.closest('.srch,.sx-dd')) shut(); });
  }

  // Phones and tablets: a search sheet opened by the search icon
  const bg = document.createElement('div'); bg.className = 'sx-bg'; bg.hidden = true;
  const sx = document.createElement('div'); sx.className = 'sx'; sx.hidden = true; sx.setAttribute('role', 'dialog'); sx.setAttribute('aria-modal', 'true'); sx.setAttribute('aria-label', 'Search');
  sx.innerHTML = '<div class="sx-bar"><input id="sxq" type="search" placeholder="Search furniture, clocks, d\u00E9cor" autocomplete="off" enterkeyhint="search" aria-label="Search products"><button type="button" class="sx-x" aria-label="Close search">&#10005;</button></div><div id="sxr"></div>';
  document.body.append(bg, sx);
  const inp = sx.querySelector('#sxq'); let opener = null, locked = false;
  const close = () => { if (sx.hidden) return; sx.hidden = true; bg.hidden = true; inp.setAttribute('aria-expanded', 'false'); if (locked) { document.documentElement.classList.remove('sx-open'); locked = false; } if (opener) { opener.focus(); opener = null; } };
  const sheet = bind(inp, sx.querySelector('#sxr'), 'sxr', close, false);
  bg.addEventListener('click', close); sx.querySelector('.sx-x').addEventListener('click', close);
  document.addEventListener('keydown', e => {
    if (sx.hidden) return;
    if (e.key === 'Escape') return close();
    if (e.key === 'Tab') { const f = [...sx.querySelectorAll('input,button')].filter(x => x.offsetParent !== null); if (!f.length) return; const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
  });
  document.addEventListener('click', e => {
    const t = e.target.closest('#navSearch'); if (!t) return;
    e.preventDefault(); e.stopPropagation(); opener = t; sx.hidden = false; bg.hidden = false;
    document.documentElement.classList.add('sx-open'); locked = true;
    inp.value = ''; sheet.paint(); inp.focus();
  }, true);

  /* ---------- Newsletter ---------- */
  const foot = $('footer');
  if (foot && !$('#nl')) {
    foot.insertAdjacentHTML('beforebegin', '<section class="nl" id="nl" aria-labelledby="nlh"><div class="nl-in"><div><p class="eyebrow">Stay in touch</p><h2 id="nlh">New pieces and stories from the workshop</h2></div>' +
      '<form id="nlf" novalidate><label class="vh" for="nle">Email address</label><input id="nle" name="email" type="email" inputmode="email" autocomplete="email" placeholder="Your email address" required>' +
      '<input class="hp" name="hp_note" tabindex="-1" autocomplete="off" aria-hidden="true"><input type="hidden" name="ts" value="' + Date.now() + '"><button class="btn" type="submit">Subscribe</button>' +
      '<p class="nl-n" id="nlm" role="status">By subscribing you agree to our <a href="/policies.html#privacy">privacy policy</a>.</p></form></div></section>');
    const f = $('#nlf'), m = $('#nlm');
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const email = f.email.value.trim(), btn = f.querySelector('button');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { m.className = 'nl-n err'; m.textContent = 'Please enter a valid email address.'; return; }
      btn.disabled = true; m.className = 'nl-n'; m.textContent = 'Subscribing\u2026';
      try {
        const r = await fetch('/api/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, hp_note: f.hp_note.value, ts: f.ts.value }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
        f.reset(); m.className = 'nl-n ok'; m.textContent = 'Thank you. You are on the list.';
      } catch (err) { m.className = 'nl-n err'; m.textContent = err.message || 'Network problem. Please try again.'; }
      finally { btn.disabled = false; }
    });
  }
})();
