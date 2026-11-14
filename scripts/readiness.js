#!/usr/bin/env node
// READ-ONLY readiness report. Changes nothing and prints no customer data.
const fs = require('fs'), path = require('path'), { spawn, spawnSync } = require('child_process');
const root = path.resolve(__dirname, '..'); process.chdir(root);
const n = { pass: 0, warn: 0, fail: 0 };
const say = (l, a, m) => { n[l]++; console.log({ pass: 'PASS ', warn: 'WARN ', fail: 'FAIL ' }[l] + a.padEnd(10) + m); };
const P = (a, m) => say('pass', a, m), W = (a, m) => say('warn', a, m), F = (a, m) => say('fail', a, m);
const read = (p, d = '') => { try { return fs.readFileSync(p, 'utf8'); } catch { return d; } };
const json = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };
const sh = (c, a, t = 30000) => spawnSync(c, a, { encoding: 'utf8', timeout: t });
const SKIP = ['node_modules', '.git', '_archive', 'public/img', 'public/assets'].map(s => path.join(root, s));
function walk(d) { let o = []; let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return o; }
  for (const e of es) { const p = path.join(d, e.name); if (SKIP.some(s => p === s || p.startsWith(s + path.sep))) continue; e.isDirectory() ? o = o.concat(walk(p)) : o.push(p); } return o; }
const files = walk(root), rel = f => path.relative(root, f).split(path.sep).join('/');
const codeFiles = files.filter(f => /\.js$/.test(f) && /^(src\/|server\.js)/.test(rel(f)));
const code = codeFiles.map(f => read(f)).join('\n');
const head = t => console.log('\n== ' + t);

head('ENVIRONMENT');
const nodeMajor = +process.versions.node.split('.')[0];
nodeMajor >= 20 ? P('node', 'Node ' + process.versions.node) : W('node', 'Node ' + process.versions.node + ' (use 20 or newer)');
const env = {}; read('.env').split('\n').forEach(l => { const m = /^([A-Z_]+)=(.*)$/.exec(l.trim()); if (m) env[m[1]] = m[2]; });
fs.existsSync('.env') ? P('env', '.env exists. Keys set: ' + (Object.keys(env).join(', ') || 'none')) : W('env', 'no .env file');
env.ADMIN_KEY ? (env.ADMIN_KEY.length >= 16 ? P('env', 'ADMIN_KEY is long enough') : W('env', 'ADMIN_KEY is short (use 16+ random characters)')) : W('env', 'ADMIN_KEY not in .env');
fs.existsSync('.env.example') ? P('env', '.env.example exists') : W('env', 'no .env.example for new developers');

head('REAL PROVIDERS');
const pay = fs.existsSync('src/payments') ? fs.readdirSync('src/payments').filter(f => !/^(index|mock)\.js$/.test(f)) : [];
pay.length ? P('payments', 'provider file(s): ' + pay.join(', ')) : F('payments', 'only the dummy payment provider exists, so no real money can be taken');
/fetch\(|require\('(twilio|msg91)/.test(read('src/lib/otp.js')) ? P('otp', 'real sign-in code sender found') : F('otp', 'sign-in codes are dummy (no SMS or WhatsApp sender)');

head('SECRETS AND GIT');
const g = sh('git', ['ls-files']);
if (g.status !== 0) W('git', 'no git history');
else {
  const tracked = g.stdout.split('\n');
  const bad = tracked.filter(f => /^(\.env|data\/(orders|users|admins|invites|audit|enquiries|bulk|session)\.(json|key))$/.test(f) || /session\.key$/.test(f));
  bad.length ? F('git', 'private files are tracked by git: ' + bad.join(', ')) : P('git', 'no private data tracked by git');
  const dirty = sh('git', ['status', '--short']).stdout.split('\n').filter(Boolean).length;
  dirty ? W('git', dirty + ' uncommitted change(s)') : P('git', 'working tree is committed');
}
/(['"])mehrana-admin\1/.test(code) ? W('secrets', 'a default admin key is still in the code') : P('secrets', 'no default admin key in code');

head('DATA');
const products = json('data/products.json', null), orders = json('data/orders.json', []);
if (!Array.isArray(products)) F('data', 'products.json is missing or invalid');
else {
  const ids = products.map(p => p.id), dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  dup.length ? F('data', 'duplicate product ids: ' + dup.join(', ')) : P('data', products.length + ' products, ids unique');
  const CATS = ['wall-clocks', 'table-clocks', 'furniture', 'handicrafts', 'home-decor', 'bajots'];
  const badp = products.filter(p => !p.name || !(p.price > 0) || !CATS.includes(p.category));
  badp.length ? W('data', badp.length + ' product(s) with a missing name, price or unknown category (ids ' + badp.map(p => p.id).join(', ') + ')') : P('data', 'every product has a name, price and valid category');
  const nop = products.filter(p => !fs.existsSync('public/img/p' + p.id + '.jpg'));
  nop.length ? W('data', nop.length + ' product(s) have no photo (ids ' + nop.map(p => p.id).join(', ') + ')') : P('data', 'every product has a main photo');
  const big = (fs.existsSync('public/img') ? fs.readdirSync('public/img') : []).filter(f => fs.statSync('public/img/' + f).size > 256000);
  big.length ? W('images', big.length + ' image(s) over 250 KB: ' + big.slice(0, 6).join(', ')) : P('images', 'no image is over 250 KB');
  const used = new Set(ids.map(i => 'p' + i)), orphan = (fs.existsSync('public/img') ? fs.readdirSync('public/img') : []).filter(f => /^p\d+(-\d)?\.jpe?g$/.test(f) && !used.has(f.replace(/(-\d)?\.jpe?g$/, '')));
  orphan.length ? W('images', 'photos for products that no longer exist: ' + orphan.join(', ')) : P('images', 'no orphan product photos');
}
const oids = orders.map(o => o.id), odup = oids.filter((x, i) => oids.indexOf(x) !== i);
odup.length ? F('data', odup.length + ' duplicate order number(s)') : P('data', orders.length + ' orders, order numbers unique');
const stale = orders.filter(o => o.status === 'pending_payment' && Date.now() - new Date(o.createdAt) > 864e5).length;
stale ? W('data', stale + ' order(s) stuck on "awaiting payment" for over 24 hours') : P('data', 'no stale unpaid orders');
const admins = json('data/admins.json', []);
admins.length ? P('data', admins.length + ' admin account(s)') : W('data', 'no admin account created yet');
/'MEH' \+ Date\.now\(\)/.test(code) ? W('data', 'order numbers are the last 6 digits of the time, so they will eventually repeat') : P('data', 'order numbers look collision-safe');
{ const s = read('server.js'), i = s.indexOf("'/api/orders/:id/pay'");
  if (i >= 0) { const h = s.slice(i, (s.indexOf('\napp.', i + 10) + 1 || s.length)), a = h.indexOf('await payments.confirmPayment'), r1 = h.indexOf("read('orders.json')"), r2 = h.lastIndexOf("read('orders.json')");
    a > 0 && r1 >= 0 && r1 === r2 && r1 < a ? F('data', 'payment step writes back an old copy of orders, so orders placed during payment can be lost') : P('data', 'payment step re-reads orders before saving'); } }

head('PLACEHOLDERS');
const PH = /\b910{10}\b|00000 00000|EDIT THIS|\[EDIT\]|ChangeThisSecret|your-private-code|Test mode\. No real money/;
const hits = [];
files.filter(f => /\.(html|js|css)$/.test(f) || rel(f) === 'data/products.json').filter(f => !/^scripts\//.test(rel(f)) && !/\.min\./.test(f)).forEach(f =>
  read(f).split('\n').forEach((l, i) => { if (PH.test(l)) hits.push(rel(f) + ':' + (i + 1) + '  ' + l.trim().slice(0, 70)); }));
hits.length ? (W('content', hits.length + ' placeholder(s) still in the site:'), hits.slice(0, 80).forEach(h => console.log('           ' + h))) : P('content', 'no placeholder text found');

head('CODE HEALTH AND DEVELOPER EXPERIENCE');
const cdir = fs.existsSync('client/js') ? fs.readdirSync('client/js') : [];
cdir.length > 8 ? W('structure', cdir.length + ' front-end scripts that depend on load order (hard for a new developer)') : P('structure', cdir.length + ' front-end scripts');
const css = (fs.existsSync('client/css') ? fs.readdirSync('client/css') : []).map(f => read('client/css/' + f)).join('\n');
const imp = (css.match(/!important/g) || []).length; imp > 25 ? W('structure', imp + ' uses of !important in CSS') : P('structure', imp + ' uses of !important');
const jsAll = cdir.map(f => read('client/js/' + f)).join('\n');
const ov = (jsAll.match(/window\.fetch\s*=|render\s*=\s*function/g) || []).length; ov > 2 ? W('structure', ov + ' scripts replace window.fetch or render') : P('structure', 'few global overrides');
const pf = cdir.filter(f => /fetch\('\/api\/products/.test(read('client/js/' + f))).length; pf > 4 ? W('structure', pf + ' scripts each request the product list') : P('structure', 'product list requests are shared');
const has = (c, a, m, w) => (c ? P(a, m) : W(a, w));
has(fs.existsSync('README.md'), 'docs', 'README.md exists', 'no README.md');
has(files.some(f => /\.test\.js$/.test(f)) || fs.existsSync('test'), 'tests', 'automated tests found', 'no automated tests (only the route self-test)');
has(['.eslintrc.json', '.eslintrc.js', 'eslint.config.js', '.prettierrc'].some(f => fs.existsSync(f)), 'lint', 'lint or format config found', 'no linter or formatter config');
has(fs.existsSync('.github/workflows'), 'ci', 'CI workflow found', 'no CI (tests do not run automatically)');
const pj = json('package.json', {});
has(pj.engines && pj.engines.node, 'package', 'package.json declares the Node version', 'package.json has no "engines" field');
has(fs.existsSync('package-lock.json'), 'package', 'lockfile committed', 'no package-lock.json');
has(/\(err,\s*req,\s*res,\s*next\)/.test(code), 'ops', 'error-handling middleware found', 'no central error handler, so users may see raw error pages');
has(/SIGTERM/.test(code), 'ops', 'graceful shutdown found', 'no graceful shutdown on SIGTERM');
has(/unhandledRejection/.test(code), 'ops', 'unhandled rejection handler found', 'no unhandledRejection handler');
has((/\b(pino|winston|morgan)\b/.test(JSON.stringify(pj.dependencies || {})) || fs.existsSync('src/lib/logger.js')), 'ops', 'request logging library found', 'no request logging');
has(/sentry/i.test(JSON.stringify(pj.dependencies || {})), 'ops', 'error monitoring found', 'no error monitoring (you will not know when it breaks)');
has(fs.existsSync('scripts/backup.js'), 'ops', 'backup script found', 'no automated backup of data/ and public/img');
const au = sh('npm', ['audit', '--omit=dev', '--json'], 40000);
try { const v = JSON.parse(au.stdout).metadata.vulnerabilities, t = v.total || 0; t ? W('deps', t + ' known vulnerabilities in dependencies (critical ' + v.critical + ', high ' + v.high + ')') : P('deps', 'no known vulnerabilities in dependencies'); }
catch { W('deps', 'could not run npm audit (offline?)'); }

head('SEO AND PAGES');
const idx = read('public/index.html');
has(fs.existsSync('public/robots.txt'), 'seo', 'robots.txt exists', 'no robots.txt');
has(fs.existsSync('public/sitemap.xml') || /sitemap/.test(code), 'seo', 'sitemap found', 'no sitemap.xml');
has(/<meta name="description"/.test(idx), 'seo', 'meta description present', 'no meta description');
has(/og:image" content="https?:/.test(idx), 'seo', 'og:image is a full web address', 'og:image is a relative path (WhatsApp previews will not show it)');
has(/rel="canonical"/.test(idx), 'seo', 'canonical link present', 'no canonical link');
W('seo', 'product pages use #product-N links, so search engines cannot index them as separate pages');

(async () => {
  head('LIVE SERVER TESTS (temporary copy on port 3998)');
  const PORT = 3998, base = 'http://127.0.0.1:' + PORT, sleep = ms => new Promise(r => setTimeout(r, ms));
  const srv = spawn(process.execPath, ['server.js'], { cwd: root, stdio: 'ignore', env: { ...process.env, PORT: String(PORT), NODE_ENV: 'development', ADMIN_KEY: 'readiness-check', PAYMENT_PROVIDER: 'mock', OTP_PROVIDER: 'mock' } });
  let up = false; for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(base + '/healthz')).ok; } catch { await sleep(250); } }
  if (!up) { F('server', 'the server did not start'); srv.kill(); return finish(); }
  const get = (p, o) => fetch(base + p, o).catch(() => ({ ok: false, status: 0, headers: new Headers(), text: async () => '' }));
  try {
    const r = await get('/'), h = r.headers, html = await r.text();
    h.get('x-content-type-options') === 'nosniff' && h.get('x-frame-options') ? P('headers', 'basic security headers present') : F('headers', 'security headers missing');
    h.get('x-powered-by') ? W('headers', 'x-powered-by reveals the framework') : P('headers', 'no x-powered-by header');
    (h.get('content-security-policy') || h.get('content-security-policy-report-only')) ? P('headers', 'content-security-policy set') : W('headers', 'no content-security-policy');
    h.get('strict-transport-security') ? P('headers', 'HSTS set') : W('headers', 'no HSTS (set it once the site is on HTTPS)');
    const a = (html.match(/\/assets\/[^"]+\.css/) || [])[0];
    if (a) { const ar = await get(a); /immutable/.test(ar.headers.get('cache-control') || '') ? P('speed', 'long cache on built files') : W('speed', 'built files are not cached long-term'); ar.headers.get('content-encoding') ? P('speed', 'compression on') : W('speed', 'no compression'); }
    else W('speed', 'built stylesheet not found on the home page (run npm run build)');
    const nf = await get('/definitely-missing'); /Cannot GET/.test(await nf.text()) ? W('pages', 'unknown pages show a plain "Cannot GET" screen (no branded 404)') : P('pages', 'branded 404 page');
    const an = await get('/api/nope'); /<html|<pre>/i.test(await an.text()) ? W('pages', 'unknown API routes return HTML instead of JSON') : P('pages', 'unknown API routes return JSON');
    const locked = []; for (const p of ['/api/admin/orders', '/api/admin/products', '/api/admin/overview', '/api/admin/customers', '/api/admin/coupons', '/api/admin/audit', '/api/admin/export/orders.csv', '/api/staff/team', '/api/my/orders']) { const x = await get(p); if (![401, 403, 404].includes(x.status)) locked.push(p + ' (' + x.status + ')'); }
    locked.length ? F('access', 'not locked: ' + locked.join(', ')) : P('access', 'admin and account routes reject visitors');
    const open = []; for (const p of ['/data/orders.json', '/data/users.json', '/server.js', '/package.json', '/.env', '/.git/config', '/src/routes/auth.js', '/client/manifest.json']) { const x = await get(p); if (x.status === 200 && !/html/.test(x.headers.get('content-type') || '')) open.push(p); }
    open.length ? F('access', 'private files are downloadable: ' + open.join(', ')) : P('access', 'private files are not served');
    const big = await get('/api/staff/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: 'x'.repeat(3e6) }) });
    big.status === 413 ? P('limits', 'oversized requests are refused') : W('limits', 'a 3 MB request was not refused (status ' + big.status + ')');
    let limited = 0; for (let i = 0; i < 50; i++) { const x = await get('/api/staff/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); if (x.status === 429) limited++; }
    limited ? P('limits', 'rate limiting works (blocked ' + limited + ' of 50 rapid requests)') : F('limits', 'no rate limiting seen on 50 rapid requests');
    const pr = await get('/api/products'), list = pr.ok ? await pr.json() : [];
    Array.isArray(list) && list.length ? P('api', 'products API returns ' + list.length + ' products') : F('api', 'products API returned nothing');
  } finally { srv.kill(); }
  finish();
})();

function finish() {
  head('FEATURES');
  const F2 = [
    ['Real payments (Razorpay or similar)', pay.length > 0], ['Order confirmation by WhatsApp or email', /nodemailer|sendMail|graph\.facebook/i.test(code)],
    ['Shipping charges at checkout', /shipping(Fee|Charge|Cost)/i.test(code)], ['GST and invoices', /\bgst\b|invoice/i.test(code)],
    ['Stock quantities', /\bstock\b|inventory/i.test(code)], ['Cancellation, return and refund requests', /refund|return.?request|cancel.?request/i.test(code)],
    ['Verified customer reviews', /\/reviews/.test(code)], ['Saved addresses', /savedAddress|addresses\.json/i.test(code)],
    ['Product pages search engines can index', fs.existsSync('public/sitemap.xml') || /sitemap/.test(code)], ['Database instead of JSON files', /sqlite|better-sqlite3|pg|mongodb/i.test(JSON.stringify(pj.dependencies || {}))],
    ['Automated backups', fs.existsSync('scripts/backup.js')], ['Error monitoring', /sentry/i.test(JSON.stringify(pj.dependencies || {}))]];
  F2.forEach(([l, ok]) => console.log((ok ? 'have     ' : 'MISSING  ') + l));
  console.log('\nSummary: ' + n.pass + ' passed, ' + n.warn + ' warnings, ' + n.fail + ' failures');
  console.log(n.fail ? 'VERDICT: not ready for real customers yet (see the FAIL lines).' : n.warn ? 'VERDICT: close. Resolve the warnings before launch.' : 'VERDICT: ready by these checks.');
  console.log('These checks cannot judge payment correctness, legal wording or visual design. Nothing was changed.');
}