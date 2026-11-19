#!/bin/bash
# Run ONCE as root on a fresh Ubuntu 22.04/24.04 VPS:  bash setup-server.sh yourdomain.com
set -euo pipefail
DOMAIN=${1:?usage: setup-server.sh yourdomain.com}
apt-get update && apt-get -y upgrade
apt-get install -y nginx ufw fail2ban rsync curl certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs

ufw allow OpenSSH && ufw allow 'Nginx Full' && ufw --force enable

id mehrana &>/dev/null || adduser --disabled-password --gecos "" mehrana
mkdir -p /var/www/mehrana/data /home/mehrana/.ssh
cp /root/.ssh/authorized_keys /home/mehrana/.ssh/authorized_keys
chown -R mehrana:mehrana /var/www/mehrana /home/mehrana/.ssh
chmod 700 /home/mehrana/.ssh /var/www/mehrana/data
echo 'mehrana ALL=(root) NOPASSWD: /bin/systemctl restart mehrana, /bin/systemctl status mehrana' > /etc/sudoers.d/mehrana

# Nginx
cp /root/proxy.conf /etc/nginx/snippets/mehrana-proxy.conf
sed "s/__DOMAIN__/$DOMAIN/g" /root/nginx.conf > /etc/nginx/sites-available/mehrana
ln -sf /etc/nginx/sites-available/mehrana /etc/nginx/sites-enabled/mehrana
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

cp /root/mehrana.service /etc/systemd/system/mehrana.service
systemctl daemon-reload && systemctl enable mehrana

# Nightly backup at 2am
echo '0 2 * * * cd /var/www/mehrana && /usr/bin/npm run backup >> backups/backup.log 2>&1' | crontab -u mehrana -
echo "Server ready. Next: deploy from your PC, then run: certbot --nginx -d $DOMAIN -d www.$DOMAIN"
