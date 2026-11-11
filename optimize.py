#!/usr/bin/env python3
"""Mehrana optimiser: full backup first, automatic rollback if the self-test fails."""
import glob, json, os, re, shutil, subprocess, sys, time

ROOT = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)
say = lambda m='': print(m, flush=True)
def run(cmd):
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    return r.returncode, (r.stdout + r.stderr).strip()
def read(p): return open(p, encoding='utf8').read()
def write(p, t):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True)
    open(p, 'w', encoding='utf8').write(t)
def archive(p, sub='old'):
    dest = os.path.join('_archive', sub, os.path.relpath(p, '.').replace(os.sep, '__'))
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.move(p, dest)

# ---------------------------------------------------------------- new files
PERF_JS = r'''const fs = require('fs'), path = require('path');
let compression = null; try { compression = require('compression'); } catch {}
const PUBLIC = path.resolve(__dirname, '../../public');
// Compression, cache headers and a health check. Must run before express.static.
module.exports = function (app) {
  app.get('/healthz', (req, res) => res.json({ ok: true }));
  if (compression) app.use(compression());
  app.use((req, res, next) => {
    const p = req.path, file = path.normalize(path.join(PUBLIC, p));
    if (p.startsWith('/assets/') && file.startsWith(PUBLIC) && fs.existsSync(file)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
    else if (p.startsWith('/img/')) res.set('Cache-Control', 'public, max-age=3600');
    else if (p.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    else if (p === '/' || p.endsWith('.html')) res.set('Cache-Control', 'no-cache');
    if (p === '/admin.html') res.set('X-Robots-Tag', 'noindex');
    next();
  });
};
'''

CORE_JS = r'''// Shares one /api/products request between all scripts on the page (30 second memory).
(function () {
  const f = window.fetch.bind(window); let p = null, t = 0;
  window.fetch = function (u, o) {
    const url = typeof u === 'string' ? u : (u && u.url) || '';
    const get = !o || !o.method || String(o.method).toUpperCase() === 'GET';
    if (get && url === '/api/products') {
      if (!p || Date.now() - t > 30000) { t = Date.now(); p = f(u, o).then(r => { if (!r.ok) p = null; return r; }, e => { p = null; throw e; }); }
      return p.then(r => r.clone());
    }
    return f(u, o);
  };
})();
'''

BUILD_JS = r'''const fs = require('fs'), path = require('path'), crypto = require('crypto');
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
'''

CHECK_JS = r'''// Starts the server on a test port and checks the important routes. Run: npm run check
const { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), PORT = 3999, base = 'http://127.0.0.1:' + PORT;
const srv = spawn(process.execPath, ['server.js'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(PORT), NODE_ENV: 'development', ADMIN_KEY: process.env.ADMIN_KEY || 'check-only-key' } });
let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails++; };
const warn = (c, m) => console.log((c ? 'ok    ' : 'note  ') + m);

(async () => {
  try {
    let up = false;
    for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(base + '/healthz')).ok; } catch { await sleep(250); } }
    ok(up, 'server starts and answers /healthz');
    if (!up) { console.log(log.split('\n').slice(-12).join('\n')); return; }
    const get = async p => { try { return await fetch(base + p); } catch { return { ok: false, status: 0, headers: new Headers(), text: async () => '' }; } };

    for (const page of ['/', '/policies.html', '/admin.html']) { const r = await get(page); ok(r.ok, 'page ' + page); }
    const html = await (await get('/')).text(), pol = await (await get('/policies.html')).text();
    const assets = [...new Set([...html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g), ...pol.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map(m => m[1]))];
    ok(assets.length > 0, 'pages load built assets (' + assets.length + ' files)');
    for (const a of assets) { const r = await get(a); const b = r.ok ? await r.text() : ''; ok(r.ok && b.length > 20, 'asset ' + a); }
    if (assets.length) {
      const r = await get(assets[0]);
      warn(/immutable/.test(r.headers.get('cache-control') || ''), 'long cache on built assets');
      warn(!!r.headers.get('content-encoding'), 'compression on built assets');
    }
    const pr = await get('/api/products'), list = pr.ok ? await pr.json() : [];
    ok(Array.isArray(list) && list.length > 0 && list.every(p => p.id && p.name && p.price >= 0), 'products API (' + list.length + ' products)');
    ok((await get('/api/auth/me')).ok, 'sign-in status route');
    ok((await get('/api/delivery/342001?category=furniture')).ok, 'delivery estimate route');
    const o = await fetch(base + '/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    ok(o.status === 401, 'ordering needs sign-in (got ' + o.status + ')');
    const a = await fetch(base + '/api/admin/orders'); ok(a.status === 401, 'admin routes are locked (got ' + a.status + ')');
    const s = await fetch(base + '/api/staff/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    ok(s.status >= 400 && s.status < 500, 'admin sign-up rejects empty requests');
  } finally { srv.kill(); }
  console.log(fails ? '\n' + fails + ' check(s) failed.' : '\nAll checks passed.');
  process.exit(fails ? 1 : 0);
})();
'''

GITIGNORE = '''node_modules/
_archive/
*.tar.gz
.env
data/*
!data/products.json
!data/coupons.json
!data/bulk-tiers.json
'''

README = '''# Mehrana

Heritage furniture, wall clocks and handicrafts from Jodhpur.

## Structure

server.js entry point
src/routes/ API routes (auth, staff, catalog, admin, features, bulk, track)
src/lib/ pricing, otp, hardening, perf
src/payments/ payment providers (mock now; add razorpay.js later)
client/css, js front-end SOURCE: edit these
client/manifest.json order the files are combined in
public/ what visitors receive: index.html, policies.html, admin.html, img/
public/assets/ BUILT files: never edit by hand
data/ products, orders, users (private, not in git)
scripts/ build.js, check.js
_archive/ old backups and patch scripts (not served)


## Everyday commands
- `npm start`: run the site
- `npm run build`: rebuild front-end files after editing client/
- `npm run watch`: rebuild automatically while you edit
- `npm run check`: self-test the server and main routes

## Environment variables
NODE_ENV, ADMIN_KEY (first admin setup code), PAYMENT_PROVIDER, OTP_PROVIDER, SESSION_SECRET, TRUST_PROXY, PORT.
In production the server refuses to start with the dummy payment or sign-in providers.
'''

MOVES = {'auth': 'src/routes/auth', 'staff': 'src/routes/staff', 'catalog-api': 'src/routes/catalog',
         'admin': 'src/routes/admin', 'features-api': 'src/routes/features', 'bulk-api': 'src/routes/bulk',
         'track-api': 'src/routes/track', 'otp': 'src/lib/otp', 'pricing': 'src/lib/pricing',
         'hardening': 'src/lib/hardening', 'payments': 'src/payments'}

# ---------------------------------------------------------------- preconditions and backup
for need in ('server.js', 'public/index.html', 'data'):
    if not os.path.exists(need): sys.exit('Run this from the mehrana folder. Missing: ' + need)
if os.path.exists('client') or os.path.exists('src'): sys.exit('Already optimised (client/ or src/ exists). Nothing was changed.')
if not shutil.which('node') or not shutil.which('npm'): sys.exit('Node and npm are required.')

BK = os.path.expanduser('~/mehrana_pre_optimize_' + time.strftime('%Y%m%d_%H%M%S'))
shutil.copytree(ROOT, BK, ignore=shutil.ignore_patterns('node_modules'))
say('Backup saved: ' + BK)

def rollback(reason):
    say('\nROLLING BACK: ' + reason)
    for name in os.listdir(ROOT):
        if name == 'node_modules': continue
        p = os.path.join(ROOT, name)
        shutil.rmtree(p) if os.path.isdir(p) and not os.path.islink(p) else os.remove(p)
    for name in os.listdir(BK):
        s, d = os.path.join(BK, name), os.path.join(ROOT, name)
        shutil.copytree(s, d) if os.path.isdir(s) else shutil.copy2(s, d)
    say('Your original files are restored. Nothing was lost.')
    sys.exit(1)

def fix_requires(path):
    s = read(path); d = os.path.dirname(path) or '.'
    def sub(m):
        name = m.group(2)
        if name not in MOVES: return m.group(0)
        rel = os.path.relpath(MOVES[name], d).replace(os.sep, '/')
        return "require('" + (rel if rel.startswith('.') else './' + rel) + "')"
    n = re.sub(r"require\((['\"])\./([\w-]+)\1\)", sub, s)
    if n != s: write(path, n)

def main():
    # 1. backend structure
    say('1/6 Backend structure')
    for name, target in MOVES.items():
        src = 'payments' if name == 'payments' else name + '.js'
        if os.path.exists(src):
            os.makedirs(os.path.dirname(target), exist_ok=True)
            shutil.move(src, target if name == 'payments' else target + '.js')
        else: say('      (not found, skipped: ' + src + ')')
    files = glob.glob('src/**/*.js', recursive=True)
    for f in files + ['server.js']: fix_requires(f)
    for f in files:
        s = read(f)
        if '__dirname' in s: write(f, s.replace('__dirname', "require('path').resolve(__dirname, '../..')"))
    write('src/lib/perf.js', PERF_JS)
    s = read('server.js')
    n = re.sub(r"(require\(['\"]\./src/lib/hardening['\"]\)\(app\);)", lambda m: m.group(1) + "\nrequire('./src/lib/perf')(app);", s, count=1)
    if n == s: n = re.sub(r"(const app = express\(\);)", lambda m: m.group(1) + "\nrequire('./src/lib/perf')(app);", s, count=1)
    if n == s: raise RuntimeError('could not add the performance module to server.js')
    write('server.js', n)

    # 2. front-end structure
    say('2/6 Front-end structure')
    html = read('public/index.html')
    css = re.findall(r'<link\s+rel="stylesheet"\s+href="/?([^":]+\.css)(?:\?[^"]*)?">', html)
    js = re.findall(r'<script\s+src="/?([^":]+\.js)(?:\?[^"]*)?"></script>', html)
    inline = [t for t in re.findall(r'<script(?![^>]*\bsrc=)[^>]*>', html) if 'ld+json' not in t]
    if inline: raise RuntimeError('index.html contains inline scripts, which this tool will not reorder.')
    for sub_dir, names in (('css', css), ('js', js)):
        os.makedirs('client/' + sub_dir, exist_ok=True)
    css = [f for f in css if os.path.exists('public/' + f)]
    js = [f for f in js if os.path.exists('public/' + f)]
    for f in css: shutil.move('public/' + f, 'client/css/' + os.path.basename(f))
    for f in js: shutil.move('public/' + f, 'client/js/' + os.path.basename(f))
    write('client/js/core.js', CORE_JS)
    write('client/manifest.json', json.dumps({'css': [os.path.basename(f) for f in css], 'js': ['core.js'] + [os.path.basename(f) for f in js]}, indent=2))

    def block(h, pattern, marker):
        first = [True]
        def sub(m):
            if first[0]: first[0] = False; return marker
            return ''
        return re.sub(pattern, sub, h)
    css_pat = r'<link\s+rel="stylesheet"\s+href="/?[^":]+\.css(?:\?[^"]*)?">[ \t]*\n?'
    js_pat = r'<script\s+src="/?[^":]+\.js(?:\?[^"]*)?"></script>[ \t]*\n?'
    html = block(html, css_pat, '<!-- build:css -->\n<!-- /build:css -->\n')
    html = block(html, js_pat, '<!-- build:js -->\n<!-- /build:js -->\n')
    write('public/index.html', html)
    if os.path.exists('public/policies.html'):
        write('public/policies.html', block(read('public/policies.html'), css_pat, '<!-- build:css -->\n<!-- /build:css -->\n'))
    write('public/robots.txt', 'User-agent: *\nDisallow: /admin.html\nDisallow: /api/\n')

    # 3. tooling and packages
    say('3/6 Build tools and packages')
    write('scripts/build.js', BUILD_JS); write('scripts/check.js', CHECK_JS)
    write('.gitignore', GITIGNORE); write('README.md', README)
    pj = json.loads(read('package.json'))
    pj.setdefault('scripts', {}).update({'start': 'node server.js', 'dev': 'node --watch server.js', 'build': 'node scripts/build.js',
                                         'watch': 'node scripts/build.js --watch', 'check': 'node scripts/check.js'})
    write('package.json', json.dumps(pj, indent=2) + '\n')
    for cmd in ('npm install --save compression', 'npm install --save-dev esbuild'):
        rc, out = run(cmd); say('      ' + cmd + ': ' + ('ok' if rc == 0 else 'FAILED, continuing without it'))
    rc, out = run('node scripts/build.js'); say('      build: ' + out.splitlines()[-1] if out else '      build: no output')
    if rc != 0: raise RuntimeError('build failed:\n' + out)

    # 4. housekeeping
    say('4/6 Clean-up (moved to _archive/, nothing deleted)')
    for name in os.listdir('.'):
        if name == 'optimize.py': continue
        if re.search(r'\.bak\d*$|Zone\.Identifier|\.orig$', name) or name.endswith(('.py', '.zip', '.tar.gz')) or name.startswith('backup_') or name == 'audit.sh':
            archive(name)
    for name in os.listdir('public'):
        p = os.path.join('public', name)
        if re.search(r'\.bak\d*$|Zone\.Identifier|\.orig$', name) or (os.path.isfile(p) and name.endswith(('.css', '.js'))):
            archive(p, 'unused-public')
    big = [p for p in glob.glob('public/img/*.jp*g') if os.path.getsize(p) > 250 * 1024]
    if big and shutil.which('mogrify'):
        for p in big:
            archive_dest = os.path.join('_archive', 'original-images', os.path.basename(p))
            os.makedirs(os.path.dirname(archive_dest), exist_ok=True); shutil.copy2(p, archive_dest)
            run("mogrify -auto-orient -resize '1250x1250>' -strip -quality 82 '" + p + "'")
        say('      resized ' + str(len(big)) + ' large photo(s); originals are in _archive/original-images')
    elif big: say('      ' + str(len(big)) + ' photo(s) over 250 KB. For automatic resizing: sudo apt install -y imagemagick')

    # 5. verification
    say('5/6 Checking everything')
    bad = [f for f in glob.glob('src/**/*.js', recursive=True) + glob.glob('scripts/*.js') + glob.glob('client/js/*.js') + glob.glob('public/assets/js/*.js') + ['server.js'] if run('node --check ' + f)[0] != 0]
    if bad: raise RuntimeError('syntax errors in: ' + ', '.join(bad))
    rc, out = run('node scripts/check.js'); say(out)
    if rc != 0: raise RuntimeError('the self-test failed')

    # 6. git
    say('6/6 Version history')
    if shutil.which('git') and not os.path.exists('.git'):
        run('git init -q && git add -A')
        rc, out = run('git -c user.name=Mehrana -c user.email=owner@localhost commit -qm "Optimised structure"'); say('      git: ' + ('first snapshot saved' if rc == 0 else 'skipped'))
    say('\nDONE. Restart the site with:  ADMIN_KEY=your-private-code npm start')

try: main()
except SystemExit: raise
except Exception as e: rollback(str(e))