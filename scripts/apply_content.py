#!/usr/bin/env python3
"""Puts your real details into the site from content/site.json. Safe to re-run. Backs up first; restores on any failure."""
import html, json, os, re, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
CFG = 'content/site.json'
TEMPLATE = {
  "_help": "Fill what you know and leave the rest empty (empty fields are skipped). Then run: python3 scripts/apply_content.py. Policies are legal text: have a qualified person read them before launch.",
  "contact": {"phone": "", "whatsapp": "", "email": "", "city": "Jodhpur, Rajasthan"},
  "delivery": {"freeAbove": 0, "furnitureRajasthanDays": [0, 0], "furnitureRestOfIndiaDays": [0, 0], "smallRajasthanDays": [0, 0], "smallRestOfIndiaDays": [0, 0]},
  "packaging": "",
  "care": "",
  "returnsAnswer": "",
  "policies": {"shipping": "", "returns": "", "privacy": "", "terms": ""}
}
FILES = ['client/js/extras.js', 'client/js/catalog.js', 'client/js/chatbot.js', 'public/index.html', 'public/policies.html', 'src/routes/features.js']
say = lambda m='': print(m, flush=True)
read = lambda p: open(p, encoding='utf8').read()
def write(p, t): open(p, 'w', encoding='utf8').write(t)
def run(c):
    r = subprocess.run(c, shell=True, capture_output=True, text=True); return r.returncode, (r.stdout + r.stderr).strip()

if not os.path.exists(CFG):
    os.makedirs('content', exist_ok=True)
    write(CFG, json.dumps(TEMPLATE, indent=2, ensure_ascii=False) + '\n')
    say('Created ' + CFG + '. Open it in VS Code, fill in what you know, save, then run this command again.'); sys.exit(0)
try: cfg = json.loads(read(CFG))
except Exception as e: sys.exit('content/site.json is not valid JSON: ' + str(e) + '\n(check commas and quotes)')

done, skipped, errors = [], [], []
def txt(*path):
    v = cfg
    for k in path: v = v.get(k, '') if isinstance(v, dict) else ''
    return v.strip() if isinstance(v, str) else v

def mobile(v, label):
    d = re.sub(r'\D', '', v)
    if len(d) == 10: d = '91' + d
    if not (len(d) == 12 and d.startswith('91')): errors.append(label + ' must be a 10-digit Indian number'); return None
    return d
phone = mobile(txt('contact', 'phone'), 'contact.phone') if txt('contact', 'phone') else None
wa = mobile(txt('contact', 'whatsapp'), 'contact.whatsapp') if txt('contact', 'whatsapp') else None
email, city = txt('contact', 'email'), txt('contact', 'city')
if email and not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]{2,}', email): errors.append('contact.email does not look like an email address'); email = ''
for k in ('freeAbove',): 
    v = txt('delivery', k)
    if v and not (isinstance(v, int) and 100 <= v <= 1000000): errors.append('delivery.freeAbove must be a whole number of rupees, like 10000')
days = {}
for k in ('furnitureRajasthanDays', 'furnitureRestOfIndiaDays', 'smallRajasthanDays', 'smallRestOfIndiaDays'):
    v = txt('delivery', k)
    if isinstance(v, list) and len(v) == 2 and any(v):
        if all(isinstance(x, int) and 1 <= x <= 90 for x in v) and v[0] <= v[1]: days[k] = v
        else: errors.append('delivery.' + k + ' must be two whole numbers, like [7, 12]')
if errors: sys.exit('Fix these in content/site.json first:\n  - ' + '\n  - '.join(errors))

for f in FILES:
    if not os.path.exists(f): sys.exit('Missing ' + f + '. Run this from the mehrana folder after the optimiser has been applied.')
BK = tempfile.mkdtemp(prefix='mehrana_content_')
for f in FILES: os.makedirs(os.path.join(BK, os.path.dirname(f)), exist_ok=True); shutil.copy2(f, os.path.join(BK, f))
def rollback(why):
    say('\nROLLING BACK: ' + why)
    for f in FILES: shutil.copy2(os.path.join(BK, f), f)
    say('Your files are restored.'); sys.exit(1)

def sub(path, pattern, fn, label, flags=0):
    s = read(path); n, c = re.subn(pattern, fn, s, count=1, flags=flags)
    if c: write(path, n); done.append(label)
    else: skipped.append(label + ' (target text not found in ' + path + ')')
js = lambda v: json.dumps(v, ensure_ascii=False)
def paras(t):
    ps = [p.strip() for p in re.split(r'\n\s*\n', t) if p.strip()]
    return '\n'.join('<p>' + html.escape(p).replace('\n', '<br>') + '</p>' for p in ps)

try:
    if wa: sub('client/js/extras.js', r"const WHATSAPP = '[^']*';", lambda m: "const WHATSAPP = '" + wa + "';", 'WhatsApp number')
    else: skipped.append('WhatsApp number (empty)')
    fa = txt('delivery', 'freeAbove')
    if fa: sub('client/js/extras.js', r'const FREE_SHIP = \d+;', lambda m: 'const FREE_SHIP = ' + str(fa) + ';', 'free delivery amount')
    if phone or email or city:
        def foot(m):
            tel = '+' + phone if phone else m.group(1); show = ('+91 ' + phone[2:7] + ' ' + phone[7:]) if phone else m.group(2)
            return ('<a href="tel:' + tel + '">' + html.escape(show) + '</a><a href="mailto:' + html.escape(email or m.group(3)) + '">' + html.escape(email or m.group(4)) + '</a><a href="#">' + html.escape(city or m.group(5)) + '</a>')
        sub('public/index.html', r'<a href="tel:([^"]*)">([^<]*)</a><a href="mailto:([^"]*)">([^<]*)</a><a href="#">([^<]*)</a>', foot, 'footer contact details')
    else: skipped.append('footer contact details (empty)')
    if txt('packaging'): sub('client/js/catalog.js', r'const PACK = (?:\'(?:[^\'\\]|\\.)*\'|"(?:[^"\\]|\\.)*");', lambda m: 'const PACK = ' + js(txt('packaging')) + ';', 'packaging text')
    else: skipped.append('packaging text (empty)')
    for label, key, name in (('Care', 'care', 'chatbot care answer'), ('Returns', 'returnsAnswer', 'chatbot returns answer')):
        if txt(key): sub('client/js/chatbot.js', r"(label: '" + label + r"'[\s\S]*?\ba: )(?:'(?:[^'\\]|\\.)*'|\"(?:[^\"\\]|\\.)*\")", lambda m, v=txt(key): m.group(1) + js(v), name)
        else: skipped.append(name + ' (empty)')
    allp = True
    for pid in ('shipping', 'returns', 'privacy', 'terms'):
        body = txt('policies', pid)
        if not body: allp = False; skipped.append(pid + ' policy (empty)'); continue
        sub('public/policies.html', r'(<h2 id="' + pid + r'">[^<]*</h2>\s*)(.*?)(?=\s*<h2 id=|\s*<p><a href="/">Back)', lambda m, b=body: m.group(1) + paras(b) + '\n', pid + ' policy', re.S)
    if allp: sub('public/policies.html', r'\s*<p class="muted">Draft template[^<]*</p>', lambda m: '', 'removed the draft-template note')
    if days:
        g = lambda k, d: days.get(k, d)
        sub('src/routes/features.js', r'const \[a, b\] = furniture \? \(raj \? \[\d+, \d+\] : \[\d+, \d+\]\) : \(raj \? \[\d+, \d+\] : \[\d+, \d+\]\);',
            lambda m: 'const [a, b] = furniture ? (raj ? ' + str(g('furnitureRajasthanDays', [7, 12])) + ' : ' + str(g('furnitureRestOfIndiaDays', [10, 18])) + ') : (raj ? ' + str(g('smallRajasthanDays', [3, 5])) + ' : ' + str(g('smallRestOfIndiaDays', [5, 9])) + ');', 'delivery day estimates')
    else: skipped.append('delivery day estimates (empty)')

    if not done: say('Nothing to apply yet. Fill in content/site.json and run again.'); sys.exit(0)
    rc, out = run('node scripts/build.js'); 
    if rc != 0: raise RuntimeError('build failed:\n' + out)
    for f in ('client/js/extras.js', 'client/js/catalog.js', 'client/js/chatbot.js', 'src/routes/features.js'):
        if run('node --check ' + f)[0] != 0: raise RuntimeError('syntax error in ' + f)
    rc, out = run('node scripts/check.js')
    if rc != 0: raise RuntimeError('the route self-test failed:\n' + out[-600:])
except SystemExit: raise
except Exception as e: rollback(str(e))

say('Applied:'); [say('  done     ' + d) for d in done]
if skipped: say('Skipped (nothing was changed for these):'); [say('  skipped  ' + s) for s in skipped]
if shutil.which('git') and os.path.exists('.git'): run('git add -A'); run('git -c user.name=Mehrana -c user.email=owner@localhost commit -qm "Apply real site content"')
say('\nDONE. Restart:  npm start   then check:  node scripts/readiness.js')