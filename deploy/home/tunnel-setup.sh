#!/bin/bash
# Run AFTER Cloudflare shows mehrana.in as Active:  bash deploy/home/tunnel-setup.sh mehrana.in
set -euo pipefail
D=${1:?usage: tunnel-setup.sh mehrana.in}
command -v cloudflared >/dev/null || { echo "cloudflared missing. Run live-setup.sh first."; exit 1; }
[ -f ~/.cloudflared/cert.pem ] || { echo "A link will appear. Open it in your Windows browser, pick $D and click Authorize."; cloudflared tunnel login; }
cloudflared tunnel list 2>/dev/null | awk '{print $2}' | grep -qx mehrana || cloudflared tunnel create mehrana
ID=$(cloudflared tunnel list 2>/dev/null | awk '$2=="mehrana"{print $1}')
[ -n "$ID" ] || { echo "Could not find the tunnel id"; exit 1; }
cloudflared tunnel route dns -f mehrana "$D"
cloudflared tunnel route dns -f mehrana "www.$D"
sudo mkdir -p /etc/cloudflared
sudo cp ~/.cloudflared/$ID.json /etc/cloudflared/$ID.json
sudo tee /etc/cloudflared/config.yml >/dev/null << EOT
tunnel: $ID
credentials-file: /etc/cloudflared/$ID.json
ingress:
  - hostname: $D
    service: http://127.0.0.1:3000
  - hostname: www.$D
    service: http://127.0.0.1:3000
  - service: http_status:404
EOT
systemctl list-unit-files | grep -q '^cloudflared.service' || sudo cloudflared service install
sudo systemctl enable cloudflared >/dev/null 2>&1 || true
sudo systemctl restart cloudflared
sleep 4; systemctl is-active cloudflared
echo "Open https://$D in your browser (DNS can take a few minutes)."
