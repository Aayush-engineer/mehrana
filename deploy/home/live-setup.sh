#!/bin/bash
# ONE-TIME setup inside Ubuntu (WSL). Run from the project:  bash deploy/home/live-setup.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
HERE=deploy/home
LIVE="$HOME/mehrana-live"
[ -n "${WSL_DISTRO_NAME:-}" ] || { echo "This script is for Ubuntu inside WSL."; exit 1; }

# 1. systemd must be on so the site starts by itself
if [ "$(ps -p 1 -o comm= | tr -d ' ')" != "systemd" ]; then
  grep -q 'systemd *= *true' /etc/wsl.conf 2>/dev/null || printf '[boot]\nsystemd=true\n' | sudo tee -a /etc/wsl.conf >/dev/null
  echo "systemd was off. I turned it on. Now in Windows PowerShell run:  wsl --shutdown"
  echo "Then open Ubuntu again and re-run this script."; exit 0
fi

sudo apt-get update -qq && sudo apt-get install -y rsync cron curl openssl >/dev/null
sudo systemctl enable --now cron >/dev/null

# 2. copy site to the live folder
bash $HERE/live-deploy.sh

# 3. install the site service
NODE=$(command -v node)
sed -e "s#__USER__#$USER#" -e "s#__LIVE__#$LIVE#g" -e "s#__NODE__#$NODE#" $HERE/mehrana-live.service.tpl | sudo tee /etc/systemd/system/mehrana-live.service >/dev/null
sudo systemctl daemon-reload && sudo systemctl enable --now mehrana-live
sleep 3; curl -fsS http://127.0.0.1:3000/healthz && echo " <- site is running" || { echo "Site did not start. Run: journalctl -u mehrana-live -n 30"; exit 1; }

# 4. let this user restart the site without a password (used by live-deploy.sh)
echo "$USER ALL=(root) NOPASSWD: /bin/systemctl restart mehrana-live" | sudo tee /etc/sudoers.d/mehrana-live >/dev/null; sudo chmod 440 /etc/sudoers.d/mehrana-live

# 5. twice-daily backups, copied into a Windows folder as well
WINHOME=$( (cd /mnt/c && cmd.exe /c 'echo %USERPROFILE%' 2>/dev/null) | tr -d '\r' )
WINBK="$(wslpath "$WINHOME")/Documents/mehrana-backups"; mkdir -p "$WINBK"
( crontab -l 2>/dev/null | grep -v mehrana-live; echo "0 3,15 * * * cd $LIVE && npm run backup >> backups/backup.log 2>&1 && rsync -a backups/ '$WINBK/'" ) | crontab -
echo "Backups: $WINBK  (also copy this folder to a USB drive or Google Drive every week)"

# 6. cloudflared
if ! command -v cloudflared >/dev/null; then
  curl -fsSL -o /tmp/cloudflared.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb && sudo dpkg -i /tmp/cloudflared.deb
fi

# 7. Windows keep-awake script
sed "s#__DISTRO__#$WSL_DISTRO_NAME#" $HERE/windows-setup.ps1.tpl > "$(wslpath "$WINHOME")/mehrana-windows-setup.ps1"
echo
echo "Done. Next: in an ADMINISTRATOR PowerShell run:"
echo '  powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\mehrana-windows-setup.ps1"'
