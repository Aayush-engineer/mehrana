// Makes AVIF and WebP copies of the desktop hero (public/img/hero1.jpg). Run it again whenever you change hero1.jpg.
const sharp = require('sharp'), fs = require('fs'), path = require('path');
const img = path.resolve(__dirname, '..', 'public', 'img'), out = path.join(img, 'opt');
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const base = sharp(path.join(img, 'hero1.jpg')).rotate().resize({ width: 2000, withoutEnlargement: true });
  await base.clone().avif({ quality: 50, effort: 5 }).toFile(path.join(out, 'hero1-2000.avif'));
  await base.clone().webp({ quality: 76, effort: 5 }).toFile(path.join(out, 'hero1-2000.webp'));
  for (const f of ['hero1.jpg', 'opt/hero1-2000.avif', 'opt/hero1-2000.webp']) console.log(f.padEnd(24), Math.round(fs.statSync(path.join(img, f)).size / 1024) + ' KB');
})();
