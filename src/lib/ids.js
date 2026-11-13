const crypto = require('crypto');
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, easier to read aloud
const code = n => { let s = ''; for (let i = 0; i < n; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)]; return s; };
// Order numbers like MEH7K3P9Q, checked against the orders that already exist
function newOrderId(existing = []) {
  const used = new Set(existing.map(o => o.id));
  for (let i = 0; i < 20; i++) { const id = 'MEH' + code(6); if (!used.has(id)) return id; }
  throw new Error('Could not create a unique order number.');
}
module.exports = { newOrderId, code };
