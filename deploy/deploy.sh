#!/bin/bash
# From your PC:  deploy/deploy.sh mehrana@SERVER_IP          (normal update)
#                deploy/deploy.sh mehrana@SERVER_IP --seed   (first deploy only)
set -euo pipefail
cd "$(dirname "$0")/.."
HOST=${1:?usage: deploy/deploy.sh mehrana@SERVER_IP [--seed]}
npm run build && npm test
EXCL=(--exclude node_modules --exclude .git --exclude .github --exclude _archive --exclude backups --exclude .env --exclude 'data/' --exclude deploy)
if [ "${2:-}" = "--seed" ]; then
  rsync -az "${EXCL[@]}" ./ "$HOST:/var/www/mehrana/"
  rsync -az data/products.json data/coupons.json data/bulk-tiers.json "$HOST:/var/www/mehrana/data/"
else
  # never overwrite products or photos that admins changed on the live site
  rsync -az "${EXCL[@]}" --exclude 'public/img/p[0-9]*.jpg' ./ "$HOST:/var/www/mehrana/"
fi
ssh "$HOST" 'cd /var/www/mehrana && npm ci --omit=dev && sudo systemctl restart mehrana && sleep 2 && curl -fsS http://127.0.0.1:3000/healthz && echo " <- live"'
