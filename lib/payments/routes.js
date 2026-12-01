// HTTP routes for Payment Tracking & Order Closure (/api/payments/...). Roles enforced here.
import fs from 'node:fs';
import { db } from '../store.js';
import * as M from './model.js';
import * as S from './service.js';
import { textPages } from '../design/pdf.js';
import { printReport, printOrderSummary } from './print.js';

export async function paymentsApi(req, res, url, user, h) {
  const { json, fail, body } = h;
  const [r0, r1, r2, r3] = url.pathname.replace(/^\/api\/payments\/?/, '').split('/').map(decodeURIComponent);
  M.ensurePayments();
  const need = (perm) => { if (!M.can(user, perm)) throw new M.Rule(`Your role (${M.PAY_ROLES[user.role] || user.role}) cannot do this`, 403); };
  const q = Object.fromEntries(url.searchParams);
  // A salesperson sees only customers whose sales orders they own (via the CRM lead).
  const all = M.can(user, 'view.all');
  const mineKeys = all ? null : new Set(S.salesOrders().filter((s) => s.ownerId && s.ownerId === user.salespersonId).map((s) => s.customerKey));
  const visible = (key) => all || mineKeys.has(key);
  const scope = (rows) => (all ? rows : rows.filter((r) => visible(r.customerKey)));
  const guard = (key) => { if (!visible(key)) throw new M.Rule('This customer is not assigned to you', 403); };
  try {
    need('view');
    if (r0 === 'meta') return json(res, 200, {
      roles: M.PAY_ROLES, permissions: M.permissionsFor(user), matrix: M.PERM_MATRIX, settings: M.X().settings,
      invoiceStatus: M.INVOICE_STATUS, invoiceTypes: M.INVOICE_TYPES, paymentStatus: M.PAYMENT_STATUS, adjTypes: M.ADJ_TYPES,
      followUpMethods: M.FOLLOWUP_METHODS, followUpStatus: M.FOLLOWUP_STATUS, closureStatus: M.CLOSURE_STATUS, checklist: M.CHECKLIST,
      buckets: S.bucketLabels(), reports: S.REPORTS,
      users: db.users.filter((u) => ['admin', 'accounts_executive', 'accounts_manager', 'sales_manager', 'salesperson'].includes(u.role)).map((u) => ({ id: u.id, name: u.name, role: u.role })),
    });
    if (r0 === 'dashboard') { if (!all) return json(res, 200, { scoped: true, reminders: S.reminders().filter((x) => { const i = x.invoiceId && M.findInvoice(x.invoiceId); const f = x.followUpId && M.findFollowUp(x.followUpId); return visible((i || f || {}).customerKey); }) }); return json(res, 200, S.dashboard(q)); }

    // ---- sales orders (read-only view) + commercial terms ----
    if (r0 === 'orders' && !r1) return json(res, 200, scope(S.salesOrders()));
    if (r0 === 'orders' && r1 && r2 === 'terms' && req.method === 'PUT') { need('terms.edit'); guard(S.salesOrder(r1).customerKey); return json(res, 200, S.setOrderTerms(r1, await body(req), user)); }
    if (r0 === 'orders' && r1 && r2 === 'summary') { guard(S.salesOrder(r1).customerKey); return printOrderSummary(res, S.orderLifecycle(r1)); }
    if (r0 === 'orders' && r1 && !r2) { const l = S.orderLifecycle(r1); guard(l.so.customerKey); return json(res, 200, l); }

    // ---- customers ----
    if (r0 === 'customers' && !r1) return json(res, 200, scope(S.customers().map((c) => ({ ...c, customerKey: c.key, ...S.customerAccount(c.key).summary }))));
    if (r0 === 'customers' && r1 && r2 === 'statement') { guard(r1); const rep = S.report('statement', { customer: r1, from: q.from, to: q.to }); if (q.format === 'csv') return sendCsv(res, `statement-${r1}.csv`, rep); if (q.format === 'print') return printReport(res, `Statement of Account – ${rep.meta.customer.name}`, rep, q); return json(res, 200, rep.meta); }
    if (r0 === 'customers' && r1 && req.method === 'PUT') { need('customer.edit'); return json(res, 200, S.updateCustomer(r1, await body(req), user)); }
    if (r0 === 'customers' && r1) { guard(r1); return json(res, 200, S.customerAccount(r1)); }

    // ---- files ----
    if (r0 === 'files' && !r1 && req.method === 'POST') {
      if (!['invoice.create', 'payment.record', 'adjustment.create'].some((p) => M.can(user, p))) throw new M.Rule('Your role cannot upload financial documents', 403);
      const b = await body(req);
      if (!b.data) return fail(res, 400, 'No file');
      const buf = Buffer.from(b.data, 'base64');
      const kind = buf.slice(0, 4).toString('latin1');
      if (!/^(%PDF|\x89PNG|\xff\xd8)/.test(kind)) return fail(res, 400, 'Upload a PDF, PNG or JPG');
      const f = S.storeFile(b.filename || 'document', b.mime || 'application/octet-stream', buf, user);
      let suggestions = null;
      if (kind === '%PDF') { try { const t = textPages(buf).join('\n'); if (t.length > 40) suggestions = S.invoiceSuggestions(t); } catch { /* scanned PDF – no text layer */ } }
      return json(res, 201, { ...f, suggestions });
    }
    if (r0 === 'files' && r1) {
      const f = S.getFile(r1); if (!f) return fail(res, 404, 'File not found');
      res.writeHead(200, { 'content-type': f.mime, 'content-disposition': `${q.download ? 'attachment' : 'inline'}; filename="${f.name.replace(/"/g, '')}"` });
      return res.end(fs.readFileSync(S.fileAbs(f)));
    }

    // ---- invoices ----
    if (r0 === 'invoices') {
      if (req.method === 'GET' && !r1) return json(res, 200, scope(S.listInvoices(q)));
      if (req.method === 'POST' && !r1) { need('invoice.create'); return json(res, 201, S.createInvoice(await body(req), user)); }
      if (r1 && r2 === 'issue' && req.method === 'POST') { need('invoice.issue'); return json(res, 200, S.issueInvoice(r1, user)); }
      if (r1 && r2 === 'cancel' && req.method === 'POST') { need('invoice.cancel'); return json(res, 200, S.cancelInvoice(r1, (await body(req)).reason, user)); }
      if (r1 && r2 === 'dispute' && req.method === 'POST') { need('invoice.dispute'); const b = await body(req); return json(res, 200, S.setDispute(r1, b.disputed !== false, b.reason, user)); }
      if (r1 && r2 === 'files' && req.method === 'POST') { need('invoice.create'); return json(res, 200, S.attachInvoiceFile(r1, (await body(req)).fileId, user)); }
      if (r1 && req.method === 'PUT') { need('invoice.create'); return json(res, 200, S.updateDraftInvoice(r1, await body(req), user)); }
      if (r1 && req.method === 'GET') { const i = M.findInvoice(r1); if (!i) return fail(res, 404, 'Invoice not found'); guard(i.customerKey); return json(res, 200, { ...S.invoiceView(i), files: i.fileIds.map(S.getFile).filter(Boolean), followUps: S.listFollowUps().filter((f) => f.invoiceId === i.id), audit: M.X().audit.filter((a) => a.invoiceId === i.id) }); }
    }

    // ---- payments ----
    if (r0 === 'payments') {
      if (req.method === 'GET' && !r1) return json(res, 200, scope(S.listPayments(q)));
      if (req.method === 'POST' && !r1) { need('payment.record'); return json(res, 201, S.recordPayment(await body(req), user)); }
      if (r1 && r2 === 'submit' && req.method === 'POST') { need('payment.record'); return json(res, 200, S.submitPayment(r1, user)); }
      if (r1 && r2 === 'verify' && req.method === 'POST') { need('payment.verify'); return json(res, 200, S.verifyPayment(r1, user)); }
      if (r1 && r2 === 'reject' && req.method === 'POST') { need('payment.verify'); return json(res, 200, S.rejectPayment(r1, (await body(req)).reason, user)); }
      if (r1 && r2 === 'reverse' && req.method === 'POST') { need('payment.reverse'); return json(res, 200, S.reversePayment(r1, (await body(req)).reason, user)); }
      if (r1 && r2 === 'allocate' && req.method === 'POST') { need('payment.allocate'); const b = await body(req); return json(res, 200, S.allocate(r1, b.invoiceId, b.amount, user)); }
      if (r1 && req.method === 'GET') { const p = M.findPayment(r1); if (!p) return fail(res, 404, 'Payment not found'); guard(p.customerKey); return json(res, 200, { ...S.paymentView(p), files: p.fileIds.map(S.getFile).filter(Boolean) }); }
    }
    if (r0 === 'allocations' && r1 && r2 === 'release' && req.method === 'POST') { need('payment.reverse'); return json(res, 200, S.releaseAllocation(r1, (await body(req)).reason, user)); }

    // ---- receivables / ageing ----
    if (r0 === 'receivables') return json(res, 200, scope(S.receivables(q)));
    if (r0 === 'ageing') { const a = S.ageing(); return json(res, 200, all ? a : { ...a, rows: a.rows.filter((r) => visible(r.customerKey)), totals: null }); }

    // ---- adjustments ----
    if (r0 === 'adjustments') {
      if (req.method === 'GET' && !r1) return json(res, 200, scope(M.X().adjustments));
      if (req.method === 'POST' && !r1) { need('adjustment.create'); return json(res, 201, S.createAdjustment(await body(req), user)); }
      if (r1 && r2 === 'decide' && req.method === 'POST') { need('adjustment.approve'); const b = await body(req); return json(res, 200, S.decideAdjustment(r1, b.decision, b.note, user)); }
    }

    // ---- follow-ups ----
    if (r0 === 'followups') {
      if (req.method === 'GET' && !r1) return json(res, 200, scope(S.listFollowUps()));
      if (req.method === 'POST' && !r1) { need('followup.manage'); const b = await body(req); const i = M.findInvoice(b.invoiceId); if (i) guard(i.customerKey); return json(res, 201, S.createFollowUp(b, user)); }
      if (r1 && r2 === 'log' && req.method === 'POST') { need('followup.manage'); const f = M.findFollowUp(r1); if (f) guard(f.customerKey); return json(res, 200, S.logFollowUp(r1, await body(req), user)); }
    }

    // ---- order closure ----
    if (r0 === 'closure' && !r1) return json(res, 200, scope(S.closureRegister()));
    if (r0 === 'closure' && r1 && r2 === 'submit' && req.method === 'POST') { need('closure.initiate'); return json(res, 200, S.submitClosure(r1, (await body(req)).note, user)); }
    if (r0 === 'closure' && r1 && r2 === 'decide' && req.method === 'POST') { need('closure.approve'); return json(res, 200, S.decideClosure(r1, await body(req), user)); }
    if (r0 === 'closure' && r1 && r2 === 'reopen' && req.method === 'POST') { need('closure.reopen'); return json(res, 200, S.reopenOrder(r1, (await body(req)).reason, user)); }

    // ---- reports / export / audit / settings ----
    if (r0 === 'reports' && r1) {
      need('reports.view');
      const rep = S.report(r1, q);
      if (!all) rep.rows = rep.rows.filter((r) => !r.customerKey || visible(r.customerKey));
      if (q.format === 'csv') return sendCsv(res, `${r1}-${new Date().toISOString().slice(0, 10)}.csv`, rep);
      if (q.format === 'print') return printReport(res, S.REPORTS[r1], rep, q);
      return json(res, 200, rep);
    }
    if (r0 === 'export' && r1 === 'accounting') { need('config.edit'); res.writeHead(200, { 'content-type': 'application/json', 'content-disposition': `attachment; filename="receivables-export-${new Date().toISOString().slice(0, 10)}.json"` }); return res.end(JSON.stringify(S.accountingExport(), null, 2)); }
    if (r0 === 'audit') { need('audit.view'); return json(res, 200, M.X().audit.filter((a) => (!q.soNo || a.soNo === q.soNo) && (!q.invoiceId || a.invoiceId === q.invoiceId)).slice(0, 1000)); }
    if (r0 === 'settings' && req.method === 'PUT') {
      need('config.edit');
      const b = await body(req); const s = M.X().settings; const before = JSON.parse(JSON.stringify(s));
      if (Array.isArray(b.paymentModes) && b.paymentModes.length) s.paymentModes = b.paymentModes.map(String).filter(Boolean);
      if (Array.isArray(b.receivedInto)) s.receivedInto = b.receivedInto.map(String).filter(Boolean);
      if (Array.isArray(b.ageingBuckets) && b.ageingBuckets.length) { const v = b.ageingBuckets.map(Number); if (v.some((x, i) => !(x > 0) || (i && x <= v[i - 1]))) return fail(res, 400, 'Ageing buckets must be increasing positive day counts'); s.ageingBuckets = v; }
      if ('defaultCreditDays' in b) s.defaultCreditDays = Number(b.defaultCreditDays) || 0;
      if ('reminderDaysAhead' in b) s.reminderDaysAhead = Number(b.reminderDaysAhead) || 0;
      if ('defaultRetentionPct' in b) { const v = Number(b.defaultRetentionPct); if (v < 0 || v > 100) return fail(res, 400, 'Retention must be 0–100%'); s.closure.defaultRetentionPct = v; }
      M.audit('settings.update', 'Payment settings updated', user, { type: 'settings' }, { before, after: s });
      return json(res, 200, s);
    }
    return fail(res, 404, 'Not found');
  } catch (e) {
    if (e instanceof M.Rule) return fail(res, e.code, e.message);
    throw e;
  }
}
function sendCsv(res, name, rep) { res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}"` }); res.end(S.toCsv(rep)); }
