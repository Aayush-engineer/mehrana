// Needs WHATSAPP from extras.js. Edit the answers below so they match your real policies.
const FAQ = [
  { label: 'Delivery', keys: ['deliver', 'ship', 'dispatch', 'pincode', 'how long'],
    a: 'Open any piece and use "Check delivery" with your pincode to see an estimated delivery window.' },
  { label: 'Payment', keys: ['pay', 'upi', 'card', 'cod', 'cash'],
    a: 'After you place your order, we confirm it with you on WhatsApp, including payment options and delivery details.' },
  { label: 'Custom size', keys: ['custom', 'size', 'made to', 'measure', 'finish', 'colour', 'color'],
    a: 'Yes, we make furniture to your size. Fill in the "Made to your size" form on this page and we will reply with options and a price.' },
  { label: 'Care', keys: ['care', 'clean', 'polish', 'maintain'],
    a: 'Wipe wood with a dry, soft cloth and keep it away from standing water and strong direct sun.' },
  { label: 'Returns', keys: ['return', 'refund', 'exchange', 'damage', 'broken'],
    a: 'If something arrives damaged or is not right, message us on WhatsApp with your order number and photos, and our team will help you with the next steps.' }
];

document.querySelector('.wa')?.remove(); // remove the plain WhatsApp button

document.body.insertAdjacentHTML('beforeend', `
<button class="bot-fab" id="botFab" aria-label="Open chat help">💬 <span class="wt">Need help?</span></button>
<section class="bot-panel" id="botPanel" hidden aria-label="Chat help">
  <header><b>Mehrana help</b><button id="botX" aria-label="Close chat">✕</button></header>
  <div class="bot-msgs" id="botMsgs" aria-live="polite"></div>
  <div class="bot-quick" id="botQuick"></div>
  <form id="botForm"><input id="botIn" placeholder="Type your question…" autocomplete="off" aria-label="Your question"><button type="submit">Send</button></form>
</section>`);

const msgs = document.getElementById('botMsgs'), panel = document.getElementById('botPanel');
const say = (text, who = 'bot', link) => {
  const d = document.createElement('div'); d.className = 'bm ' + who; d.textContent = text;
  if (link) { const a = document.createElement('a'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Chat with us on WhatsApp'; d.append(document.createElement('br'), a); }
  msgs.append(d); msgs.scrollTop = msgs.scrollHeight;
};
const wa = q => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(q ? 'Hello Mehrana. ' + q : 'Hello Mehrana')}`;

async function suggest(q) {
  try {
    const r = await fetch('/api/assist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q }) });
    const d = await r.json();
    if (!r.ok || !Array.isArray(d.items)) throw new Error('no answer');
    if (!d.items.length) return say(d.reply, 'bot', wa(q));
    say(d.reply);
    const box = document.createElement('div'); box.className = 'bm bot';
    d.items.forEach(i => {
      const a = document.createElement('a'); a.href = '#product-' + i.id; a.style.display = 'block';
      a.textContent = i.name + ' - \u20B9' + Number(i.price).toLocaleString('en-IN') + (i.madeToOrder ? ' (made to order)' : '');
      a.onclick = () => toggle(false); box.append(a);
    });
    msgs.append(box); msgs.scrollTop = msgs.scrollHeight;
  } catch { say('I am not sure about that one. Our team can help you directly:', 'bot', wa(q)); }
}
function answer(q) {
  const t = q.toLowerCase();
  const hit = FAQ.find(f => f.keys.some(k => t.includes(k)));
  if (hit) return say(hit.a);
  suggest(q);
}
document.getElementById('botQuick').innerHTML =
  FAQ.map(f => `<button type="button" data-q="${f.label}">${f.label}</button>`).join('') + '<button type="button" data-q="__wa">Talk to a person</button>';
document.getElementById('botQuick').onclick = e => {
  const q = e.target.dataset.q; if (!q) return;
  if (q === '__wa') return say('Happy to help. Tap below to reach us:', 'bot', wa());
  say(q, 'me'); answer(q);
};
document.getElementById('botForm').onsubmit = e => {
  e.preventDefault();
  const i = document.getElementById('botIn'), q = i.value.trim(); if (!q) return;
  say(q.slice(0, 300), 'me'); i.value = ''; answer(q);
};
const toggle = open => { panel.hidden = !open; if (open && !msgs.children.length) say('Namaste! Ask me about delivery, payment, custom sizes or care. I can also connect you to our team on WhatsApp.'); };
document.getElementById('botFab').onclick = () => toggle(panel.hidden);
document.getElementById('botX').onclick = () => toggle(false);