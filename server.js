// Shivam Cast – AI Sales Enquiry Automation System
// Zero-framework Node HTTP server: JSON API + static SPA + SSE activity stream.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// --- .env loader (no dependency) ---
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const store = await import('./lib/store.js');
const { load, save, saveNow, uid, now, verifyPassword, hashPassword } = store;
const { seedDb } = await import('./lib/seed.js');
const P = await import('./lib/pipeline.js');
const gmail = await import('./lib/gmail.js');
const zoho = await import('./lib/zoho.js');
const ai = await import('./lib/ai.js');
const { FIELD_GROUPS, FIELD_LABEL, EMAIL_CATEGORIES, ENQUIRY_STATUSES } = await import('./lib/fields.js');
const { absPath } = await import('./lib/attachments.js');
const crm = await import('./lib/crm.js');
const { designApi } = await import('./lib/design/routes.js');
const designDemo = await import('./lib/design/demo.js');
const designModel = await import('./lib/design/model.js');
const { productionApi } = await import('./lib/production/routes.js');
const prodDemo = await import('./lib/production/demo.js');
const { qualityApi } = await import('./lib/quality/routes.js');
const qualDemo = await import('./lib/quality/demo.js');
const { inventoryApi } = await import('./lib/inventory/routes.js');
const invDemo = await import('./lib/inventory/demo.js');
const { dispatchApi } = await import('./lib/dispatch/routes.js');
const dispDemo = await import('./lib/dispatch/demo.js');
const { paymentsApi } = await import('./lib/payments/routes.js');
const payDemo = await import('./lib/payments/demo.js');

load(seedDb);
const getDb = () => store.db;

const PORT = Number(process.env.PORT || 4485);
const sessions = new Map(); // sid -> { userId, exp }

// ---------- helpers ----------
const json = (res, code, data) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
const fail = (res, code, msg) => json(res, code, { error: msg });
async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) { size += c.length; if (size > 30e6) throw new Error('Payload too large'); chunks.push(c); }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}
function cookies(req) { return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=').map(decodeURIComponent)).filter((x) => x[0])); }
function currentUser(req) {
  const s = sessions.get(cookies(req).sid);
  if (!s || s.exp < Date.now()) return null;
  return getDb().users.find((u) => u.id === s.userId) || null;
}
const publicUser = (u) => u && { id: u.id, name: u.name, email: u.email, role: u.role, salespersonId: u.salespersonId };
const isAdmin = (u) => u?.role === 'admin';
const canActOn = (u, enq) => isAdmin(u) || !enq.assignedTo || enq.assignedTo === u.salespersonId;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

function integrations() {
  const d = getDb();
  return {
    ai: ai.aiInfo(),
    gmail: { configured: gmail.gmailConfigured(), connected: gmail.gmailConnected(), email: d.settings.gmail?.email || null, lastSyncAt: d.settings.gmail?.lastSyncAt || null, watchExpiry: d.settings.gmail?.watchExpiry || null, pushConfigured: Boolean(process.env.GMAIL_PUBSUB_TOPIC) },
    zoho: { configured: zoho.zohoConfigured(), dc: process.env.ZOHO_DC || 'in' },
    demoMode: d.settings.demoMode,
  };
}

function enquiryRow(e) {
  const d = getDb();
  const sp = d.salespersons.find((s) => s.id === e.assignedTo);
  return {
    id: e.id, status: e.status, receivedAt: e.receivedAt, createdAt: e.createdAt,
    customer: e.fields.customer_name?.value || '', company: e.fields.company_name?.value || '', email: e.fields.email?.value || '',
    industry: e.industry?.name || '—', industryConfidence: e.industry?.confidence ?? null,
    product: e.fields.product_name?.value || e.fields.product_category?.value || '—',
    quantity: e.fields.quantity?.value || '',
    assignedTo: e.assignedTo, salesperson: sp?.name || null,
    missingCount: e.missingFields.length, crm: e.crm?.status, possibleDuplicateOf: e.possibleDuplicateOf,
    pendingDrafts: d.drafts.filter((x) => x.enquiryId === e.id && x.status === 'Pending Approval').length,
    classification: e.classification?.category, reviewReasons: e.reviewReasons,
  };
}

function dashboard(user) {
  const d = getDb();
  const E = d.enquiries;
  const day = Date.now() - 24 * 3600e3;
  const industries = {};
  for (const i of d.industries) industries[i.name] = 0;
  for (const e of E) if (!['Irrelevant'].includes(e.status)) industries[e.industry?.name || 'Unknown'] = (industries[e.industry?.name || 'Unknown'] || 0) + 1;
  return {
    kpis: {
      total: E.length,
      new24h: E.filter((e) => new Date(e.receivedAt) > day).length,
      autoAssigned: E.filter((e) => e.assignment?.method === 'auto').length,
      pendingReview: E.filter((e) => ['Assigned', 'Manual Review'].includes(e.status)).length,
      manualReview: E.filter((e) => e.status === 'Manual Review').length,
      pendingApprovals: d.drafts.filter((x) => x.status === 'Pending Approval').length,
      crmRegistered: E.filter((e) => e.crm?.status === 'Created').length,
      emailsReceived: d.emails.length,
      emailsIgnored: d.emails.filter((x) => x.state === 'Ignored').length,
    },
    recent: E.slice(0, 8).map(enquiryRow),
    industries: Object.entries(industries).map(([name, count]) => ({ name, count })),
    activity: d.logs.slice(0, 25),
    mine: user?.salespersonId ? E.filter((e) => e.assignedTo === user.salespersonId && ['Assigned', 'Approved'].includes(e.status)).length : null,
  };
}

// Generic admin CRUD for config collections
function crud(coll, allowed, defaults = {}) {
  return async (req, res, id, user) => {
    const d = getDb();
    if (req.method === 'GET') return json(res, 200, d[coll]);
    if (!isAdmin(user)) return fail(res, 403, 'Administrator access required');
    const b = req.method === 'DELETE' ? {} : await body(req);
    const clean = Object.fromEntries(Object.entries(b).filter(([k]) => allowed.includes(k)));
    if (req.method === 'POST') {
      const item = { id: uid(coll.slice(0, 3) + '_'), ...defaults, ...clean };
      d[coll].push(item);
      P.log('config.created', `${coll}: created "${item.name || item.id}"`, { actor: user.name });
      save();
      return json(res, 201, item);
    }
    const item = d[coll].find((x) => x.id === id);
    if (!item) return fail(res, 404, 'Not found');
    if (req.method === 'PUT' || req.method === 'PATCH') {
      Object.assign(item, clean);
      P.log('config.updated', `${coll}: updated "${item.name || item.id}"`, { actor: user.name });
      save();
      return json(res, 200, item);
    }
    if (req.method === 'DELETE') {
      if (coll === 'salespersons' && d.enquiries.some((e) => e.assignedTo === id)) return fail(res, 409, 'Salesperson has enquiries – disable instead of deleting');
      if (coll === 'industries' && ['Unknown'].includes(item.name)) return fail(res, 409, '"Unknown" is required by the classifier');
      d[coll] = d[coll].filter((x) => x.id !== id);
      if (coll === 'industries' || coll === 'salespersons') d.routingRules = d.routingRules.filter((r) => r.industryId !== id && r.salespersonId !== id);
      P.log('config.deleted', `${coll}: deleted "${item.name || item.id}"`, { actor: user.name });
      save();
      return json(res, 200, { ok: true });
    }
  };
}
const crudSalespersons = crud('salespersons', ['name', 'email', 'phone', 'designation', 'active', 'isFallback', 'zohoUserId'], { active: true, isFallback: false, zohoUserId: '' });
const crudIndustries = crud('industries', ['name', 'description', 'keywords', 'active'], { active: true, keywords: [] });
const crudRules = crud('routingRules', ['industryId', 'salespersonId', 'priority', 'active'], { active: true, priority: 1 });
const crudTemplates = crud('templates', ['name', 'subject', 'body', 'active', 'type']);

// SSE clients
const clients = new Set();
P.bus.on('log', (entry) => { for (const c of clients) c.write(`event: log\ndata: ${JSON.stringify(entry)}\n\n`); });
P.bus.on('refresh', () => { for (const c of clients) c.write(`event: refresh\ndata: {}\n\n`); });
P.bus.on('notify', (n) => { for (const c of clients) c.write(`event: notify\ndata: ${JSON.stringify(n)}\n\n`); });

// ---------- demo inbox injection ----------
function injectDemo(sample, hoursAgo) {
  const email = P.ingestEmail({
    from: sample.from, subject: sample.subject, body: sample.body,
    receivedAt: new Date(Date.now() - (hoursAgo ?? sample.hoursAgo ?? 0) * 3600e3).toISOString(),
    attachments: (sample.attachments || []).map((a) => ({ filename: a.filename, mimeType: a.mimeType, buffer: Buffer.from(a.buffer, 'base64') })),
  }, 'demo');
  return email;
}

// ---------- router ----------
async function api(req, res, url) {
  const d = getDb();
  const parts = url.pathname.replace(/^\/api\//, '').split('/');
  const [r0, r1, r2, r3] = parts;

  // Public endpoints
  if (r0 === 'login' && req.method === 'POST') {
    const b = await body(req);
    const u = d.users.find((x) => x.email.toLowerCase() === String(b.email || '').toLowerCase());
    if (!u || !verifyPassword(String(b.password || ''), u.password)) return fail(res, 401, 'Invalid email or password');
    const sp = u.salespersonId && d.salespersons.find((s) => s.id === u.salespersonId);
    if (sp && !sp.active) return fail(res, 403, 'This salesperson account is disabled');
    const sid = crypto.randomBytes(24).toString('hex');
    sessions.set(sid, { userId: u.id, exp: Date.now() + 12 * 3600e3 });
    res.setHeader('set-cookie', `sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200`);
    return json(res, 200, publicUser(u));
  }
  if (r0 === 'gmail' && r1 === 'push' && req.method === 'POST') {
    // Cloud Pub/Sub push endpoint – shared-secret token in the subscription URL
    if (url.searchParams.get('token') !== d.settings.gmail?.pushToken) return fail(res, 403, 'Bad token');
    const b = await body(req).catch(() => ({}));
    let info = {};
    try { info = JSON.parse(Buffer.from(b.message?.data || '', 'base64').toString()); } catch {}
    P.log('gmail.push', `Gmail push notification received (historyId ${info.historyId || '?'})`, { actor: 'System' });
    P.syncGmail('push');
    return json(res, 200, { ok: true });
  }
  if (r0 === 'gmail' && r1 === 'callback') {
    try {
      const addr = await gmail.handleCallback(url.searchParams.get('code'), url.searchParams.get('state'));
      P.log('gmail.connected', `Gmail inbox connected: ${addr}`, { actor: 'System' });
      if (process.env.GMAIL_PUBSUB_TOPIC) gmail.startWatch().catch((e) => P.log('gmail.watch_failed', e.message, { level: 'error', actor: 'System' }));
      P.syncGmail('initial');
      res.writeHead(302, { location: '/#/settings?gmail=connected' });
    } catch (e) {
      res.writeHead(302, { location: `/#/settings?gmail=error&msg=${encodeURIComponent(e.message)}` });
    }
    return res.end();
  }

  const user = currentUser(req);
  if (!user) return fail(res, 401, 'Not signed in');

  if (r0 === 'logout') { sessions.delete(cookies(req).sid); res.setHeader('set-cookie', 'sid=; Path=/; Max-Age=0'); return json(res, 200, { ok: true }); }
  if (r0 === 'me') return json(res, 200, publicUser(user));
  if (r0 === 'meta') return json(res, 200, { fieldGroups: FIELD_GROUPS, categories: EMAIL_CATEGORIES, statuses: ENQUIRY_STATUSES, crmStages: crm.STAGES, designRoles: designModel.ROLE_LABEL, integrations: integrations(), companyName: d.settings.companyName });

  if (r0 === 'stream') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(': connected\n\n');
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(ping); clients.delete(res); });
    return;
  }

  if (r0 === 'design') return designApi(req, res, url, user, { json, fail, body });
  if (r0 === 'production') return productionApi(req, res, url, user, { json, fail, body });
  if (r0 === 'quality') return qualityApi(req, res, url, user, { json, fail, body });
  if (r0 === 'inventory') return inventoryApi(req, res, url, user, { json, fail, body });
  if (r0 === 'dispatch') return dispatchApi(req, res, url, user, { json, fail, body });
  if (r0 === 'payments') return paymentsApi(req, res, url, user, { json, fail, body });

  if (r0 === 'dashboard') return json(res, 200, dashboard(user));

  // ---- Emails ----
  if (r0 === 'emails') {
    if (!r1 && req.method === 'GET') {
      const state = url.searchParams.get('state');
      const list = d.emails.filter((e) => !state || e.state === state).map((e) => ({ id: e.id, from: e.from, subject: e.subject, receivedAt: e.receivedAt, state: e.state, classification: e.classification, enquiryId: e.enquiryId, attachments: e.attachments.length, source: e.source, gmailThreadId: e.gmailThreadId, snippet: e.body.slice(0, 160) }));
      return json(res, 200, list);
    }
    if (r1 === 'simulate' && req.method === 'POST') {
      const b = await body(req);
      if (b.sampleId) {
        const s = d.demoInbox.find((x) => x.id === b.sampleId);
        if (!s) return fail(res, 404, 'Sample not found');
        const e = injectDemo(s, 0);
        P.processEmail(e.id);
        return json(res, 201, { id: e.id });
      }
      if (!b.fromEmail || !b.subject) return fail(res, 400, 'Sender and subject are required');
      const e = P.ingestEmail({
        from: { name: b.fromName || '', email: String(b.fromEmail).toLowerCase() }, subject: b.subject, body: b.body || '', receivedAt: now(),
        gmailThreadId: b.threadId || undefined,
        attachments: (b.attachments || []).map((a) => ({ filename: a.filename, mimeType: a.mimeType, buffer: Buffer.from(a.data, 'base64') })),
      }, 'manual');
      P.processEmail(e.id);
      return json(res, 201, { id: e.id });
    }
    if (r1 === 'samples') return json(res, 200, d.demoInbox.map((s) => ({ id: s.id, from: s.from, subject: s.subject })));
    const email = d.emails.find((e) => e.id === r1);
    if (!email) return fail(res, 404, 'Email not found');
    if (!r2) return json(res, 200, email);
    if (r2 === 'reprocess' && req.method === 'POST') {
      if (email.enquiryId) return fail(res, 409, 'Email is already linked to an enquiry');
      email.state = 'New';
      P.processEmail(email.id, { force: true });
      return json(res, 200, { ok: true });
    }
    if (r2 === 'convert' && req.method === 'POST') {
      if (email.enquiryId) return fail(res, 409, 'Already converted');
      const enq = await P.createEnquiry(email, null, { manual: `Manually converted by ${user.name}`, actor: user.name });
      return json(res, 200, { enquiryId: enq.id });
    }
    if (r2 === 'ignore' && req.method === 'POST') {
      email.state = 'Ignored';
      P.log('email.ignored', `${user.name} marked email as irrelevant.`, { emailId: email.id, actor: user.name });
      return json(res, 200, { ok: true });
    }
  }

  // ---- Enquiries ----
  if (r0 === 'enquiries') {
    if (!r1) {
      let list = d.enquiries;
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const st = url.searchParams.get('status'), ind = url.searchParams.get('industry'), sp = url.searchParams.get('salesperson');
      if (st) list = list.filter((e) => e.status === st);
      if (ind) list = list.filter((e) => (e.industry?.name || 'Unknown') === ind);
      if (sp) list = list.filter((e) => (sp === 'unassigned' ? !e.assignedTo : sp === 'me' ? e.assignedTo === user.salespersonId : e.assignedTo === sp));
      if (q) list = list.filter((e) => JSON.stringify([e.id, e.fields.customer_name?.value, e.fields.company_name?.value, e.fields.email?.value, e.fields.product_name?.value]).toLowerCase().includes(q));
      return json(res, 200, list.map(enquiryRow));
    }
    const enq = d.enquiries.find((e) => e.id === r1);
    if (!enq) return fail(res, 404, 'Enquiry not found');
    if (!r2 && req.method === 'GET') {
      const email = d.emails.find((e) => e.id === enq.emailId);
      const attIds = new Set(enq.communications.flatMap((c) => c.attachments || []));
      const attachments = d.emails.flatMap((e) => e.attachments).filter((a) => attIds.has(a.id)).map(({ path: _p, extractedText, ...a }) => ({ ...a, textPreview: extractedText?.slice(0, 3000) || '' }));
      return json(res, 200, {
        ...enq,
        email: email && { id: email.id, from: email.from, to: email.to, subject: email.subject, body: email.body, receivedAt: email.receivedAt, gmailThreadId: email.gmailThreadId, gmailMessageId: email.gmailMessageId },
        attachments,
        drafts: d.drafts.filter((x) => x.enquiryId === enq.id),
        salesperson: d.salespersons.find((s) => s.id === enq.assignedTo) || null,
        canAct: canActOn(user, enq),
        names: Object.fromEntries(d.salespersons.map((s) => [s.id, s.name])),
      });
    }
    if (r2 === 'fields' && req.method === 'PATCH') {
      if (!canActOn(user, enq)) return fail(res, 403, 'Only the assigned salesperson or an admin can edit this enquiry');
      const b = await body(req);
      const changed = [];
      for (const [k, v] of Object.entries(b.fields || {})) {
        if (!FIELD_LABEL[k]) continue;
        const val = String(v ?? '').trim();
        enq.fields[k] = val ? { value: val, source: 'manual', confidence: 1, status: 'Available', editedBy: user.name } : { value: '', source: 'not_found', confidence: 0, status: 'Missing' };
        changed.push(FIELD_LABEL[k]);
      }
      if (b.industry) {
        enq.industry = { name: b.industry, reason: `Set manually by ${user.name}`, confidence: 1 };
        changed.push('Industry');
      }
      P.computeMissing(enq);
      P.log('enquiry.edited', `${user.name} updated: ${changed.join(', ')}`, { enquiryId: enq.id, actor: user.name });
      return json(res, 200, { ok: true });
    }
    if (r2 === 'action' && req.method === 'POST') {
      const b = await body(req);
      if (!canActOn(user, enq)) return fail(res, 403, 'Only the assigned salesperson or an admin can act on this enquiry');
      const actor = user.name;
      switch (b.action) {
        case 'approve': {
          if (!enq.assignedTo) return fail(res, 409, 'Assign a salesperson first');
          enq.status = 'Approved';
          P.log('enquiry.approved', `${actor} approved the enquiry as a genuine opportunity.`, { enquiryId: enq.id, actor });
          if (enq.crm?.status !== 'Created') await P.registerCRM(enq, { actor });
          break;
        }
        case 'reassign': {
          if (!isAdmin(user) && enq.assignedTo && enq.assignedTo !== user.salespersonId) return fail(res, 403, 'Not allowed');
          const sp = d.salespersons.find((s) => s.id === b.salespersonId && s.active);
          if (!sp) return fail(res, 400, 'Choose an active salesperson');
          P.assign(enq, sp.id, b.reason || `Manual assignment by ${actor}`, 'manual', actor);
          if (!d.drafts.some((x) => x.enquiryId === enq.id && x.type === 'acknowledgement' && x.status !== 'Superseded')) await P.generateDraft(enq, 'acknowledgement', { actor: 'AI' });
          if (enq.crm?.status !== 'Created' && d.settings.crmCreateOn === 'auto') await P.registerCRM(enq, { actor });
          break;
        }
        case 'route': { enq.reviewReasons = []; P.route(enq, { actor }); break; }
        case 'acknowledgement': await P.generateDraft(enq, 'acknowledgement', { actor: `AI (requested by ${actor})` }); break;
        case 'clarification': {
          const dr = await P.generateDraft(enq, 'clarification', { actor: `AI (requested by ${actor})` });
          if (!dr) return fail(res, 409, 'No missing or unverified required fields – clarification not needed');
          break;
        }
        case 'irrelevant':
          enq.status = 'Irrelevant';
          for (const x of d.drafts.filter((x) => x.enquiryId === enq.id && x.status === 'Pending Approval')) x.status = 'Cancelled';
          crm.onEnquiryClosed(enq.id, 'Irrelevant', actor);
          P.log('enquiry.irrelevant', `${actor} marked the enquiry as irrelevant. ${b.reason || ''}`, { enquiryId: enq.id, actor });
          break;
        case 'duplicate': {
          const of = b.duplicateOf || enq.possibleDuplicateOf;
          if (!of || !d.enquiries.some((x) => x.id === of)) return fail(res, 400, 'Provide the original enquiry ID');
          enq.status = 'Duplicate';
          enq.duplicateOf = of;
          for (const x of d.drafts.filter((x) => x.enquiryId === enq.id && x.status === 'Pending Approval')) x.status = 'Cancelled';
          crm.onEnquiryClosed(enq.id, 'Duplicate', actor);
          P.log('enquiry.duplicate', `${actor} marked as duplicate of ${of}.`, { enquiryId: enq.id, actor });
          break;
        }
        case 'crm': await P.registerCRM(enq, { actor }); break;
        case 'reopen': enq.status = enq.assignedTo ? 'Assigned' : 'Manual Review'; P.log('enquiry.reopened', `${actor} reopened the enquiry.`, { enquiryId: enq.id, actor }); break;
        default: return fail(res, 400, 'Unknown action');
      }
      save();
      P.bus.emit('refresh');
      return json(res, 200, { ok: true });
    }
  }

  // ---- Assignments ----
  if (r0 === 'assignments') {
    const board = d.salespersons.map((s) => ({ ...s, open: d.enquiries.filter((e) => e.assignedTo === s.id && !['Irrelevant', 'Duplicate'].includes(e.status)).map(enquiryRow) }));
    const unassigned = d.enquiries.filter((e) => !e.assignedTo && !['Irrelevant', 'Duplicate'].includes(e.status)).map(enquiryRow);
    const history = d.enquiries.flatMap((e) => e.assignmentHistory.map((h) => ({ ...h, enquiryId: e.id, fromName: d.salespersons.find((s) => s.id === h.from)?.name || null, toName: d.salespersons.find((s) => s.id === h.to)?.name || null }))).sort((a, b) => b.at.localeCompare(a.at));
    return json(res, 200, { board, unassigned, history });
  }

  // ---- Drafts / approvals ----
  if (r0 === 'drafts') {
    if (!r1) {
      const st = url.searchParams.get('status');
      return json(res, 200, d.drafts.filter((x) => (!st || x.status === st) && x.status !== 'Superseded').map((x) => {
        const e = d.enquiries.find((y) => y.id === x.enquiryId);
        return { ...x, customer: e?.fields.customer_name?.value, company: e?.fields.company_name?.value, owner: d.salespersons.find((s) => s.id === x.ownerId)?.name, canApprove: e ? isAdmin(user) || e.assignedTo === user.salespersonId : false };
      }));
    }
    const dr = d.drafts.find((x) => x.id === r1);
    if (!dr) return fail(res, 404, 'Draft not found');
    const enq = d.enquiries.find((e) => e.id === dr.enquiryId);
    const allowed = isAdmin(user) || enq?.assignedTo === user.salespersonId;
    if (req.method === 'PATCH') {
      if (!allowed) return fail(res, 403, 'Only the assigned salesperson or an admin can edit this draft');
      const b = await body(req);
      if (dr.status !== 'Pending Approval') return fail(res, 409, 'Draft is no longer editable');
      for (const k of ['subject', 'body', 'to']) if (b[k] != null) dr[k] = String(b[k]);
      dr.history.push({ at: now(), by: user.name, action: 'edited' });
      P.log('draft.edited', `${user.name} edited the ${dr.type} draft.`, { enquiryId: dr.enquiryId, actor: user.name });
      return json(res, 200, dr);
    }
    if (r2 === 'send' && req.method === 'POST') {
      if (!allowed) return fail(res, 403, 'Only the assigned salesperson or an admin can approve and send');
      const b = await body(req);
      if (b.confirm !== true) return fail(res, 400, 'Explicit approval confirmation is required');
      try { return json(res, 200, await P.sendDraft(dr.id, user, b)); } catch (e) { return fail(res, 502, e.message); }
    }
    if (r2 === 'reject' && req.method === 'POST') {
      if (!allowed) return fail(res, 403, 'Not allowed');
      const b = await body(req);
      dr.status = 'Rejected';
      dr.history.push({ at: now(), by: user.name, action: 'rejected', reason: b.reason });
      P.log('draft.rejected', `${user.name} rejected the ${dr.type} draft. ${b.reason || ''}`, { enquiryId: dr.enquiryId, actor: user.name });
      return json(res, 200, dr);
    }
  }

  // ---- Config ----
  if (r0 === 'salespersons') return crudSalespersons(req, res, r1, user);
  if (r0 === 'industries') return crudIndustries(req, res, r1, user);
  if (r0 === 'routing-rules') return crudRules(req, res, r1, user);
  if (r0 === 'templates') return crudTemplates(req, res, r1, user);
  if (r0 === 'required-fields') {
    if (req.method === 'GET') return json(res, 200, d.requiredFields.map((r) => ({ ...r, label: FIELD_LABEL[r.key] })));
    if (!isAdmin(user)) return fail(res, 403, 'Administrator access required');
    const b = await body(req);
    d.requiredFields = (b.fields || []).filter((r) => FIELD_LABEL[r.key]).map((r) => ({ key: r.key, required: !!r.required }));
    P.log('config.updated', 'Required technical information checklist updated.', { actor: user.name });
    return json(res, 200, d.requiredFields);
  }
  if (r0 === 'route-test' && req.method === 'POST') {
    const b = await body(req);
    const fake = { id: 'TEST', industry: { name: b.industry }, reviewReasons: [], assignmentHistory: [], status: 'Manual Review' };
    const ind = d.industries.find((i) => i.name === b.industry);
    const rule = ind && d.routingRules.filter((r) => r.active && r.industryId === ind.id).sort((a, c) => a.priority - c.priority).find((r) => d.salespersons.find((s) => s.id === r.salespersonId && s.active));
    const sp = rule ? d.salespersons.find((s) => s.id === rule.salespersonId) : d.salespersons.find((s) => s.isFallback && s.active);
    return json(res, 200, { salesperson: sp?.name || null, via: rule ? 'rule' : sp ? 'fallback' : 'unassigned', fake: !!fake });
  }

  // ---- Built-in CRM ----
  if (r0 === 'crm') {
    crm.ensure();
    const C = d.crm;
    const canEditLead = (l) => isAdmin(user) || !l.ownerId || l.ownerId === user.salespersonId;
    if (r1 === 'summary') return json(res, 200, crm.summary());
    if (r1 === 'accounts' && !r2) return json(res, 200, C.accounts.map((a) => ({ ...a, contacts: C.contacts.filter((p) => p.accountId === a.id).length, openLeads: C.leads.filter((l) => l.accountId === a.id && crm.OPEN_STAGES.includes(l.stage)).length, won: C.leads.filter((l) => l.accountId === a.id && l.stage === 'Won').length, value: C.leads.filter((l) => l.accountId === a.id && crm.OPEN_STAGES.includes(l.stage)).reduce((n, l) => n + (Number(l.value) || 0), 0) })));
    if (r1 === 'accounts' && r2) {
      const a = C.accounts.find((x) => x.id === r2);
      if (!a) return fail(res, 404, 'Account not found');
      if (req.method === 'PATCH') { const b = await body(req); for (const k of ['name', 'city', 'country', 'website', 'phone', 'vertical']) if (k in b) a[k] = String(b[k]); save(); return json(res, 200, a); }
      return json(res, 200, { ...a, contacts: C.contacts.filter((p) => p.accountId === a.id), leads: C.leads.filter((l) => l.accountId === a.id).map(crm.leadView) });
    }
    if (r1 === 'contacts') return json(res, 200, C.contacts.map((p) => ({ ...p, account: C.accounts.find((a) => a.id === p.accountId)?.name || '', leads: C.leads.filter((l) => l.contactId === p.id).length })));
    if (r1 === 'tasks') {
      const mine = url.searchParams.get('mine') === '1';
      const list = C.activities.filter((a) => a.type === 'task').map((t) => { const l = C.leads.find((x) => x.id === t.leadId); return { ...t, lead: l && crm.leadView(l) }; })
        .filter((t) => t.lead && (!mine || t.lead.ownerId === user.salespersonId))
        .sort((a, b) => (a.done - b.done) || String(a.dueAt || '9').localeCompare(String(b.dueAt || '9')));
      return json(res, 200, list);
    }
    if (r1 === 'activities' && r2 && req.method === 'PATCH') {
      const a = C.activities.find((x) => x.id === r2);
      if (!a) return fail(res, 404, 'Activity not found');
      const l = C.leads.find((x) => x.id === a.leadId);
      if (l && !canEditLead(l)) return fail(res, 403, 'Only the lead owner or an admin can update this');
      const b = await body(req);
      if ('done' in b && a.type === 'task') { a.done = !!b.done; a.doneAt = a.done ? now() : null; a.doneBy = user.name; }
      save();
      return json(res, 200, a);
    }
    if (r1 === 'leads') {
      if (!r2 && req.method === 'GET') {
        let list = C.leads;
        const v = url.searchParams.get('vertical'), o = url.searchParams.get('owner'), st = url.searchParams.get('stage'), q = (url.searchParams.get('q') || '').toLowerCase();
        if (v) list = list.filter((l) => l.vertical === v);
        if (o) list = list.filter((l) => (o === 'me' ? l.ownerId === user.salespersonId : o === 'none' ? !l.ownerId : l.ownerId === o));
        if (st === 'open') list = list.filter((l) => crm.OPEN_STAGES.includes(l.stage)); else if (st) list = list.filter((l) => l.stage === st);
        const out = list.map(crm.leadView);
        return json(res, 200, q ? out.filter((l) => JSON.stringify([l.id, l.title, l.account, l.contact, l.contactEmail]).toLowerCase().includes(q)) : out);
      }
      if (!r2 && req.method === 'POST') {
        const b = await body(req);
        if (!b.company && !b.email) return fail(res, 400, 'Company or contact email is required');
        if (!b.vertical) return fail(res, 400, 'Choose an industry vertical');
        const acc = crm.upsertAccount({ name: b.company, domain: String(b.email || '').split('@')[1] || '', city: b.city, vertical: b.vertical });
        const con = crm.upsertContact({ name: b.contact, email: b.email, phone: b.phone, accountId: acc.id });
        let ownerId = b.ownerId || null;
        if (!ownerId) { const ind = d.industries.find((i) => i.name === b.vertical); const r = ind && d.routingRules.filter((x) => x.active && x.industryId === ind.id).sort((a, c) => a.priority - c.priority).find((x) => d.salespersons.find((s) => s.id === x.salespersonId && s.active)); ownerId = r?.salespersonId || null; }
        const lead = { id: `LD-${String(store.nextSeq('lead')).padStart(4, '0')}`, title: b.title || 'Expansion joints', accountId: acc.id, contactId: con.id, vertical: b.vertical, ownerId, stage: 'New', source: b.source || 'Manual entry', value: b.value ? Number(b.value) : null, expectedClose: b.expectedClose || null, enquiryIds: [], createdAt: now(), updatedAt: now(), stageChangedAt: now() };
        C.leads.unshift(lead);
        crm.addActivity(lead.id, { type: 'system', text: `Lead created manually by ${user.name} (source: ${lead.source}).`, by: user.name });
        P.log('crm.created', `${user.name} created CRM lead ${lead.id} – ${lead.vertical}.`, { actor: user.name });
        return json(res, 201, lead);
      }
      const lead = C.leads.find((l) => l.id === r2);
      if (!lead) return fail(res, 404, 'Lead not found');
      if (!r3 && req.method === 'GET') {
        return json(res, 200, {
          ...crm.leadView(lead),
          accountObj: C.accounts.find((a) => a.id === lead.accountId),
          contactObj: C.contacts.find((p) => p.id === lead.contactId),
          activities: C.activities.filter((a) => a.leadId === lead.id),
          enquiries: lead.enquiryIds.map((id) => d.enquiries.find((e) => e.id === id)).filter(Boolean).map(enquiryRow),
          canEdit: canEditLead(lead),
        });
      }
      if (!canEditLead(lead)) return fail(res, 403, 'Only the lead owner or an admin can update this lead');
      if (!r3 && req.method === 'PATCH') {
        const b = await body(req);
        if (b.stage) {
          if (!crm.STAGES.includes(b.stage)) return fail(res, 400, 'Unknown stage');
          if (b.stage === 'Lost' && !b.lostReason) return fail(res, 400, 'A lost reason is required');
          crm.setStage(lead, b.stage, user.name, b.lostReason);
        }
        if ('value' in b) { lead.value = b.value === '' || b.value == null ? null : Number(b.value); crm.addActivity(lead.id, { type: 'system', text: `Estimated value set to ₹${(lead.value || 0).toLocaleString('en-IN')}.`, by: user.name }); }
        if ('expectedClose' in b) lead.expectedClose = b.expectedClose || null;
        if ('title' in b) lead.title = String(b.title);
        if ('ownerId' in b && b.ownerId !== lead.ownerId) {
          const sp = d.salespersons.find((s) => s.id === b.ownerId && s.active);
          if (!sp) return fail(res, 400, 'Choose an active salesperson');
          lead.ownerId = sp.id;
          crm.addActivity(lead.id, { type: 'system', text: `Owner changed to ${sp.name}.`, by: user.name });
        }
        lead.updatedAt = now();
        save();
        return json(res, 200, crm.leadView(lead));
      }
      if (r3 === 'activities' && req.method === 'POST') {
        const b = await body(req);
        if (!['note', 'call', 'meeting', 'task'].includes(b.type) || !String(b.text || '').trim()) return fail(res, 400, 'Type and text are required');
        const a = crm.addActivity(lead.id, { type: b.type, text: String(b.text).trim(), dueAt: b.dueAt || null, by: user.name });
        return json(res, 201, a);
      }
    }
    return fail(res, 404, 'Unknown CRM endpoint');
  }

  // ---- Logs ----
  if (r0 === 'logs') {
    let list = d.logs;
    const lvl = url.searchParams.get('level'), q = (url.searchParams.get('q') || '').toLowerCase(), ev = url.searchParams.get('event');
    if (lvl) list = list.filter((l) => l.level === lvl);
    if (ev) list = list.filter((l) => l.event.startsWith(ev));
    if (q) list = list.filter((l) => (l.message + l.enquiryId + l.actor).toLowerCase().includes(q));
    return json(res, 200, list.slice(0, 500));
  }

  // ---- Notifications ----
  if (r0 === 'notifications') {
    const mine = d.notifications.filter((n) => isAdmin(user) || n.salespersonId === user.salespersonId);
    if (req.method === 'POST') { mine.forEach((n) => (n.read = true)); save(); return json(res, 200, { ok: true }); }
    return json(res, 200, mine.slice(0, 50).map((n) => ({ ...n, salesperson: d.salespersons.find((s) => s.id === n.salespersonId)?.name })));
  }

  // ---- Attachments ----
  if (r0 === 'attachments') {
    const att = d.emails.flatMap((e) => e.attachments).find((a) => a.id === r1);
    if (!att) return fail(res, 404, 'Attachment not found');
    const file = absPath(att);
    if (!fs.existsSync(file)) return fail(res, 410, 'File missing from storage');
    const inline = !url.searchParams.get('download') && /^(application\/pdf|image\/(png|jpeg))$/.test(att.mimeType);
    res.writeHead(200, { 'content-type': inline ? att.mimeType : 'application/octet-stream', 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${att.filename.replace(/"/g, '')}"`, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" });
    return fs.createReadStream(file).pipe(res);
  }

  // ---- Settings & integrations ----
  if (r0 === 'settings') {
    if (req.method === 'GET') {
      const { gmail: g, ...rest } = d.settings;
      return json(res, 200, { ...rest, integrations: integrations(), pushEndpoint: `/api/gmail/push?token=${isAdmin(user) ? g?.pushToken : '••••'}` });
    }
    if (!isAdmin(user)) return fail(res, 403, 'Administrator access required');
    const b = await body(req);
    const keys = ['companyName', 'companyDomain', 'salesInbox', 'monitoringStartDate', 'historicalImport', 'historicalImportFrom', 'syncIntervalMin', 'crmCreateOn', 'zohoDedupe', 'demoMode'];
    for (const k of keys) if (k in b) d.settings[k] = b[k];
    if (b.thresholds) d.settings.thresholds = { classification: Number(b.thresholds.classification), industry: Number(b.thresholds.industry) };
    P.log('config.updated', 'Settings updated.', { actor: user.name });
    scheduleSync();
    return json(res, 200, { ok: true });
  }
  if (r0 === 'gmail') {
    if (!isAdmin(user)) return fail(res, 403, 'Administrator access required');
    if (r1 === 'auth') {
      if (!gmail.gmailConfigured()) return fail(res, 400, 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env first');
      return json(res, 200, { url: gmail.authUrl() });
    }
    if (r1 === 'sync' && req.method === 'POST') return json(res, 200, await P.syncGmail('manual'));
    if (r1 === 'watch' && req.method === 'POST') { try { return json(res, 200, await gmail.startWatch()); } catch (e) { return fail(res, 400, e.message); } }
    if (r1 === 'disconnect' && req.method === 'POST') { gmail.disconnect(); P.log('gmail.disconnected', 'Gmail disconnected.', { actor: user.name }); return json(res, 200, { ok: true }); }
  }
  if (r0 === 'users') {
    if (!isAdmin(user)) return fail(res, 403, 'Administrator access required');
    if (req.method === 'GET') return json(res, 200, d.users.map(publicUser));
    if (req.method === 'POST') {
      const b = await body(req);
      if (!b.email || !b.password || String(b.password).length < 8) return fail(res, 400, 'Email and a password of at least 8 characters are required');
      if (d.users.some((u) => u.email.toLowerCase() === b.email.toLowerCase())) return fail(res, 409, 'User exists');
      const u = { id: uid('usr_'), name: b.name || b.email, email: b.email, role: ['admin', 'design_engineer', 'design_manager', 'production_manager', 'production_supervisor', 'production_operator', 'quality', 'quality_manager', 'management'].includes(b.role) ? b.role : 'salesperson', salespersonId: b.salespersonId || null, password: hashPassword(b.password) };
      d.users.push(u); save();
      return json(res, 201, publicUser(u));
    }
  }
  if (r0 === 'demo' && r1 === 'reset' && req.method === 'POST') {
    if (!isAdmin(user)) return fail(res, 403, 'Administrator access required');
    const fresh = seedDb();
    for (const k of ['emails', 'enquiries', 'drafts', 'logs', 'notifications', 'counters']) d[k] = fresh[k];
    d.crm = { leads: [], accounts: [], contacts: [], activities: [] };
    delete d.design;
    delete d.production;
    delete d.quality;
    delete d.inventory;
    delete d.dispatch;
    delete d.payments;
    save();
    bootDemo().then(() => designDemo.seedDesignDemo()).then(() => prodDemo.seedProductionDemo()).then(() => qualDemo.seedQualityDemo()).then(() => invDemo.seedInventoryDemo()).then(() => dispDemo.seedDispatchDemo()).then(() => payDemo.seedPaymentsDemo()).catch((e) => console.error('demo seed failed', e));
    return json(res, 200, { ok: true });
  }

  return fail(res, 404, 'Unknown endpoint');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let file = path.join(ROOT, 'public', path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(path.join(ROOT, 'public')) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'public', 'index.html');
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) fail(res, 500, e.message);
  }
});

// ---------- scheduler ----------
let syncTimer = null;
function scheduleSync() {
  clearInterval(syncTimer);
  const mins = Math.max(1, Number(getDb().settings.syncIntervalMin) || 5);
  syncTimer = setInterval(async () => {
    await P.syncGmail('schedule');
    const g = getDb().settings.gmail;
    if (process.env.GMAIL_PUBSUB_TOPIC && gmail.gmailConnected() && (!g.watchExpiry || new Date(g.watchExpiry) - Date.now() < 24 * 3600e3)) gmail.startWatch().catch(() => {});
  }, mins * 60e3);
}

async function bootDemo() {
  const d = getDb();
  if (!d.settings.demoMode || d.emails.length) return;
  // Oldest first so enquiry IDs follow arrival order
  const samples = [...d.demoInbox].sort((a, b) => b.hoursAgo - a.hoursAgo);
  for (const s of samples) {
    const e = injectDemo(s);
    if (e) await P.processEmail(e.id);
  }
  seedCrmDemo();
}

// Demo only: move a few leads along the pipeline and add closed history so the CRM looks like a working month.
function seedCrmDemo() {
  const d = getDb();
  const C = crm.ensure();
  const byAcc = (frag) => C.leads.find((l) => (C.accounts.find((a) => a.id === l.accountId)?.name || '').includes(frag));
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const step = (frag, stage, value, task, due, note) => {
    const l = byAcc(frag);
    if (!l) return;
    const sp = d.salespersons.find((s) => s.id === l.ownerId)?.name || 'Sales';
    if (value) l.value = value;
    l.expectedClose = day(21);
    if (note) crm.addActivity(l.id, { type: 'call', text: note, by: sp });
    for (const st of crm.STAGES.slice(1, crm.STAGES.indexOf(stage) + 1)) crm.setStage(l, st, sp);
    if (task) crm.addActivity(l.id, { type: 'task', text: task, dueAt: day(due), by: sp });
  };
  step('Vindhya', 'Quotation Sent', 1850000, 'Follow up on quotation QT-2611-014 with Rajesh', 2, 'Discussed GA drawing; customer confirmed EJMA 10th edition and 2-ply SS321.');
  step('BlueFrost', 'Negotiation', 920000, 'Send revised offer with 6-week delivery', -1, 'Customer comparing with two other suppliers; price-sensitive.');
  step('Kutch', 'Requirement Clarification', 2400000, 'Engineering to review DWG and confirm movements', 3);
  step('Konkan', 'Contacted', 640000, 'Share class-approval certificates (IRS / DNV)', 1);
  const closed = [
    ['Deccan Sugar & Power Ltd', 'Power & Energy', 'Anand Joshi', 'anand.joshi@deccansugar.example', 'Single bellows EJ DN 600 – 4 Nos', 'Won', 760000, -12],
    ['Gulf Petrochem Terminals LLC', 'Oil & Gas', 'Faisal Rahman', 'faisal@gulfpetroterminals.example', 'Universal EJ 24" – 2 sets', 'Lost', 2100000, -20, 'Lost on price'],
    ['Metro Rail MEP Contractors', 'HVAC & Building Services', 'Sneha Patil', 'sneha@metromep.example', 'Rubber bellows DN 200 – 40 Nos', 'Won', 380000, -6],
  ];
  for (const [company, vertical, contact, email, title, stage, value, ago, reason] of closed) {
    const acc = crm.upsertAccount({ name: company, domain: email.split('@')[1], vertical });
    const con = crm.upsertContact({ name: contact, email, accountId: acc.id });
    const ind = d.industries.find((i) => i.name === vertical);
    const ownerId = d.routingRules.find((r) => r.industryId === ind?.id)?.salespersonId || null;
    const at = new Date(Date.now() + ago * 864e5).toISOString();
    const lead = { id: `LD-${String(store.nextSeq('lead')).padStart(4, '0')}`, title, accountId: acc.id, contactId: con.id, vertical, ownerId, stage, source: 'Phone / walk-in', value, expectedClose: at.slice(0, 10), enquiryIds: [], createdAt: at, updatedAt: at, stageChangedAt: at, closedAt: at, lostReason: reason || '' };
    C.leads.push(lead);
    crm.addActivity(lead.id, { type: 'stage', text: `Stage: Negotiation → ${stage}${reason ? ` (${reason})` : ''}`, by: d.salespersons.find((s) => s.id === ownerId)?.name || 'Sales' });
  }
  store.save();
}

server.listen(PORT, () => {
  console.log(`Shivam Cast Enquiry Automation → http://localhost:${PORT}`);
  console.log(`AI engine: ${ai.aiInfo().model} | Gmail: ${gmail.gmailConnected() ? 'connected' : gmail.gmailConfigured() ? 'configured, not connected' : 'not configured'} | Zoho: ${zoho.zohoConfigured() ? 'configured' : 'not configured'}`);
  scheduleSync();
  designDemo.ensureDesignUsers();
  prodDemo.ensureProductionUsers();
  qualDemo.ensureQualityUsers();
  invDemo.ensureInventoryUsers();
  dispDemo.ensureDispatchUsers();
  payDemo.ensurePaymentUsers();
  bootDemo().then(() => (getDb().settings.demoMode ? designDemo.seedDesignDemo().then(() => prodDemo.seedProductionDemo()).then(() => qualDemo.seedQualityDemo()).then(() => invDemo.seedInventoryDemo()).then(() => dispDemo.seedDispatchDemo()).then(() => payDemo.seedPaymentsDemo()) : null)).catch((e) => console.error('demo seed failed', e));
});
process.on('SIGINT', () => { saveNow(); process.exit(0); });
process.on('SIGTERM', () => { saveNow(); process.exit(0); });
