// Proves the online payment flow against a FAKE Razorpay that runs on this machine. No network, no real money, real data untouched.
// Run: npm run test:pay
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), crypto = require('crypto'), { spawn } = require('child_process');
const root = path.resolve(__dirname, '..'), PORT = 3994, GW = 3993, base = 'http://127.0.0.1:' + PORT;
const SECRET = 'fake_secret', WHS = 'fake_whsec';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mehrana-pay-'));
fs.cpSync(root, tmp, { recursive: true, filter: s => { const r = path.relative(root, s).split(path.sep).join('/');
  return !/^(node_modules|\.git|_archive|backups|public\/img)(\/|$)/.test(r) && !/^\.env/.test(r) && !/^data\/(orders|users|admins|invites|audit|enquiries|quotes|bulk\.json|session)/.test(r); } });
fs.symlinkSync(path.join(root, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
const sleep = ms => new Promise(r => setTimeout(r, ms)), J = { 'Content-Type': 'application/json' }, hex = () => crypto.randomBytes(7).toString('hex');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails++; };

// A tiny fake of the three Razorpay calls we use
const rzOrders = new Map();
const gw = http.createServer((req, res) => {
  let body = ''; req.on('data', d => { body += d; });
  req.on('end', () => {
    const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (!/^Basic /.test(req.headers.authorization || '')) return send(401, { error: { description: 'no auth' } });
    const u = req.url.replace(/^\/v1/, ''); let m;
    if (req.method === 'POST' && u === '/orders') {
      const b = JSON.parse(body || '{}'), id = 'order_' + hex();
      rzOrders.set(id, { id, amount: b.amount, receipt: b.receipt, status: 'created', payments: [] });
      return send(200, { id, entity: 'order', amount: b.amount, currency: b.currency, receipt: b.receipt, status: 'created' });
    }
    if (req.method === 'GET' && (m = /^\/orders\/(\w+)\/payments$/.exec(u))) { const o = rzOrders.get(m[1]); return o ? send(200, { count: o.payments.length, items: o.payments }) : send(400, { error: { description: 'not found' } }); }
    if (req.method === 'GET' && (m = /^\/orders\/(\w+)$/.exec(u))) { const o = rzOrders.get(m[1]); return o ? send(200, { id: o.id, amount: o.amount, amount_paid: o.status === 'paid' ? o.amount : 0, status: o.status }) : send(400, { error: { description: 'not found' } }); }
    send(404, { error: { description: 'unknown' } });
  });
});
const gatewayPays = id => { const o = rzOrders.get(id); o.status = 'paid'; const p = { id: 'pay_' + hex(), status: 'captured', amount: o.amount, order_id: id }; o.payments.push(p); return p; };

const post = async (url, body, headers = {}) => {
  const r = await fetch(base + url, { method: 'POST', headers: { ...J, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { st: r.status, d: await r.json().catch(() => ({})) };
};
const ordersFile = path.join(tmp, 'data', 'orders.json');
const readOrders = () => { try { return JSON.parse(fs.readFileSync(ordersFile, 'utf8')); } catch { return []; } };
const find = id => readOrders().find(o => o.id === id) || {};
const waitFor = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(150); } return false; };
const sig = (rzOrderId, payId) => crypto.createHmac('sha256', SECRET).update(rzOrderId + '|' + payId).digest('hex');
const hook = (event, rzOrderId, pay) => { const body = JSON.stringify({ event, payload: { order: { entity: { id: rzOrderId } }, payment: { entity: pay } } }); return { body, sig: crypto.createHmac('sha256', WHS).update(body).digest('hex') }; };
const create = (phone, items) => post('/api/pay/create', { name: 'Pay Test', address: 'Test address, Jodhpur', phone, items });

(async () => {
  await new Promise(r => gw.listen(GW, '127.0.0.1', r));
  const srv = spawn(process.execPath, ['server.js'], { cwd: tmp, stdio: 'ignore', env: { PATH: process.env.PATH, HOME: process.env.HOME,
    PORT: String(PORT), NODE_ENV: 'development', ADMIN_KEY: 'pay-test-key', ORDER_MODE: 'whatsapp', PAYMENT_PROVIDER: 'mock', OTP_PROVIDER: 'mock',
    PAY_ONLINE: '1', RAZORPAY_KEY_ID: 'rzp_test_fake', RAZORPAY_KEY_SECRET: SECRET, RAZORPAY_WEBHOOK_SECRET: WHS, RAZORPAY_API: 'http://127.0.0.1:' + GW + '/v1',
    PAY_POLL_MS: '400', PAY_RECHECK_MS: '300', TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '' } });
  try {
    let up = false; for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(base + '/healthz')).ok; } catch { await sleep(250); } }
    ok(up, 'temporary test server started'); if (!up) return;
    const cfg = await (await fetch(base + '/api/config')).json();
    ok(cfg.payOnline === true, 'the site reports that online payment is on');
    const list = await (await fetch(base + '/api/products')).json(), p = list.find(x => !x.soldOut && !x.madeToOrder);
    ok(!!p, 'a buyable product exists'); if (!p) return;

    // Create
    const A = await create('9876500101', [{ id: p.id, qty: 2, price: 1 }]);
    const aId = A.d.order && A.d.order.id, aRz = A.d.razorpay && A.d.razorpay.orderId;
    ok(A.st === 201 && A.d.razorpay.amount === p.price * 2 * 100, 'create: the amount comes from server prices, in paise (' + (A.d.razorpay && A.d.razorpay.amount) + ')');
    if (!aId) return;
    ok(find(aId).status === 'awaiting_payment' && find(aId).rzpOrderId === aRz, 'create: the order is saved as awaiting payment');
    ok(rzOrders.get(aRz) && rzOrders.get(aRz).amount === p.price * 2 * 100, 'create: the gateway received the same amount');
    ok(A.d.razorpay.keyId === 'rzp_test_fake' && !JSON.stringify(A.d).includes(SECRET), 'create: only the public key id reaches the browser');

    // Verify (browser path)
    const payA = 'pay_' + hex();
    const v1 = await post('/api/pay/verify', { orderId: aId, razorpay_payment_id: payA, razorpay_signature: 'f'.repeat(64) });
    ok(v1.st === 400 && find(aId).status === 'awaiting_payment', 'verify: a wrong signature is refused');
    const v2 = await post('/api/pay/verify', { orderId: aId, razorpay_payment_id: payA, razorpay_signature: sig('order_someoneelse', payA) });
    ok(v2.st === 400 && find(aId).status === 'awaiting_payment', 'verify: a signature made for another order is refused');
    const v3 = await post('/api/pay/verify', { orderId: aId, razorpay_payment_id: payA, razorpay_signature: sig(aRz, payA) });
    ok(v3.st === 200 && v3.d.paid === true && find(aId).status === 'paid' && find(aId).paymentId === payA && find(aId).paidVia === 'browser', 'verify: the right signature marks the order paid');
    const paidAt = find(aId).paidAt; await post('/api/pay/verify', { orderId: aId, razorpay_payment_id: payA, razorpay_signature: sig(aRz, payA) });
    ok(find(aId).paidAt === paidAt, 'verify: repeating it changes nothing');
    ok((await post('/api/pay/verify', { orderId: 'MEHXXXXXXX', razorpay_payment_id: 'pay_abcdefgh', razorpay_signature: 'a'.repeat(64) })).st === 404, 'verify: an unknown order is refused');

    // Webhook
    const B = await create('9876500102', [{ id: p.id, qty: 1 }]), bId = B.d.order.id, bRz = B.d.razorpay.orderId;
    const hb = hook('order.paid', bRz, { id: 'pay_' + hex(), amount: p.price * 100, order_id: bRz, status: 'captured' });
    const bad = await post('/api/webhooks/razorpay', hb.body, { 'x-razorpay-signature': '0'.repeat(64) });
    ok(bad.st === 400 && find(bId).status === 'awaiting_payment', 'webhook: a bad signature is refused');
    const good = await post('/api/webhooks/razorpay', hb.body, { 'x-razorpay-signature': hb.sig });
    ok(good.st === 200 && find(bId).status === 'paid' && find(bId).paidVia === 'webhook', 'webhook: a good signature marks the order paid');
    const paidAtB = find(bId).paidAt; await post('/api/webhooks/razorpay', hb.body, { 'x-razorpay-signature': hb.sig });
    ok(find(bId).paidAt === paidAtB, 'webhook: receiving it twice changes nothing');

    // Wrong amount
    const C = await create('9876500103', [{ id: p.id, qty: 1 }]), cId = C.d.order.id, cRz = C.d.razorpay.orderId;
    const hc = hook('payment.captured', cRz, { id: 'pay_' + hex(), amount: 100, order_id: cRz, status: 'captured' });
    await post('/api/webhooks/razorpay', hc.body, { 'x-razorpay-signature': hc.sig });
    ok(find(cId).status === 'awaiting_payment', 'webhook: a payment for the wrong amount does not mark the order paid');

    // Safety check (poller)
    const D = await create('9876500104', [{ id: p.id, qty: 1 }]), dId = D.d.order.id;
    gatewayPays(D.d.razorpay.orderId);
    ok(await waitFor(() => find(dId).status === 'paid') && find(dId).paidVia === 'safety-check', 'safety check: a payment the server never heard about is found and marked paid');

    // Closed after the time is up, and a late payment is still found
    const E = await create('9876500105', [{ id: p.id, qty: 1 }]), eId = E.d.order.id;
    const all = readOrders(); all.find(o => o.id === eId).expiresAt = Date.now() - 1000; fs.writeFileSync(ordersFile, JSON.stringify(all));
    ok(await waitFor(() => find(eId).status === 'payment_expired'), 'an unpaid order is closed after its time is up');
    gatewayPays(E.d.razorpay.orderId);
    ok(await waitFor(() => find(eId).status === 'paid'), 'a payment that arrives after the order was closed is still found and marked paid');

    // Bad requests
    ok((await create('12345', [{ id: p.id, qty: 1 }])).st === 400, 'create: an invalid phone is refused');
    ok((await create('9876500106', [])).st === 400, 'create: an empty cart is refused');
  } finally { srv.kill(); gw.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(fails ? '\n' + fails + ' check(s) failed.' : '\nOnline payment flow checks passed.'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); try { gw.close(); fs.rmSync(tmp, { recursive: true, force: true }); } catch {} process.exit(1); });
