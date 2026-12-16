#!/bin/bash
# Installs the tunnel watchdog. Run:  sudo bash deploy/home/install-watchdog.sh <your-linux-user>
set -euo pipefail
U="${1:-${SUDO_USER:-}}"; [ -n "$U" ] || { echo "usage: sudo bash $0 <your-linux-user>"; exit 1; }
D="$(cd "$(dirname "$0")" && pwd)"
sed "s|__USER__|$U|g" "$D/tunnel-watch.sh" > /usr/local/bin/mehrana-tunnel-watch.sh
chmod 755 /usr/local/bin/mehrana-tunnel-watch.sh
cp "$D/tunnel-watch.service" /etc/systemd/system/mehrana-tunnel-watch.service
cp "$D/tunnel-watch.timer" /etc/systemd/system/mehrana-tunnel-watch.timer
systemctl daemon-reload && systemctl enable --now mehrana-tunnel-watch.timer
echo "tunnel watchdog installed for user $U"
