// Demo workspace: admin switch that fills every module with sample data without touching real data.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { client } from './helpers.mjs';

test('demo workspace: sample data on demand, real data untouched, no weak logins, no real integrations', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shivam-dws-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const proc = spawn(process.execPath, ['server.js'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, APP_MODE: 'production', PORT: String(port), DATA_DIR: dir, ADMIN_EMAIL: 'owner@shivamcast.test', ADMIN_PASSWORD: 'Strong-start-42', AI_MODE: 'rules', ANTHROPIC_API_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; proc.stdout.on('data', (d) => (log += d)); proc.stderr.on('data', (d) => (log += d));
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 150)); }
    const base = `http://127.0.0.1:${port}/api/`;
    const c = client(base);
    assert.equal((await c.post('login', { email: 'owner@shivamcast.test', password: 'Strong-start-42' })).status, 200);
    assert.equal((await c.post('account/password', { current: 'Strong-start-42', next: 'Plant-chosen-77' })).status, 200);
    // real system is empty
    assert.equal((await c.get('payments/closure')).body.length, 0);
    assert.equal((await c.get('inventory/materials')).body.length, 0);

    // only an admin may switch
    const on = await c.post('demo/workspace', { on: true });
    assert.equal(on.status, 200, JSON.stringify(on.body)); assert.equal(on.body.active, true);
    assert.equal((await c.get('meta')).body.demoWorkspace, true);
    assert.ok((await c.get('payments/closure')).body.length >= 3, 'payments sample data');
    assert.ok((await c.get('inventory/materials')).body.length >= 5, 'inventory sample data');
    assert.ok((await c.get('dispatch/orders')).body.length >= 1, 'dispatch sample data');
    assert.ok((await c.get('enquiries')).body.length >= 5, 'sales sample data');

    // no well-known demo logins on a public system; real admin still works inside the demo
    const pub = await (await fetch(base + 'public-config')).json();
    assert.equal(pub.demo, false); assert.equal(pub.demoWorkspace, true);
    assert.equal((await client(base).post('login', { email: 'admin@shivamcast.demo', password: 'shivam123' })).status, 401);
    assert.equal((await client(base).post('login', { email: 'kavita.shah@shivamcast.demo', password: 'shivam123' })).status, 401);

    // real accounts / mailbox settings can't be changed from inside the demo
    assert.equal((await c.post('account/password', { current: 'Plant-chosen-77', next: 'Another-pass-99' })).status, 409);
    assert.equal((await c.put('settings', { companyName: 'x' })).status, 409);

    // switch off: real data is exactly as before, demo data is gone from view
    assert.equal((await c.post('demo/workspace', { on: false })).body.active, false);
    assert.equal((await c.get('meta')).body.demoWorkspace, false);
    assert.equal((await c.get('payments/closure')).body.length, 0, 'real data untouched');
    assert.equal((await c.get('users')).body.length, 1);
    const real = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
    assert.equal(real.users.length, 1); assert.equal(real.settings.demoMode, false); assert.ok(!real.users.some((u) => /@shivamcast\.demo$/i.test(u.email)));

    // second entry reuses the saved demo set; rebuild regenerates it
    assert.equal((await c.post('demo/workspace', { on: true })).status, 200);
    assert.ok((await c.get('payments/closure')).body.length >= 3);
    assert.equal((await c.post('demo/workspace', { on: true, rebuild: true })).status, 200);
    assert.ok((await c.get('payments/closure')).body.length >= 3);
    assert.equal((await c.post('demo/workspace', { on: false })).status, 200);
  } finally { proc.kill(); await new Promise((r) => (proc.exitCode !== null ? r() : proc.once('exit', r))); fs.rmSync(dir, { recursive: true, force: true }); }
});
