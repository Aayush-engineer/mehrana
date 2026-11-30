// Downloads your two Google fonts once and serves them from your own site, so pages stop waiting on Google.
// Safe to run again.  Run:  npm run fonts      (needs internet; changes nothing if any download fails)
const fs = require('fs'), path = require('path'), os = require('os');
const root = path.resolve(__dirname, '..');
const URL_CSS = process.env.FONTS_CSS_URL || 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Cormorant+Garamond:wght@500;600;700&display=swap';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const KEEP = new Set(['latin', 'latin-ext']);   // latin-ext contains the rupee sign
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const read = f => fs.readFileSync(path.join(root, f), 'utf8'), write = (f, s) => fs.writeFileSync(path.join(root, f), s);
const exists = f => fs.existsSync(path.join(root, f));
(async () => {
  const css = await (await fetch(URL_CSS, { headers: { 'user-agent': UA, accept: 'text/css' } })).text();
  const faces = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)].map(m => {
    const b = m[2], g = re => (re.exec(b) || [])[1];
    return { subset: m[1], family: g(/font-family:\s*'?([^';]+)'?/), style: g(/font-style:\s*([^;]+)/) || 'normal', weight: (g(/font-weight:\s*([^;]+)/) || '400').trim(), src: g(/url\(([^)]+\.woff2)\)/), range: (g(/unicode-range:\s*([^;]+)/) || '').trim() };
  }).filter(f => f.family && f.src && KEEP.has(f.subset));
  if (!faces.length) throw new Error('Could not read any fonts from Google (nothing was changed).');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fonts-')), done = [];
  for (const f of faces) {
    f.file = slug(f.family) + '-' + f.subset + '-' + f.weight.replace(/\s+/g, '-') + (f.style === 'italic' ? '-italic' : '') + '.woff2';
    const buf = Buffer.from(await (await fetch(f.src, { headers: { 'user-agent': UA } })).arrayBuffer());
    if (buf.length < 1000 || buf.slice(0, 4).toString() !== 'wOF2') throw new Error('Download of ' + f.file + ' looks wrong (nothing was changed).');
    fs.writeFileSync(path.join(tmp, f.file), buf); done.push(f);
  }
  fs.mkdirSync(path.join(root, 'public', 'fonts'), { recursive: true });
  for (const f of done) fs.copyFileSync(path.join(tmp, f.file), path.join(root, 'public', 'fonts', f.file));
  write('client/css/fonts.css', '/* Self-hosted fonts (made by: npm run fonts). */\n' + done.map(f => "@font-face{font-family:'" + f.family + "';font-style:" + f.style + ';font-weight:' + f.weight + ';font-display:swap;src:url(/fonts/' + f.file + ") format('woff2');" + (f.range ? 'unicode-range:' + f.range + ';' : '') + '}').join('\n') + '\n');
  const body = done.find(f => /manrope/i.test(f.family) && f.subset === 'latin') || done.find(f => f.subset === 'latin');
  const preload = body ? '<link rel="preload" href="/fonts/' + body.file + '" as="font" type="font/woff2" crossorigin>' : '';
  const notes = [];
  // manifest: fonts.css first
  const man = JSON.parse(read('client/manifest.json'));
  if (!man.css.includes('fonts.css')) { man.css.unshift('fonts.css'); write('client/manifest.json', JSON.stringify(man, null, 2) + '\n'); notes.push('added fonts.css to the build list'); }
  // pages: remove Google font links, add one preload
  for (const f of ['public/index.html', 'public/policies.html', 'public/404.html']) {
    if (!exists(f)) continue;
    let s = read(f); const o = s;
    s = s.replace(/<link\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*/g, '').replace(/<link rel="preload" href="\/fonts\/[^"]+" as="font"[^>]*>\s*/g, '');
    if (preload) s = s.includes('<!-- build:css -->') ? s.replace('<!-- build:css -->', () => preload + '\n<!-- build:css -->') : s.replace('</head>', () => preload + '\n</head>');
    if (s !== o) { write(f, s); notes.push('updated ' + f); }
  }
  // brand pages, product pages (they share one page template)
  if (exists('src/lib/render.js')) {
    let s = read('src/lib/render.js'); const o = s;
    s = s.replace(/'<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com"><link rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin>' \+/, () => (preload ? "'" + preload + "' +" : "'' +"))
         .replace(/'<link href="https:\/\/fonts\.googleapis\.com\/css2[^']*" rel="stylesheet">' \+/, () => "'' +");
    if (s !== o) { write('src/lib/render.js', s); notes.push('updated the shared page template (src/lib/render.js)'); }
  }
  // anything still pointing at Google fonts?
  const left = [];
  for (const d of ['client/css', 'public']) { const dir = path.join(root, d); for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (/\.(css|html)$/.test(f) && /fonts\.(googleapis|gstatic)\.com/.test(fs.readFileSync(path.join(dir, f), 'utf8'))) left.push(d + '/' + f); }
  console.log('Self-hosted ' + done.length + ' font file(s): ' + done.map(f => f.family + ' ' + f.subset).join(', '));
  notes.forEach(n => console.log('  ' + n));
  if (left.length) console.log('Still mentions Google fonts (check these by hand): ' + left.join(', '));
  console.log('Next: npm run build, then deploy.');
})().catch(e => { console.error('Stopped: ' + e.message); process.exit(1); });
