(function () {
  // Grids fit the number of products (the category rows load a moment after the page)
  let tries = 0;
  const fit = setInterval(() => {
    document.querySelectorAll('.row .bs-grid').forEach(g => g.style.setProperty('--n', Math.min(4, g.children.length) || 4));
    if (++tries > 20) clearInterval(fit);
  }, 300);

  // Hero collage from your own product photos. Skipped if you add public/img/hero1.jpg.
  const hero = document.getElementById('top');
  if (!hero) return;
  if (matchMedia('(max-width:900px)').matches) return;   // phones show the carousel instead, which hides this collage
  let photos = {};
  const probe = id => Promise.resolve((photos[id] || [])[0] || null);   // read the photo list instead of downloading every photo to test it
  const hp = new Image();
  hp.onerror = async () => {
    try {
      const list = await (await fetch('/api/products')).json();
      photos = await fetch('/api/photos').then(r => r.json()).catch(() => ({}));
      const frames = [];
      for (const c of ['furniture', 'wall-clocks', 'handicrafts']) {
        for (const p of list.filter(x => x.category === c)) {
          const u = await probe(p.id);
          if (u) { frames.push({ p, u }); break; }
        }
      }
      if (!frames.length) return;
      const box = document.createElement('div');
      box.className = 'hero-collage';
      frames.forEach(({ p, u }) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'hc'; b.dataset.view = p.id;
        b.setAttribute('aria-label', 'View ' + p.name);
        b.style.backgroundImage = `url("${u}")`;
        box.append(b);
      });
      hero.append(box);
    } catch {}
  };
  fetch('/img/hero1.jpg', { method: 'HEAD' }).then(r => { if (!r.ok) hp.onerror(); }).catch(() => hp.onerror());
})();