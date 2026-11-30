// Runs Google's PageSpeed Insights (the same test as pagespeed.web.dev) on your live pages and prints the important parts.
//   npm run psi                              home page, one collection page and one product page, on a phone
//   node scripts/psi.js --desktop            also test on a desktop
//   node scripts/psi.js https://mehrana.in/  test one address
// If Google says the quota is used up, wait a few minutes, or set a free key:  PSI_KEY=yourkey npm run psi
const args = process.argv.slice(2), desktop = args.includes('--desktop'), urls = args.filter(a => /^https?:\/\//.test(a));
const ENDPOINT = process.env.PSI_ENDPOINT || 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const SITE = (process.env.SITE_URL || 'https://mehrana.in').replace(/\/$/, '');
const kb = n => (n / 1024).toFixed(0) + ' KB';
const find = (o, key) => { if (!o || typeof o !== 'object') return null; if (o[key]) return o[key]; for (const v of Object.values(o)) { const r = find(v, key); if (r) return r; } return null; };
const run = async (url, strategy) => {
  const q = new URLSearchParams({ url, strategy, category: 'performance' }); if (process.env.PSI_KEY) q.set('key', process.env.PSI_KEY);
  const r = await fetch(ENDPOINT + '?' + q, { signal: AbortSignal.timeout(120000) });
  if (r.status === 429 || r.status === 403) throw new Error('Google says the free quota is used up (HTTP ' + r.status + '). Wait a few minutes, or use a free key: PSI_KEY=yourkey npm run psi');
  if (!r.ok) throw new Error('PageSpeed returned HTTP ' + r.status);
  return r.json();
};
const report = (url, strategy, j) => {
  const lh = j.lighthouseResult || {}, a = lh.audits || {}, score = lh.categories && lh.categories.performance ? Math.round(lh.categories.performance.score * 100) : '?';
  const v = id => (a[id] && a[id].displayValue) || 'n/a';
  console.log('\n=== ' + url + '  [' + strategy + '] ===');
  console.log('Score ' + score + '/100');
  console.log('  First paint (FCP) ' + v('first-contentful-paint') + '   Largest paint (LCP) ' + v('largest-contentful-paint') + '   Blocking time (TBT) ' + v('total-blocking-time') + '   Layout shift (CLS) ' + v('cumulative-layout-shift') + '   Speed index ' + v('speed-index'));
  console.log('  Server response ' + v('server-response-time') + '   ' + v('total-byte-weight') + '   Page elements: ' + v('dom-size'));
  const el = a['largest-contentful-paint-element'], n = el && find(el.details, 'node');
  if (n) console.log('  Biggest visible element: ' + String(n.snippet || n.selector || n.nodeLabel || '').slice(0, 150));
  const opp = Object.values(a).filter(x => x && x.details && x.details.type === 'opportunity' && (x.details.overallSavingsMs > 50 || x.details.overallSavingsBytes > 10240))
    .sort((x, y) => (y.details.overallSavingsMs || 0) - (x.details.overallSavingsMs || 0)).slice(0, 7);
  if (opp.length) { console.log('  What would help most:'); opp.forEach(x => console.log('    - ' + x.title + ': save about ' + Math.round(x.details.overallSavingsMs || 0) + ' ms' + (x.details.overallSavingsBytes ? ', ' + kb(x.details.overallSavingsBytes) : ''))); }
  const reqs = a['network-requests'] && a['network-requests'].details && a['network-requests'].details.items;
  if (reqs) { console.log('  Heaviest downloads (' + reqs.length + ' requests in total):'); [...reqs].sort((x, y) => (y.transferSize || 0) - (x.transferSize || 0)).slice(0, 6).forEach(x => console.log('    ' + kb(x.transferSize || 0).padStart(7) + '  ' + String(x.url).replace(/^https?:\/\/[^/]+/, '').slice(0, 70) + '   (' + (x.resourceType || '') + ')')); }
  const field = j.loadingExperience && j.loadingExperience.metrics;
  if (field && field.LARGEST_CONTENTFUL_PAINT_MS) console.log('  Real visitors (last 28 days): LCP ' + Math.round(field.LARGEST_CONTENTFUL_PAINT_MS.percentile) + ' ms, ' + (j.loadingExperience.overall_category || ''));
};
(async () => {
  let targets = urls;
  if (!targets.length) {
    targets = [SITE + '/'];
    try { const sm = await (await fetch(SITE + '/sitemap.xml')).text(), locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
      for (const p of ['/collections/', '/product/']) { const f = locs.find(l => l.includes(p)); if (f) targets.push(f); } } catch {}
  }
  for (const u of targets) for (const s of desktop ? ['mobile', 'desktop'] : ['mobile']) {
    try { report(u, s, await run(u, s)); } catch (e) { console.log('\n' + u + ' [' + s + ']: ' + e.message); if (/quota/.test(e.message)) return; }
  }
  console.log('\nNote: the phone test simulates a mid-range phone on a slow mobile connection, so it is stricter than most real visits.');
})();
