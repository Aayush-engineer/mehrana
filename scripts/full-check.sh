#!/bin/bash
# Full check of the Mehrana project, server and public site. Prints PASS / WARN / FAIL. Never prints secrets.
#   bash scripts/full-check.sh
PROJECT="$(cd "$(dirname "$0")/.." && pwd)"
LIVE="${LIVE:-$HOME/mehrana-live}"
LOCAL="${LOCAL:-http://127.0.0.1:3000}"
ENVF="$LIVE/.env"
P=0; W=0; F=0
pass() { P=$((P+1)); printf '  PASS  %s\n' "$*"; }
warn() { W=$((W+1)); printf '  WARN  %s\n' "$*"; }
fail() { F=$((F+1)); printf '  FAIL  %s\n' "$*"; }
sec() { printf '\n== %s ==\n' "$*"; }
code() { curl -s -o /dev/null -m 12 -w '%{http_code}' "$@" 2>/dev/null; }
envval() { grep -E "^$1=" "$ENVF" 2>/dev/null | head -1 | cut -d= -f2-; }
cd "$PROJECT" || exit 1
printf 'Mehrana full check, %s\n' "$(date '+%Y-%m-%d %H:%M %Z')"

sec "1. This computer and its services"
nv=$(node -v 2>/dev/null | tr -d v | cut -d. -f1)
if [ -n "$nv" ] && [ "$nv" -ge 20 ]; then pass "Node.js $(node -v)"; else fail "Node.js 20 or newer is needed (found: $(node -v 2>/dev/null))"; fi
if [ "$(ps -p 1 -o comm= 2>/dev/null | tr -d ' ')" = "systemd" ]; then pass "systemd is running"; else fail "systemd is not running, so services will not start by themselves"; fi
for s in mehrana-live cloudflared cron; do
  if systemctl is-active --quiet $s 2>/dev/null; then pass "$s is running"; else fail "$s is NOT running"; fi
done
for s in mehrana-live cloudflared; do
  if systemctl is-enabled --quiet $s 2>/dev/null; then pass "$s starts automatically"; else warn "$s is not set to start automatically"; fi
done
nr=$(systemctl show mehrana-live -p NRestarts --value 2>/dev/null)
if [ -n "$nr" ]; then if [ "$nr" -le 2 ]; then pass "site restarted $nr time(s) since it started"; else warn "site restarted $nr times (look at: journalctl -u mehrana-live -n 50)"; fi; fi
use=$(df -P "$HOME" 2>/dev/null | awk 'NR==2{gsub("%","",$5);print $5}')
if [ "${use:-100}" -lt 85 ]; then pass "disk is ${use}% full"; else warn "disk is ${use}% full"; fi
mem=$(free -m 2>/dev/null | awk '/Mem:/{print $7}')
if [ "${mem:-0}" -gt 300 ]; then pass "${mem} MB of memory free"; else warn "only ${mem} MB of memory free"; fi

sec "2. Windows (keeps the PC awake)"
if (cd /mnt/c 2>/dev/null && cmd.exe /c 'schtasks /query /tn MehranaKeepAlive' 2>/dev/null | tr -d '\r' | grep -q MehranaKeepAlive); then pass "Windows task MehranaKeepAlive exists"
else warn "Windows task MehranaKeepAlive not found (run mehrana-windows-setup.ps1 in an administrator PowerShell)"; fi
v=$( (cd /mnt/c 2>/dev/null && cmd.exe /c 'powercfg /query SCHEME_CURRENT SUB_SLEEP STANDBYIDLE' 2>/dev/null) | tr -d '\r' | grep -i 'Current AC Power Setting Index' | head -1 | sed 's/.*0x//')
if [[ "$v" =~ ^[0-9a-fA-F]+$ ]]; then s=$((16#$v)); if [ "$s" -eq 0 ]; then pass "PC never goes to sleep while plugged in"; else warn "PC sleeps after $((s/60)) minutes on power, and the site goes offline"; fi
else warn "could not read the Windows sleep setting"; fi

sec "3. Project files and git"
n=$(git status --porcelain 2>/dev/null | wc -l)
if [ "$n" -eq 0 ]; then pass "everything is committed to git"; else warn "$n uncommitted change(s):"; git status --porcelain | head -8 | sed 's/^/          /'; fi
printf '        last commit: %s\n' "$(git log -1 --format='%h %s' 2>/dev/null)"
leak=$(git ls-files 2>/dev/null | grep -E '(^|/)\.env$|session\.key|(^|/)data/(users|orders|admins)\.json' | head -3)
if [ -z "$leak" ]; then pass "no secrets or customer data are tracked in git"; else fail "tracked in git: $leak"; fi
if [ -d "$LIVE" ]; then
  d=$( { diff -rq "$PROJECT/src" "$LIVE/src"; diff -rq "$PROJECT/client" "$LIVE/client"; diff -q "$PROJECT/public/index.html" "$LIVE/public/index.html"; diff -q "$PROJECT/public/policies.html" "$LIVE/public/policies.html"; diff -q "$PROJECT/content/seo.json" "$LIVE/content/seo.json"; diff -q "$PROJECT/content/pages.json" "$LIVE/content/pages.json"; } 2>/dev/null)
  if [ -z "$d" ]; then pass "the live site matches your project files"; else warn "live site differs from the project (run: bash deploy/home/live-deploy.sh)"; echo "$d" | head -5 | sed 's/^/          /'; fi
else fail "live folder $LIVE not found"; fi
stray=$(find "$PROJECT" \( -path "$PROJECT/node_modules" -o -path "$PROJECT/.git" -o -path "$PROJECT/_archive" -o -path "$PROJECT/backups" \) -prune -o \( -name '*Zone.Identifier' -o -name '*.bak*' -o -name '*.tmp' -o -name '*.orig' \) -print 2>/dev/null | head -5)
if [ -z "$stray" ]; then pass "no stray backup or temporary files"; else warn "stray files:"; echo "$stray" | sed 's/^/          /'; fi
if node --test >/tmp/mehrana_test.log 2>&1; then pass "unit tests pass ($(grep -oE 'pass [0-9]+' /tmp/mehrana_test.log | head -1))"; else fail "unit tests fail (see /tmp/mehrana_test.log)"; fi
a=$(timeout 40 npm audit --omit=dev 2>&1 | tail -3 | tr '\n' ' ')
case "$a" in *"found 0 vulnerabilities"*) pass "no known vulnerabilities in dependencies";; *) warn "npm audit: $a";; esac
ph=$(grep -rInE '0000000000|yourdomain|YOURNAME|REPLACE_ME|lorem ipsum|TODO|FIXME' "$PROJECT" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=_archive --exclude-dir=backups --exclude-dir=assets --exclude-dir=deploy --exclude=full-check.sh --exclude=seo-home.js --exclude=seo-check.js --exclude=package-lock.json --exclude='*.tar.gz' 2>/dev/null | grep -v 'src/payments/mock.js' | head -6)
if [ -z "$ph" ]; then pass "no placeholder text found"; else warn "possible placeholders:"; echo "$ph" | cut -c1-150 | sed 's/^/          /'; fi
if grep -q '4242 4242 4242 4242' public/index.html 2>/dev/null; then warn "a test card number is pre-filled in the (hidden) payment form in public/index.html; remove it before you turn on online payments"; fi

sec "4. Live settings (values are never printed)"
if [ ! -f "$ENVF" ]; then fail "$ENVF not found"; else
  perm=$(stat -c %a "$ENVF"); if [ "$perm" = "600" ]; then pass ".env is private (600)"; else warn ".env permissions are $perm (fix: chmod 600 $ENVF)"; fi
  if [ "$(envval NODE_ENV)" = "production" ]; then pass "NODE_ENV=production"; else fail "NODE_ENV is not production"; fi
  su=$(envval SITE_URL); case "$su" in https://*) pass "SITE_URL=$su";; *) fail "SITE_URL is not an https address";; esac
  if [ "$(envval TRUST_PROXY)" = "1" ]; then pass "TRUST_PROXY=1"; else warn "TRUST_PROXY is not 1 (visitor addresses and rate limits may be wrong)"; fi
  ak=$(envval ADMIN_KEY); if [ "${#ak}" -ge 32 ]; then pass "ADMIN_KEY is set (${#ak} characters)"; else fail "ADMIN_KEY is missing or too short"; fi
  sc=$(envval SESSION_SECRET); if [ "${#sc}" -ge 32 ]; then pass "SESSION_SECRET is set (${#sc} characters)"; else warn "SESSION_SECRET is not set (a key file in data/ is used instead)"; fi
  pp=$(envval PAYMENT_PROVIDER); if [ -n "$pp" ] && [ "$pp" != "mock" ]; then pass "PAYMENT_PROVIDER=$pp"; else fail "PAYMENT_PROVIDER is mock or empty"; fi
  op=$(envval OTP_PROVIDER); if [ -n "$op" ] && [ "$op" != "mock" ]; then pass "OTP_PROVIDER=$op"; else fail "OTP_PROVIDER is mock or empty"; fi
  om=$(envval ORDER_MODE); printf '        ORDER_MODE=%s\n' "${om:-online}"
  if [ "$om" != "whatsapp" ] && [ -z "$(envval MSG91_AUTHKEY)" ]; then fail "ORDER_MODE is not whatsapp but no SMS key is set, so customers cannot sign in"; fi
  if [ -f "$LIVE/data/session.key" ]; then sp=$(stat -c %a "$LIVE/data/session.key"); if [ "$sp" = "600" ]; then pass "data/session.key is private"; else warn "data/session.key permissions are $sp"; fi; fi
fi
ls_out=$(ss -ltn 2>/dev/null | grep ':3000 ')
case "$ls_out" in *127.0.0.1:3000*) pass "site listens on 127.0.0.1 only (not exposed on the network)";; "") warn "nothing is listening on port 3000";; *) warn "site is listening on all network addresses: $(echo "$ls_out" | awk '{print $4}' | head -1)";; esac
if [ -d "$LIVE/data" ]; then
  r=$(node -e 'const fs=require("fs"),p=require("path"),d=process.argv[1];let bad=0;const out=[];for(const f of fs.readdirSync(d).filter(f=>f.endsWith(".json"))){try{const j=JSON.parse(fs.readFileSync(p.join(d,f),"utf8"));out.push(f.replace(".json","")+" "+(Array.isArray(j)?j.length:Object.keys(j).length))}catch(e){out.push(f+" INVALID");bad++}}console.log(out.join(", "));process.exit(bad?1:0)' "$LIVE/data" 2>&1)
  if [ $? -eq 0 ]; then pass "data files are valid JSON: $r"; else fail "a data file is damaged: $r"; fi
  printf '        orders by status: %s\n' "$(node -e 'try{const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const c={};o.forEach(x=>c[x.status]=(c[x.status]||0)+1);console.log(JSON.stringify(c))}catch(e){console.log("n/a")}' "$LIVE/data/orders.json")"
fi
latest=$(ls -t "$LIVE"/backups/*.tar.gz 2>/dev/null | head -1)
if [ -n "$latest" ]; then age=$(( ( $(date +%s) - $(stat -c %Y "$latest") ) / 3600 )); if [ "$age" -le 36 ]; then pass "latest backup is ${age} hours old"; else warn "latest backup is ${age} hours old"; fi; else fail "no backups in $LIVE/backups"; fi
cp=$(ls /mnt/c/Users/*/Documents/mehrana-backups/*.tar.gz 2>/dev/null | wc -l)
if [ "$cp" -gt 0 ]; then pass "$cp backup copy(ies) in your Windows Documents folder"; else warn "no backup copies in Windows Documents\\mehrana-backups"; fi
cl=$(crontab -l 2>/dev/null | grep mehrana-live | awk '{print $1,$2,$3,$4,$5}' | head -1)
if [ -n "$cl" ]; then pass "backup schedule (minute hour day month weekday): $cl"; else fail "no backup schedule in crontab"; fi

sec "5. The site on this PC ($LOCAL)"
h=$(code $LOCAL/healthz); if [ "$h" = "200" ]; then pass "/healthz answers"; else fail "/healthz returned $h (is the site running?)"; fi
for u in / /policies.html /collections /collections/wall-clocks /collections/furniture /collections/handicrafts /robots.txt /sitemap.xml /feeds/google-products.xml /api/products /api/config /api/photos; do
  c=$(code $LOCAL$u); if [ "$c" = "200" ]; then pass "$u"; else fail "$u returned $c"; fi
done
bad=0; tot=0
for p in $(curl -s -m 10 $LOCAL/sitemap.xml | grep -o '<loc>[^<]*</loc>' | sed 's#<loc>https\?://[^/]*##; s#</loc>##'); do
  tot=$((tot+1)); c=$(code $LOCAL$p); if [ "$c" != "200" ]; then bad=$((bad+1)); fail "sitemap page $p returned $c"; fi
done
if [ "$tot" -gt 0 ] && [ "$bad" -eq 0 ]; then pass "all $tot pages listed in the sitemap load"; fi
exposed=0
for u in /.env /data/orders.json /data/users.json /data/session.key /server.js /package.json /.git/config /content/seo.json /src/routes/auth.js /backups/ /scripts/full-check.sh /_archive/; do
  c=$(code $LOCAL$u)
  case "$c" in 200) exposed=1; fail "EXPOSED: $u can be read by anyone!";; 404|403|401) ;; *) warn "$u returned $c";; esac
done
if [ "$exposed" -eq 0 ]; then pass "private files (.env, data, source code, backups) cannot be read from the web"; fi
for u in /api/admin/overview /api/admin/coupons; do
  c=$(code $LOCAL$u); if [ "$c" = "401" ]; then pass "$u is locked (401)"; else fail "$u returned $c (should be 401)"; fi
done
mode=$(curl -s -m 8 $LOCAL/api/config | grep -o '"orderMode":"[a-z]*"' | cut -d'"' -f4)
if [ "$mode" = "whatsapp" ]; then
  c=$(code -X POST $LOCAL/api/orders/whatsapp -H 'Content-Type: application/json' -d '{}')
  if [ "$c" = "400" ]; then pass "WhatsApp order form rejects an empty order (no order was created)"; else fail "empty WhatsApp order returned $c (expected 400)"; fi
else printf '        order mode is "%s" (WhatsApp order test skipped)\n' "${mode:-unknown}"; fi
for u in / /collections/wall-clocks; do
  t=$(curl -s -o /dev/null -m 12 -w '%{time_total}' $LOCAL$u)
  if awk -v t="$t" 'BEGIN{exit !(t<1)}'; then pass "$u answers in ${t}s"; else warn "$u is slow (${t}s)"; fi
done

sec "6. The public site (through Cloudflare)"
PUB=$(envval SITE_URL); PUB=${PUB:-https://mehrana.in}; PUB=${PUB%/}; host=${PUB#https://}
c=$(code $PUB/); if [ "$c" = "200" ]; then pass "$PUB loads (HTTP 200)"; else fail "$PUB returned $c"; fi
hdr=$(curl -sI -m 12 $PUB/ 2>/dev/null | tr -d '\r' | tr 'A-Z' 'a-z')
if echo "$hdr" | grep -q '^server: cloudflare'; then pass "served through Cloudflare"; else warn "no Cloudflare header seen"; fi
for hn in strict-transport-security x-content-type-options referrer-policy x-frame-options; do
  if echo "$hdr" | grep -q "^$hn:"; then pass "security header $hn is set"; else warn "security header $hn is missing"; fi
done
if echo "$hdr" | grep -q '^content-security-policy:'; then pass "content security policy is enforced"
elif echo "$hdr" | grep -q 'content-security-policy-report-only'; then warn "content security policy is report-only (set CSP_ENFORCE=1 once the browser console shows no problems)"
else warn "no content security policy header"; fi
rd=$(curl -sI -m 12 http://$host/ 2>/dev/null | head -1 | tr -d '\r')
case "$rd" in *301*|*302*|*307*|*308*) pass "http redirects to https";; *) warn "http does not redirect to https ($rd). Turn on Always Use HTTPS in Cloudflare";; esac
c=$(code https://www.$host/); case "$c" in 200|301|302|308) pass "www.$host works (HTTP $c)";; *) warn "www.$host returned $c";; esac
end=$(echo | timeout 10 openssl s_client -connect $host:443 -servername $host 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
if [ -n "$end" ]; then days=$(( ( $(date -d "$end" +%s) - $(date +%s) ) / 86400 )); if [ "$days" -gt 14 ]; then pass "HTTPS certificate is valid for $days more days"; else warn "HTTPS certificate expires in $days days"; fi; else warn "could not read the HTTPS certificate"; fi
body=$(curl -s -m 12 $PUB/)
if [ -z "$body" ]; then warn "could not download the public home page, so its content checks were skipped"
else
  if echo "$body" | grep -q 'localhost\|127\.0\.0\.1'; then fail "the home page mentions localhost"; else pass "no localhost addresses in the home page"; fi
  mix=$(echo "$body" | grep -oE '(src|href)="http://[^"]*' | grep -v 'w3.org' | head -3)
  if [ -z "$mix" ]; then pass "no insecure http:// resources on the home page"; else warn "insecure resources: $mix"; fi
fi
for u in /sitemap.xml /feeds/google-products.xml; do
  x=$(curl -s -m 12 $PUB$u)
  if [ -z "$x" ]; then warn "could not download $u"
  elif echo "$x" | grep -q 'localhost\|127\.0\.0\.1\|yourdomain'; then fail "$u contains a wrong address"; else pass "$u uses the real address"; fi
done
css=$(echo "$body" | grep -o '/assets/site\.[a-f0-9]*\.css' | head -1)
[ -n "$css" ] && printf '        stylesheet cache status at Cloudflare: %s\n' "$(curl -sI -m 12 $PUB$css 2>/dev/null | tr -d '\r' | grep -i '^cf-cache-status' | cut -d' ' -f2)"
ns=$(curl -s -m 10 -H 'accept: application/dns-json' "https://cloudflare-dns.com/dns-query?name=$host&type=NS" | grep -o 'ns.cloudflare.com' | head -1)
if [ -n "$ns" ]; then pass "DNS is managed by Cloudflare"; else warn "could not confirm the Cloudflare name servers"; fi
mx=$(curl -s -m 10 -H 'accept: application/dns-json' "https://cloudflare-dns.com/dns-query?name=$host&type=MX" | grep -o '"type":15' | wc -l)
if [ "$mx" -gt 0 ]; then pass "mail (MX) records exist, so hello@$host can receive mail"; else warn "no mail (MX) records: mail sent to hello@$host will bounce"; fi

sec "7. SEO health check"
out=$(node "$PROJECT/scripts/seo-check.js" "$LOCAL" 2>&1)
echo "$out" | grep -E '^(ERROR|warn)' | cut -c1-170 | head -15 | sed 's/^/        /'
last=$(echo "$out" | tail -1); case "$last" in "No errors"*) pass "this PC: $last";; *) fail "this PC: $last";; esac
out2=$(node "$PROJECT/scripts/seo-check.js" "$PUB" 2>&1); last2=$(echo "$out2" | tail -1)
case "$last2" in "No errors"*) pass "public site: $last2";; *) fail "public site: $last2"; echo "$out2" | grep -E '^ERROR' | grep -v 'cannot read' | cut -c1-170 | head -5 | sed 's/^/        /';; esac

printf '\n==============================\n  PASS %s   WARN %s   FAIL %s\n==============================\n' "$P" "$W" "$F"
[ "$F" -eq 0 ]