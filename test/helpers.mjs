// Test harness: starts a real server process on a free port with its own temporary data folder,
// waits until every module's demo data is seeded, and hands out logged-in API clients.
// Uses only Node's built-in test runner; nothing touches ./data.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const ROOT = new URL('..', import.meta.url).pathname;
export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const EMAILS = {
  admin: 'admin', ae: 'deepa.menon', am: 'harish.agarwal', sm: 'sanjay.kapoor', ca: 'meera.pillai', op: 'manoj.kumar', sp: 'arjun.rao',
  im: 'kavita.shah', pe: 'rohan.mehta', pm: 'suresh.patil', dm: 'alok.bhatt', de: 'reena.kulkarni', ps: 'faisal.khan', prodMgr: 'ramesh.iyer', qm: 'vikas.rao',
};

// Minimal cookie-carrying JSON client.
export function client(base) {
  let cookie = '';
  const req = async (method, p, body) => {
    const r = await fetch(base + p, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const buf = Buffer.from(await r.arrayBuffer());
    const isJson = (r.headers.get('content-type') || '').includes('json');
    return { status: r.status, body: isJson && buf.length ? JSON.parse(buf.toString()) : buf, headers: r.headers };
  };
  return { get: (p) => req('GET', p), post: (p, b = {}) => req('POST', p, b), put: (p, b = {}) => req('PUT', p, b) };
}

const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });

export async function startServer(extraEnv = {}) {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shivam-test-'));
  const env = { ...process.env, PORT: String(port), DATA_DIR: dataDir, AI_MODE: 'rules', ANTHROPIC_API_KEY: '', GOOGLE_CLIENT_ID: '', ZOHO_CLIENT_ID: '', ...extraEnv };
  const proc = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  proc.stdout.on('data', (d) => (log += d)); proc.stderr.on('data', (d) => (log += d));
  const base = `http://127.0.0.1:${port}/api/`;
  const srv = {
    port, dataDir, base, log: () => log,
    async login(who, password = 'shivam123') {
      const c = client(base);
      const r = await c.post('login', { email: `${EMAILS[who] || who}@shivamcast.demo`, password });
      if (r.status !== 200) throw new Error(`login ${who} failed: ${r.status} ${JSON.stringify(r.body)}`);
      return c;
    },
    async stop() { proc.kill(); await new Promise((r) => (proc.exitCode !== null ? r() : proc.once('exit', r))); fs.rmSync(dataDir, { recursive: true, force: true }); },
  };
  if (extraEnv.NO_WAIT) return srv;
  // Payments is the last link in the demo seed chain – wait for its fully completed demo order.
  for (let i = 0; i < 200; i++) {
    if (/demo seed failed/.test(log)) { await srv.stop(); throw new Error(`Demo seed failed:\n${log}`); }
    try {
      const admin = await srv.login('admin');
      const r = await admin.get('payments/closure');
      if (r.status === 200 && r.body.some((x) => x.soNo === 'SO-2611-102')) return srv;
    } catch { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  await srv.stop();
  throw new Error(`Server did not finish seeding:\n${log}`);
}
