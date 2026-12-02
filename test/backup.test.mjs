// Backup and restore round trip: a restored copy has the same records, uploaded files come back, sessions don't.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const run = (script, args, env) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), ...args], { env: { ...process.env, ...env }, encoding: 'utf8' });

test('backup → damage → restore brings the records and files back', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'shivam-bk-'));
  const data = path.join(base, 'data'), out = path.join(base, 'backups');
  fs.mkdirSync(path.join(data, 'quality', 'files'), { recursive: true });
  fs.writeFileSync(path.join(data, 'db.json'), JSON.stringify({ users: [{ email: 'a@x.test' }], marker: 'original' }));
  fs.writeFileSync(path.join(data, 'quality', 'files', 'mtc.pdf'), '%PDF-original');
  fs.writeFileSync(path.join(data, 'sessions.json'), '{"secret":1}');
  const b = run('backup.mjs', ['--to', out], { DATA_DIR: data });
  assert.equal(b.status, 0, b.stderr + b.stdout);
  const [archive] = fs.readdirSync(out);
  assert.match(archive, /^shivam-cast-.*\.tar\.gz$/);
  assert.equal((fs.statSync(path.join(out, archive)).mode & 0o077), 0, 'backup is private to its owner');

  fs.writeFileSync(path.join(data, 'db.json'), '{"marker":"damaged"}');
  fs.rmSync(path.join(data, 'quality'), { recursive: true });
  const refuse = run('restore.mjs', [path.join(out, archive)], { DATA_DIR: data });
  assert.notEqual(refuse.status, 0, 'will not overwrite without --yes');

  const r = run('restore.mjs', [path.join(out, archive), '--yes'], { DATA_DIR: data });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'db.json'), 'utf8')).marker, 'original');
  assert.equal(fs.readFileSync(path.join(data, 'quality', 'files', 'mtc.pdf'), 'utf8'), '%PDF-original');
  assert.ok(!fs.existsSync(path.join(data, 'sessions.json')), 'sessions are not restored');
  assert.ok(fs.readdirSync(base).some((n) => n.startsWith('data.before-restore-')), 'damaged copy kept, not deleted');
  fs.rmSync(base, { recursive: true, force: true });
});

test('backup keeps only the newest N and rejects a folder with no database', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'shivam-bk-'));
  const data = path.join(base, 'data'), out = path.join(base, 'backups');
  fs.mkdirSync(data); fs.mkdirSync(out);
  assert.notEqual(run('backup.mjs', ['--to', out], { DATA_DIR: data }).status, 0);
  fs.writeFileSync(path.join(data, 'db.json'), '{}');
  for (const d of ['2020-01-01-00-00-00', '2020-01-02-00-00-00', '2020-01-03-00-00-00']) fs.writeFileSync(path.join(out, `shivam-cast-${d}.tar.gz`), 'x');
  assert.equal(run('backup.mjs', ['--to', out, '--keep', '2'], { DATA_DIR: data }).status, 0);
  const left = fs.readdirSync(out).sort();
  assert.equal(left.length, 2);
  assert.ok(!left.includes('shivam-cast-2020-01-01-00-00-00.tar.gz'), 'oldest removed');
  fs.rmSync(base, { recursive: true, force: true });
});
