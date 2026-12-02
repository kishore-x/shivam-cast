// Backup the data folder (database, uploaded files, attachments) into a timestamped .tar.gz.
//   node scripts/backup.mjs [--to ./backups] [--keep 30]
// The database is written atomically (temp file + rename), so copying while the app runs is safe.
// Sessions are left out on purpose: a restored copy should not revive anyone's sign-in.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const data = path.resolve(process.env.DATA_DIR || 'data');
const dest = path.resolve(arg('to', process.env.BACKUP_DIR || 'backups'));
const keep = Number(arg('keep', process.env.BACKUP_KEEP || 30));

if (!fs.existsSync(path.join(data, 'db.json'))) { console.error(`No database found in ${data}`); process.exit(1); }
fs.mkdirSync(dest, { recursive: true });
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
const file = path.join(dest, `shivam-cast-${stamp}.tar.gz`);
const r = spawnSync('tar', ['-czf', file, '--exclude=sessions.json', '--exclude=*.tmp', '-C', path.dirname(data), path.basename(data)], { stdio: 'inherit' });
if (r.status !== 0) { fs.rmSync(file, { force: true }); console.error('Backup failed'); process.exit(1); }
// verify the archive can be read and contains the database before trusting it
const ls = spawnSync('tar', ['-tzf', file], { encoding: 'utf8' });
if (ls.status !== 0 || !ls.stdout.includes('db.json')) { fs.rmSync(file, { force: true }); console.error('Backup verification failed – archive discarded'); process.exit(1); }
fs.chmodSync(file, 0o600);
const old = fs.readdirSync(dest).filter((f) => /^shivam-cast-.*\.tar\.gz$/.test(f)).sort().reverse().slice(keep);
for (const f of old) fs.rmSync(path.join(dest, f));
console.log(`Backup written: ${file} (${(fs.statSync(file).size / 1024).toFixed(0)} KB)${old.length ? `; removed ${old.length} older backup(s)` : ''}`);
