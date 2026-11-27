// Page weight and speed report.   npm run perf     (checks http://127.0.0.1:3000)
//                                 node scripts/perf-report.js https://mehrana.in
// Images that JavaScript adds after the page loads (home page product photos, hero) are not counted.
const base = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '');
const kb = n => (n / 1024).toFixed(0) + ' KB';
const get = async url => {
  const t = Date.now();
  try {
    const r = await fetch(url, { headers: { 'accept-encoding': 'gzip, br', accept: '*/*' } });
    const buf = Buffer.from(await r.arrayBuffer());
    return { status: r.status, ms: Date.now() - t, bytes: buf.length, enc: r.headers.get('content-encoding') || '', cache: r.headers.get('cache-control') || '', type: r.headers.get('content-type') || '', cf: r.headers.get('cf-cache-status') || '', text: /text|json|xml|javascript/.test(r.headers.get('content-type') || '') ? buf.toString('utf8') : '' };
  } catch { return { status: 0, ms: Date.now() - t, bytes: 0, enc: '', cache: '', type: '', cf: '', text: '' }; }
};
const maxAge = c => { const m = /max-age=(\d+)/.exec(c); return m ? +m[1] : 0; };
(async () => {
  const sm = await get(base + '/sitemap.xml');
  if (sm.status !== 200) { console.log('Cannot read ' + base + '/sitemap.xml'); process.exit(1); }
  const paths = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => { try { return new URL(m[1].replace(/&amp;/g, '&')).pathname; } catch { return null; } }).filter(Boolean);
  const pick = ['/', '/collections', paths.find(p => p.startsWith('/collections/')), paths.find(p => p.startsWith('/product/')), '/policies.html'].filter((p, i, a) => p && a.indexOf(p) === i);
  const overall = new Map(); const issues = new Set();
  console.log('Speed report for ' + base + '\n');
  for (const p of pick) {
    const page = await get(base + p);
    if (page.status !== 200) { console.log(p + '  HTTP ' + page.status + '\n'); continue; }
    const h = page.text, res = new Map();
    const add = (u, kind, extra) => { if (!u || u.startsWith('data:')) return; let abs; try { abs = new URL(u, base + p); } catch { return; } res.set(abs.href, { kind, ext: abs.origin !== new URL(base).origin, ...extra }); };
    for (const m of h.matchAll(/<link\b[^>]*>/g)) { if (/rel="stylesheet"/.test(m[0])) add((/href="([^"]+)"/.exec(m[0]) || [])[1], 'css', {}); }
    for (const m of h.matchAll(/<script\b([^>]*)>/g)) { const s = (/src="([^"]+)"/.exec(m[1]) || [])[1]; if (s) add(s, 'js', { blocking: !/\b(defer|async|type="module")\b/.test(m[1]) }); }
    for (const m of h.matchAll(/<picture>[\s\S]*?<\/picture>/g)) { const ss = /srcset="([^"]+)"/.exec(m[0]); if (ss) { const first = ss[1].split(',')[0].trim().split(/\s+/)[0]; add(first, 'img', {}); } }
    const inPicture = [...h.matchAll(/<picture>[\s\S]*?<\/picture>/g)].map(m => m[0]).join('');
    for (const m of h.matchAll(/<img\b[^>]*>/g)) { if (inPicture.includes(m[0])) continue; add((/\bsrc="([^"]+)"/.exec(m[0]) || [])[1], 'img', {}); }
    const headEnd = h.indexOf('</head>'); const headScripts = [...res.entries()].filter(([u, r]) => r.kind === 'js' && r.blocking && h.indexOf(u.replace(new URL(base).origin, '')) > -1 && h.indexOf(u.replace(new URL(base).origin, '')) < headEnd).length;
    let totals = { html: page.bytes, css: 0, js: 0, img: 0 }, n = 1; const list = [];
    for (const [u, r] of res) {
      const x = await get(u); n++; totals[r.kind] += x.bytes; list.push({ u, kind: r.kind, bytes: x.bytes, x, r });
      const name = new URL(u).pathname;
      if (r.ext) issues.add('external resource: ' + new URL(u).host + (r.kind === 'css' ? ' (stylesheet that blocks rendering)' : ''));
      else {
        if (r.kind === 'img' && x.bytes > 150 * 1024) issues.add('large image: ' + name + ' ' + kb(x.bytes));
        if ((r.kind === 'css' || r.kind === 'js') && !x.enc && x.bytes > 2048) issues.add('not compressed: ' + name);
        if (maxAge(x.cache) < 86400 && (name.startsWith('/assets/') || name.startsWith('/img/'))) issues.add('short browser cache (' + (x.cache || 'none') + '): ' + name);
      }
      if (x.status !== 200) issues.add('HTTP ' + x.status + ': ' + name);
      overall.set(name, x.bytes);
    }
    if (headScripts) issues.add(p + ': ' + headScripts + ' script(s) in the head block rendering');
    const total = Object.values(totals).reduce((a, b) => a + b, 0);
    console.log(p.padEnd(44) + ' ' + String(n).padStart(3) + ' requests  ' + kb(total).padStart(7) + ' total   (html ' + kb(totals.html) + ', css ' + kb(totals.css) + ', js ' + kb(totals.js) + ', images ' + kb(totals.img) + ')   html ' + page.ms + ' ms' + (page.cf ? ', cloudflare ' + page.cf : ''));
  }
  const top = [...overall.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  console.log('\nHeaviest files seen:'); top.forEach(([n, b]) => console.log('  ' + kb(b).padStart(7) + '  ' + n));
  console.log('\nThings to improve:'); if (issues.size) [...issues].slice(0, 25).forEach(i => console.log('  - ' + i)); else console.log('  none found');
})();
