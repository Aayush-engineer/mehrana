(function () {
  // One lockup, drawn at fixed proportions: emblem, wordmark, tagline centred under the wordmark
  const LOCKUP = `<svg class="lk" viewBox="0 0 548.3 100" role="img" aria-label="Mehrana, Jodhpur · Marwar" xmlns="http://www.w3.org/2000/svg">
<image href="/img/brand-mark.png" x="0" y="0" width="92.3" height="100"/>
<image href="/img/brand-word.png" x="118.3" y="4.3" width="430" height="72.4"/>
<text x="183.3" y="95.7" textLength="300" lengthAdjust="spacing" font-family="'Cormorant Garamond',Georgia,serif" font-weight="700" font-size="20" fill="#96651C">JODHPUR · MARWAR</text></svg>`;

  function header(el) {
    if (el.dataset.brand === '2') return;
    el.dataset.brand = '2'; el.removeAttribute('aria-label'); el.innerHTML = LOCKUP;
  }
  document.querySelectorAll('.nav .logo').forEach(header);

  // Product page bar is built when a product opens
  const pdp = document.getElementById('pdp');
  if (pdp) new MutationObserver(() => pdp.querySelectorAll('.pdp-bar .logo').forEach(header)).observe(pdp, { childList: true });

  // Mobile menu
  const mb = document.querySelector('.mm-head b');
  if (mb) { mb.style.cssText = 'display:block;line-height:0'; mb.innerHTML = LOCKUP; }

  // Footer
  const fs = document.querySelector('footer strong');
  if (fs) fs.outerHTML = '<img class="brand-f" src="/img/logo-stack-light.png" width="150" height="102" alt="Mehrana">';
  const copy = document.querySelector('footer .copy');
  if (copy && !document.querySelector('.brand-div')) copy.insertAdjacentHTML('beforebegin', '<img class="brand-div" src="/img/divider-light.png" width="220" height="18" alt="" aria-hidden="true">');
})();