// SEO health check of every page in your sitemap.
//   npm run seo:check                         checks http://127.0.0.1:3000
//   node scripts/seo-check.js https://mehrana.in
const base = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '');
const dec = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const get = async url => { const r = await fetch(url, { redirect: 'manual', headers: { accept: 'text/html' } }); return { status: r.status, text: await r.text() }; };
(async () => {
  let errors = 0, warns = 0;
  const say = (lvl, url, msg) => { if (lvl === 'x') errors++; if (lvl === '!') warns++; console.log((lvl === 'x' ? 'ERROR  ' : lvl === '!' ? 'warn   ' : 'ok     ') + url + (msg ? '   ' + msg : '')); };
  const sm = await get(base + '/sitemap.xml').catch(() => null);
  if (!sm || sm.status !== 200) { console.log('ERROR  cannot read ' + base + '/sitemap.xml'); process.exit(1); }
  const paths = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => { try { return new URL(dec(m[1])).pathname; } catch { return null; } }).filter(Boolean);
  console.log('Checking ' + paths.length + ' pages from the sitemap on ' + base + '\n');
  const titles = new Map(), descs = new Map(), links = new Map();
  for (const p of paths) {
    const { status, text: h } = await get(base + p).catch(() => ({ status: 0, text: '' }));
    if (status !== 200) { say('x', p, 'HTTP ' + status); continue; }
    const issues = [], bad = [];
    const title = dec(((/<title>([\s\S]*?)<\/title>/.exec(h) || [])[1] || '').trim());
    const desc = dec((/<meta name="description" content="([^"]*)"/.exec(h) || [])[1] || '');
    if (!title) bad.push('no <title>'); else if (title.length > 65) issues.push('title is ' + title.length + ' characters (aim for 65 or fewer)'); else if (title.length < 20) issues.push('title is very short');
    if (!desc) bad.push('no meta description'); else if (desc.length > 160) issues.push('description is ' + desc.length + ' characters (aim for 160 or fewer)'); else if (desc.length < 70) issues.push('description is short (' + desc.length + ')');
    const h1 = (h.match(/<h1[\s>]/g) || []).length; if (h1 !== 1) bad.push(h1 + ' <h1> tags (need exactly 1)');
    const canon = (/<link rel="canonical" href="([^"]+)"/.exec(h) || [])[1]; if (!canon) bad.push('no canonical link');
    if (!/<meta property="og:image"/.test(h)) issues.push('no share image (og:image)');
    const imgs = h.match(/<img\b[^>]*>/g) || [];
    const noAlt = imgs.filter(i => !/\balt="[^"]+"/.test(i)).length, noDim = imgs.filter(i => !/\bwidth="/.test(i) || !/\bheight="/.test(i)).length;
    if (noAlt) issues.push(noAlt + ' image(s) without alt text'); if (noDim) issues.push(noDim + ' image(s) without width/height');
    for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { JSON.parse(m[1]); } catch { bad.push('invalid JSON-LD structured data'); } }
    const words = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(w => w.length > 1).length;
    if (/^\/(product|collections)/.test(p) && words < 150) issues.push('only ' + words + ' words on the page (add a real description)');
    titles.set(title, (titles.get(title) || []).concat(p)); descs.set(desc, (descs.get(desc) || []).concat(p));
    for (const m of h.matchAll(/<a\b[^>]*\bhref="(\/[^"#]*)/g)) if (!m[1].startsWith('//') && !/^\/(api|admin)/.test(m[1]) && !/[?]add=/.test(m[1])) links.set(m[1], p);
    say(bad.length ? 'x' : issues.length ? '!' : 'o', p, bad.concat(issues).join('; '));
  }
  for (const [t, ps] of titles) if (t && ps.length > 1) say('!', ps.join(', '), 'same title on several pages: ' + t);
  for (const [d, ps] of descs) if (d && ps.length > 1) say('!', ps.join(', '), 'same description on several pages');
  const checked = new Set(paths); let n = 0;
  for (const [l, from] of links) { if (checked.has(l) || n++ > 300) continue; const r = await get(base + l).catch(() => ({ status: 0 })); if (![200, 301, 302].includes(r.status)) say('x', l, 'broken link (HTTP ' + r.status + ') found on ' + from); }
  console.log('\n' + (errors ? errors + ' error(s), ' : 'No errors, ') + warns + ' warning(s) on ' + paths.length + ' pages.');
  process.exit(errors ? 1 : 0);
})();
