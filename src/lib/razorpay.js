// Minimal Razorpay client (Orders API) and the two signature checks. No SDK, no new packages.
// Online payments stay completely off unless PAY_ONLINE=1 and the key id and secret are set.
const crypto = require('crypto');

const cfg = () => ({
  keyId: process.env.RAZORPAY_KEY_ID || '',
  secret: process.env.RAZORPAY_KEY_SECRET || '',
  webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  api: (process.env.RAZORPAY_API || 'https://api.razorpay.com/v1').replace(/\/$/, '')
});
const enabled = () => { const c = cfg(); return process.env.PAY_ONLINE === '1' && !!c.keyId && !!c.secret; };

async function call(method, urlPath, body) {
  const c = cfg();
  const r = await fetch(c.api + urlPath, {
    method,
    headers: { 'content-type': 'application/json', authorization: 'Basic ' + Buffer.from(c.keyId + ':' + c.secret).toString('base64') },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('Razorpay answered ' + r.status + ': ' + String((d.error && d.error.description) || '').slice(0, 120)); e.status = r.status; throw e; }
  return d;
}
const createOrder = ({ amountPaise, receipt, notes }) => call('POST', '/orders', { amount: amountPaise, currency: 'INR', receipt, notes });
const fetchOrder = id => call('GET', '/orders/' + encodeURIComponent(id));
const fetchOrderPayments = id => call('GET', '/orders/' + encodeURIComponent(id) + '/payments');

const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const isSig = s => /^[0-9a-f]{64}$/i.test(String(s || ''));
// Checkout signature: HMAC-SHA256 of "order_id|payment_id" with the key secret. Always pass the order id from OUR database.
const verifyPayment = (orderId, paymentId, signature, secret = cfg().secret) =>
  !!secret && isSig(signature) && same(hmac(secret, orderId + '|' + paymentId), String(signature).toLowerCase());
// Webhook signature: HMAC-SHA256 of the raw request bytes with the webhook secret.
const verifyWebhook = (raw, signature, secret = cfg().webhookSecret) =>
  !!secret && Buffer.isBuffer(raw) && isSig(signature) && same(hmac(secret, raw), String(signature).toLowerCase());

module.exports = { cfg, enabled, createOrder, fetchOrder, fetchOrderPayments, verifyPayment, verifyWebhook };
