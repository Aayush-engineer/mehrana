// Shares one /api/products request between all scripts on the page (30 second memory).
(function () {
  const f = window.fetch.bind(window); let p = null, t = 0;
  window.fetch = function (u, o) {
    const url = typeof u === 'string' ? u : (u && u.url) || '';
    const get = !o || !o.method || String(o.method).toUpperCase() === 'GET';
    if (get && url === '/api/products') {
      if (!p || Date.now() - t > 30000) { t = Date.now(); p = f(u, o).then(r => { if (!r.ok) p = null; return r; }, e => { p = null; throw e; }); }
      return p.then(r => r.clone());
    }
    return f(u, o);
  };
})();
