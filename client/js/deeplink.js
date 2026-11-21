// A product page's "Add to cart" opens the home page as /?add=ID. This puts that product in the cart and opens it.
(() => {
  const m = /[?&]add=(\d{1,9})(?:&|$)/.exec(location.search); if (!m) return;
  const id = +m[1];
  const go = tries => {
    if (typeof cart === 'undefined' || typeof save !== 'function' || typeof openCart !== 'function' || !document.getElementById('openCart'))
      return tries > 0 && setTimeout(() => go(tries - 1), 250);
    const l = cart.find(i => i.id === id); l ? l.qty++ : cart.push({ id, qty: 1 });
    save(); openCart(true);
    history.replaceState(null, '', location.pathname + location.hash);
  };
  go(40);
})();
