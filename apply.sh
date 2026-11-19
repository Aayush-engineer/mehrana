#!/bin/bash
# Run from the project root after unzipping:  bash apply.sh
set -euo pipefail
cd "$(dirname "$0")"
[ -f server.js ] || { echo "Run this inside ~/projects/mehrana"; exit 1; }
chmod +x deploy/*.sh

python3 - << 'PY'
import sys
def patch(path, pairs):
    s = open(path).read(); changed = False
    for old, new, label in pairs:
        if new in s: print('  already done:', label); continue
        if s.count(old) != 1: print('  SKIPPED (text not found exactly once):', label, 'in', path); continue
        s = s.replace(old, new); changed = True; print('  patched:', label)
    if changed: open(path, 'w').write(s)

patch('server.js', [
 ("{ paymentId: order.paymentId, amount: order.total, ...req.body }",
  "{ ...req.body, paymentId: order.paymentId, amount: order.total }", "client cannot override payment amount"),
 ("app.use(express.json({ limit: '2mb' }));",
  "app.use(express.json({ limit: '2mb', verify: (req, res, buf) => { req.rawBody = buf; } })); // raw body for webhook signatures", "raw body kept for webhooks"),
 ("app.get('/api/orders/:id', (req, res) => {\n  const o = read('orders.json').find(x => x.id === req.params.id);",
  "app.get('/api/orders/:id', requireUser, (req, res) => {\n  const o = read('orders.json').find(x => x.id === req.params.id && x.userId === req.user.id);", "order status only for its owner"),
 ("app.listen(PORT, () =>", "app.listen(PORT, process.env.HOST || '127.0.0.1', () =>", "listen on 127.0.0.1 only"),
])
A = "require('../lib/atomic').writeJSON"
patch('src/routes/admin.js',    [("fs.writeFileSync(f, JSON.stringify(all, null, 2));", A+"(f, all);", "admin.js atomic write")])
patch('src/routes/bulk.js',     [("fs.writeFileSync(path.join(dir, 'bulk.json'), JSON.stringify(all, null, 2));", A+"(path.join(dir, 'bulk.json'), all);", "bulk.js atomic write")])
patch('src/routes/features.js', [("fs.writeFileSync(path.join(dir, 'enquiries.json'), JSON.stringify(all, null, 2));", A+"(path.join(dir, 'enquiries.json'), all);", "features.js atomic write")])
patch('src/routes/catalog.js',  [("fs.writeFileSync(cf, JSON.stringify({ last: id }));", A+"(cf, { last: id });", "catalog.js atomic counter")])
PY

grep -q MSG91_AUTHKEY .env.example || printf '# SMS sign-in codes (msg91 needs a DLT-approved OTP template)\nMSG91_AUTHKEY=\nMSG91_TEMPLATE_ID=\n# Optional: orders above this amount (Rs) cannot use Cash on Delivery\nCOD_MAX=\nHOST=127.0.0.1\n' >> .env.example
echo; echo "Running checks..."
npm test && npm run check | tail -5
echo; git status --short; echo; echo "If all passed:  git add -A && git commit -m 'Production fixes: COD, MSG91, atomic writes, deploy kit'"
