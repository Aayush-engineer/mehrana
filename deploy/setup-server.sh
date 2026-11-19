#!/bin/bash
# Run ONCE as root on a fresh Ubuntu 22.04/24.04 VPS, with the 4 deploy files in /root:
#   bash /root/setup-server.sh yourrealdomain.com
set -euo pipefail
DOMAIN=${1:?usage: setup-server.sh yourrealdomain.com}
[ "$DOMAIN" = "yourdomain.com" ] && { echo "Use your real domain, not the placeholder."; exit 1; }
cd /root
for f in proxy.conf nginx.conf mehrana.service; do [ -f "$f" ] || { echo "Missing /root/$f"; exit 1; }; done

apt-get update && DEBIAN_FRONTEND=noninteractive apt-get -y upgrade
DEBIAN_FRONTEND=noninteractive apt-get install -y nginx ufw fail2ban rsync curl certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs

ufw allow OpenSSH && ufw allow 'Nginx Full' && ufw --force enable

id mehrana &>/dev/null || adduser --disabled-password --gecos "" mehrana
mkdir -p /var/www/mehrana/data /var/www/mehrana/backups /home/mehrana/.ssh
cp /root/.ssh/authorized_keys /home/mehrana/.ssh/authorized_keys
chown -R mehrana:mehrana /var/www/mehrana /home/mehrana/.ssh
chmod 700 /home/mehrana/.ssh /var/www/mehrana/data
echo 'mehrana ALL=(root) NOPASSWD: /bin/systemctl restart mehrana, /bin/systemctl status mehrana' > /etc/sudoers.d/mehrana
chmod 440 /etc/sudoers.d/mehrana

# Production .env (created once, never overwritten). Secrets are generated here on the server.
ENVF=/var/www/mehrana/.env
if [ ! -f "$ENVF" ]; then
  ADMIN_KEY=$(openssl rand -hex 24)
  cat > "$ENVF" << EOT
NODE_ENV=production
PORT=3000
TRUST_PROXY=1
SITE_URL=https://$DOMAIN
ADMIN_KEY=$ADMIN_KEY
SESSION_SECRET=$(openssl rand -hex 32)
PAYMENT_PROVIDER=cod
OTP_PROVIDER=msg91
MSG91_AUTHKEY=
MSG91_TEMPLATE_ID=
EOT
  chown mehrana:mehrana "$ENVF"; chmod 600 "$ENVF"
  echo "=============================================="
  echo " ADMIN_KEY (save it now, you need it once to create the owner login):"
  echo " $ADMIN_KEY"
  echo "=============================================="
fi

cp proxy.conf /etc/nginx/snippets/mehrana-proxy.conf
sed "s/__DOMAIN__/$DOMAIN/g" nginx.conf > /etc/nginx/sites-available/mehrana
ln -sf /etc/nginx/sites-available/mehrana /etc/nginx/sites-enabled/mehrana
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

cp mehrana.service /etc/systemd/system/mehrana.service
systemctl daemon-reload && systemctl enable mehrana

echo '0 2 * * * cd /var/www/mehrana && /usr/bin/npm run backup >> backups/backup.log 2>&1' | crontab -u mehrana -
echo "Server ready. Next: deploy from your PC, then: certbot --nginx -d $DOMAIN -d www.$DOMAIN"
