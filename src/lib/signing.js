// Signed quote links: Q123456.<22-character HMAC>. The prefix keeps these signatures separate from any other use of the secret.
const crypto = require('crypto');
const mac = (id, secret) => crypto.createHmac('sha256', secret).update('quote:' + id).digest('base64url').slice(0, 22);
exports.sign = (id, secret) => id + '.' + mac(id, secret);
exports.verify = (token, secret) => {
  const m = /^(Q\d{6})\.([A-Za-z0-9_-]{22})$/.exec(String(token));
  if (!m || !secret) return null;
  const a = Buffer.from(m[2]), b = Buffer.from(mac(m[1], secret));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? m[1] : null;
};
