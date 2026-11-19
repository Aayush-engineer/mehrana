// npm run links: checks every internal link and image on the home page and brand pages (temporary server on port 3995).
const { spawn } = require('child_process'), path = require('path');
const root = path.resolve(__dirname, '..'), PORT = 3995, base = 'http://127.0.0.1:' + PORT, sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn(process.execPath, ['server.js'], { cwd: root, stdio: 'ignore', env: { ...process.env, PORT: String(PORT), NODE_ENV: 'development', ADMIN_KEY: process.env.ADMIN_KEY || 'links-check', PAYMENT_PROVIDER: 'mock', OTP_PROVIDER: 'mock' } });
let bad = 0, notes = 0;
(async () => {
  try {
    let up = false; for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(base + '/healthz')).ok; } catch { await sleep(250); } }
    if (!up) { console.log('FAIL  the server did not start'); bad++; return; }
    const get = async p => { try { return await fetch(base + p); } catch { return { ok: false, status: 0, text: async () => '' }; } };
    const pg = await get('/api/pages'), slugs = (pg.ok ? await pg.json() : []).map(p => '/' + p.slug);
    const pages = ['/', '/policies.html', ...slugs], home = await (await get('/')).text();
    const ids = new Set([...home.matchAll(/\sid="([^"]+)"/g)].map(m => m[1])), seen = new Map();
    for (const page of pages) {
      const r = await get(page);
      if (!r.ok) { console.log('FAIL  page ' + page + ' (' + r.status + ')'); bad++; continue; }
      const html = await r.text(); let n = 0;
      for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
        const ref = m[1]; if (/^(https?:|mailto:|tel:|data:|javascript:|\/\/)/i.test(ref)) continue;
        const [p, hash] = ref.split('#'); n++;
        if (p) { if (!seen.has(p)) { const x = await get(p); seen.set(p, x.status); } if (seen.get(p) !== 200) { console.log('FAIL  ' + page + ' links to ' + p + ' (' + seen.get(p) + ')'); bad++; seen.set(p, 200); } }
        if (hash && (page === '/' || p === '/') && !ids.has(hash) && !/^product-\d+$/.test(hash) && !/-row$/.test(hash)) { console.log('note  ' + page + ' links to #' + hash + ', which is not in the page source (check it in the browser)'); notes++; }
      }
      console.log('ok    ' + page + ' (' + n + ' links and images checked)');
    }
    const prods = await (await get('/api/products')).json().catch(() => []), ph = await (await get('/api/photos')).json().catch(() => ({}));
    prods.filter(p => !(ph[p.id] || []).length).forEach(p => { console.log('note  product ' + p.id + ' "' + p.name + '" has no photo'); notes++; });
  } finally { srv.kill(); }
  console.log('\n' + (bad ? bad + ' broken link(s) found.' : 'No broken links.') + (notes ? ' ' + notes + ' note(s) to review.' : ''));
  process.exit(bad ? 1 : 0);
})();
