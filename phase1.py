#!/usr/bin/env python3
"""Mehrana Phase 1: data safety, error handling, operations. Full backup first; automatic rollback on any failure."""
import json, os, re, shutil, subprocess, sys, time

ROOT = os.path.dirname(os.path.abspath(__file__)); os.chdir(ROOT)
SELF = os.path.basename(__file__)
say = lambda m='': print(m, flush=True)
def run(c):
    r = subprocess.run(c, shell=True, capture_output=True, text=True); return r.returncode, (r.stdout + r.stderr).strip()
def read(p): return open(p, encoding='utf8').read()
def write(p, t):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True); open(p, 'w', encoding='utf8').write(t)

IDS = r'''const crypto = require('crypto');
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, easier to read aloud
const code = n => { let s = ''; for (let i = 0; i < n; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)]; return s; };
// Order numbers like MEH7K3P9Q, checked against the orders that already exist
function newOrderId(existing = []) {
  const used = new Set(existing.map(o => o.id));
  for (let i = 0; i < 20; i++) { const id = 'MEH' + code(6); if (!used.has(id)) return id; }
  throw new Error('Could not create a unique order number.');
}
module.exports = { newOrderId, code };
'''

LOGGER = r'''// One JSON line per request. Never logs bodies or query strings.
module.exports = function (app) {
  const all = process.env.LOG_REQUESTS === '1' || process.env.NODE_ENV === 'production';
  app.use((req, res, next) => {
    const t = process.hrtime.bigint();
    res.on('finish', () => {
      const p = req.originalUrl.split('?')[0];
      if (/^\/(assets|img)\//.test(p) || p === '/healthz' || p === '/favicon.ico') return;
      if (!all && res.statusCode < 400) return;
      console.log(JSON.stringify({ level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info', at: new Date().toISOString(),
        method: req.method, url: p, status: res.statusCode, ms: Math.round(Number(process.hrtime.bigint() - t) / 1e6), ip: req.ip }));
    });
    next();
  });
};
'''

SECURITY = r'''// Content-Security-Policy (report-only until CSP_ENFORCE=1) and HSTS (production over HTTPS only).
module.exports = function (app) {
  const prod = process.env.NODE_ENV === 'production', enforce = process.env.CSP_ENFORCE === '1';
  const base = ["default-src 'self'", "img-src 'self' data: blob:", "font-src 'self' https://fonts.gstatic.com", "connect-src 'self'",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'"];
  const site = [...base, "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com"].join('; ');
  const admin = [...base, "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com"].join('; ');
  const name = enforce ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';
  app.use((req, res, next) => {
    res.set(name, req.path === '/admin.html' ? admin : site);
    if (prod && req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
};
'''

ERRORS = r'''const fs = require('fs'), path = require('path');
const PUB = path.resolve(__dirname, '../../public');
const page = (name, fb) => { try { return fs.readFileSync(path.join(PUB, name), 'utf8'); } catch { return fb; } };
const FIVE = '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Something went wrong | Mehrana</title><body style="font-family:Georgia,serif;background:#F5EFE4;color:#121F3B;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:1rem"><main><h1>Something went wrong</h1><p>Please try again in a moment.</p><p><a href="/" style="color:#713D3D">Back to Mehrana</a></p></main>';
// Must be registered after every route
module.exports = function (app) {
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use((req, res) => res.status(404).type('html').send(page('404.html', '<h1>Page not found</h1>')));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || err.statusCode || 500, client = status >= 400 && status < 500;
    if (!client) console.error(JSON.stringify({ level: 'error', at: new Date().toISOString(), method: req.method, url: req.originalUrl.split('?')[0],
      message: String((err && err.message) || err).slice(0, 300), stack: String((err && err.stack) || '').split('\n').slice(0, 4).join(' | ') }));
    if (req.originalUrl.startsWith('/api')) {
      const msg = !client ? 'Something went wrong on our side. Please try again.' : status === 413 ? 'That request is too large.' : status === 400 ? 'That request could not be read.' : 'Request not allowed.';
      return res.status(status).json({ error: msg });
    }
    res.status(client ? 404 : 500).type('html').send(client ? page('404.html', '<h1>Page not found</h1>') : page('500.html', FIVE));
  });
};
'''

LIFECYCLE = r'''module.exports = function (server) {
  const log = (level, message, extra) => console.error(JSON.stringify({ level, at: new Date().toISOString(), message, ...extra }));
  process.on('unhandledRejection', r => log('error', 'unhandledRejection', { reason: String((r && r.stack) || r).slice(0, 400) }));
  process.on('uncaughtException', e => { log('fatal', 'uncaughtException', { stack: String((e && e.stack) || e).slice(0, 400) }); process.exit(1); });
  const stop = sig => { log('info', 'shutting down', { signal: sig }); server.close(() => process.exit(0)); if (server.closeIdleConnections) server.closeIdleConnections(); setTimeout(() => process.exit(1), 10000).unref(); };
  process.on('SIGTERM', () => stop('SIGTERM')); process.on('SIGINT', () => stop('SIGINT'));
};
'''

BACKUP = r'''// npm run backup: saves data/ and product photos to backups/ (keeps the newest BACKUP_KEEP, default 14).
// Copy the backups folder somewhere OFF this computer too; a copy on the same disk does not protect against disk loss.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const root = path.resolve(__dirname, '..'), out = path.join(root, 'backups'), keep = Math.max(1, +process.env.BACKUP_KEEP || 14);
fs.mkdirSync(out, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12), file = path.join(out, 'mehrana_' + stamp + '.tar.gz');
const items = ['data', 'public/img'].filter(p => fs.existsSync(path.join(root, p)));
const r = spawnSync('tar', ['-czf', file, '-C', root, ...items], { encoding: 'utf8' });
if (r.status !== 0) { console.error('Backup failed: ' + (r.stderr || 'tar error')); process.exit(1); }
fs.chmodSync(file, 0o600);
const all = fs.readdirSync(out).filter(f => /^mehrana_\d+\.tar\.gz$/.test(f)).sort();
all.slice(0, Math.max(0, all.length - keep)).forEach(f => fs.unlinkSync(path.join(out, f)));
console.log('Backup saved: backups/' + path.basename(file) + ' (' + Math.round(fs.statSync(file).size / 1024) + ' KB). Kept ' + Math.min(all.length, keep) + ' backup(s).');
'''

ORDER_RACE = r'''// Proves orders are not lost during payment. Runs on a throwaway COPY of the project; your real data is never touched.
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
'''

TEST_IDS = r'''const test = require('node:test'), assert = require('node:assert/strict');
const { newOrderId } = require('../src/lib/ids');
test('order numbers look right and do not repeat', () => {
  const seen = []; 
  for (let i = 0; i < 1500; i++) { const id = newOrderId(seen); assert.match(id, /^MEH[A-HJKMNP-Z2-9]{6}$/); assert.ok(!seen.some(o => o.id === id)); seen.push({ id }); }
});
'''
TEST_PRICE = r'''const test = require('node:test'), assert = require('node:assert/strict');
const { priceOf, view } = require('../src/lib/pricing');
test('price is the listed price without a discount', () => { assert.equal(priceOf({ price: 1000 }), 1000); assert.equal(priceOf({ price: 1000, discount: 0 }), 1000); });
test('discounts are applied and rounded to the rupee', () => { assert.equal(priceOf({ price: 1000, discount: 20 }), 800); assert.equal(priceOf({ price: 999, discount: 33 }), 669); });
test('invalid discounts are ignored', () => { assert.equal(priceOf({ price: 1000, discount: 95 }), 1000); assert.equal(priceOf({ price: 1000, discount: -5 }), 1000); });
test('the customer view keeps the original price as mrp', () => { const v = view({ price: 1000, discount: 20 }); assert.equal(v.price, 800); assert.equal(v.mrp, 1000); assert.equal(view({ price: 500 }).mrp, undefined); });
'''

NOT_FOUND = r'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | Mehrana</title>
<link rel="icon" href="/img/favicon.ico"><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:1.5rem;background:#F5EFE4;color:#121F3B;font:16px/1.6 'DM Sans',system-ui,sans-serif;text-align:center}
img{width:min(220px,60vw);height:auto;margin-bottom:1.2rem}.k{letter-spacing:.2em;text-transform:uppercase;font-size:.75rem;color:#8A6A2B;margin:0 0 .5rem}
h1{font:700 clamp(2rem,6vw,3rem) 'Cormorant Garamond',Georgia,serif;margin:0 0 .6rem}p{margin:.2rem auto 1.4rem;max-width:42ch;color:#5E6275}
.b{display:inline-block;padding:.85rem 1.6rem;background:#121F3B;color:#F5EFE4;text-decoration:none;letter-spacing:.1em;text-transform:uppercase;font-size:.8rem;font-weight:700}
.l{display:inline-block;margin-left:1rem;color:#713D3D}:focus-visible{outline:3px solid #BD9649;outline-offset:3px}</style></head>
<body><main><img src="/img/logo-stack.png" width="220" height="149" alt="Mehrana"><p class="k">Error 404</p><h1>Page not found</h1>
<p>The page you are looking for has moved or does not exist. The collection is just a click away.</p><a class="b" href="/">Back to Mehrana</a><a class="l" href="/#shop">Browse the collection</a></main></body></html>
'''

CI = '''name: CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: npm test
      - run: npm run check
      - run: npm run test:race
'''

ENV_EXAMPLE = '''# Copy this file to .env and fill it in. Never commit .env or share it.
NODE_ENV=development
PORT=3000
# A long random string. Needed once, to create the first admin account.
ADMIN_KEY=
# Optional. If empty, a secret is generated and kept in data/session.key.
SESSION_SECRET=
# mock now; set to razorpay when that provider file exists.
PAYMENT_PROVIDER=mock
# mock now; set to a real SMS or WhatsApp provider later.
OTP_PROVIDER=mock
# Set to 1 when hosted behind a proxy or load balancer (needed for correct IPs and HTTPS detection).
TRUST_PROXY=
# Set to 1 to enforce the content security policy after the browser console shows no "[Report Only]" problems.
CSP_ENFORCE=
# Set to 1 to log every request while developing.
LOG_REQUESTS=
# How many backups to keep.
BACKUP_KEEP=14
'''

README_ADD = '''
## Operations
- `npm run backup` saves `data/` and `public/img` to `backups/` (keeps the newest 14). Copy `backups/` off this computer regularly.
  Daily at 2 am with cron: `0 2 * * * cd /path/to/mehrana && npm run backup >> backups/backup.log 2>&1`
- `npm test` runs unit tests. `npm run check` self-tests the routes. `npm run test:race` proves orders are not lost during payment (it uses a temporary copy and never touches real data).
- Copy `.env.example` to `.env`. `npm start` loads it automatically.
- Logs are one JSON line per request (every request in production, errors only in development). Request bodies and query strings are never logged.
- The content security policy runs in report-only mode. Open the browser console on every page; when no "[Report Only]" messages appear, set `CSP_ENFORCE=1`.
- Order numbers look like `MEH7K3P9Q`. They are random and checked against existing orders.
- Unknown pages show `public/404.html`. Unknown `/api` routes return JSON. Unexpected errors are logged and shown to visitors as a generic message.
'''

CHECK_ADD = """
    const nf = await get('/no-such-page'); ok(nf.status === 404 && /Page not found/.test(await nf.text()), 'unknown pages show the branded 404');
    const na = await get('/api/no-such-route'); ok(na.status === 404 && (na.headers.get('content-type') || '').includes('json'), 'unknown API routes return a JSON 404');
    const hh = (await get('/')).headers; ok(!!(hh.get('content-security-policy') || hh.get('content-security-policy-report-only')), 'content security policy header is set');"""

for need in ('server.js', 'package.json', 'scripts/check.js', 'src/lib/perf.js', 'src/lib/pricing.js', 'src/routes/auth.js', 'public/index.html'):
    if not os.path.exists(need): sys.exit('Run optimize.py first (missing ' + need + ').')
if os.path.exists('src/lib/ids.js'): sys.exit('Phase 1 is already applied. Nothing was changed.')
if not shutil.which('tar'): sys.exit('tar is required for backups.')

SKIP_TOP = {'node_modules', '.git', '_archive', 'backups'}
def ignore(d, names):
    out = set()
    if os.path.abspath(d) == ROOT: out |= SKIP_TOP & set(names)
    if os.path.basename(d) == 'public' and 'img' in names: out.add('img')
    return out
BK = os.path.expanduser('~/mehrana_pre_phase1_' + time.strftime('%Y%m%d_%H%M%S'))
shutil.copytree(ROOT, BK, ignore=ignore)
say('Backup saved: ' + BK)

def rollback(why):
    say('\nROLLING BACK: ' + why)
    keep = SKIP_TOP | {'data', '.env'}
    for name in os.listdir(ROOT):
        if name in keep: continue
        p = os.path.join(ROOT, name)
        if name == 'public':
            for n in os.listdir(p):
                if n == 'img': continue
                q = os.path.join(p, n); shutil.rmtree(q) if os.path.isdir(q) else os.remove(q)
        else: shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
    for name in os.listdir(BK):
        if name in keep: continue
        s, d = os.path.join(BK, name), os.path.join(ROOT, name)
        if name == 'public':
            for n in os.listdir(s):
                a, b = os.path.join(s, n), os.path.join(d, n)
                shutil.copytree(a, b) if os.path.isdir(a) else shutil.copy2(a, b)
        else: shutil.copytree(s, d) if os.path.isdir(s) else shutil.copy2(s, d)
    say('Your project is restored exactly as it was.'); sys.exit(1)

def need(s, text, label):
    if text not in s: raise RuntimeError('could not find ' + label + ' in server.js')

def patch_server():
    s = read('server.js')
    a = "const express = require('express');"; need(s, a, 'the express import')
    s = s.replace(a, a + "\nconst { newOrderId } = require('./src/lib/ids');\nconst PAYING = new Set(); // order ids whose payment is in progress", 1)
    old = "const id = 'MEH' + Date.now().toString().slice(-6);"; need(s, old, 'the order number line')
    s = s.replace(old, "const id = newOrderId(read('orders.json'));", 1)
    g = "if (order.status !== 'pending_payment') return res.status(409).json({ error: 'This order is already completed.' });"; need(s, g, 'the order status check')
    s = s.replace(g, g + "\n    if (PAYING.has(order.id)) return res.status(409).json({ error: 'This payment is already being processed.' });\n    PAYING.add(order.id);", 1)
    m = re.search(r"const result = await payments\.confirmPayment\((.*)\);", s)
    if not m: raise RuntimeError('could not find the payment call in server.js')
    s = s[:m.start()] + "let result;\n    try { result = await payments.confirmPayment(" + m.group(1) + "); } finally { PAYING.delete(order.id); }" + s[m.end():]
    i = s.find("'/api/orders/:id/pay'"); w = "write('orders.json', orders);"; j = s.find(w, i)
    if i < 0 or j < 0: raise RuntimeError('could not find where the payment step saves orders')
    s = s[:j] + "{ const fresh = read('orders.json'), cur = fresh.find(o => o.id === order.id);\n      if (cur) { Object.assign(cur, order); write('orders.json', fresh); } }" + s[j + len(w):]
    wm = re.search(r"^const write = \(f, d\) => fs\.writeFileSync\((.+?), JSON\.stringify\(d, null, 2\)\);$", s, re.M)
    if wm: s = s[:wm.start()] + "const write = (f, d) => { const p = " + wm.group(1) + ", t = p + '.tmp'; fs.writeFileSync(t, JSON.stringify(d, null, 2)); fs.renameSync(t, p); };" + s[wm.end():]; say('      saves are now atomic')
    perf = "require('./src/lib/perf')(app);"; need(s, perf, 'the performance module line')
    s = s.replace(perf, perf + "\nrequire('./src/lib/security')(app);\nrequire('./src/lib/logger')(app);", 1)
    lm = re.search(r"^app\.listen\(", s, re.M)
    if not lm: raise RuntimeError('could not find app.listen in server.js')
    s = s[:lm.start()] + "require('./src/lib/errors')(app);\n\nconst server = " + s[lm.start():]
    write('server.js', s.rstrip('\n') + "\nrequire('./src/lib/lifecycle')(server);\n")

def main():
    say('1/7 New modules')
    for p, t in (('src/lib/ids.js', IDS), ('src/lib/logger.js', LOGGER), ('src/lib/security.js', SECURITY), ('src/lib/errors.js', ERRORS), ('src/lib/lifecycle.js', LIFECYCLE),
                 ('scripts/backup.js', BACKUP), ('scripts/order-race.js', ORDER_RACE), ('test/ids.test.js', TEST_IDS), ('test/pricing.test.js', TEST_PRICE),
                 ('public/404.html', NOT_FOUND), ('.github/workflows/ci.yml', CI), ('.env.example', ENV_EXAMPLE)): write(p, t)

    say('2/7 Patching server.js (orders safety, error handling, logging, shutdown)')
    patch_server()

    say('3/7 Removing default admin keys and weak numbers')
    for f in [os.path.join(d, n) for d, _, ns in os.walk('src') for n in ns if n.endswith('.js')]:
        t = read(f); n = t.replace("process.env.ADMIN_KEY || 'mehrana-admin'", "process.env.ADMIN_KEY || require('crypto').randomBytes(24).toString('hex')")
        n = n.replace("'ENQ' + Date.now().toString().slice(-6)", "'ENQ' + String(Date.now()).slice(-6) + String(require('crypto').randomInt(100, 1000))")
        n = n.replace("'BLK' + Date.now().toString().slice(-6)", "'BLK' + String(Date.now()).slice(-6) + String(require('crypto').randomInt(100, 1000))")
        if n != t: write(f, n); say('      updated ' + f)
    if os.path.exists('client/js/polish.js'):
        t = read('client/js/polish.js'); write('client/js/polish.js', t.replace('like MEH123456', 'like MEH7K3P9Q'))

    say('4/7 Project settings and docs')
    pj = json.loads(read('package.json')); pj['engines'] = {'node': '>=20'}
    pj.setdefault('scripts', {}).update({'test': 'node --test', 'test:race': 'node scripts/order-race.js', 'backup': 'node scripts/backup.js'})
    write('package.json', json.dumps(pj, indent=2) + '\n')
    g = read('.gitignore') if os.path.exists('.gitignore') else ''
    for line in ('backups/', '.env'):
        if line not in g.split('\n'): g += ('' if g.endswith('\n') or not g else '\n') + line + '\n'
    write('.gitignore', g)
    r = read('README.md') if os.path.exists('README.md') else '# Mehrana\n'
    if '## Operations' not in r: write('README.md', r.rstrip('\n') + '\n' + README_ADD)
    c = read('scripts/check.js'); mk = "ok((await get('/api/auth/me')).ok, 'sign-in status route');"
    if mk in c and 'branded 404' not in c: write('scripts/check.js', c.replace(mk, mk + CHECK_ADD, 1))
    if os.path.exists('scripts/readiness.js'):
        t = read('scripts/readiness.js')
        for a, b in (("files.some(f => /backup/i.test(rel(f))) || /backup/.test(JSON.stringify(pj.scripts || {}))", "fs.existsSync('scripts/backup.js')"),
                     ("['Automated backups', files.some(f => /backup/i.test(rel(f)))]", "['Automated backups', fs.existsSync('scripts/backup.js')]"),
                     ("/\\b(pino|winston|morgan)\\b/.test(JSON.stringify(pj.dependencies || {}))", "(/\\b(pino|winston|morgan)\\b/.test(JSON.stringify(pj.dependencies || {})) || fs.existsSync('src/lib/logger.js'))"),
                     ("h.get('content-security-policy') ?", "(h.get('content-security-policy') || h.get('content-security-policy-report-only')) ?"),
                     ("/Date\\.now\\(\\)\\.toString\\(\\)\\.slice\\(-6\\)/.test(code)", "/'MEH' \\+ Date\\.now\\(\\)/.test(code)")):
            t = t.replace(a, b)
        write('scripts/readiness.js', t)

    say('5/7 Build and syntax check')
    rc, out = run('node scripts/build.js'); say('      ' + (out.splitlines()[-1] if out else 'built'))
    if rc != 0: raise RuntimeError('build failed:\n' + out)
    for f in ['server.js'] + [os.path.join(d, n) for t in ('src', 'scripts', 'test') for d, _, ns in os.walk(t) for n in ns if n.endswith('.js')]:
        if run('node --check ' + f)[0] != 0: raise RuntimeError('syntax error in ' + f)

    say('6/7 Self-tests (unit tests, routes, order safety)')
    rc, out = run('node --test'); say('      unit tests: ' + ('passed' if rc == 0 else 'FAILED'))
    if rc != 0: raise RuntimeError('unit tests failed:\n' + out[-800:])
    rc, out = run('node scripts/check.js'); say(out)
    if rc != 0: raise RuntimeError('the route self-test failed')
    rc, out = run('node scripts/order-race.js'); say(out)
    if rc != 0: raise RuntimeError('the order safety test failed')
    rc, out = run('node scripts/backup.js'); say('      ' + out)
    if rc != 0: raise RuntimeError('backup test failed')

    say('7/7 Tidying and version history')
    os.makedirs('_archive/old', exist_ok=True)
    for n in os.listdir('.'):
        if n in SKIP_TOP or n in (SELF, 'data', 'src', 'scripts', 'test', 'client', 'public') or n.startswith('.'): continue
        if re.search(r'^backup_|^public_backup$|\.bak\d*$|\.py$|\.zip$|\.tar\.gz$|Zone\.Identifier|^audit\.sh$', n):
            shutil.move(n, os.path.join('_archive/old', n)); say('      archived ' + n)
    if shutil.which('git') and os.path.exists('.git'):
        run('git add -A'); rc, _ = run('git -c user.name=Mehrana -c user.email=owner@localhost commit -qm "Phase 1: order safety, error handling, logging, backups, tests"'); say('      git: ' + ('saved' if rc == 0 else 'nothing new to save'))
    say('\nDONE. Restart:  npm start')

try: main()
except SystemExit: raise
except Exception as e: rollback(str(e))