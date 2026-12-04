// Latency tracker: cheap on the request path, can never break a response, prunes, admin-only report + CSV.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { startServer } from './helpers.mjs';

// ---------- unit: the tracker module on its own (small caps so pruning is visible) ----------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shivam-lat-'));
process.env.DATA_DIR = dir; process.env.LATENCY_MAX_CALLS = '1000'; process.env.LATENCY_PRUNE_EVERY = '100';
const L = await import('../lib/latency.js');
const fakeRes = () => { const r = new EventEmitter(); r.statusCode = 200; r.headersSent = false; r.headers = {}; r.setHeader = (k, v) => { r.headers[k] = v; }; r.writeHead = function () { this.headersSent = true; }; return r; };
const fakeReq = (headers = {}) => ({ method: 'GET', headers });
const serve = (req, res, p) => { L.track(req, res, p); res.writeHead(200, {}); res.emit('finish'); };

test('normalizes routes: ids, codes and numbers never reach storage', () => {
  assert.equal(L.normalizeOp('GET', '/api/dispatch/requests/dreq_4a66d8cd6f79/decide'), 'GET dispatch/requests/:id/decide');
  assert.equal(L.normalizeOp('POST', '/api/payments/SO-2611-102/terms'), 'POST payments/:id/terms');
  assert.equal(L.normalizeOp('GET', '/api/inventory/materials'), 'GET inventory/materials');
});

test('overhead: tracking adds well under 1 ms per call', () => {
  const N = 20000; const t0 = performance.now();
  for (let i = 0; i < N; i++) serve(fakeReq({ 'x-call': `c${i}`, 'x-region': 'bom1', 'x-sent': String(Date.now()) }), fakeRes(), '/api/enquiries');
  const perCall = (performance.now() - t0) / N;
  console.log(`      tracking overhead: ${(perCall * 1000).toFixed(1)} microseconds per call`);
  assert.ok(perCall < 1, `overhead ${perCall} ms per call`);
});

test('prune: only the latest N calls are kept', () => {
  for (let i = 0; i < 3000; i++) serve(fakeReq({ 'x-call': `p${i}` }), fakeRes(), '/api/x');
  const s = L.stats(); assert.ok(s.calls <= 1000 + 100, `kept ${s.calls}`);
  assert.ok(L.summary().latest.every((c) => c.id), 'latest rows intact');
});

test('a logging error never changes the response or throws', () => {
  const bad = fakeRes(); bad.setHeader = () => { throw new Error('boom'); };
  let wrote = false; bad.writeHead = function () { wrote = true; };
  assert.doesNotThrow(() => { L.track(fakeReq(), bad, '/api/x'); bad.writeHead(200, {}); bad.emit('finish'); });
  assert.ok(wrote, 'the real writeHead still ran');
  for (const h of [{ 'x-prev': '::::' }, { 'x-prev': 'a'.repeat(5000) }, { 'x-page': '💥:NaN,,:' }, { 'x-sent': 'abc', 'x-call': '<script>' }]) assert.doesNotThrow(() => serve(fakeReq(h), fakeRes(), '/api/x'));
  assert.doesNotThrow(() => L.track({}, {}, '/api/x'), 'garbage request/response objects');
});

test('persists in batches off the request path', async () => {
  await L.flushNow(); L.shutdown();
  const f = path.join(dir, 'latency.ndjson'); assert.ok(fs.existsSync(f));
  assert.ok(fs.readFileSync(f, 'utf8').trim().split('\n').length > 100);
});

// ---------- integration: through the real server ----------
let srv, admin;
before(async () => {
  srv = await startServer();
  const post = async (email) => { const r = await fetch(srv.base + 'login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'shivam123' }) }); return r.headers.get('set-cookie').split(';')[0]; };
  admin = { cookie: await post('admin@shivamcast.demo') }; srv.salesCookie = await post('arjun.rao@shivamcast.demo');
});
after(async () => { await srv.stop(); });
const get = (cookie, p, headers = {}) => fetch(srv.base + p, { headers: { cookie, ...headers } });

test('server stamps x-db-ms and Server-Timing, and the browser round trip attaches to the next call', async () => {
  const r1 = await get(admin.cookie, 'enquiries', { 'x-call': 'abc123', 'x-region': 'bom1', 'x-sent': String(Date.now()) });
  assert.equal(r1.status, 200);
  assert.ok(Number(r1.headers.get('x-db-ms')) >= 0, 'x-db-ms'); assert.match(r1.headers.get('server-timing'), /^app;dur=/);
  await r1.arrayBuffer();
  const r2 = await get(admin.cookie, 'enquiries', { 'x-call': 'abc124', 'x-prev': 'abc123:42', 'x-page': 'enquiries:120' });
  assert.equal(r2.status, 200); await r2.arrayBuffer();
  await new Promise((r) => setTimeout(r, 100));
  const sum = await (await get(admin.cookie, 'latency/summary')).json();
  const row = sum.latest.find((c) => c.id === 'abc123');
  assert.ok(row, 'call row recorded'); assert.equal(row.clientMs, 42, 'earlier row updated from the next call'); assert.equal(row.region, 'bom1'); assert.equal(row.op, 'GET enquiries'); assert.ok(row.rows > 0 && row.bytes > 0);
  assert.ok(sum.pages.some((p) => p.path === 'enquiries' && p.avg === 120), 'page time recorded');
  assert.ok(!sum.ops.some((o) => o.op.includes('latency')), 'the report does not record itself');
});

test('logging noise never changes a real response', async () => {
  const r = await get(admin.cookie, 'enquiries', { 'x-prev': '::::', 'x-page': '!!:NaN,;;:1', 'x-call': '<script>', 'x-sent': 'zzz' });
  assert.equal(r.status, 200); assert.ok(Array.isArray(await r.json()));
});

test('failed requests are not recorded; report is admin only; CSV exports', async () => {
  await (await get(admin.cookie, 'does-not-exist', { 'x-call': 'nf1' })).arrayBuffer();
  const sum = await (await get(admin.cookie, 'latency/summary')).json();
  assert.ok(!sum.latest.some((c) => c.id === 'nf1'), '404 not recorded');
  assert.equal((await get(srv.salesCookie, 'latency/summary')).status, 403);
  assert.equal((await get(srv.salesCookie, 'latency/csv')).status, 403);
  assert.equal((await fetch(srv.base + 'latency/summary')).status, 401);
  const csv = await get(admin.cookie, 'latency/csv?type=calls');
  assert.equal(csv.status, 200); assert.match(csv.headers.get('content-type'), /text\/csv/); assert.match(csv.headers.get('content-disposition'), /attachment/);
  const text = await csv.text(); assert.match(text.split('\n')[0], /^at,call_id,region,op,db_ms,client_ms,network_ms,rows,bytes,sent_ms$/); assert.match(text, /abc123/);
  const pages = await (await get(admin.cookie, 'latency/csv?type=pages')).text(); assert.match(pages.split('\n')[0], /^at,path,region,total_ms$/);
  assert.ok(!/select |insert |password|token/i.test(text), 'no parameters or secrets in the export');
});
