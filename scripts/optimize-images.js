// Makes WebP copies of your photos in several sizes (public/img/opt/). Safe to run again.
// Run it after you add or change photos:  npm run optimize
const fs = require('fs'), path = require('path');
let sharp; try { sharp = require('sharp'); } catch { console.error('sharp is not installed. Run: npm install --save-dev sharp'); process.exit(1); }
const IMG = path.resolve(__dirname, '..', 'public', 'img'), OUT = path.join(IMG, 'opt');
const wanted = f => /^p\d+(-\d)?\.jpe?g$/i.test(f) || /^(cat-[a-z-]+|hero-m|workshop|bulk)\.jpe?g$/i.test(f);
const kb = n => (n / 1024).toFixed(0).padStart(4) + ' KB';
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let totalJpg = 0, totalWebp = 0, made = 0, kept = 0;
  for (const f of fs.readdirSync(IMG).filter(wanted).sort()) {
    const src = path.join(IMG, f), base = f.replace(/\.jpe?g$/i, ''), st = fs.statSync(src), meta = await sharp(src).metadata();
    const widths = [...new Set([480, 800].filter(w => w < meta.width).concat(Math.min(meta.width, 1200)))];
    let mid = 0;
    for (const w of widths) {
      const out = path.join(OUT, base + '-' + w + '.webp');
      if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= st.mtimeMs) kept++;
      else { await sharp(src).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 78, effort: 4 }).toFile(out); made++; }
      if (w === widths.find(x => x >= 800) || w === widths[widths.length - 1]) mid = fs.statSync(out).size;
    }
    totalJpg += st.size; totalWebp += mid;
    console.log(f.padEnd(16) + ' jpg ' + kb(st.size) + '  ->  webp ' + kb(mid) + '  (' + widths.join(', ') + ' px)');
  }
  console.log('\nCreated ' + made + ' file(s), kept ' + kept + ' up to date.');
  if (totalJpg) console.log('Photos at the 800 px size: ' + kb(totalJpg) + ' as JPEG -> ' + kb(totalWebp) + ' as WebP (' + Math.round(100 - totalWebp * 100 / totalJpg) + '% smaller)');
})();
