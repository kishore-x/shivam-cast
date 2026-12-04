// Smoke test for the DEPLOYED ARTIFACT, not the repo: starts the real server in production mode from the current
// directory and walks the flows that need files shipped with the app (static UI, demo workspace + sample PDFs).
//   repo:   node test/image-smoke.mjs
//   image:  docker run --rm -i <image> node - < test/image-smoke.mjs      (CI and the VM deployer do this)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const port = 4599, base = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-'));
const proc = spawn(process.execPath, ['server.js'], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, APP_MODE: 'production', PORT: String(port), DATA_DIR: dir, ADMIN_EMAIL: 'smoke@shivamcast.test', ADMIN_PASSWORD: 'Plant-start-4242', AI_MODE: 'rules', ANTHROPIC_API_KEY: '' } });
let log = ''; proc.stdout.on('data', (d) => (log += d)); proc.stderr.on('data', (d) => (log += d));
let cookie = '';
const call = async (method, p, body) => {
  const r = await fetch(base + p, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* not json */ }
  return { status: r.status, json: j, text: t };
};
const must = (cond, msg) => { if (!cond) throw new Error(msg); console.log('  ok  ' + msg); };
let failed = null;
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 150)); }
  const h = await call('GET', '/healthz'); must(h.status === 200 && h.json.mode === 'production', 'server starts in production mode');
  for (const f of ['/', '/app.js', '/app.css', '/design.js', '/inventory.js', '/payments.js', '/favicon.ico', '/manifest.webmanifest', '/logo.png']) must((await call('GET', f)).status === 200, `serves ${f}`);
  must((await call('POST', '/api/login', { email: 'smoke@shivamcast.test', password: 'Plant-start-4242' })).status === 200, 'admin can sign in');
  must((await call('POST', '/api/account/password', { current: 'Plant-start-4242', next: 'Plant-chosen-7788' })).status === 200, 'admin can change the temporary password');
  const on = await call('POST', '/api/demo/workspace', { on: true });
  must(on.status === 200 && on.json.active, `demo workspace builds (${on.status} ${on.status === 200 ? '' : on.text.slice(0, 160)})`);
  must((await call('GET', '/api/inventory/materials')).json.length >= 5, 'demo has inventory data');
  must((await call('GET', '/api/payments/closure')).json.length >= 3, 'demo has payments data');
  must((await call('GET', '/api/enquiries')).json.length >= 5, 'demo has sales data');
  must((await call('GET', '/api/design/projects')).json.length >= 1, 'demo has design data (needs the sample PDFs)');
  must((await call('POST', '/api/demo/workspace', { on: false })).json.active === false, 'demo switches off');
  must((await call('GET', '/api/inventory/materials')).json.length === 0, 'real data is untouched (empty)');
  const lat = await call('GET', '/api/latency/summary'); must(lat.status === 200 && lat.json.overall.count > 0, 'latency tracker records calls (admin report)');
  must((await call('GET', '/api/latency/csv')).status === 200, 'latency CSV export works');
  console.log('IMAGE SMOKE TEST PASSED');
} catch (e) { failed = e; console.error('IMAGE SMOKE TEST FAILED: ' + e.message + '\n--- server log ---\n' + log.slice(-1500)); }
proc.kill(); await new Promise((r) => (proc.exitCode !== null ? r() : proc.once('exit', r))); fs.rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
