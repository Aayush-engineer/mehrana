#!/bin/bash
# From your PC:  deploy/deploy.sh mehrana@REAL_SERVER_IP --seed   (first time only)
#                deploy/deploy.sh mehrana@REAL_SERVER_IP          (every update)
set -euo pipefail
cd "$(dirname "$0")/.."
HOST=${1:?usage: deploy/deploy.sh mehrana@SERVER_IP [--seed]}
case "$HOST" in *SERVER_IP*|*server_ip*) echo "Put the real server IP, not the word SERVER_IP."; exit 1;; esac
if grep -rq "yourdomain.com" public/index.html public/sitemap.xml 2>/dev/null; then
  echo "Placeholder domain still in the site. Run: deploy/set-domain.sh yourrealdomain.com"; exit 1
fi
npm run build && npm test
EXCL=(--exclude node_modules --exclude .git --exclude .github --exclude _archive --exclude backups --exclude .env --exclude 'data/' --exclude deploy --exclude '*.tmp')
if [ "${2:-}" = "--seed" ]; then
  rsync -az "${EXCL[@]}" ./ "$HOST:/var/www/mehrana/"
  rsync -az data/products.json data/coupons.json data/bulk-tiers.json "$HOST:/var/www/mehrana/data/"
else
  # never overwrite products or photos that admins changed on the live site
  rsync -az "${EXCL[@]}" --exclude 'public/img/p[0-9]*.jpg' ./ "$HOST:/var/www/mehrana/"
fi
rsync -az --delete public/assets/ "$HOST:/var/www/mehrana/public/assets/"   # drop old hashed files
ssh "$HOST" 'cd /var/www/mehrana && npm ci --omit=dev && sudo systemctl restart mehrana && sleep 2 && curl -fsS http://127.0.0.1:3000/healthz && echo " <- live"'
