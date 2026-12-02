// Restore a backup made by scripts/backup.mjs.
//   node scripts/restore.mjs <backup.tar.gz> [--yes]
// STOP THE APP FIRST. The current data folder is moved aside (never deleted) to <data>.before-restore-<time>.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const file = process.argv[2];
if (!file || !fs.existsSync(file)) { console.error('Usage: node scripts/restore.mjs <backup.tar.gz> [--yes]'); process.exit(1); }
const data = path.resolve(process.env.DATA_DIR || 'data');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shivam-restore-'));
const x = spawnSync('tar', ['-xzf', path.resolve(file), '-C', tmp]);
if (x.status !== 0) { console.error('Could not read the backup archive'); process.exit(1); }
const inner = fs.readdirSync(tmp)[0];
const src = path.join(tmp, inner || '');
if (!inner || !fs.existsSync(path.join(src, 'db.json'))) { console.error('That archive has no db.json – not a Shivam Cast backup'); process.exit(1); }
try { JSON.parse(fs.readFileSync(path.join(src, 'db.json'), 'utf8')); } catch { console.error('db.json in the backup is damaged'); process.exit(1); }
if (!process.argv.includes('--yes') && fs.existsSync(data)) { console.error(`This replaces ${data}. Re-run with --yes once the app is stopped.`); process.exit(1); }
let aside = null;
if (fs.existsSync(data)) { aside = `${data}.before-restore-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}`; fs.renameSync(data, aside); }
fs.cpSync(src, data, { recursive: true });
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`Restored ${file} into ${data}.${aside ? ` Previous data kept at ${aside}.` : ''} Start the app again.`);
