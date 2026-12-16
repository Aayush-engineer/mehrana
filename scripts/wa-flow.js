// Proves the WhatsApp order flow: server-side pricing, coupons, limits, admin confirm, sales count, tracking.
// Runs on a throwaway COPY of the project; your real data is never touched. Run: npm run test:wa
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const root = path.resolve(__dirname, '..'), PORT = 3995, base = 'http://127.0.0.1:' + PORT;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mehrana-wa-'));
fs.cpSync(root, tmp, { recursive: true, filter: s => { const r = path.relative(root, s).split(path.sep).join('/');
  return !/^(node_modules|\.git|_archive|backups|public\/img)(\/|$)/.test(r) && !/^\.env/.test(r) && !/^data\/(orders|users|admins|invites|audit|enquiries|quotes|bulk\.json|session)/.test(r); } });
fs.symlinkSync(path.join(root, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
const sleep = ms => new Promise(r => setTimeout(r, ms)), J = { 'Content-Type': 'application/json' };
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails++; };
const call = async (method, url, body, cookie) => {
  const r = await fetch(base + url, { method, headers: { ...J, ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { st: r.status, d: await r.json().catch(() => ({})) };
};
const order = (phone, items, extra = {}) => call('POST', '/api/orders/whatsapp', { name: 'Test Customer', address: 'Test address, Jodhpur', phone, items, ...extra });
const tot = r => (r.d.order || {}).total;

(async () => {
  const srv = spawn(process.execPath, ['server.js'], { cwd: tmp, stdio: 'ignore', env: { PATH: process.env.PATH, HOME: process.env.HOME,
    PORT: String(PORT), NODE_ENV: 'development', ADMIN_KEY: 'wa-test-key', ORDER_MODE: 'whatsapp', PAYMENT_PROVIDER: 'mock', OTP_PROVIDER: 'mock',
    TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '' } });
  try {
    let up = false; for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(base + '/healthz')).ok; } catch { await sleep(250); } }
    ok(up, 'temporary test server started'); if (!up) return;
    const cfg = await (await fetch(base + '/api/config')).json();
    ok(cfg.orderMode === 'whatsapp', 'site is in WhatsApp ordering mode');
    const list = await (await fetch(base + '/api/products')).json(), p = list.find(x => !x.soldOut);
    ok(!!p, 'a buyable product exists'); if (!p) return;
    let saved = 0;

    // Prices are decided by the server
    const A = await order('9876500001', [{ id: p.id, qty: 2 }]);
    ok(A.st === 201 && /^MEH[A-Z0-9]{6}$/.test((A.d.order || {}).id || ''), 'order created with a new-style number (' + (A.d.order && A.d.order.id) + ')');
    if (!A.d.order) return; saved++;
    ok(tot(A) === p.price * 2, 'total comes from server prices (' + tot(A) + ')');
    ok(typeof A.d.message === 'string' && A.d.message.includes(A.d.order.id), 'WhatsApp message contains the order number');
    const B = await order('9876500002', [{ id: p.id, qty: 1, price: 1 }], { coupon: 'NOT-A-REAL-CODE' }); if (B.st === 201) saved++;
    ok(B.st === 201 && tot(B) === p.price, 'a price sent by the browser is ignored, and an unknown coupon gives no discount');
    const coupons = JSON.parse(fs.readFileSync(path.join(tmp, 'data', 'coupons.json'), 'utf8'));
    const code = Object.keys(coupons).find(k => Number(coupons[k]) > 0 && Number(coupons[k]) <= 100);
    if (code) {
      const C = await order('9876500003', [{ id: p.id, qty: 1 }], { coupon: code.toLowerCase() }); if (C.st === 201) saved++;
      ok(C.st === 201 && tot(C) === p.price - Math.round(p.price * Number(coupons[code]) / 100), 'coupon ' + code + ' is applied by the server');
    } else console.log('note  no coupon in data/coupons.json, coupon check skipped');

    // Bad requests are refused (these do not use up the order limit)
    const bad = [
      ['invalid phone', await order('12345', [{ id: p.id, qty: 1 }])],
      ['empty cart', await order('9876500009', [])],
      ['unknown product', await order('9876500009', [{ id: 999999, qty: 1 }])],
      ['quantity too large', await order('9876500009', [{ id: p.id, qty: 500 }])],
      ['missing address', await call('POST', '/api/orders/whatsapp', { name: 'T', phone: '9876500009', items: [{ id: p.id, qty: 1 }] })],
    ];
    for (const [n, r] of bad) ok(r.st === 400, 'refused: ' + n + ' (' + r.st + ')');
    const so = list.find(x => x.soldOut);
    if (so) { const r = await order('9876500009', [{ id: so.id, qty: 1 }]); ok(r.st === 400, 'refused: sold-out product'); }

    // One device placing many orders is blocked
    let blocked = 0, made = 0;
    for (let i = 4; i <= 9; i++) {
      const r = await order('98765000' + String(i).padStart(2, '0'), [{ id: p.id, qty: 1 }]);
      if (r.st === 429) { blocked++; break; } if (r.st === 201) { made++; saved++; }
    }
    ok(blocked === 1, 'one device placing many orders is blocked (' + made + ' more accepted first)');

    // Admin: owner account, see orders, confirm one, check sales
    ok((await call('GET', '/api/admin/orders')).st === 401, 'order list is locked without an admin login');
    const su = await fetch(base + '/api/staff/signup', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Test Owner', email: 'owner@example.com', password: 'a-long-test-password', code: 'wa-test-key' }) });
    const cookie = (su.headers.get('set-cookie') || '').split(';')[0];
    ok(su.status === 201 && !!cookie, 'owner account created with the setup code'); if (!cookie) return;
    const all = await call('GET', '/api/admin/orders', null, cookie);
    ok(Array.isArray(all.d) && all.d.length === saved, 'admin sees every saved order (' + (all.d.length) + ' of ' + saved + ')');
    ok(Array.isArray(all.d) && all.d.every(o => o.status === 'pending_payment'), 'new WhatsApp orders start as new');
    const id = A.d.order.id;
    ok((await call('PATCH', '/api/admin/orders/' + id, { status: 'bogus' }, cookie)).st === 400, 'an invalid status is refused');
    const conf = await call('PATCH', '/api/admin/orders/' + id, { status: 'confirmed' }, cookie);
    ok(conf.st === 200 && conf.d.status === 'confirmed', 'order can be confirmed');
    const ov = await call('GET', '/api/admin/overview', null, cookie);
    ok(ov.d.sales === tot(A) && ov.d.orders === 1, 'dashboard counts only the confirmed order as a sale (' + ov.d.sales + ')');
    ok(ov.d.toShip === 1 && ov.d.pendingPay === saved - 1, 'dashboard shows 1 to ship and ' + (saved - 1) + ' new');

    // Customer tracking
    const t = await call('POST', '/api/track', { id, phone: '9876500001' });
    ok(t.st === 200 && t.d.status === 'confirmed', 'customer can track the order with number and phone');
    ok((await call('POST', '/api/track', { id, phone: '9876599999' })).st === 404, 'tracking with the wrong phone is refused');

    // Shareable quote
    const qc = await call('POST', '/api/admin/quotes', { name: 'Gift Buyer', phone: '9876500077', days: 7, items: [{ id: p.id, qty: 25 }], extras: [{ label: 'Gift packaging', unit: 100, qty: 25 }] }, cookie);
    ok(qc.st === 201 && /\/quote\/Q\d{6}\.[A-Za-z0-9_-]{22}$/.test(qc.d.url || ''), 'admin can create a signed quote link');
    ok(qc.d.total === Math.round(p.price * 0.9) * 25 + 2500, 'quote total uses the 10% tier on pieces and no discount on extras (' + qc.d.total + ')');
    const qpath = new URL(qc.d.url).pathname, qres = await fetch(base + qpath), qhtml = await qres.text();
    ok(qres.status === 200 && qhtml.includes('Gift Buyer') && qhtml.includes('Accept'), 'the customer can open the quote page');
    ok((await fetch(base + qpath.slice(0, -1) + (qpath.endsWith('A') ? 'B' : 'A'))).status === 404, 'a tampered quote link is refused');
    ok((await call('POST', '/api/admin/quotes', { name: 'x', items: [{ id: p.id, qty: 1 }] })).st === 401, 'creating a quote needs an admin login');
  } finally { srv.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(fails ? '\n' + fails + ' check(s) failed.' : '\nWhatsApp order flow checks passed.'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} process.exit(1); });
