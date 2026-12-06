// Sends a short message to your Telegram when an order is saved. It never blocks or breaks an order.
const TOKEN = process.env.TELEGRAM_BOT_TOKEN, CHAT = process.env.TELEGRAM_CHAT_ID;
module.exports = function notify(text) {
  if (!TOKEN || !CHAT) return;
  fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: CHAT, text: String(text).slice(0, 3500) }),
    signal: AbortSignal.timeout(8000)
  }).catch(() => console.error('order alert could not be sent'));
};
