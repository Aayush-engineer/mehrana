// Bulk and gifting section. No prices are shown here: customers are sent to WhatsApp and we reply with a quote.
(function () {
  const number = typeof WHATSAPP !== 'undefined' ? WHATSAPP : '';
  const text = 'Hello Mehrana, I would like a quote for a bulk or gifting order.\n\nOccasion:\nPieces I like:\nQuantity:\nNeeded by:\nDelivery city:';
  const link = 'https://wa.me/' + number + '?text=' + encodeURIComponent(text);
  const html = `
<section class="bulk" id="bulk" style="grid-template-columns:1fr;text-align:center">
  <div class="bulk-left" style="max-width:720px;margin:0 auto">
    <h2>Bulk and gifting orders</h2>
    <p>Gifts for your team or clients, festival hampers, wedding favours, or pieces for a hotel, caf\u00e9 or home project. We offer special pricing on larger orders, and we quote each one personally.</p>
    <p>Ask us about logo or name branding, gift packaging and personal message cards.</p>
    <a class="btn" id="bulkWa" href="${link}" target="_blank" rel="noopener">Get a bulk quote on WhatsApp</a>
    <p class="est-note" style="margin-top:1rem">Tell us the occasion, the pieces you like, the quantity and the date you need them by. We will reply with a price.</p>
  </div>
</section>`;
  (document.querySelector('#custom') || document.querySelector('.story')).insertAdjacentHTML('beforebegin', html);
  document.querySelector('.nav nav')?.insertAdjacentHTML('beforeend', '<a href="#bulk">Bulk &amp; gifting</a>');
  document.querySelector('.hero .btn')?.insertAdjacentHTML('afterend', '<a class="btn2" href="#bulk">Bulk &amp; gifting orders</a>');
})();
