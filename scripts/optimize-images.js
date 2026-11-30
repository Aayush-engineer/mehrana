// Makes WebP and AVIF copies of your photos in several sizes (public/img/opt/). Safe to run again.
// Run it after you add or change photos:  npm run optimize
const fs = require('fs'), path = require('path');
let sharp; try { sharp = require('sharp'); } catch { console.error('sharp is not installed. Run: npm install --save-dev sharp'); process.exit(1); }
const IMG = path.resolve(__dirname, '..', 'public', 'img'), OUT = path.join(IMG, 'opt');
const wanted = f => /^p\d+(-\d)?\.jpe?g$/i.test(f) || /^(cat-[a-z-]+|hero-m|workshop|bulk)\.jpe?g$/i.test(f);
const kb = n => (n / 1024).toFixed(0).padStart(4) + ' KB';
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let totalJpg = 0, totalWebp = 0, totalAvif = 0, made = 0, kept = 0, skipped = 0;
  for (const f of fs.readdirSync(IMG).filter(wanted).sort()) {
    const src = path.join(IMG, f), base = f.replace(/\.jpe?g$/i, ''), st = fs.statSync(src);
    let meta; try { meta = await sharp(src).metadata(); } catch (e) { console.log(f.padEnd(16) + ' SKIPPED: this is not a readable image (' + e.message.split('\n')[0] + ')'); skipped++; continue; }
    const widths = [...new Set([480, 800].filter(w => w < meta.width).concat(Math.min(meta.width, 1200)))];
    const pickW = widths.find(x => x >= 800) || widths[widths.length - 1];
    let webp = 0, avif = 0;
    for (const w of widths) for (const fmt of ['webp', 'avif']) {
      const out = path.join(OUT, base + '-' + w + '.' + fmt);
      if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= st.mtimeMs) kept++;
      else { const s = sharp(src).rotate().resize({ width: w, withoutEnlargement: true }); await (fmt === 'webp' ? s.webp({ quality: 78, effort: 4 }) : s.avif({ quality: 50, effort: 4 })).toFile(out); made++; }
      if (w === pickW) { if (fmt === 'webp') webp = fs.statSync(out).size; else avif = fs.statSync(out).size; }
    }
    totalJpg += st.size; totalWebp += webp; totalAvif += avif;
    console.log(f.padEnd(16) + ' jpg ' + kb(st.size) + '  webp ' + kb(webp) + '  avif ' + kb(avif) + '  (' + widths.join(', ') + ' px)');
  }
  console.log('\nCreated ' + made + ' file(s), kept ' + kept + ' up to date' + (skipped ? ', skipped ' + skipped + ' damaged file(s) (replace them with real photos)' : '') + '.');
  if (totalJpg) console.log('Photos at about 800 px: ' + kb(totalJpg) + ' JPEG -> ' + kb(totalWebp) + ' WebP (' + Math.round(100 - totalWebp * 100 / totalJpg) + '% smaller) -> ' + kb(totalAvif) + ' AVIF (' + Math.round(100 - totalAvif * 100 / totalJpg) + '% smaller)');
})();
