// npm run backup: saves data/ and product photos to backups/ (keeps the newest BACKUP_KEEP, default 14).
// Copy the backups folder somewhere OFF this computer too; a copy on the same disk does not protect against disk loss.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const root = path.resolve(__dirname, '..'), out = path.join(root, 'backups'), keep = Math.max(1, +process.env.BACKUP_KEEP || 14);
fs.mkdirSync(out, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12), file = path.join(out, 'mehrana_' + stamp + '.tar.gz');
const items = ['data', 'public/img'].filter(p => fs.existsSync(path.join(root, p)));
const r = spawnSync('tar', ['-czf', file, '-C', root, ...items], { encoding: 'utf8' });
if (r.status !== 0) { console.error('Backup failed: ' + (r.stderr || 'tar error')); process.exit(1); }
fs.chmodSync(file, 0o600);
const all = fs.readdirSync(out).filter(f => /^mehrana_\d+\.tar\.gz$/.test(f)).sort();
all.slice(0, Math.max(0, all.length - keep)).forEach(f => fs.unlinkSync(path.join(out, f)));
console.log('Backup saved: backups/' + path.basename(file) + ' (' + Math.round(fs.statSync(file).size / 1024) + ' KB). Kept ' + Math.min(all.length, keep) + ' backup(s).');
