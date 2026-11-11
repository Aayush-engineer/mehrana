const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.resolve(__dirname, '..'), client = path.join(root, 'client'), out = path.join(root, 'public', 'assets');
let esbuild = null;
try { esbuild = require('esbuild'); } catch { console.warn('esbuild is not installed, so files are combined but not minified (npm install -D esbuild).'); }
const man = JSON.parse(fs.readFileSync(path.join(client, 'manifest.json'), 'utf8'));
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
const kb = n => (n / 1024).toFixed(1) + ' KB';

function build() {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'js'), { recursive: true });
  let css = man.css.map(f => {
    const p = path.join(client, 'css', f);
    if (!fs.existsSync(p)) throw new Error('Missing client/css/' + f);
    return fs.readFileSync(p, 'utf8');
  }).join('\n');
  const imports = []; css = css.replace(/@import[^;]+;/g, m => { imports.push(m); return ''; });
  css = imports.join('\n') + '\n' + css;
  const cssBefore = Buffer.byteLength(css);
  if (esbuild) css = esbuild.transformSync(css, { loader: 'css', minifyWhitespace: true, minifySyntax: true }).code;
  const cssName = 'site.' + hash(css) + '.css';
  fs.writeFileSync(path.join(out, cssName), css);

  let jsBefore = 0, jsAfter = 0; const tags = [];
  for (const f of man.js) {
    const p = path.join(client, 'js', f);
    if (!fs.existsSync(p)) throw new Error('Missing client/js/' + f);
    let code = fs.readFileSync(p, 'utf8'); jsBefore += Buffer.byteLength(code);
    if (esbuild) code = esbuild.transformSync(code, { loader: 'js', minifyWhitespace: true, minifySyntax: true }).code;
    jsAfter += Buffer.byteLength(code);
    const name = f.replace(/\.js$/, '') + '.' + hash(code) + '.js';
    fs.writeFileSync(path.join(out, 'js', name), code);
    tags.push('<script src="/assets/js/' + name + '"></script>');
  }
  const cssTag = '<link rel="stylesheet" href="/assets/' + cssName + '">';
  for (const page of ['index.html', 'policies.html']) {
    const p = path.join(root, 'public', page); if (!fs.existsSync(p)) continue;
    let h = fs.readFileSync(p, 'utf8');
    h = h.replace(/<!-- build:css -->[\s\S]*?<!-- \/build:css -->/, () => '<!-- build:css -->\n' + cssTag + '\n<!-- /build:css -->');
    h = h.replace(/<!-- build:js -->[\s\S]*?<!-- \/build:js -->/, () => '<!-- build:js -->\n' + tags.join('\n') + '\n<!-- /build:js -->');
    fs.writeFileSync(p, h);
  }
  console.log('CSS ' + kb(cssBefore) + ' -> ' + kb(Buffer.byteLength(css)) + ' (1 file)  |  JS ' + kb(jsBefore) + ' -> ' + kb(jsAfter) + ' (' + man.js.length + ' files)');
}
build();
if (process.argv.includes('--watch')) {
  let t; console.log('Watching client/ for changes. Press Ctrl+C to stop.');
  fs.watch(client, { recursive: true }, () => { clearTimeout(t); t = setTimeout(() => { try { build(); } catch (e) { console.error(e.message); } }, 200); });
}
