#!/usr/bin/env python3
"""Mehrana experience pack: brand tokens, Manrope, predictive search, newsletter. Backs up first; restores everything on failure."""
import json, os, re, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
say = lambda m='': print(m, flush=True)
read = lambda p: open(p, encoding='utf8').read()
def write(p, t):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True); open(p, 'w', encoding='utf8').write(t)
def run(c):
    r = subprocess.run(c, shell=True, capture_output=True, text=True); return r.returncode, (r.stdout + r.stderr).strip()

NEWSLETTER_JS = r'''const express = require('express'), fs = require('fs'), path = require('path');
const { requireAdmin } = require('./auth');
const FILE = path.resolve(__dirname, '../../data/newsletter.json');
const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return []; } };
const write = v => { const t = FILE + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, FILE); };
const r = express.Router();

// Collects email addresses only. Nothing here sends email.
r.post('/newsletter', (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });                       // hidden field: bots fill it in, people never see it
  const email = String(b.email || '').trim().toLowerCase();
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  const list = read();
  if (list.length >= 50000) return res.status(503).json({ error: 'Please try again later.' });
  if (!list.some(x => x.email === email)) { list.push({ email, at: new Date().toISOString(), source: 'footer' }); write(list); }
  res.status(201).json({ ok: true });                                 // same answer for new and existing addresses
});

const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
r.get('/admin/newsletter.csv', requireAdmin, (req, res) => {
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="newsletter.csv"' });
  res.send('\ufeff' + [['Email', 'Subscribed at', 'Source'], ...read().map(x => [x.email, x.at, x.source])].map(a => a.map(cell).join(',')).join('\r\n'));
});
module.exports = r;
'''

CSS = r'''/* Experience pack: brand tokens, search, newsletter. Loaded last so the tokens win. */
:root{--night:#14213D;--indigo:#14213D;--gold:#B99043;--sand:#F6F0E5;--stone:#F6F0E5;--lac:#743C3C;--sage:#85866F;--charcoal:#292723;--ink:#292723;--mute:#66625A;--sans:'Manrope',system-ui,-apple-system,'Segoe UI',sans-serif}
body{font-family:var(--sans);color:var(--ink)}
button,input,select,textarea{font-family:inherit}

/* Predictive search */
.nav-r{position:relative}
.sx-dd{position:absolute;top:calc(100% + 6px);right:0;width:min(400px,92vw);background:#FBF8F1;border:1px solid var(--line);box-shadow:0 18px 40px rgba(20,33,61,.14);z-index:40;padding:.4rem}
.sx-dd[hidden],.sx[hidden],.sx-bg[hidden]{display:none}
.sx-list{list-style:none;margin:0;padding:0}
.sx-li{display:grid;grid-template-columns:48px minmax(0,1fr) auto;gap:.8rem;align-items:center;padding:.5rem;cursor:pointer}
.sx-li:hover,.sx-li[aria-selected="true"]{background:var(--sand2)}
.sx-t{display:block;width:48px;aspect-ratio:4/5;background:var(--sand2) center/cover no-repeat}
.sx-n{display:grid;min-width:0}
.sx-nm{font:600 1.05rem var(--serif);color:var(--night);line-height:1.2;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.sx-n small{margin-top:.15rem;font:600 .68rem var(--sans);letter-spacing:.1em;text-transform:uppercase;color:var(--mute)}
.sx-p{font:600 1.05rem var(--serif);color:var(--lac);white-space:nowrap}
.sx-all{display:block;width:100%;margin-top:.3rem;padding:.8rem;background:none;border:0;border-top:1px solid var(--line);font:700 .72rem var(--sans);letter-spacing:.12em;text-transform:uppercase;color:var(--night);cursor:pointer}
.sx-all:hover{color:var(--lac)}
.sx-e,.sx-h{margin:0;padding:.9rem .6rem;color:var(--mute);font-size:.9rem}
.sx-h{padding-bottom:0;font:700 .68rem var(--sans);letter-spacing:.14em;text-transform:uppercase}
.sx-c{display:flex;flex-wrap:wrap;gap:.4rem;padding:.6rem}
.sx-c button{min-height:38px;padding:.4rem .9rem;border:1px solid var(--line);border-radius:99px;background:#fff;color:var(--night);font:600 .82rem var(--sans);cursor:pointer}
.sx-c button:hover{border-color:var(--gold)}
.sx-bg{position:fixed;inset:0;z-index:61;background:rgba(20,33,61,.5)}
.sx{position:fixed;top:0;left:0;right:0;z-index:62;max-height:85vh;overflow:auto;background:#FBF8F1;padding:calc(.7rem + env(safe-area-inset-top,0px)) max(5vw,env(safe-area-inset-right,0px)) 1rem max(5vw,env(safe-area-inset-left,0px));box-shadow:0 20px 50px rgba(20,33,61,.25)}
.sx-bar{display:flex;gap:.4rem;align-items:center;margin-bottom:.3rem}
.sx-bar input{flex:1;min-width:0;min-height:48px;padding:.8rem 1rem;border:1px solid var(--line);border-radius:2px;background:#fff;font:500 16px var(--sans)}
.sx-bar input:focus{border-color:var(--gold);outline:none}
.sx-x{width:48px;height:48px;background:none;border:0;font-size:1.3rem;color:var(--night);cursor:pointer}
@media(min-width:901px){.sx{left:50%;right:auto;width:min(640px,94vw);transform:translateX(-50%);top:4.5rem;padding:1rem 1.2rem}}
@media(prefers-reduced-motion:no-preference){.sx:not([hidden]),.sx-dd:not([hidden]){animation:sxIn .2s ease}@keyframes sxIn{from{opacity:0}}}

/* Newsletter */
.nl{background:var(--night);color:#DCE1EE;padding:clamp(2.4rem,6vw,4rem) var(--pad)}
.nl-in{display:grid;grid-template-columns:1.1fr 1fr;gap:2rem;align-items:center;max-width:1100px;margin:0 auto}
.nl .eyebrow{color:var(--gold)}
.nl h2{margin:0;color:#FBF6EA;font-size:clamp(1.6rem,3vw,2.3rem)}
#nlf{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.6rem}
#nlf input[type=email]{min-width:0;min-height:50px;padding:.9rem 1rem;border:1px solid rgba(185,144,67,.55);border-radius:2px;background:rgba(255,255,255,.07);color:#fff;font:500 16px var(--sans)}
#nlf input::placeholder{color:#AEB8D2}
#nlf input:focus{border-color:var(--gold);outline:none}
#nlf .btn{min-height:50px;padding-inline:1.5rem}
.nl-n{grid-column:1/-1;margin:.2rem 0 0;font-size:.82rem;color:#AEB8D2}
.nl-n a{color:var(--gold-soft)}.nl-n.ok{color:#BFE3CB}.nl-n.err{color:#FFB4AB}
.nl .vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.hp{position:absolute!important;left:-9999px;width:1px;height:1px;opacity:0}
@media(max-width:700px){.nl-in{grid-template-columns:1fr}#nlf{grid-template-columns:1fr}}
'''

JS = r'''(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAMES = { 'wall-clocks': 'Wall Clocks', 'table-clocks': 'Table Clocks', furniture: 'Furniture', handicrafts: 'Handicrafts', 'home-decor': 'Home Décor', bajots: 'Traditional Bajots', clocks: 'Wall Clocks' };
  const money = n => '\u20B9' + Number(n).toLocaleString('en-IN');
  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  /* ---------- Predictive search ---------- */
  let items = [], photos = {}, ready = null;
  const load = () => ready || (ready = Promise.all([fetch('/api/products').then(r => (r.ok ? r.json() : [])), fetch('/api/photos').then(r => (r.ok ? r.json() : {}))])
    .then(([p, ph]) => { photos = ph || {}; items = p.map(x => ({ p: x, h: norm([x.name, x.tag, x.material, x.finish, NAMES[x.category] || x.category].filter(Boolean).join(' ')) })); })
    .catch(() => { ready = null; }));
  function find(q) {
    const t = norm(q).split(/\s+/).filter(Boolean); if (!t.length) return [];
    return items.filter(i => t.every(w => i.h.includes(w)))
      .map(i => { const n = norm(i.p.name); return { p: i.p, s: n.startsWith(t[0]) ? 3 : n.includes(t[0]) ? 2 : 1 }; })
      .sort((a, b) => b.s - a.s || a.p.name.localeCompare(b.p.name)).slice(0, 6).map(x => x.p);
  }
  const row = (p, i, id) => { const u = (photos[p.id] || [])[0];
    return '<li class="sx-li" role="option" id="' + id + '-' + i + '" data-id="' + p.id + '" aria-selected="false"><span class="sx-t"' + (u ? ' style="background-image:url(' + u + ')"' : '') + '></span>' +
      '<span class="sx-n"><span class="sx-nm">' + esc(p.name) + '</span><small>' + esc(NAMES[p.category] || p.category) + '</small></span><span class="sx-p">' + money(p.price) + '</span></li>'; };
  const toShop = () => { const s = $('#shop'); if (s) s.scrollIntoView({ behavior: 'smooth' }); };

  function bind(input, box, id, done, openOnFocus) {
    let act = -1;
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false');
    const opts = () => [...box.querySelectorAll('.sx-li')];
    function mark(n) {
      const o = opts(); act = o.length ? (n + o.length) % o.length : -1;
      o.forEach((el, i) => el.setAttribute('aria-selected', i === act));
      if (act >= 0) { input.setAttribute('aria-activedescendant', o[act].id); o[act].scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
    }
    async function paint() {
      await load(); const q = input.value.trim(); act = -1; input.removeAttribute('aria-activedescendant');
      if (!q) { const cats = [...new Set(items.map(i => i.p.category))]; box.innerHTML = cats.length ? '<p class="sx-h">Browse</p><div class="sx-c">' + cats.map(c => '<button type="button" data-cat="' + esc(c) + '">' + esc(NAMES[c] || c) + '</button>').join('') + '</div>' : ''; }
      else { const l = find(q); box.innerHTML = l.length ? '<ul class="sx-list" role="listbox" id="' + id + '-l" aria-label="Matching pieces">' + l.map((p, i) => row(p, i, id)).join('') + '</ul><button type="button" class="sx-all" data-all>See all results</button>' : '<p class="sx-e">No pieces match \u201C' + esc(q) + '\u201D. Try another word.</p>'; }
      const ul = box.querySelector('ul'); ul ? input.setAttribute('aria-controls', ul.id) : input.removeAttribute('aria-controls');
      box.hidden = false; input.setAttribute('aria-expanded', 'true');
    }
    const pick = el => { done(); location.hash = 'product-' + el.dataset.id; };
    const all = () => { const q = input.value.trim(), s = $('#q'); done(); if (s) { s.value = q; s.dispatchEvent(new Event('input')); } toShop(); };
    input.addEventListener('input', paint);
    if (openOnFocus) input.addEventListener('focus', paint);
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (box.hidden) paint(); else mark(act + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mark(act < 0 ? opts().length - 1 : act - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); const o = opts(); act >= 0 && o[act] ? pick(o[act]) : (input.value.trim() ? all() : 0); }
      else if (e.key === 'Escape') done();
    });
    box.addEventListener('click', e => {
      const li = e.target.closest('.sx-li'); if (li) return pick(li);
      if (e.target.closest('[data-all]')) return all();
      const c = e.target.closest('[data-cat]');
      if (c) { done(); const b = $('#filters button[data-c="' + c.dataset.cat + '"]'); if (b) b.click(); toShop(); }
    });
    return { paint };
  }

  // Desktop: dropdown under the header search box
  const nq = $('#navQ'), navr = $('.nav-r');
  if (nq && navr) {
    const dd = document.createElement('div'); dd.className = 'sx-dd'; dd.id = 'sxd'; dd.hidden = true; navr.append(dd);
    const shut = () => { dd.hidden = true; nq.setAttribute('aria-expanded', 'false'); };
    bind(nq, dd, 'sxd', shut, true);
    document.addEventListener('pointerdown', e => { if (!dd.hidden && !e.target.closest('.srch,.sx-dd')) shut(); });
  }

  // Phones and tablets: a search sheet opened by the search icon
  const bg = document.createElement('div'); bg.className = 'sx-bg'; bg.hidden = true;
  const sx = document.createElement('div'); sx.className = 'sx'; sx.hidden = true; sx.setAttribute('role', 'dialog'); sx.setAttribute('aria-modal', 'true'); sx.setAttribute('aria-label', 'Search');
  sx.innerHTML = '<div class="sx-bar"><input id="sxq" type="search" placeholder="Search furniture, clocks, d\u00E9cor" autocomplete="off" enterkeyhint="search" aria-label="Search products"><button type="button" class="sx-x" aria-label="Close search">&#10005;</button></div><div id="sxr"></div>';
  document.body.append(bg, sx);
  const inp = sx.querySelector('#sxq'); let opener = null, locked = false;
  const close = () => { if (sx.hidden) return; sx.hidden = true; bg.hidden = true; if (locked) { document.body.style.overflow = ''; locked = false; } if (opener) { opener.focus(); opener = null; } };
  const sheet = bind(inp, sx.querySelector('#sxr'), 'sxr', close, false);
  bg.addEventListener('click', close); sx.querySelector('.sx-x').addEventListener('click', close);
  document.addEventListener('keydown', e => {
    if (sx.hidden) return;
    if (e.key === 'Escape') return close();
    if (e.key === 'Tab') { const f = [...sx.querySelectorAll('input,button')].filter(x => x.offsetParent !== null); if (!f.length) return; const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
  });
  document.addEventListener('click', e => {
    const t = e.target.closest('#navSearch'); if (!t) return;
    e.preventDefault(); e.stopPropagation(); opener = t; sx.hidden = false; bg.hidden = false;
    if (!document.body.style.overflow) { document.body.style.overflow = 'hidden'; locked = true; }
    inp.value = ''; sheet.paint(); inp.focus();
  }, true);

  /* ---------- Newsletter ---------- */
  const foot = $('footer');
  if (foot && !$('#nl')) {
    foot.insertAdjacentHTML('beforebegin', '<section class="nl" id="nl" aria-labelledby="nlh"><div class="nl-in"><div><p class="eyebrow">Stay in touch</p><h2 id="nlh">New pieces and stories from the workshop</h2></div>' +
      '<form id="nlf" novalidate><label class="vh" for="nle">Email address</label><input id="nle" name="email" type="email" inputmode="email" autocomplete="email" placeholder="Your email address" required>' +
      '<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><button class="btn" type="submit">Subscribe</button>' +
      '<p class="nl-n" id="nlm" role="status">By subscribing you agree to our <a href="/policies.html#privacy">privacy policy</a>.</p></form></div></section>');
    const f = $('#nlf'), m = $('#nlm');
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const email = f.email.value.trim(), btn = f.querySelector('button');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { m.className = 'nl-n err'; m.textContent = 'Please enter a valid email address.'; return; }
      btn.disabled = true; m.className = 'nl-n'; m.textContent = 'Subscribing\u2026';
      try {
        const r = await fetch('/api/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, website: f.website.value }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
        f.reset(); m.className = 'nl-n ok'; m.textContent = 'Thank you. You are on the list.';
      } catch (err) { m.className = 'nl-n err'; m.textContent = err.message || 'Network problem. Please try again.'; }
      finally { btn.disabled = false; }
    });
  }
})();
'''

CHECK_ADD = """
    const nlr = await fetch(base + '/api/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'not-an-email' }) });
    ok(nlr.status === 400, 'newsletter rejects an invalid email');
    ok((await get('/api/admin/newsletter.csv')).status === 401, 'newsletter export is locked');"""

for need in ('client/manifest.json', 'scripts/build.js', 'scripts/check.js', 'src/lib/errors.js', 'server.js', 'public/index.html', 'src/routes/auth.js'):
    if not os.path.exists(need): sys.exit('Missing ' + need + '. Run this from the mehrana folder after the earlier scripts.')
man = json.loads(read('client/manifest.json'))
if 'experience.css' in man['css']: sys.exit('The experience pack is already applied. Nothing was changed.')

BK = tempfile.mkdtemp(prefix='mehrana_experience_')
shutil.copytree('client', os.path.join(BK, 'client')); shutil.copytree('src', os.path.join(BK, 'src')); shutil.copytree('scripts', os.path.join(BK, 'scripts'))
shutil.copytree('public', os.path.join(BK, 'public'), ignore=shutil.ignore_patterns('img'))
for f in ('server.js', 'README.md'):
    if os.path.exists(f): shutil.copy2(f, os.path.join(BK, f))
say('Backup saved: ' + BK)

def rollback(why):
    say('\nROLLING BACK: ' + why)
    for d in ('client', 'src', 'scripts'): shutil.rmtree(d, ignore_errors=True); shutil.copytree(os.path.join(BK, d), d)
    for n in os.listdir(os.path.join(BK, 'public')):
        s, d = os.path.join(BK, 'public', n), os.path.join('public', n)
        if os.path.isdir(d): shutil.rmtree(d)
        elif os.path.exists(d): os.remove(d)
        shutil.copytree(s, d) if os.path.isdir(s) else shutil.copy2(s, d)
    for f in ('server.js', 'README.md'):
        if os.path.exists(os.path.join(BK, f)): shutil.copy2(os.path.join(BK, f), f)
    run('node scripts/build.js'); say('Your previous files are restored and rebuilt.'); sys.exit(1)

try:
    say('1/5 Newsletter route')
    write('src/routes/newsletter.js', NEWSLETTER_JS)
    s = read('server.js'); mk = "require('./src/lib/errors')(app);"
    if mk not in s: raise RuntimeError('could not find the error handler line in server.js')
    if 'routes/newsletter' not in s: write('server.js', s.replace(mk, "app.use('/api', require('./src/routes/newsletter'));\n" + mk, 1))

    say('2/5 Fonts: Manrope for the interface')
    n = 0
    for d, ext in (('client/css', '.css'), ('client/js', '.js')):
        for f in os.listdir(d):
            if f.endswith(ext):
                p = os.path.join(d, f); t = read(p); u = t.replace("'DM Sans'", "'Manrope'").replace('"DM Sans"', '"Manrope"')
                if u != t: write(p, u); n += 1
    say('      updated ' + str(n) + ' front-end file(s)')
    for f in ('public/index.html', 'public/policies.html', 'public/404.html'):
        if os.path.exists(f):
            t = read(f); u = t.replace('family=Gloock&family=DM+Sans:wght@400;500;700', 'family=Manrope:wght@400;500;600;700').replace('family=DM+Sans:wght@400;500;700', 'family=Manrope:wght@400;500;600;700')
            if u != t: write(f, u)

    say('3/5 Search, newsletter and tokens')
    write('client/css/experience.css', CSS); write('client/js/experience.js', JS)
    man['css'].append('experience.css'); man['js'].append('experience.js'); write('client/manifest.json', json.dumps(man, indent=2))
    c = read('scripts/check.js'); m2 = "ok((await get('/api/auth/me')).ok, 'sign-in status route');"
    if m2 in c and 'newsletter rejects' not in c: write('scripts/check.js', c.replace(m2, m2 + CHECK_ADD, 1))
    if os.path.exists('README.md') and 'newsletter' not in read('README.md'):
        write('README.md', read('README.md').rstrip('\n') + '\n\n## Experience pack (client/css/experience.css, client/js/experience.js)\n- Brand tokens (palette, Manrope), predictive search (desktop dropdown, phone sheet) and the newsletter band.\n- Newsletter addresses are saved to `data/newsletter.json` (private). Admins download them at `/api/admin/newsletter.csv`. Nothing sends email yet: you need an email provider, and an unsubscribe link in every email.\n')

    say('4/5 Build and syntax check')
    rc, out = run('node scripts/build.js'); say('      ' + (out.splitlines()[-1] if out else 'built'))
    if rc != 0: raise RuntimeError('build failed:\n' + out)
    for f in ('server.js', 'src/routes/newsletter.js', 'client/js/experience.js', 'scripts/check.js'):
        if run('node --check ' + f)[0] != 0: raise RuntimeError('syntax error in ' + f)
    built = ''.join(read('public/assets/' + f) for f in os.listdir('public/assets') if f.endswith('.css'))
    if '.sx-dd' not in built or '#nlf' not in built: raise RuntimeError('the new styles are missing from the built stylesheet')

    say('5/5 Self-test')
    rc, out = run('node scripts/check.js'); say(out)
    if rc != 0: raise RuntimeError('the route self-test failed')
except SystemExit: raise
except Exception as e: rollback(str(e))

if shutil.which('git') and os.path.exists('.git'): run('git add -A'); run('git -c user.name=Mehrana -c user.email=owner@localhost commit -qm "Experience pack: tokens, Manrope, predictive search, newsletter"')
say('\nDONE. Restart the server (Ctrl+C, then npm start), then hard-refresh with Ctrl+Shift+R.')