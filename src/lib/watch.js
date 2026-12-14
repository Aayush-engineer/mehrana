// Hourly self-checks that message you (at most once a day per problem): low disk space, stale backups. Production only.
const fs = require('fs'), path = require('path');
const notify = require('./notify');
const root = path.resolve(__dirname, '../..'), DAY = 24 * 3600e3, GB = 1073741824;
const free = p => { try { const s = fs.statfsSync(p); return s.bavail * s.bsize; } catch { return null; } };
const gb = n => (n / GB).toFixed(1) + ' GB';
function check() {
  const d = free(path.join(root, 'data'));
  if (d !== null && d < GB) notify.ops('disk-data', 'Low disk space where Mehrana keeps its data: ' + gb(d) + ' free.', DAY);
  const c = free('/mnt/c');
  if (c !== null && c < 15 * GB) notify.ops('disk-c', 'Windows drive C: is running low: ' + gb(c) + ' free. WSL, the site and the backups live on it.', DAY);
  try {
    const dir = path.join(root, 'backups');
    if (fs.existsSync(dir)) {
      const times = fs.readdirSync(dir).filter(f => /^mehrana_\d+\.tar\.gz$/.test(f)).map(f => fs.statSync(path.join(dir, f)).mtimeMs);
      if (times.length && Date.now() - Math.max(...times) > 30 * 3600e3) notify.ops('backup-stale', 'The newest Mehrana backup is more than 30 hours old. Check the backup cron job.', DAY);
    }
  } catch {}
}
module.exports = function watch() {
  if (process.env.NODE_ENV !== 'production') return;
  setTimeout(check, 60e3).unref(); setInterval(check, 3600e3).unref();
};
