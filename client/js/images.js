// Photo support. Missing photos fall back to the emoji, so add them gradually.
(function () {
  const load = (n, ok, no) => { const i = new Image(); i.onload = () => ok(i.src); if (no) i.onerror = no; i.src = `/img/${n}.jpg`; };
  const wait = (sel, fn, tries = 20) => { const el = document.querySelector(sel); el ? fn(el) : tries > 0 && setTimeout(() => wait(sel, fn, tries - 1), 300); };
  const bg = (el, overlay, url, pos = 'center') => { el.style.background = `${overlay ? overlay + ',' : ''}url("${url}") ${pos} / cover no-repeat`; };

  // Product cards
  const grid = document.getElementById('grid');
  function cards() {
    grid.querySelectorAll('.card').forEach(c => {
      const t = c.querySelector('.thumb'), id = c.querySelector('[data-add]')?.dataset.add;
      if (!t || !id || t.dataset.img) return;
      t.dataset.img = '1';
      const done = u => { bg(t, '', u, 'center 30%'); t.textContent = ''; t.classList.add('has-img'); };
      const wp = new Image(); wp.onload = () => done(wp.src); wp.onerror = () => load('p' + id, done); wp.src = '/img/opt/p' + id + '-800.webp';
    });
  }
  new MutationObserver(cards).observe(grid, { childList: true }); cards();

  // Hero arches
  document.querySelectorAll('.arch').forEach(a => load('cat-' + a.dataset.c, u => {
    bg(a, 'linear-gradient(180deg,rgba(11,21,48,.05) 35%,rgba(11,21,48,.82))', u);
    a.classList.add('has-img');
    const ic = a.querySelector('.ic'); if (ic) ic.style.display = 'none';
  }));

  // Story and bulk bands keep the palette through an overlay
  load('workshop', u => bg(document.querySelector('.story'), 'linear-gradient(160deg,rgba(138,42,59,.9),rgba(91,22,35,.94))', u));
  load('bulk', u => wait('.bulk', el => bg(el, 'linear-gradient(rgba(11,21,48,.9),rgba(11,21,48,.93))', u)));

  // Quick view: main photo plus tappable thumbnails
  function quick() {
    const art = document.querySelector('#fxBody .qv-art');
    if (!art || art.dataset.img) return;
    art.dataset.img = '1';
    const id = document.querySelector('#fxBody [data-qadd]')?.dataset.qadd; if (!id) return;
    const names = [`p${id}`, `p${id}-2`, `p${id}-3`, `p${id}-4`], found = [];
    let left = names.length;
    function fin() {
      if (--left) return;
      const list = found.filter(Boolean);
      if (!list.length || !art.isConnected) return;
      const show = u => { bg(art, '', u, 'center 30%'); art.classList.add('has-img'); };
      art.textContent = ''; show(list[0]);
      if (list.length > 1) {
        const bar = document.createElement('div'); bar.className = 'qv-thumbs';
        list.forEach((u, i) => {
          const b = document.createElement('button'); b.type = 'button';
          b.setAttribute('aria-label', 'Photo ' + (i + 1)); b.style.backgroundImage = `url("${u}")`;
          if (!i) b.className = 'on';
          b.onclick = () => { show(u); bar.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); };
          bar.append(b);
        });
        art.append(bar);
      }
    }
    names.forEach((n, k) => load(n, u => { found[k] = u; fin(); }, fin));
  }
  const fx = document.getElementById('fxBody');
  if (fx) new MutationObserver(quick).observe(fx, { childList: true });
})();