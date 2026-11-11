const express = require('express'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const { requireAdmin, make, setCookie } = require('./auth');

const dir = path.join(require('path').resolve(__dirname, '../..'), 'data');
const af = path.join(dir, 'admins.json'), vf = path.join(dir, 'invites.json'), pf = path.join(dir, 'products.json');
const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJ = (f, v) => { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, f); };
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const safeEq = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>"`]/g, ' ').trim().slice(0, n);
const okEmail = e => e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const SETUP = process.env.ADMIN_KEY || ''; // first-admin setup code. Must be set on purpose.

const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') });
const samePw = (pw, salt, hash) => { const a = Buffer.from(crypto.scryptSync(pw, salt, 64).toString('hex')), b = Buffer.from(hash); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const pub = a => ({ id: a.id, name: a.name, email: a.email, role: a.role, createdAt: a.createdAt });
const byId = id => { const a = readJ(af, []).find(x => x.id === id); return a ? pub(a) : null; };

// Slow down guessing: 8 failed attempts per 15 minutes per visitor
const bad = new Map();
const blocked = ip => { const n = Date.now(), l = (bad.get(ip) || []).filter(t => n - t < 900000); bad.set(ip, l); return l.length >= 8; };
const strike = ip => { const l = bad.get(ip) || []; l.push(Date.now()); bad.set(ip, l); };
setInterval(() => { const n = Date.now(); for (const [k, v] of bad) if (!v.some(t => n - t < 900000)) bad.delete(k); }, 60000).unref();

const router = express.Router();
const owner = (req, res, next) => req.admin && req.admin.role === 'owner' ? next() : res.status(403).json({ error: 'Only the store owner can do this.' });
const fail = (res, code, msg) => res.status(code).json({ error: msg });
const start = (res, a) => setCookie(res, make({ t: 'a', id: a.id }, 8 * 3600e3), 8 * 3600);

// The old shared-password login is retired
router.post('/auth/admin', (req, res) => fail(res, 410, 'Admin sign-in now uses admin accounts.'));
router.get('/auth/me', (req, res) => res.json({ user: req.user ? { name: req.user.name, phone: req.user.phone } : null, admin: !!req.admin }));

router.post('/staff/signup', (req, res) => {
  const ip = req.ip;
  if (blocked(ip)) return fail(res, 429, 'Too many attempts. Try again in 15 minutes.');
  const b = req.body || {};
  const name = clean(b.name, 60), email = clean(b.email, 120).toLowerCase(), pw = String(b.password || ''), code = String(b.code || '').trim();
  if (name.length < 2) return fail(res, 400, 'Enter your name.');
  if (!okEmail(email)) return fail(res, 400, 'Enter a valid email address.');
  if (pw.length < 10 || pw.length > 100) return fail(res, 400, 'Use a password of at least 10 characters.');

  const admins = readJ(af, []); let role, invites = [], inv = null;
  if (!admins.length) {
    if (!SETUP) return fail(res, 400, 'The first admin can only be created when the server is started with ADMIN_KEY set.');
    if (!safeEq(code, SETUP)) { strike(ip); return fail(res, 403, 'That setup code is not correct.'); }
    role = 'owner';
  } else {
    invites = readJ(vf, []);
    inv = invites.find(i => !i.usedAt && i.exp > Date.now() && i.hash === sha(code));
    if (!inv) { strike(ip); return fail(res, 403, 'That invite code is not valid or has expired. Ask the owner for a new one.'); }
    role = 'admin';
  }
  if (admins.some(a => a.email === email)) return fail(res, 400, 'An admin account with this email already exists.');
  const a = { id: 'a' + crypto.randomBytes(5).toString('hex'), name, email, role, ...hashPw(pw), createdAt: new Date().toISOString() };
  admins.push(a); writeJ(af, admins);
  if (inv) { inv.usedAt = Date.now(); inv.usedBy = email; writeJ(vf, invites); }
  start(res, a); res.status(201).json({ admin: pub(a) });
});

router.post('/staff/login', (req, res) => {
  const ip = req.ip;
  if (blocked(ip)) return fail(res, 429, 'Too many attempts. Try again in 15 minutes.');
  const email = clean(req.body?.email, 120).toLowerCase(), pw = String(req.body?.password || '').slice(0, 100);
  const a = readJ(af, []).find(x => x.email === email);
  const ok = a ? samePw(pw, a.salt, a.hash) : (crypto.scryptSync(pw, 'x'.repeat(32), 64), false);
  if (!ok) { strike(ip); return fail(res, 401, 'Email or password is not correct.'); }
  start(res, a); res.json({ admin: pub(a) });
});

router.get('/staff/me', (req, res) => res.json({ admin: req.admin || null }));

// Owner: invites and team
router.post('/staff/invites', requireAdmin, owner, (req, res) => {
  const code = 'MEH-' + crypto.randomBytes(5).toString('hex').toUpperCase();
  const list = readJ(vf, []).filter(i => !i.usedAt && i.exp > Date.now());
  list.push({ hash: sha(code), exp: Date.now() + 48 * 3600e3, by: req.admin.email, createdAt: new Date().toISOString() });
  writeJ(vf, list); res.status(201).json({ code, hours: 48 });
});
router.get('/staff/team', requireAdmin, owner, (req, res) => {
  res.json({ admins: readJ(af, []).map(pub), pending: readJ(vf, []).filter(i => !i.usedAt && i.exp > Date.now()).length });
});
router.delete('/staff/team/:id', requireAdmin, owner, (req, res) => {
  const all = readJ(af, []), t = all.find(a => a.id === req.params.id);
  if (!t) return fail(res, 404, 'Admin not found.');
  if (t.role === 'owner') return fail(res, 400, 'The owner account cannot be removed.');
  writeJ(af, all.filter(a => a.id !== t.id)); res.json({ removed: t.id });
});

// Products as stored (original prices), and store-wide discounts
router.get('/admin/products', requireAdmin, (req, res) => res.json(readJ(pf, [])));
router.post('/admin/discount', requireAdmin, (req, res) => {
  const pct = Math.round(Number(req.body?.percent));
  if (!(pct >= 0 && pct <= 90)) return fail(res, 400, 'Discount must be between 0 and 90 percent.');
  const scope = String(req.body?.scope || 'all'), all = readJ(pf, []); let n = 0;
  all.forEach(p => { if (scope === 'all' || p.category === scope) { p.discount = pct; n++; } });
  writeJ(pf, all); res.json({ updated: n });
});

module.exports = { router, byId };