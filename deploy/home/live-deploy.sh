#!/bin/bash
# Copies the project into the LIVE folder (~/mehrana-live) and restarts the site.
# Run from the project:  bash deploy/home/live-deploy.sh      (first time and every update)
set -euo pipefail
cd "$(dirname "$0")/../.."
LIVE="${LIVE:-$HOME/mehrana-live}"
DOMAIN="${DOMAIN:-mehrana.in}"
[ -f src/payments/cod.js ] || { echo "Run the earlier kit first: unzip -o mehrana-prod-kit.zip && bash apply.sh"; exit 1; }
if grep -q "yourdomain.com" public/index.html public/sitemap.xml 2>/dev/null; then
  echo "Setting domain to $DOMAIN"; bash deploy/set-domain.sh "$DOMAIN" >/dev/null
fi
npm run build && npm test

FIRST=0; [ -d "$LIVE/public/img" ] || FIRST=1
mkdir -p "$LIVE/data" "$LIVE/backups"
EXCL=(--exclude node_modules --exclude .git --exclude .github --exclude _archive --exclude backups --exclude .env --exclude 'data/' --exclude deploy --exclude '*.tmp')
# after the first deploy never overwrite photos/products that you changed from the admin panel
[ "$FIRST" = 1 ] || EXCL+=(--exclude 'public/img/p[0-9]*.jpg')
rsync -a "${EXCL[@]}" ./ "$LIVE/"
rsync -a --delete public/assets/ "$LIVE/public/assets/"
for f in products coupons bulk-tiers; do [ -f "$LIVE/data/$f.json" ] || cp "data/$f.json" "$LIVE/data/$f.json"; done

if [ ! -f "$LIVE/.env" ]; then
  KEY=$(openssl rand -hex 24)
  cat > "$LIVE/.env" << EOT
NODE_ENV=production
PORT=3000
HOST=127.0.0.1
TRUST_PROXY=1
SITE_URL=https://$DOMAIN
ADMIN_KEY=$KEY
SESSION_SECRET=$(openssl rand -hex 32)
PAYMENT_PROVIDER=cod
OTP_PROVIDER=msg91
MSG91_AUTHKEY=
MSG91_TEMPLATE_ID=
BACKUP_KEEP=30
EOT
  chmod 600 "$LIVE/.env"
  echo "=============================================="
  echo " ADMIN_KEY (save it now; needed once to create your admin login):"
  echo " $KEY"
  echo "=============================================="
fi

(cd "$LIVE" && npm ci --omit=dev --no-audit --no-fund)
if systemctl list-unit-files 2>/dev/null | grep -q '^mehrana-live.service'; then
  sudo systemctl restart mehrana-live && sleep 2 && curl -fsS http://127.0.0.1:3000/healthz && echo " <- live"
else
  echo "Site files are in $LIVE. Service not installed yet (live-setup.sh does that)."
fi
