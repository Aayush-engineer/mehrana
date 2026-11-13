const express = require('express'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const otp = require('../lib/otp');
const dir = path.join(require('path').resolve(__dirname, '../..'), 'data');
const prod = process.env.NODE_ENV === 'production';
const ADMIN = process.env.ADMIN_KEY || require('crypto').randomBytes(24).toString('hex'); // your admin password
const router = express.Router();

if (prod && otp.name === 'mock') { console.error('Stopped: the dummy OTP sender cannot run in production. Set OTP_PROVIDER to a real provider.'); process.exit(1); }

// Secret used to sign login cookies: from SESSION_SECRET, or generated once and kept in data/session.key
const keyFile = path.join(dir, 'session.key');
let SECRET = process.env.SESSION_SECRET;
if (!SECRET) { try { SECRET = fs.readFileSync(keyFile, 'utf8').trim(); } catch {} }
if (!SECRET) { SECRET = crypto.randomBytes(32).toString('hex'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(keyFile, SECRET, { mode: 0o600 }); }

const uf = path.join(dir, 'users.json');
const readU = () => { try { return JSON.parse(fs.readFileSync(uf, 'utf8')); } catch { return []; } };
const writeU = d => { const t = uf + '.tmp'; fs.writeFileSync(t, JSON.stringify(d, null, 2)); fs.renameSync(t, uf); };
const pub = u => ({ name: u.name, phone: u.phone });

// Signed cookie tokens
const sign = p => crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
function make(payload, ttl) { const p = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + ttl })).toString('base64url'); return p + '.' + sign(p); }
function parse(tok) {
  if (!tok) return null;
  const [p, sig] = String(tok).split('.'); if (!p || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(p));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const d = JSON.parse(Buffer.from(p, 'base64url').toString()); return d.exp > Date.now() ? d : null; } catch { return null; }
}
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split(/=(.*)/s)).filter(x => x[0]).map(x => [x[0], x[1]]));
const setCookie = (res, tok, secs) => res.append('Set-Cookie', `mehrana_s=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${secs}${prod ? '; Secure' : ''}`);

function session(req, res, next) {
  const s = parse(cookies(req).mehrana_s);
  req.session = s; req.user = null; req.admin = null;
  if (s && s.t === 'u') req.user = readU().find(u => u.id === s.id) || null;
  if (s && s.t === 'a') req.admin = require('./staff').byId(s.id);
  next();
}
const requireUser = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Please sign in to place an order.', login: true });
const requireAdmin = (req, res, next) => req.admin ? next() : res.status(401).json({ error: 'Please sign in as an admin.' });

// ---------- Customer sign-in with a one-time code ----------
const codes = new Map(), sent = new Map(), fails = new Map();
const normPhone = v => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
};
const hash = (code, ph) => crypto.createHash('sha256').update(code + ':' + ph + ':' + SECRET).digest('hex');

router.post('/auth/otp/send', async (req, res) => {
  const ph = normPhone(req.body?.phone);
  if (!ph) return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
  const now = Date.now(), s = sent.get(ph) || { last: 0, list: [] };
  s.list = s.list.filter(t => now - t < 3600e3);
  if (now - s.last < 30000) return res.status(429).json({ error: 'Please wait 30 seconds before asking for a new code.' });
  if (s.list.length >= 5) return res.status(429).json({ error: 'Too many codes requested. Try again in an hour.' });
  const code = String(crypto.randomInt(100000, 1000000));
  try { await otp.send(ph, code); } catch (e) { console.error(e); return res.status(502).json({ error: 'Could not send the code. Please try again.' }); }
  s.last = now; s.list.push(now); sent.set(ph, s);
  codes.set(ph, { hash: hash(code, ph), exp: now + 300000, tries: 0 });
  res.json({ sent: true, ...(prod ? {} : { devCode: code }) });
});

router.post('/auth/otp/verify', (req, res) => {
  const ph = normPhone(req.body?.phone), code = String(req.body?.code || '').trim(), c = ph && codes.get(ph);
  if (!c || c.exp < Date.now()) return res.status(400).json({ error: 'That code has expired. Ask for a new one.' });
  if (c.tries >= 5) { codes.delete(ph); return res.status(429).json({ error: 'Too many wrong attempts. Ask for a new code.' }); }
  c.tries++;
  const ok = /^\d{6}$/.test(code) && crypto.timingSafeEqual(Buffer.from(hash(code, ph)), Buffer.from(c.hash));
  if (!ok) return res.status(400).json({ error: 'That code is not right. Check it and try again.' });
  codes.delete(ph);
  const all = readU(); let u = all.find(x => x.phone === ph);
  if (!u) { u = { id: 'u' + crypto.randomBytes(5).toString('hex'), phone: ph, name: '', createdAt: new Date().toISOString() }; all.push(u); writeU(all); }
  setCookie(res, make({ t: 'u', id: u.id }, 30 * 864e5), 30 * 86400);
  res.json({ user: pub(u) });
});

// ---------- Admin sign-in ----------
router.post('/auth/admin', (req, res) => {
  const ip = req.ip, now = Date.now(), f = (fails.get(ip) || []).filter(t => now - t < 900000);
  if (f.length >= 5) return res.status(429).json({ error: 'Too many wrong attempts. Try again in 15 minutes.' });
  const g = crypto.createHash('sha256').update(String(req.body?.password || '')).digest();
  const w = crypto.createHash('sha256').update(ADMIN).digest();
  if (!crypto.timingSafeEqual(g, w)) { f.push(now); fails.set(ip, f); return res.status(401).json({ error: 'Wrong password.' }); }
  fails.delete(ip);
  setCookie(res, make({ t: 'a' }, 8 * 3600e3), 8 * 3600);
  res.json({ admin: true });
});

router.get('/auth/me', (req, res) => res.json({ user: req.user ? pub(req.user) : null, admin: !!(req.session && req.session.t === 'a') }));
router.post('/auth/logout', (req, res) => { setCookie(res, '', 0); res.json({ ok: true }); });

router.get('/my/orders', requireUser, (req, res) => {
  let o = []; try { o = JSON.parse(fs.readFileSync(path.join(dir, 'orders.json'), 'utf8')); } catch {}
  res.json(o.filter(x => x.userId === req.user.id).reverse().map(x => ({ id: x.id, status: x.status, total: x.total, createdAt: x.createdAt, items: x.items.map(i => ({ name: i.name, qty: i.qty })) })));
});

setInterval(() => {
  const n = Date.now();
  for (const [k, v] of codes) if (v.exp < n) codes.delete(k);
  for (const [k, v] of sent) if (!v.list.some(t => n - t < 3600e3)) sent.delete(k);
  for (const [k, v] of fails) if (!v.some(t => n - t < 900000)) fails.delete(k);
}, 60000).unref();

module.exports = { router, session, requireUser, requireAdmin, make, setCookie };