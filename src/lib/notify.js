// Telegram messages to the shop owner.
// notify() is for new orders. notify.ops() is for server alerts: it never carries personal data,
// is only active in production, and is rate-limited (the limit is kept in a temp file, so it survives restarts).
const fs = require('fs'), os = require('os'), path = require('path');
const TOKEN = process.env.TELEGRAM_BOT_TOKEN, CHAT = process.env.TELEGRAM_CHAT_ID;

function send(text) {
  if (!TOKEN || !CHAT) return Promise.resolve();
  return fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: CHAT, text: String(text).slice(0, 3500) }),
    signal: AbortSignal.timeout(8000)
  }).then(() => {}).catch(() => console.error('alert could not be sent'));
}

function ops(key, text, gap = 600e3) {
  if (process.env.NODE_ENV !== 'production' || !TOKEN || !CHAT) return Promise.resolve();
  const file = path.join(os.tmpdir(), 'mehrana-ops-alerts.json'), now = Date.now();
  let s = {}; try { s = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  s.keys = s.keys || {}; s.sent = (s.sent || []).filter(t => now - t < 3600e3);
  if (s.keys[key] && now - s.keys[key] < gap) return Promise.resolve();
  if (s.sent.length >= 8) return Promise.resolve();
  s.keys[key] = now; s.sent.push(now);
  try { fs.writeFileSync(file, JSON.stringify(s)); } catch {}
  return send('Mehrana: ' + text);
}

module.exports = function notify(text) { send(text); };
module.exports.ops = ops;
