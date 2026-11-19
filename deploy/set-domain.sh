#!/bin/bash
# Replace the placeholder domain once you own a real one:  deploy/set-domain.sh mehrana.in
set -euo pipefail
cd "$(dirname "$0")/.."
D=${1:?usage: deploy/set-domain.sh yourrealdomain.com}
for f in public/index.html public/sitemap.xml public/robots.txt .env.example; do
  [ -f "$f" ] && sed -i "s#https://yourdomain.com#https://$D#g" "$f"
done
grep -rn "yourdomain.com" public .env.example || echo "Domain set to https://$D"
