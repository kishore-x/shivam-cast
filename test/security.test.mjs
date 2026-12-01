// Security: password policy, lockout, forced change, session lifecycle, user admin, production mode.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, client } from './helpers.mjs';

let srv, admin;
before(async () => { srv = await startServer(); admin = await srv.login('admin'); });
after(() => srv?.stop());

test('security headers on every response; health endpoint answers without sign-in', async () => {
  const r = await fetch(`http://127.0.0.1:${srv.port}/`);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  const h = await (await fetch(`http://127.0.0.1:${srv.port}/healthz`)).json();
  assert.equal(h.ok, true);
});

test('session cookie is HttpOnly and SameSite', async () => {
  const r = await fetch(srv.base + 'login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@shivamcast.demo', password: 'shivam123' }) });
  const c = r.headers.get('set-cookie');
  assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Lax/);
});

test('a new user gets a temporary password, is forced to change it, and nothing else works until they do', async () => {
  assert.equal((await admin.post('users', { name: 'T', email: 't1@x.test', role: 'accounts_executive', password: 'short1' })).status, 400, 'too short');
  assert.equal((await admin.post('users', { name: 'T', email: 't1@x.test', role: 'accounts_executive', password: 'shivam123' })).status, 400, 'on the common list');
  assert.equal((await admin.post('users', { name: 'T', email: 't1@x.test', role: 'accounts_executive', password: 'onlyletterss' })).status, 400, 'needs a number');
  assert.equal((await admin.post('users', { name: 'T', email: 't1@x.test', role: 'bogus', password: 'Temp-pass-77' })).status, 400, 'unknown role');
  const made = await admin.post('users', { name: 'Tester One', email: 't1@x.test', role: 'accounts_executive', password: 'Temp-pass-77' });
  assert.equal(made.status, 201);
  const c = client(srv.base);
  const login = await c.post('login', { email: 't1@x.test', password: 'Temp-pass-77' });
  assert.equal(login.status, 200); assert.equal(login.body.mustChangePassword, true);
  const blocked = await c.get('payments/invoices');
  assert.equal(blocked.status, 403); assert.equal(blocked.body.code, 'PASSWORD_CHANGE_REQUIRED');
  assert.equal((await c.post('account/password', { current: 'wrong-pass-1', next: 'Better-pass-88' })).status, 400);
  assert.equal((await c.post('account/password', { current: 'Temp-pass-77', next: 'Temp-pass-77' })).status, 400, 'must differ');
  assert.equal((await c.post('account/password', { current: 'Temp-pass-77', next: 'abc12345' })).status, 400, 'policy applies to the new one too');
  assert.equal((await c.post('account/password', { current: 'Temp-pass-77', next: 'Better-pass-88' })).status, 200);
  assert.equal((await c.get('payments/invoices')).status, 200);
});

test('changing a password signs out the account\'s other sessions', async () => {
  const a = client(srv.base), b = client(srv.base);
  await a.post('login', { email: 't1@x.test', password: 'Better-pass-88' });
  await b.post('login', { email: 't1@x.test', password: 'Better-pass-88' });
  assert.equal((await a.get('me')).status, 200); assert.equal((await b.get('me')).status, 200);
  assert.equal((await b.post('account/password', { current: 'Better-pass-88', next: 'Newer-pass-99' })).status, 200);
  assert.equal((await b.get('me')).status, 200, 'the session that changed it stays signed in');
  assert.equal((await a.get('me')).status, 401, 'the other one is signed out');
});

test('login lockout after repeated failures, with a message; other accounts unaffected', async () => {
  const c = client(srv.base);
  for (let i = 0; i < 5; i++) assert.equal((await c.post('login', { email: 'lock@x.test', password: 'nope-nope-1' })).status, 401);
  const locked = await c.post('login', { email: 'lock@x.test', password: 'nope-nope-1' });
  assert.equal(locked.status, 429); assert.match(locked.body.error, /Try again in/);
  const ok = client(srv.base);
  assert.equal((await ok.post('login', { email: 'kavita.shah@shivamcast.demo', password: 'shivam123' })).status, 200);
});

test('failed and successful sign-ins reach the security log; wrong user and wrong password look the same', async () => {
  const c = client(srv.base);
  const a = await c.post('login', { email: 'nobody@x.test', password: 'whatever-1' });
  const b = await c.post('login', { email: 'harish.agarwal@shivamcast.demo', password: 'whatever-1' });
  assert.equal(a.status, 401); assert.equal(b.status, 401); assert.equal(a.body.error, b.body.error);
  const log = (await admin.get('users/security-log')).body;
  for (const act of ['login.ok', 'login.failed', 'login.locked', 'user.created', 'password.changed']) assert.ok(log.some((e) => e.action === act), `missing ${act}`);
  assert.ok(!JSON.stringify(log).includes('whatever-1'), 'passwords are never logged');
});

test('disabling a user signs them out at once; the only administrator cannot be removed', async () => {
  const users = (await admin.get('users')).body;
  const t = users.find((u) => u.email === 't1@x.test');
  const c = client(srv.base); await c.post('login', { email: 't1@x.test', password: 'Newer-pass-99' });
  assert.equal((await c.get('me')).status, 200);
  const res = await fetch(srv.base + `users/${t.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: (await cookieOf(admin)) }, body: JSON.stringify({ disabled: true }) });
  assert.equal(res.status, 200);
  assert.equal((await c.get('me')).status, 401);
  assert.equal((await client(srv.base).post('login', { email: 't1@x.test', password: 'Newer-pass-99' })).status, 403);
  // the seeded demo has one administrator: demoting or disabling them must be refused
  const adm = users.find((u) => u.email === 'admin@shivamcast.demo');
  const ck = await cookieOf();
  const patch = (id, body) => fetch(srv.base + `users/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: ck }, body: JSON.stringify(body) });
  assert.equal((await patch(adm.id, { role: 'management' })).status, 409, 'cannot demote the only administrator');
  assert.equal((await patch(adm.id, { disabled: true })).status, 409, 'cannot disable your own account');
});
// helper: read the client's cookie through a trivial authenticated call that echoes nothing – re-login to get one
async function cookieOf() {
  const r = await fetch(srv.base + 'login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@shivamcast.demo', password: 'shivam123' }) });
  return r.headers.get('set-cookie').split(';')[0];
}

test('only an administrator can manage users or read the security log', async () => {
  const am = await srv.login('am');
  assert.equal((await am.get('users')).status, 403);
  assert.equal((await am.get('users/security-log')).status, 403);
  assert.equal((await am.post('users', { name: 'x', email: 'x@x.test', role: 'admin', password: 'Temp-pass-77' })).status, 403);
});

test('malformed JSON gets a 400, not a stack trace', async () => {
  const r = await fetch(srv.base + 'login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{not json' });
  assert.equal(r.status, 400);
});

// ---------- production mode ----------
function runProd(env, { wait = 2500 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shivam-prod-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const proc = spawn(process.execPath, ['server.js'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, APP_MODE: 'production', PORT: String(port), DATA_DIR: dir, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; proc.stdout.on('data', (d) => (log += d)); proc.stderr.on('data', (d) => (log += d));
  return { dir, port, proc, log: () => log, done: new Promise((r) => proc.once('exit', (code) => r(code))), stop: async () => { proc.kill(); await new Promise((r) => (proc.exitCode !== null ? r() : proc.once('exit', r))); fs.rmSync(dir, { recursive: true, force: true }); }, wait: () => new Promise((r) => setTimeout(r, wait)) };
}

test('production mode refuses to start without an administrator, or with a weak password', async () => {
  const a = runProd({ ADMIN_EMAIL: '', ADMIN_PASSWORD: '' });
  assert.notEqual(await a.done, 0); assert.match(a.log(), /ADMIN_EMAIL and ADMIN_PASSWORD/);
  fs.rmSync(a.dir, { recursive: true, force: true });
  const b = runProd({ ADMIN_EMAIL: 'owner@shivamcast.test', ADMIN_PASSWORD: 'password123' });
  assert.notEqual(await b.done, 0); assert.match(b.log(), /too common/);
  fs.rmSync(b.dir, { recursive: true, force: true });
});

test('production mode starts empty: no demo accounts, no demo data, demo reset disabled, errors don\'t leak', async () => {
  const p = runProd({ ADMIN_EMAIL: 'owner@shivamcast.test', ADMIN_PASSWORD: 'Strong-start-42', COMPANY_NAME: 'Shivam Cast Products' });
  try {
    for (let i = 0; i < 40; i++) { try { if ((await fetch(`http://127.0.0.1:${p.port}/healthz`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 150)); }
    const base = `http://127.0.0.1:${p.port}/api/`;
    const pub = await (await fetch(base + 'public-config')).json();
    assert.equal(pub.demo, false);
    const demo = client(base);
    assert.equal((await demo.post('login', { email: 'admin@shivamcast.demo', password: 'shivam123' })).status, 401, 'no demo admin');
    const c = client(base);
    const login = await c.post('login', { email: 'owner@shivamcast.test', password: 'Strong-start-42' });
    assert.equal(login.status, 200); assert.equal(login.body.mustChangePassword, true);
    assert.equal((await c.post('account/password', { current: 'Strong-start-42', next: 'Plant-chosen-77' })).status, 200);
    assert.equal((await c.get('users')).body.length, 1);
    assert.equal((await c.post('demo/reset')).status, 403);
    assert.equal((await c.get('payments/closure')).body.length, 0, 'no demo orders');
    assert.equal((await c.get('inventory/materials')).body.length, 0, 'no demo materials');
    const cookie = (await fetch(base + 'login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@shivamcast.test', password: 'Plant-chosen-77' }) })).headers.get('set-cookie');
    assert.match(cookie, /Secure/, 'production cookies are Secure');
    assert.match(p.log(), /Production mode/);
  } finally { await p.stop(); }
});

test('production mode refuses a data folder that holds demo data', async () => {
  const demoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shivam-demo-'));
  const d = spawn(process.execPath, ['server.js'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, PORT: '0', DATA_DIR: demoDir, AI_MODE: 'rules' }, stdio: 'ignore' });
  for (let i = 0; i < 40 && !fs.existsSync(path.join(demoDir, 'db.json')); i++) await new Promise((r) => setTimeout(r, 150));
  d.kill(); await new Promise((r) => d.once('exit', r));
  const p = runProd({ DATA_DIR: demoDir, ADMIN_EMAIL: 'owner@shivamcast.test', ADMIN_PASSWORD: 'Strong-start-42' });
  assert.notEqual(await p.done, 0); assert.match(p.log(), /contains demo data/);
  fs.rmSync(demoDir, { recursive: true, force: true });
});
