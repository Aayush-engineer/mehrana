// Proves orders are not lost during payment. Runs on a throwaway COPY of the project; your real data is never touched.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const root = path.resolve(__dirname, '..'), PORT = 3996, base = 'http://127.0.0.1:' + PORT;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mehrana-race-'));
fs.cpSync(root, tmp, { recursive: true, filter: s => { const r = path.relative(root, s).split(path.sep).join('/');
  return !/^(node_modules|\.git|_archive|backups|public\/img)(\/|$)/.test(r) && !/^\.env/.test(r) && !/^data\/(orders|users|admins|invites|audit|enquiries|bulk|session)/.test(r); } });
fs.symlinkSync(path.join(root, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
const sleep = ms => new Promise(r => setTimeout(r, ms)), J = { 'Content-Type': 'application/json' };
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const srv = spawn(process.execPath, ['server.js'], { cwd: tmp, stdio: 'ignore', env: { ...process.env, PORT: String(PORT), NODE_ENV: 'development', ADMIN_KEY: 'race-test-key', PAYMENT_PROVIDER: 'mock', OTP_PROVIDER: 'mock' } });
  try {
    let up = false; for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(base + '/healthz')).ok; } catch { await sleep(250); } }
    ok(up, 'temporary test server started'); if (!up) return;
    const phone = '9876543210';
    const s = await (await fetch(base + '/api/auth/otp/send', { method: 'POST', headers: J, body: JSON.stringify({ phone }) })).json();
    const v = await fetch(base + '/api/auth/otp/verify', { method: 'POST', headers: J, body: JSON.stringify({ phone, code: s.devCode }) });
    const cookie = (v.headers.get('set-cookie') || '').split(';')[0];
    ok(!!cookie, 'test customer signed in'); if (!cookie) return;
    const H = { ...J, Cookie: cookie }, list = await (await fetch(base + '/api/products')).json(), p = list.find(x => !x.soldOut && !x.madeToOrder);
    ok(!!p, 'a buyable product exists'); if (!p) return;
    const order = async () => { const r = await fetch(base + '/api/orders', { method: 'POST', headers: H, body: JSON.stringify({ name: 'Race Test', address: 'Test address, Jodhpur', items: [{ id: p.id, qty: 1 }] }) }); return { st: r.status, d: await r.json() }; };
    const pay = async id => { const r = await fetch(base + '/api/orders/' + id + '/pay', { method: 'POST', headers: H, body: JSON.stringify({ method: 'card', card: { number: '4242 4242 4242 4242' } }) }); return { st: r.status, d: await r.json() }; };
    const A = await order(); ok(A.st === 201 && /^MEH[A-Z0-9]{6}$/.test(A.d.order.id), 'order A created with a new-style number (' + (A.d.order && A.d.order.id) + ')');
    const payA = pay(A.d.order.id); await sleep(300);
    const B = await order(); ok(B.st === 201, 'order B placed while A is being paid');
    const ra = await payA; ok(ra.d.status === 'paid', 'order A payment completed');
    const orders = JSON.parse(fs.readFileSync(path.join(tmp, 'data', 'orders.json'), 'utf8'));
    ok(orders.some(o => o.id === A.d.order.id && o.status === 'paid'), 'order A is saved as paid');
    ok(orders.some(o => o.id === B.d.order.id), 'order B was NOT lost');
    const [x, y] = await Promise.all([pay(B.d.order.id), pay(B.d.order.id)]), c = [x.st, y.st].sort();
    ok(c[0] === 200 && c[1] === 409, 'paying one order twice at once: one succeeds, one is refused (' + c.join(', ') + ')');
  } finally { srv.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(fails ? '\n' + fails + ' check(s) failed.' : '\nOrder safety checks passed.'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} process.exit(1); });
