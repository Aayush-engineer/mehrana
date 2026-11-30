// Lists your photos with a size and shape check, and estimates how small each could be.
//   npm run image:audit            just the report
//   npm run image:audit -- --write saves improved copies in ~/mehrana-optimized (your originals are NOT changed)
// Then look at the copies, and if you are happy, copy them over the originals in public/img and run: npm run optimize
const fs = require('fs'), path = require('path'), os = require('os');
let sharp; try { sharp = require('sharp'); } catch { console.error('sharp is not installed. Run: npm install --save-dev sharp'); process.exit(1); }
const IMG = path.resolve(__dirname, '..', 'public', 'img'), OUT = path.join(os.homedir(), 'mehrana-optimized'), write = process.argv.includes('--write');
const kb = n => (n / 1024).toFixed(0).padStart(5) + ' KB';
const rule = f => /^p\d+(-\d)?\.jpe?g$/i.test(f) ? { max: 1200, kb: 180, label: 'product photo' }
  : /^(hero-m|cat-[a-z-]+|workshop|bulk|hero)\.jpe?g$/i.test(f) ? { max: 1600, kb: 250, label: 'large banner' }
  : /^og\.jpe?g$/i.test(f) ? { max: 1200, kb: 150, label: 'share image (aim for 1200x630)', ratio: [1200, 630] }
  : /\.jpe?g$/i.test(f) ? { max: 1600, kb: 250, label: 'photo' } : /\.png$/i.test(f) ? { max: 1200, kb: 60, label: 'logo or icon (png)' } : null;
(async () => {
  if (write) fs.mkdirSync(OUT, { recursive: true });
  let before = 0, after = 0, flagged = 0;
  console.log('File'.padEnd(26) + 'Size'.padEnd(11) + 'Pixels'.padEnd(12) + 'Could be   Advice');
  for (const f of fs.readdirSync(IMG).sort()) {
    const r = rule(f); if (!r) continue;
    const src = path.join(IMG, f), size = fs.statSync(src).size; let m, img, out;
    try { m = await sharp(src).metadata(); } catch (e) { console.log(f.padEnd(26) + 'NOT A READABLE IMAGE: replace this file'); flagged++; continue; }
    img = sharp(src).rotate().resize({ width: r.max, withoutEnlargement: true });
    if (/\.png$/i.test(f)) out = await img.png({ palette: true, quality: 80, compressionLevel: 9 }).toBuffer();
    else out = await img.jpeg({ quality: 80, mozjpeg: true }).toBuffer();
    const better = Math.min(out.length, size), advice = [];
    if (m.width > r.max) advice.push('resize to ' + r.max + ' px wide (now ' + m.width + ')');
    if (size > r.kb * 1024) advice.push('aim for under ' + r.kb + ' KB');
    if (r.ratio && Math.abs(m.width / m.height - r.ratio[0] / r.ratio[1]) > 0.05) advice.push('share image should be about 1200x630');
    if (out.length < size * 0.85 && size > 40 * 1024) advice.push('re-export at quality 80 saves ' + Math.round(100 - out.length * 100 / size) + '%');
    before += size; after += better; if (advice.length) flagged++;
    console.log(f.padEnd(26) + kb(size).padEnd(11) + (m.width + 'x' + m.height).padEnd(12) + kb(better).padEnd(11) + (advice.join('; ') || 'ok') + '  [' + r.label + ']');
    if (write && out.length < size) fs.writeFileSync(path.join(OUT, f), out);
  }
  console.log('\n' + flagged + ' file(s) could be improved. All photos together: ' + kb(before).trim() + ' now, about ' + kb(after).trim() + ' after.');
  if (write) console.log('Improved copies saved in ' + OUT + ' (only files that got smaller).');
  else console.log('Run  npm run image:audit -- --write  to save improved copies for you to review.');
})();
