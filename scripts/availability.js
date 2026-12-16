const fs = require('fs'), L = '/var/tmp/mehrana-tunnel-watch/log';
let lines = []; try { lines = fs.readFileSync(L, 'utf8').trim().split('\n'); } catch { console.log('no log yet'); process.exit(0); }
const since = Date.now() / 1000 - 86400, ist = t => new Date(t * 1000).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
let n = 0, ok = 0, restarts = 0, run = 0, start = 0; const out = [];
for (const ln of lines) {
  const [t, c] = ln.split(' '), ts = +t; if (ts < since) continue;
  if (c === 'restart') { restarts++; continue; }
  n++;
  if (c === '200') { ok++; if (run) { out.push('unreachable from ' + ist(start) + ' IST for about ' + run * 2 + ' min'); run = 0; } }
  else { if (!run) start = ts; run++; }
}
if (run) out.push('unreachable since ' + ist(start) + ' IST (' + run + ' checks)');
console.log(out.join('\n') || 'no outages recorded');
console.log('checks: ' + n + ', reachable: ' + ok + ' (' + (n ? (100 * ok / n).toFixed(1) : 0) + '%), tunnel restarts by the watchdog: ' + restarts);
