#!/bin/bash
# Checks the public Mehrana site and keeps a log (time, status) so availability can be measured.
# After 3 failures in a row (while the local server is fine) it restarts the tunnel, at most once every 10 minutes, and tells the owner on Telegram.
STATE=/var/tmp/mehrana-tunnel-watch; ENVF=/home/__USER__/mehrana-live/.env
mkdir -p "$STATE"; LOG="$STATE/log"
tg() {
  ( set -a; . "$ENVF"; set +a
    [ -n "$TELEGRAM_BOT_TOKEN" ] && [ -n "$TELEGRAM_CHAT_ID" ] && \
      curl -s -m 10 -o /dev/null "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
        --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" --data-urlencode "text=$1" )
}
local_code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:3000/healthz)
if [ "$local_code" != "200" ]; then echo "$(date +%s) local-$local_code" >> "$LOG"; exit 0; fi
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://mehrana.in/healthz)
echo "$(date +%s) $code" >> "$LOG"
[ "$(wc -l < "$LOG")" -gt 6000 ] && tail -n 5000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
fails=$(cat "$STATE/fails" 2>/dev/null || echo 0)
if [ "$code" = "200" ]; then
  [ "$fails" -ge 3 ] && tg "Mehrana: the website is reachable again."
  echo 0 > "$STATE/fails"; exit 0
fi
fails=$((fails + 1)); echo "$fails" > "$STATE/fails"
if [ "$fails" -ge 3 ]; then
  now=$(date +%s); last=$(cat "$STATE/last" 2>/dev/null || echo 0)
  if [ $((now - last)) -ge 600 ]; then
    echo "$now" > "$STATE/last"; echo "$now restart" >> "$LOG"
    systemctl restart cloudflared
    tg "Mehrana: the public site failed $fails checks in a row (HTTP $code) while the server itself is fine. I restarted the tunnel."
  fi
fi
