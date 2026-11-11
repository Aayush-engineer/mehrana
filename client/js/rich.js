(function () {
  // Grids fit the number of products (the category rows load a moment after the page)
  let tries = 0;
  const fit = setInterval(() => {
    document.querySelectorAll('.row .bs-grid').forEach(g => g.style.setProperty('--n', Math.min(4, g.children.length) || 4));
    if (++tries > 20) clearInterval(fit);
  }, 300);

  // Hero collage from your own product photos. Skipped if you add public/img/hero.jpg.
  const hero = document.getElementById('top');
  if (!hero) return;
  const probe = id => new Promise(ok => { const i = new Image(); i.onload = () => ok(i.src); i.onerror = () => ok(null); i.src = `/img/p${id}.jpg`; });
  const hp = new Image();
  hp.onerror = async () => {
    try {
      const list = await (await fetch('/api/products')).json();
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
  hp.src = '/img/hero.jpg';
})();