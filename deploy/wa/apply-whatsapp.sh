#!/bin/bash
# bash deploy/wa/apply-whatsapp.sh 919876543210 --live
#   first argument: your WhatsApp number (91 + 10 digits). --live also updates the running site.
set -euo pipefail
trap 'echo "Stopped at line $LINENO of apply-whatsapp.sh"' ERR
cd "$(dirname "$0")/../.."
NUM=${1:-}; LIVEFLAG=${2:-}
[ -f server.js ] && [ -f client/manifest.json ] || { echo "Run this inside ~/projects/mehrana"; exit 1; }
[ -f src/routes/wa-orders.js ] && [ -f client/js/whatsapp-order.js ] || { echo "Kit files are missing"; exit 1; }

if [ -n "$NUM" ]; then
  if ! [[ "$NUM" =~ ^91[6-9][0-9]{9}$ ]]; then echo "Give the number as 91 + 10 digits, for example 919876543210"; exit 1; fi
  sed -i "s/^const WHATSAPP = '[0-9]*';/const WHATSAPP = '$NUM';/" client/js/extras.js
fi
grep -n "^const WHATSAPP" client/js/extras.js | cut -c1-80
grep -q "910000000000" client/js/extras.js && echo "WARNING: WhatsApp number is still the placeholder. Re-run with your number."

python3 - << 'PY'
import json
s = open('server.js').read()
anchor = "app.use(express.static(path.join(__dirname, 'public')));"
if 'wa-orders' in s: print('  already done: route mounted')
elif s.count(anchor) == 1:
    s = s.replace(anchor, anchor + "\napp.use('/api', require('./src/routes/wa-orders')); // WhatsApp ordering (ORDER_MODE=whatsapp)")
    open('server.js', 'w').write(s); print('  patched: route mounted in server.js')
else: print('  SKIPPED: could not find the express.static line in server.js'); raise SystemExit(1)
m = json.load(open('client/manifest.json'))
if 'whatsapp-order.js' in m['js']: print('  already done: script in manifest')
else:
    m['js'].append('whatsapp-order.js')
    open('client/manifest.json', 'w').write(json.dumps(m, indent=2, ensure_ascii=False) + '\n'); print('  patched: script added to manifest')
PY

grep -q '^ORDER_MODE' .env.example 2>/dev/null || printf '# online = sign-in + payment. whatsapp = no sign-in, orders are confirmed in WhatsApp.\nORDER_MODE=whatsapp\n' >> .env.example

if [ -z "${SKIP_CHECKS:-}" ]; then
  npm run build && npm test && npm run check | tail -4
fi

if [ "$LIVEFLAG" = "--live" ]; then
  LIVEENV="$HOME/mehrana-live/.env"
  [ -f "$LIVEENV" ] || { echo "No live site found at ~/mehrana-live"; exit 1; }
  if grep -q '^ORDER_MODE=' "$LIVEENV"; then sed -i 's/^ORDER_MODE=.*/ORDER_MODE=whatsapp/' "$LIVEENV"; else echo 'ORDER_MODE=whatsapp' >> "$LIVEENV"; fi
  bash deploy/home/live-deploy.sh
  curl -fsS http://127.0.0.1:3000/api/config; echo
fi
echo; echo "Done. Commit with:  git add -A && git commit -m 'WhatsApp ordering mode'"