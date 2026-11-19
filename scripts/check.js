// Starts the server on a test port and checks the important routes. Run: npm run check
const { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), PORT = 3999, base = 'http://127.0.0.1:' + PORT;
const srv = spawn(process.execPath, ['server.js'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(PORT), NODE_ENV: 'development', ADMIN_KEY: process.env.ADMIN_KEY || 'check-only-key' } });
let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails++; };
const warn = (c, m) => console.log((c ? 'ok    ' : 'note  ') + m);

(async () => {
  try {
    let up = false;
    for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(base + '/healthz')).ok; } catch { await sleep(250); } }
    ok(up, 'server starts and answers /healthz');
    if (!up) { console.log(log.split('\n').slice(-12).join('\n')); return; }
    const get = async p => { try { return await fetch(base + p); } catch { return { ok: false, status: 0, headers: new Headers(), text: async () => '' }; } };

    for (const page of ['/', '/policies.html', '/admin.html']) { const r = await get(page); ok(r.ok, 'page ' + page); }
    const html = await (await get('/')).text(), pol = await (await get('/policies.html')).text();
    const assets = [...new Set([...html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g), ...pol.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map(m => m[1]))];
    ok(assets.length > 0, 'pages load built assets (' + assets.length + ' files)');
    for (const a of assets) { const r = await get(a); const b = r.ok ? await r.text() : ''; ok(r.ok && b.length > 20, 'asset ' + a); }
    if (assets.length) {
      const r = await get(assets[0]);
      warn(/immutable/.test(r.headers.get('cache-control') || ''), 'long cache on built assets');
      warn(!!r.headers.get('content-encoding'), 'compression on built assets');
    }
    const pr = await get('/api/products'), list = pr.ok ? await pr.json() : [];
    ok(Array.isArray(list) && list.length > 0 && list.every(p => p.id && p.name && p.price >= 0), 'products API (' + list.length + ' products)');
    ok((await get('/api/auth/me')).ok, 'sign-in status route');
    const nlr = await fetch(base + '/api/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'not-an-email' }) });
    ok(nlr.status === 400, 'newsletter rejects an invalid email');
    ok((await get('/api/admin/newsletter.csv')).status === 401, 'newsletter export is locked');
    let nl429 = 0;
    for (let i = 0; i < 8; i++) { const x = await fetch(base + '/api/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'bot' + i + '@example.com', hp_note: 'x' }) }); if (x.status === 429) nl429++; }
    ok(nl429 > 0, 'newsletter is rate limited (' + nl429 + ' of 8 rapid requests blocked)');
    const nf = await get('/no-such-page'); ok(nf.status === 404 && /Page not found/.test(await nf.text()), 'unknown pages show the branded 404');
    const na = await get('/api/no-such-route'); ok(na.status === 404 && (na.headers.get('content-type') || '').includes('json'), 'unknown API routes return a JSON 404');
    const hh = (await get('/')).headers; ok(!!(hh.get('content-security-policy') || hh.get('content-security-policy-report-only')), 'content security policy header is set');
    ok((await get('/api/admin/overview')).status === 401, 'admin overview is locked');
    ok((await get('/api/admin/coupons')).status === 401, 'admin coupons are locked');
    ok((await get('/api/admin/export/orders.csv')).status === 401, 'admin export is locked');
    ok((await (await get('/admin.html')).text()).includes('Dashboard'), 'admin screen is the new one');
    ok((await get('/api/delivery/342001?category=furniture')).ok, 'delivery estimate route');
    ok((await get('/api/photos')).ok, 'photo list route');
    const pgl = await get('/api/pages'); ok(pgl.ok && Array.isArray(await pgl.json()), 'brand page list route');
    const pgo = await get('/our-story'); ok(pgo.ok && /Our Story/.test(await pgo.text()), 'brand page renders (/our-story)');
    ok((await get('/journal/no-such-article')).status === 404, 'unknown journal article returns 404');
    const o = await fetch(base + '/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    ok(o.status === 401, 'ordering needs sign-in (got ' + o.status + ')');
    const a = await fetch(base + '/api/admin/orders'); ok(a.status === 401, 'admin routes are locked (got ' + a.status + ')');
    const s = await fetch(base + '/api/staff/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    ok(s.status >= 400 && s.status < 500, 'admin sign-up rejects empty requests');
  } finally { srv.kill(); }
  console.log(fails ? '\n' + fails + ' check(s) failed.' : '\nAll checks passed.');
  process.exit(fails ? 1 : 0);
})();
