// Low-overhead latency tracker. Request path cost is a few property writes and one array push; everything else
// (disk, sorting, percentiles) happens off the request path. A logging error can never change or delay a response.
//   per call : browser sends x-call / x-region / x-sent; server stamps x-db-ms (handler time) + Server-Timing and
//              records one row after the response has finished. The browser measures the full round trip and
//              attaches it to its NEXT request as x-prev="<call_id>:<ms>[,...]" (no extra request); the earlier row is updated.
//   per page : the browser attaches x-page="<route>:<render ms>[,...]" to its next request.
// Stored: normalised route (never ids, query strings, bodies or parameters), timings, sizes. Kept in memory (capped)
// and appended to <DATA_DIR>/latency.ndjson in batches. Deliberately NOT in db.json (no write amplification, no backup
// noise, independent of the demo workspace).
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './store.js';

const MAX_CALLS = Number(process.env.LATENCY_MAX_CALLS) || 20000;
const MAX_PAGES = Number(process.env.LATENCY_MAX_PAGES) || 5000;
const PRUNE_EVERY = Number(process.env.LATENCY_PRUNE_EVERY) || 500;
const FLUSH_MS = 5000;
const COMPACT_AFTER_LINES = 100000;
const FILE = path.join(DATA_DIR, 'latency.ndjson');

let calls = [];
const byId = new Map();
let pages = [];
let queue = [];
let inserts = 0;
let linesWritten = 0;
let seq = 0;
let warned = false;
const warn = (e) => { if (!warned) { warned = true; console.error('latency tracker error (ignored):', e?.message || e); } };

// ---------- helpers ----------
// "dispatch/requests/dreq_4a66d8cd6f79/decide" -> "dispatch/requests/:id/decide"; ids, numbers and codes never reach storage.
export function normalizeOp(method, pathname) {
  const segs = String(pathname).replace(/^\/api\//, '').split('/').filter(Boolean).slice(0, 6)
    .map((s) => (/\d/.test(s) || /^[0-9a-f]{8,}$/i.test(s) ? ':id' : s.slice(0, 40)));
  return `${method} ${segs.join('/')}`;
}
const num = (v, max = 1e7) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 10) / 10 : null; };
const cleanId = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : null);
const cleanRegion = (v) => (typeof v === 'string' && /^[\w-]{1,16}$/.test(v) ? v : 'unknown');

// ---------- recording (request path: keep tiny) ----------
function pushCall(row) {
  calls.push(row); byId.set(row.id, row); queue.push(row);
  if (++inserts % PRUNE_EVERY === 0) prune();
}
function pushPage(row) { pages.push(row); queue.push({ page: row }); if (inserts++ % PRUNE_EVERY === 0) prune(); }
function prune() {
  if (calls.length > MAX_CALLS) { const drop = calls.splice(0, calls.length - MAX_CALLS); for (const r of drop) byId.delete(r.id); }
  if (pages.length > MAX_PAGES) pages.splice(0, pages.length - MAX_PAGES);
}

// Called from the server for every /api request. Never throws.
export function track(req, res, pathname) {
  try {
    const h = req.headers;
    // Piggy-backed measurements from the browser's previous requests (applied even for the latency screen's own calls).
    if (h['x-prev']) applyPrev(String(h['x-prev']));
    const region = cleanRegion(String(h['x-vercel-id'] || '').split('::')[0] || h['x-region'] || 'direct');
    if (h['x-page']) applyPages(String(h['x-page']), region);
    if (/^\/api\/(stream|latency)(\/|$)/.test(pathname)) return;

    const t0 = performance.now();
    let ms = null;
    const origWriteHead = res.writeHead;
    res.writeHead = function patchedWriteHead(...a) {
      try { if (!res.headersSent && ms === null) { ms = performance.now() - t0; res.setHeader('x-db-ms', ms.toFixed(1)); res.setHeader('server-timing', `app;dur=${ms.toFixed(1)}`); } } catch (e) { warn(e); }
      return origWriteHead.apply(this, a);
    };
    res.once('finish', () => {
      // after the response is flushed: one object + one push
      try {
        if (res.statusCode < 200 || res.statusCode > 299 || ms === null) return;
        pushCall({ id: cleanId(h['x-call']) || `s${Date.now().toString(36)}${(seq++).toString(36)}`, at: Date.now(), region, op: normalizeOp(req.method, pathname), dbMs: Math.round(ms * 10) / 10, rows: res.latRows || 0, bytes: res.latBytes || 0, sentMs: num(h['x-sent'], 1e14), clientMs: null });
      } catch (e) { warn(e); }
    });
  } catch (e) { warn(e); }
}

function applyPrev(header) {
  for (const part of header.split(',').slice(0, 10)) {
    const i = part.lastIndexOf(':'); if (i < 1) continue;
    const row = byId.get(part.slice(0, i)); const ms = num(part.slice(i + 1), 6e5);
    if (row && ms !== null && row.clientMs === null) { row.clientMs = ms; queue.push({ u: row.id, ms }); }
  }
}
function applyPages(header, region) {
  for (const part of header.split(',').slice(0, 10)) {
    const i = part.lastIndexOf(':'); if (i < 1) continue;
    const p = part.slice(0, i).slice(0, 60).replace(/[^\w/:.-]/g, ''); const ms = num(part.slice(i + 1), 6e5);
    if (p && ms !== null) pushPage({ at: Date.now(), path: p, region, totalMs: ms });
  }
}
export const stats = () => ({ calls: calls.length, pages: pages.length, queued: queue.length });

// ---------- persistence (async, batched, off the request path) ----------
let flushing = false;
export async function flushNow() {
  if (flushing || !queue.length) return;
  flushing = true;
  const batch = queue; queue = [];
  try {
    await fs.promises.appendFile(FILE, batch.map((r) => JSON.stringify(r.page ? { p: r.page } : r.u ? r : { c: r })).join('\n') + '\n', { mode: 0o600 });
    linesWritten += batch.length;
    if (linesWritten > COMPACT_AFTER_LINES) await compact();
  } catch (e) { warn(e); } finally { flushing = false; }
}
async function compact() {
  const lines = [...calls.map((c) => JSON.stringify({ c })), ...pages.map((p) => JSON.stringify({ p }))].join('\n') + '\n';
  await fs.promises.writeFile(FILE + '.tmp', lines, { mode: 0o600 }); await fs.promises.rename(FILE + '.tmp', FILE); linesWritten = 0;
}
function loadFromDisk() {
  try {
    if (!fs.existsSync(FILE)) return;
    for (const line of fs.readFileSync(FILE, 'utf8').split('\n')) {
      if (!line) continue;
      try {
        const o = JSON.parse(line);
        if (o.c) { calls.push(o.c); byId.set(o.c.id, o.c); } else if (o.p) pages.push(o.p); else if (o.u && byId.get(o.u)) byId.get(o.u).clientMs = o.ms;
      } catch { /* skip a torn line */ }
    }
    prune(); queue = []; linesWritten = calls.length + pages.length;
  } catch (e) { warn(e); }
}
loadFromDisk();
const timer = setInterval(() => { flushNow(); }, FLUSH_MS); timer.unref();
export const shutdown = () => { try { if (queue.length) { fs.appendFileSync(FILE, queue.map((r) => JSON.stringify(r.page ? { p: r.page } : r.u ? r : { c: r })).join('\n') + '\n', { mode: 0o600 }); queue = []; } } catch (e) { warn(e); } };

// ---------- reporting (admin screen / CSV; computed on demand) ----------
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : null);
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const r1 = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);
const total = (c) => (c.clientMs ?? c.dbMs);
function agg(rows) {
  const t = rows.map(total).sort((a, b) => a - b); const d = rows.map((c) => c.dbMs).sort((a, b) => a - b);
  const net = rows.filter((c) => c.clientMs !== null).map((c) => Math.max(0, c.clientMs - c.dbMs));
  return { count: rows.length, avgTotal: r1(avg(t)), p95Total: r1(pct(t, 0.95)), avgDb: r1(avg(d)), p95Db: r1(pct(d, 0.95)), avgNet: r1(avg(net)), sumTotal: r1(t.reduce((s, x) => s + x, 0)) };
}
const groupBy = (rows, key) => { const m = new Map(); for (const r of rows) { const k = key(r); (m.get(k) || m.set(k, []).get(k)).push(r); } return m; };

export function summary() {
  const overall = agg(calls);
  const regions = [...groupBy(calls, (c) => c.region)].map(([region, rows]) => ({ region, ...agg(rows) })).sort((a, b) => b.count - a.count);
  const ops = [...groupBy(calls, (c) => c.op)].map(([op, rows]) => ({ op, ...agg(rows), avgRows: r1(avg(rows.map((c) => c.rows))), avgBytes: Math.round(avg(rows.map((c) => c.bytes)) || 0) }))
    .sort((a, b) => b.sumTotal - a.sumTotal).slice(0, 20);
  const pg = [...groupBy(pages, (p) => p.path)].map(([p, rows]) => { const t = rows.map((x) => x.totalMs).sort((a, b) => a - b); return { path: p, count: rows.length, avg: r1(avg(t)), p95: r1(pct(t, 0.95)), max: t[t.length - 1] }; })
    .sort((a, b) => b.avg - a.avg).slice(0, 20);
  return { overall, regions, ops, pages: pg, latest: calls.slice(-50).reverse(), sampleSize: { calls: calls.length, pages: pages.length, maxCalls: MAX_CALLS, maxPages: MAX_PAGES } };
}
const csvCell = (v) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function csv(type) {
  if (type === 'pages') return ['at,path,region,total_ms', ...pages.map((p) => [new Date(p.at).toISOString(), p.path, p.region, p.totalMs].map(csvCell).join(','))].join('\n') + '\n';
  return ['at,call_id,region,op,db_ms,client_ms,network_ms,rows,bytes,sent_ms', ...calls.map((c) => [new Date(c.at).toISOString(), c.id, c.region, c.op, c.dbMs, c.clientMs, c.clientMs === null ? '' : r1(Math.max(0, c.clientMs - c.dbMs)), c.rows, c.bytes, c.sentMs].map(csvCell).join(','))].join('\n') + '\n';
}
