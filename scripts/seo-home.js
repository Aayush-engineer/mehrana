// Regenerates the SEO parts of public/index.html from content/seo.json:
// the page title, business structured data, and a visible "About Mehrana" section with links and FAQ.
// Safe to run again any time:  npm run seo
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const htmlFile = path.join(root, 'public', 'index.html'), seoFile = path.join(root, 'content', 'seo.json');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const unesc = s => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const list = v => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map(x => clean(x, 600)).filter(Boolean);
let seo = {}; try { seo = JSON.parse(fs.readFileSync(seoFile, 'utf8')); } catch {}
const biz = seo.business || {}, home = seo.home || {};
const original = fs.readFileSync(htmlFile, 'utf8');
let html = original;
const site = (process.env.SITE_URL || (/<link rel="canonical" href="([^"]+?)\/?">/.exec(html) || [])[1] || '').replace(/\/$/, '');
if (!site || /yourdomain\.com/.test(site)) { console.error('Stopped: no real site address found. Run deploy/set-domain.sh first.'); process.exit(1); }

// 1. title and language
const title = clean(home.title, 70) || 'Mehrana | Jodhpur Handicrafts, Wall Clocks & Home Decor';
html = html.replace(/<title>[\s\S]*?<\/title>/, () => '<title>' + esc(title) + '</title>').replace('<html lang="en">', '<html lang="en-IN">');

// 2. business structured data
const metaDesc = unesc((/<meta name="description" content="([^"]*)"/.exec(html) || [])[1] || '');
const phone = (/href="tel:(\+?\d{10,14})"/.exec(html) || [])[1];
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hours = (Array.isArray(biz.hours) ? biz.hours : []).map(h => ({ '@type': 'OpeningHoursSpecification',
  dayOfWeek: (Array.isArray(h && h.days) ? h.days : []).filter(d => days.includes(d)), opens: clean(h && h.opens, 5), closes: clean(h && h.closes, 5) }))
  .filter(h => h.dayOfWeek.length && /^\d\d:\d\d$/.test(h.opens) && /^\d\d:\d\d$/.test(h.closes));
const num = v => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : null);
const ld = { '@context': 'https://schema.org', '@type': 'Store', '@id': site + '/#store', name: 'Mehrana', url: site + '/',
  logo: site + '/img/icon-512.png', image: site + '/img/og.jpg', description: clean(home.description, 300) || metaDesc,
  ...(phone ? { telephone: phone } : {}), ...(clean(biz.email, 100) ? { email: clean(biz.email, 100) } : {}),
  address: { '@type': 'PostalAddress', addressLocality: 'Jodhpur', addressRegion: 'Rajasthan', addressCountry: 'IN',
    ...(clean(biz.streetAddress, 200) ? { streetAddress: clean(biz.streetAddress, 200) } : {}), ...(clean(biz.postalCode, 10) ? { postalCode: clean(biz.postalCode, 10) } : {}) },
  areaServed: 'IN', ...(hours.length ? { openingHoursSpecification: hours } : {}),
  ...(num(biz.latitude) != null && num(biz.longitude) != null ? { geo: { '@type': 'GeoCoordinates', latitude: num(biz.latitude), longitude: num(biz.longitude) } } : {}),
  ...(list(biz.sameAs).filter(u => /^https:\/\//.test(u)).length ? { sameAs: list(biz.sameAs).filter(u => /^https:\/\//.test(u)) } : {}) };
const json = o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';
const web = { '@context': 'https://schema.org', '@type': 'WebSite', '@id': site + '/#website', name: 'Mehrana', alternateName: ['Mehrana Jodhpur', 'Mehrana Handicrafts'], url: site + '/', inLanguage: 'en-IN', publisher: { '@id': site + '/#store' } };
const ldBlock = '<!-- seo:ld -->\n' + json(ld) + '\n' + json(web) + '\n<link rel="icon" type="image/png" sizes="192x192" href="/img/icon-192.png">\n<!-- /seo:ld -->';
if (html.includes('<!-- seo:ld -->')) html = html.replace(/<!-- seo:ld -->[\s\S]*?<!-- \/seo:ld -->/, () => ldBlock);
else if (/<script type="application\/ld\+json">[\s\S]*?<\/script>/.test(html)) html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => ldBlock);
else html = html.replace('</head>', () => ldBlock + '\n</head>');

// 3. visible "About Mehrana" section with links and FAQ (real text for search engines and visitors)
const heading = clean(home.heading, 120) || 'Handcrafted wall clocks, furniture and handicrafts from Jodhpur';
const intro = list(home.intro).length ? list(home.intro) : [
  'Mehrana is a home d\u00e9cor and handicraft brand based in Jodhpur, Rajasthan. Our collection includes Sheesham furniture, wall clocks, and brass and mirror-work pieces made by artisans of the Marwar region.',
  'Explore our wall clocks, furniture and handicrafts, or message us on WhatsApp to ask about sizes and finishes. We also take custom-size, bulk and corporate gifting enquiries.'];
let faq = (Array.isArray(home.faq) ? home.faq : []).filter(x => x && clean(x.q, 200) && clean(x.a, 800)).slice(0, 8);
if (!faq.length) faq = [
  { q: 'Where is Mehrana based?', a: 'Mehrana is based in Jodhpur, Rajasthan.' },
  { q: 'Do you take custom-size, bulk or corporate gifting orders?', a: 'Yes. Message us on WhatsApp with what you need and we will confirm what is possible.' },
  { q: 'How do I place an order?', a: 'Add pieces to your cart and place your order. We confirm availability, delivery and payment with you on WhatsApp.' }];
const cats = [['wall-clocks', 'Wall clocks'], ['furniture', 'Furniture'], ['handicrafts', 'Handicrafts']];
const block = '<!-- seo:intro -->\n<section class="sec seo-intro" id="about-mehrana"><div class="seo-wrap"><p class="eyebrow">About Mehrana</p><h2>' + esc(heading) + '</h2>' +
  intro.map(p => '<p>' + esc(p) + '</p>').join('') +
  '<nav class="seo-links" aria-label="Collections">' + cats.map(c => '<a href="/collections/' + c[0] + '">' + c[1] + '</a>').join('') + '<a href="/collections">All pieces</a></nav>' +
  '<h3>Questions we are often asked</h3>' + faq.map(f => '<details><summary>' + esc(clean(f.q, 200)) + '</summary><p>' + esc(clean(f.a, 800)) + '</p></details>').join('') +
  '</div></section>\n<!-- /seo:intro -->';
if (html.includes('<!-- seo:intro -->')) html = html.replace(/<!-- seo:intro -->[\s\S]*?<!-- \/seo:intro -->/, () => block);
else if (html.split('<footer id="contact">').length === 2) html = html.replace('<footer id="contact">', () => block + '\n<footer id="contact">');
else { console.error('Stopped: could not find the footer in public/index.html'); process.exit(1); }

if (html === original) console.log('public/index.html already up to date');
else { fs.writeFileSync(htmlFile, html); console.log('public/index.html updated: title, business data' + (hours.length ? ', opening hours' : '') + ', About section with ' + faq.length + ' questions'); }
