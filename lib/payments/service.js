// Payment Tracking & Order Closure – business logic.
//
// Money rule (the only place outstanding is worked out; it is never stored):
//   outstanding = issued invoice total + approved debit adjustments
//                 − approved credits/discounts/write-offs − ACTIVE allocations of VERIFIED payments
// A payment's unallocated balance (an advance / customer credit) = verified amount − its active
// allocations. Every function here is synchronous end-to-end, so on Node's single-threaded loop a
// check-then-write (e.g. "allocation ≤ outstanding" then create the allocation) cannot interleave
// with another request – the same guarantee the Inventory and Dispatch ledgers rely on.
import fs from 'node:fs';
import path from 'node:path';
import { db, save, uid, now, nextSeq, DATA_DIR } from '../store.js';
import * as M from './model.js';
import * as PS from '../production/service.js';
import * as QS from '../quality/service.js';
import * as DS from '../dispatch/model.js';

const { X, Rule, audit, findInvoice, findPayment, findAdjustment, findFollowUp } = M;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + Number(n || 0)); return t.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 864e5);
const userName = (u) => u?.name || 'system';
const rs = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const norm = (s) => String(s || '').toLowerCase().replace(/\b(pvt|private|ltd|limited|llp|inc|the)\b|[^a-z0-9]/g, '');

// ===========================================================================
// Sales orders – read-only view assembled from Design projects and Production job cards
// ===========================================================================
function crmLead(id) { return id ? (db.crm?.leads || []).find((l) => l.id === id) : null; }
function crmAccountFor(name, leadId) {
  const lead = crmLead(leadId);
  const accts = db.crm?.accounts || [];
  return (lead && accts.find((a) => a.id === lead.accountId)) || accts.find((a) => norm(a.name) === norm(name)) || null;
}
export function salesOrders() {
  const map = new Map();
  const touch = (soNo, customer) => {
    const k = String(soNo).trim();
    if (!map.has(k)) map.set(k, { soNo: k, customer, jobs: [], projects: [] });
    return map.get(k);
  };
  for (const p of db.design?.projects || []) if (p.salesOrderNo) touch(p.salesOrderNo, p.customer).projects.push(p);
  for (const j of PS.ensureProduction().jobs) if (j.soNo && j.status !== 'Cancelled') touch(j.soNo, j.customer).jobs.push(j);
  return [...map.values()].map(soView);
}
export function salesOrder(soNo) {
  const so = salesOrders().find((s) => s.soNo === String(soNo).trim());
  if (!so) throw new Rule(`Sales order ${soNo} not found in Design or Production`, 404);
  return so;
}
function soView(s) {
  const p = s.projects[0];
  const leadId = p?.leadId || s.jobs.find((j) => j.leadId)?.leadId || null;
  const acct = crmAccountFor(s.customer, leadId);
  const terms = X().orderTerms[s.soNo] || null;
  const jobQty = s.jobs.reduce((n, j) => n + Number(j.quantity || 0), 0);
  return {
    soNo: s.soNo, customer: acct?.name || s.customer, customerKey: norm(acct?.name || s.customer), crmAccountId: acct?.id || null,
    ownerId: crmLead(leadId)?.ownerId || null, leadId,
    orderDate: p?.salesOrderLinkedAt?.slice(0, 10) || s.jobs.map((j) => j.issueDate).filter(Boolean).sort()[0] || null,
    jobIds: s.jobs.map((j) => j.id), designProjectIds: s.projects.map((x) => x.id),
    confirmedQty: terms?.confirmedQty ?? (jobQty || p?.quantity || null),
    quotedValue: p?.salesHandoff?.total ?? null, // design costing quote – reference only, not the order value
    orderValue: terms?.orderValue ?? null, customerPoRef: terms?.customerPoRef || '', creditDays: terms?.creditDays ?? null, paymentTerms: terms?.paymentTerms || '',
    retentionPct: terms?.retentionPct ?? null, termsRecorded: !!terms,
  };
}
export function setOrderTerms(soNo, body, user) {
  const so = salesOrder(soNo);
  assertOpenOrder(so.soNo);
  const before = X().orderTerms[so.soNo] || null;
  const t = { ...(before || {}) };
  if ('orderValue' in body) { const v = Number(body.orderValue); if (!(v > 0)) throw new Rule('Confirmed order value must be greater than zero', 400); t.orderValue = r2(v); }
  if ('confirmedQty' in body) t.confirmedQty = Number(body.confirmedQty) || null;
  if ('customerPoRef' in body) t.customerPoRef = String(body.customerPoRef || '');
  if ('creditDays' in body) t.creditDays = body.creditDays === '' || body.creditDays == null ? null : Number(body.creditDays);
  if ('paymentTerms' in body) t.paymentTerms = String(body.paymentTerms || '');
  if ('retentionPct' in body) { const v = body.retentionPct === '' || body.retentionPct == null ? null : Number(body.retentionPct); if (v != null && (v < 0 || v > 100)) throw new Rule('Retention must be 0–100%', 400); t.retentionPct = v; }
  t.updatedBy = userName(user); t.updatedAt = now();
  X().orderTerms[so.soNo] = t; save();
  audit('terms.update', `Commercial terms for SO ${so.soNo} recorded`, user, { soNo: so.soNo, type: 'so', id: so.soNo }, { before, after: t });
  return soView({ soNo: so.soNo, customer: so.customer, jobs: PS.ensureProduction().jobs.filter((j) => j.soNo === so.soNo && j.status !== 'Cancelled'), projects: (db.design?.projects || []).filter((p) => p.salesOrderNo === so.soNo) });
}

// ===========================================================================
// Customers – CRM account (or SO customer name) + finance-only profile kept here
// ===========================================================================
export function customers() {
  const map = new Map();
  for (const so of salesOrders()) if (!map.has(so.customerKey)) map.set(so.customerKey, { key: so.customerKey, name: so.customer, crmAccountId: so.crmAccountId });
  for (const i of X().invoices) if (!map.has(i.customerKey)) map.set(i.customerKey, { key: i.customerKey, name: i.customer, crmAccountId: null });
  for (const p of X().payments) if (!map.has(p.customerKey)) map.set(p.customerKey, { key: p.customerKey, name: p.customer, crmAccountId: null });
  return [...map.values()].map((c) => customerProfile(c.key, c));
}
export function customerProfile(key, base) {
  const b = base || customers().find((c) => c.key === key);
  if (!b) throw new Rule('Customer not found', 404);
  const acct = b.crmAccountId ? (db.crm?.accounts || []).find((a) => a.id === b.crmAccountId) : null;
  const contact = acct ? (db.crm?.contacts || []).find((c) => c.accountId === acct.id) : null;
  const fin = X().customers[key] || {};
  return {
    key, name: b.name, crmAccountId: b.crmAccountId || null, customerCode: acct?.id || fin.customerCode || '',
    contactPerson: fin.contactPerson || contact?.name || '', email: fin.email || contact?.email || '', phone: fin.phone || contact?.phone || acct?.phone || '',
    billingAddress: fin.billingAddress || '', gstin: fin.gstin || '', paymentTerms: fin.paymentTerms || '', creditDays: fin.creditDays ?? null, creditLimit: fin.creditLimit ?? null, accountStatus: fin.accountStatus || 'Active',
  };
}
export function updateCustomer(key, body, user) {
  const before = { ...(X().customers[key] || {}) };
  customerProfile(key);
  const f = { ...before };
  for (const k of ['contactPerson', 'email', 'phone', 'billingAddress', 'gstin', 'paymentTerms', 'accountStatus', 'customerCode']) if (k in body) f[k] = String(body[k] || '');
  for (const k of ['creditDays', 'creditLimit']) if (k in body) f[k] = body[k] === '' || body[k] == null ? null : Number(body[k]);
  if (f.gstin && !/^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]{3}$/i.test(f.gstin)) throw new Rule('GSTIN must be 15 characters (e.g. 27AACCM1234F1Z5)', 400);
  X().customers[key] = f; save();
  audit('customer.update', `Finance profile updated for ${customerProfile(key).name}`, user, { type: 'customer', id: key }, { before, after: f });
  return customerProfile(key);
}

// ===========================================================================
// Figures – the single place money is worked out
// ===========================================================================
const activeAllocs = (pred) => X().allocations.filter((a) => a.status === 'Active' && pred(a));
export function invoiceFigures(inv, asOf = today()) {
  const allocated = r2(activeAllocs((a) => a.invoiceId === inv.id).reduce((s, a) => s + a.amount, 0));
  const adj = X().adjustments.filter((a) => a.invoiceId === inv.id && a.status === 'Approved');
  const credits = r2(adj.filter((a) => a.type !== 'Debit Adjustment').reduce((s, a) => s + a.amount, 0));
  const debits = r2(adj.filter((a) => a.type === 'Debit Adjustment').reduce((s, a) => s + a.amount, 0));
  const live = !['Draft', 'Cancelled'].includes(inv.state);
  const outstanding = live ? r2(inv.total + debits - credits - allocated) : 0;
  const daysOverdue = live && outstanding > 0 && inv.dueDate && asOf > inv.dueDate ? daysBetween(inv.dueDate, asOf) : 0;
  let status = inv.state; // Draft / Issued / Cancelled are stored; the rest is derived
  if (live) {
    if (outstanding <= 0.004) status = 'Fully Paid';
    else if (inv.disputed) status = 'Disputed';
    else if (daysOverdue > 0) status = 'Overdue';
    else if (allocated > 0 || credits > 0) status = 'Partially Paid';
    else status = 'Issued';
  }
  // planned against this invoice by payments still awaiting verification – not counted, but not free either
  const pendingPlanned = r2(X().allocations.filter((a) => a.invoiceId === inv.id && a.status === 'Pending').reduce((s, a) => s + a.amount, 0));
  return { allocated, credits, debits, outstanding, pendingPlanned, allocatable: Math.max(0, r2(outstanding - pendingPlanned)), daysOverdue, status, partiallyPaid: live && allocated > 0 && outstanding > 0.004 };
}
export function paymentFigures(p) {
  const verified = p.status === 'Verified';
  const allocated = r2(activeAllocs((a) => a.paymentId === p.id).reduce((s, a) => s + a.amount, 0));
  const planned = r2(X().allocations.filter((a) => a.paymentId === p.id && a.status === 'Pending').reduce((s, a) => s + a.amount, 0));
  return { allocated, planned, unallocated: verified ? r2(p.amount - allocated) : 0 };
}
export const invoiceView = (inv) => ({ ...inv, ...invoiceFigures(inv), allocations: X().allocations.filter((a) => a.invoiceId === inv.id).map((a) => ({ ...a, paymentRef: findPayment(a.paymentId)?.ref })), adjustments: X().adjustments.filter((a) => a.invoiceId === inv.id) });
export const paymentView = (p) => ({ ...p, ...paymentFigures(p), allocations: X().allocations.filter((a) => a.paymentId === p.id).map((a) => ({ ...a, invoiceNumber: findInvoice(a.invoiceId)?.number })) });

// ===========================================================================
// Closed orders are read-only
// ===========================================================================
const latestClosure = (soNo) => X().closures.find((c) => c.soNo === soNo) || null;
export function isClosed(soNo) { const c = latestClosure(soNo); return !!c && ['Closed', 'Closed with Approved Exception'].includes(c.status); }
function assertOpenOrder(soNo) { if (soNo && isClosed(soNo)) throw new Rule(`Sales order ${soNo} is closed – reopen it through the approval workflow before changing its financial records`, 409); }

// ===========================================================================
// Files (invoice PDFs, payment proof, adjustment documents)
// ===========================================================================
export function storeFile(name, mime, buf, user) {
  if (buf.length > 15e6) throw new Rule('File too large (15 MB max)', 413);
  const dir = path.join(DATA_DIR, 'payments', 'files');
  fs.mkdirSync(dir, { recursive: true });
  const id = uid('pf_');
  const rel = path.join('payments', 'files', `${id}_${String(name).replace(/[^\w.\- ()]/g, '_').slice(0, 100)}`);
  fs.writeFileSync(path.join(DATA_DIR, rel), buf, { mode: 0o600 });
  const f = { id, name, mime, size: buf.length, path: rel, by: userName(user), at: now() };
  X().files.push(f); save();
  return f;
}
export const getFile = (id) => X().files.find((f) => f.id === id);
export const fileAbs = (f) => path.join(DATA_DIR, f.path);
// Suggestions from an uploaded invoice PDF's text layer. Never applied without a person confirming.
export function invoiceSuggestions(text) {
  const pick = (re) => (text.match(re)?.[1] || '').trim();
  const amt = (s) => (s ? Number(s.replace(/,/g, '')) : null);
  return {
    number: pick(/Invoice\s*(?:No\.?|Number|#)\s*[:\-]?\s*([A-Z0-9\/\-]{3,30})/i),
    date: pick(/(?:Invoice\s*)?Date\s*[:\-]?\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2})/i),
    gstin: pick(/GSTIN[^A-Z0-9]{0,10}([0-9]{2}[A-Z0-9]{10}[0-9A-Z]{3})/i),
    total: amt(pick(/(?:Grand\s*Total|Total\s*(?:Invoice\s*)?(?:Amount|Value)|Amount\s*Payable)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i)),
  };
}

// ===========================================================================
// Invoices – a record of an invoice issued in the company's billing/accounting system
// ===========================================================================
function invoiceAmounts(b) {
  const subtotal = r2(b.subtotal), discount = r2(b.discount), cgst = r2(b.cgst), sgst = r2(b.sgst), igst = r2(b.igst), other = r2(b.otherCharges);
  for (const [k, v] of Object.entries({ subtotal, discount, cgst, sgst, igst, otherCharges: other })) if (v < 0) throw new Rule(`${k} cannot be negative`, 400);
  if (discount > subtotal) throw new Rule('Discount cannot exceed the subtotal', 400);
  const taxable = r2(subtotal - discount), gst = r2(cgst + sgst + igst);
  return { subtotal, discount, taxable, cgst, sgst, igst, otherCharges: other, gstAmount: gst, total: r2(taxable + gst + other) };
}
function validateDispatchLinks(soNo, dispatchIds) {
  const orders = DS.ensureDispatch().orders;
  const so = salesOrder(soNo);
  return (dispatchIds || []).map((id) => {
    const o = orders.find((x) => x.id === id || x.number === id);
    if (!o) throw new Rule(`Dispatch ${id} not found`, 400);
    if (!so.jobIds.includes(o.jobId)) throw new Rule(`Dispatch ${o.number} belongs to SO ${o.soNo}, not ${soNo}`, 400);
    return { id: o.id, number: o.number, challan: o.challan && !o.challan.cancelled ? o.challan.number : null, jobId: o.jobId };
  });
}
export function createInvoice(body, user) {
  if (!body.soNo) throw new Rule('Every invoice must be linked to a sales order', 400);
  const so = salesOrder(body.soNo);
  assertOpenOrder(so.soNo);
  const amounts = invoiceAmounts(body);
  if (!(amounts.total > 0)) throw new Rule('Invoice total must be greater than zero', 400);
  const cust = customerProfile(so.customerKey);
  const inv = {
    id: uid('inv_'), ref: `IR-${nextSeq('pay_inv')}`, number: String(body.number || '').trim(), state: 'Draft', type: body.type || 'Tax Invoice',
    invoiceDate: body.invoiceDate || null, soNo: so.soNo, customer: so.customer, customerKey: so.customerKey, customerGstin: body.customerGstin || cust.gstin || '',
    dispatches: validateDispatchLinks(so.soNo, body.dispatchIds), jobIds: so.jobIds, customerPoRef: body.customerPoRef || so.customerPoRef || '',
    ...amounts, currency: 'INR', paymentTerms: body.paymentTerms || so.paymentTerms || cust.paymentTerms || '',
    creditDays: body.creditDays ?? so.creditDays ?? cust.creditDays ?? X().settings.defaultCreditDays, dueDate: null,
    remarks: body.remarks || '', fileIds: body.fileId ? [body.fileId] : [], disputed: false, disputeReason: '',
    createdBy: userName(user), createdAt: now(), issuedBy: null, issuedAt: null, history: [{ at: now(), by: userName(user), action: 'draft recorded' }],
  };
  X().invoices.unshift(inv); save();
  audit('invoice.create', `Draft invoice record ${inv.ref} for SO ${so.soNo} – ${rs(inv.total)}`, user, { soNo: so.soNo, invoiceId: inv.id, type: 'invoice', id: inv.id }, { after: amounts });
  return invoiceView(inv);
}
export function updateDraftInvoice(id, body, user) {
  const inv = findInvoice(id); if (!inv) throw new Rule('Invoice not found', 404);
  if (inv.state !== 'Draft') throw new Rule(`Invoice ${inv.number || inv.ref} is ${inv.state.toLowerCase()} – issued invoices are never edited; cancel it or record a credit note / debit adjustment`, 409);
  assertOpenOrder(inv.soNo);
  const before = { ...inv };
  Object.assign(inv, invoiceAmounts({ ...inv, ...body }));
  for (const k of ['number', 'invoiceDate', 'type', 'customerGstin', 'customerPoRef', 'paymentTerms', 'remarks']) if (k in body) inv[k] = String(body[k] ?? '');
  if ('creditDays' in body) inv.creditDays = Number(body.creditDays) || 0;
  if ('dispatchIds' in body) inv.dispatches = validateDispatchLinks(inv.soNo, body.dispatchIds);
  if (body.fileId && !inv.fileIds.includes(body.fileId)) inv.fileIds.push(body.fileId);
  inv.history.push({ at: now(), by: userName(user), action: 'draft edited' }); save();
  audit('invoice.edit', `Draft ${inv.ref} edited`, user, { soNo: inv.soNo, invoiceId: inv.id, type: 'invoice', id: inv.id }, { before: { total: before.total, number: before.number }, after: { total: inv.total, number: inv.number } });
  return invoiceView(inv);
}
// "Issued" here means an authorised user confirms this invoice was issued in the billing system –
// so it needs the real invoice number and date from that system; nothing is numbered for them.
export function issueInvoice(id, user) {
  const inv = findInvoice(id); if (!inv) throw new Rule('Invoice not found', 404);
  if (inv.state !== 'Draft') throw new Rule('Only a draft record can be marked issued');
  assertOpenOrder(inv.soNo);
  if (!inv.number) throw new Rule('Enter the invoice number exactly as issued in your billing system', 400);
  if (!inv.invoiceDate) throw new Rule('Enter the invoice date', 400);
  if (X().invoices.some((x) => x.id !== inv.id && x.state !== 'Cancelled' && x.number.toLowerCase() === inv.number.toLowerCase())) throw new Rule(`Invoice number ${inv.number} is already recorded`, 409);
  inv.state = 'Issued'; inv.dueDate = addDays(inv.invoiceDate, inv.creditDays); inv.issuedBy = userName(user); inv.issuedAt = now();
  inv.history.push({ at: now(), by: userName(user), action: `marked issued – due ${inv.dueDate}` }); save();
  audit('invoice.issue', `Invoice ${inv.number} (SO ${inv.soNo}) recorded as issued – ${rs(inv.total)}, due ${inv.dueDate}`, user, { soNo: inv.soNo, invoiceId: inv.id, type: 'invoice', id: inv.id }, { before: 'Draft', after: 'Issued' });
  return invoiceView(inv);
}
export function cancelInvoice(id, reason, user) {
  const inv = findInvoice(id); if (!inv) throw new Rule('Invoice not found', 404);
  if (inv.state === 'Cancelled') throw new Rule('Already cancelled');
  if (!reason) throw new Rule('A reason is required to cancel an invoice', 400);
  assertOpenOrder(inv.soNo);
  if (activeAllocs((a) => a.invoiceId === inv.id).length) throw new Rule('Payments are allocated to this invoice – release those allocations first so the money returns to the customer\'s unallocated balance', 409);
  if (X().allocations.some((a) => a.invoiceId === inv.id && a.status === 'Pending')) throw new Rule('A payment awaiting verification is planned against this invoice – reject or re-plan it first', 409);
  if (X().adjustments.some((a) => a.invoiceId === inv.id && a.status === 'Pending Approval')) throw new Rule('An adjustment is pending approval on this invoice', 409);
  const before = inv.state;
  inv.state = 'Cancelled'; inv.cancelReason = reason; inv.cancelledBy = userName(user); inv.cancelledAt = now();
  inv.history.push({ at: now(), by: userName(user), action: 'cancelled', note: reason }); save();
  audit('invoice.cancel', `Invoice ${inv.number || inv.ref} cancelled – ${reason}`, user, { soNo: inv.soNo, invoiceId: inv.id, type: 'invoice', id: inv.id }, { before, after: 'Cancelled', reason });
  return invoiceView(inv);
}
export function setDispute(id, disputed, reason, user) {
  const inv = findInvoice(id); if (!inv) throw new Rule('Invoice not found', 404);
  if (inv.state !== 'Issued') throw new Rule('Only an issued invoice can be disputed');
  if (!reason) throw new Rule('Record the dispute reason / resolution', 400);
  inv.disputed = !!disputed; inv.disputeReason = reason;
  inv.history.push({ at: now(), by: userName(user), action: disputed ? 'dispute raised' : 'dispute resolved', note: reason }); save();
  audit(disputed ? 'invoice.dispute' : 'invoice.dispute.resolve', `Invoice ${inv.number}: ${disputed ? 'disputed' : 'dispute resolved'} – ${reason}`, user, { soNo: inv.soNo, invoiceId: inv.id, type: 'invoice', id: inv.id });
  return invoiceView(inv);
}
export function attachInvoiceFile(id, fileId, user) {
  const inv = findInvoice(id); if (!inv) throw new Rule('Invoice not found', 404);
  if (!getFile(fileId)) throw new Rule('File not found', 404);
  inv.fileIds.push(fileId); inv.history.push({ at: now(), by: userName(user), action: `document attached (${getFile(fileId).name})` }); save();
  audit('invoice.file', `Document attached to ${inv.number || inv.ref}`, user, { soNo: inv.soNo, invoiceId: inv.id, type: 'invoice', id: inv.id });
  return invoiceView(inv);
}
export function listInvoices(f = {}) {
  let rows = X().invoices.map(invoiceView);
  if (f.q) { const q = f.q.toLowerCase(); rows = rows.filter((i) => [i.number, i.ref, i.soNo, i.customer].some((v) => String(v || '').toLowerCase().includes(q))); }
  if (f.customer) rows = rows.filter((i) => i.customerKey === f.customer);
  if (f.soNo) rows = rows.filter((i) => i.soNo === f.soNo);
  if (f.status) rows = rows.filter((i) => i.status === f.status);
  if (f.from) rows = rows.filter((i) => (i.invoiceDate || '') >= f.from);
  if (f.to) rows = rows.filter((i) => (i.invoiceDate || '') <= f.to);
  if (f.dueFrom) rows = rows.filter((i) => i.dueDate && i.dueDate >= f.dueFrom);
  if (f.dueTo) rows = rows.filter((i) => i.dueDate && i.dueDate <= f.dueTo);
  return rows;
}

// ===========================================================================
// Payments, allocation, advances, verification, reversal
// ===========================================================================
function checkAllocation(inv, amount, customerKey, exceptPending = null) {
  if (!inv) throw new Rule('Invoice not found', 404);
  if (inv.customerKey !== customerKey) throw new Rule(`Invoice ${inv.number} belongs to ${inv.customer}, not this customer`, 400);
  if (inv.state !== 'Issued') throw new Rule(`Invoice ${inv.number || inv.ref} is ${inv.state.toLowerCase()} – payments can only be allocated to issued invoices`, 409);
  assertOpenOrder(inv.soNo);
  if (!(amount > 0)) throw new Rule('Allocation amount must be greater than zero', 400);
  // pending allocations on other payments are counted too, so two unverified payments can't both plan the same balance
  const otherPending = r2(X().allocations.filter((a) => a.invoiceId === inv.id && a.status === 'Pending' && a.id !== exceptPending).reduce((s, a) => s + a.amount, 0));
  const room = r2(invoiceFigures(inv).outstanding - otherPending);
  if (amount > room + 0.004) throw new Rule(`Invoice ${inv.number} has only ${rs(room)} left to allocate – record any excess as an unallocated advance instead`, 409);
}
export function recordPayment(body, user) {
  const amount = r2(body.amount);
  if (!(amount > 0)) throw new Rule('Payment amount must be greater than zero', 400);
  if (!body.customerKey) throw new Rule('Select the customer', 400);
  const cust = customerProfile(body.customerKey);
  if (!body.paymentDate) throw new Rule('Payment date is required', 400);
  if (body.paymentDate > today()) throw new Rule('Payment date cannot be in the future', 400);
  const mode = body.mode || 'NEFT';
  if (!X().settings.paymentModes.includes(mode)) throw new Rule(`Payment mode ${mode} is not enabled in Settings`, 400);
  if (mode === 'Cheque' && !body.chequeNo) throw new Rule('Cheque number is required for a cheque payment', 400);
  if (mode !== 'Cash' && !body.transactionRef && !body.chequeNo) throw new Rule('Enter the transaction / UTR reference', 400);
  const txn = String(body.transactionRef || body.chequeNo || '').trim().toLowerCase();
  const dup = txn && X().payments.find((p) => p.customerKey === cust.key && !['Rejected', 'Reversed'].includes(p.status) && String(p.transactionRef || p.chequeNo || '').trim().toLowerCase() === txn);
  if (dup) {
    if (!body.duplicateReason || !M.can(user, 'payment.duplicate.override')) throw new Rule(`Reference ${body.transactionRef || body.chequeNo} is already recorded on ${dup.ref} – an Accounts Manager must confirm with a reason if this really is a second payment`, 409);
  }
  const plans = (body.allocations || []).filter((a) => Number(a.amount) > 0).map((a) => ({ invoiceId: findInvoice(a.invoiceId)?.id || a.invoiceId, amount: r2(a.amount) }));
  if (r2(plans.reduce((s, a) => s + a.amount, 0)) > amount + 0.004) throw new Rule('Allocations add up to more than the payment amount', 400);
  for (const pl of plans) checkAllocation(findInvoice(pl.invoiceId), pl.amount, cust.key);
  const p = {
    id: uid('pmt_'), ref: `PMT-${nextSeq('pay_pmt')}`, kind: plans.length ? 'Against invoice' : 'Advance', customer: cust.name, customerKey: cust.key,
    soNo: body.soNo || (plans[0] ? findInvoice(plans[0].invoiceId).soNo : ''), paymentDate: body.paymentDate, amount, mode,
    transactionRef: body.transactionRef || '', bankReference: body.bankReference || '', chequeNo: body.chequeNo || '', bankName: body.bankName || '',
    receivedInto: body.receivedInto || '', remarks: body.remarks || '', fileIds: body.fileId ? [body.fileId] : [],
    status: body.submit === false ? 'Draft' : 'Pending Verification', duplicateOf: dup ? dup.ref : null, duplicateReason: dup ? body.duplicateReason : null,
    recordedBy: userName(user), recordedAt: now(), verifiedBy: null, verifiedAt: null, history: [{ at: now(), by: userName(user), action: 'recorded' }],
  };
  if (p.soNo) assertOpenOrder(p.soNo);
  X().payments.unshift(p);
  for (const pl of plans) X().allocations.push({ id: uid('al_'), paymentId: p.id, invoiceId: pl.invoiceId, amount: pl.amount, status: 'Pending', by: userName(user), at: now() });
  save();
  audit('payment.record', `${p.ref}: ${rs(amount)} from ${cust.name} via ${mode}${plans.length ? ` – planned against ${plans.length} invoice(s)` : ' – advance, unallocated'}${dup ? ` (duplicate reference confirmed: ${body.duplicateReason})` : ''}`, user, { soNo: p.soNo, paymentId: p.id, type: 'payment', id: p.id }, { after: { amount, plans } });
  return paymentView(p);
}
export function submitPayment(id, user) {
  const p = findPayment(id); if (!p) throw new Rule('Payment not found', 404);
  if (p.status !== 'Draft') throw new Rule('Only a draft payment can be submitted');
  p.status = 'Pending Verification'; p.history.push({ at: now(), by: userName(user), action: 'submitted for verification' }); save();
  audit('payment.submit', `${p.ref} submitted for verification`, user, { paymentId: p.id, type: 'payment', id: p.id });
  return paymentView(p);
}
export function verifyPayment(id, user) {
  const p = findPayment(id); if (!p) throw new Rule('Payment not found', 404);
  if (p.status !== 'Pending Verification') throw new Rule('Only a payment pending verification can be verified');
  if (p.recordedBy === userName(user)) throw new Rule('The person who recorded the payment cannot verify it (four-eyes rule)', 403);
  const plans = X().allocations.filter((a) => a.paymentId === p.id && a.status === 'Pending');
  // re-check against today's balances: an invoice may have been paid or credited since this was recorded
  for (const a of plans) checkAllocation(findInvoice(a.invoiceId), a.amount, p.customerKey, a.id);
  for (const a of plans) { a.status = 'Active'; a.activatedAt = now(); }
  p.status = 'Verified'; p.verifiedBy = userName(user); p.verifiedAt = now();
  p.history.push({ at: now(), by: userName(user), action: `verified – ${plans.length} allocation(s) applied` }); save();
  audit('payment.verify', `${p.ref} verified – ${rs(p.amount)}${plans.length ? `, applied to ${plans.map((a) => findInvoice(a.invoiceId).number).join(', ')}` : ', held as unallocated advance'}`, user, { soNo: p.soNo, paymentId: p.id, type: 'payment', id: p.id }, { before: 'Pending Verification', after: 'Verified' });
  return paymentView(p);
}
export function rejectPayment(id, reason, user) {
  const p = findPayment(id); if (!p) throw new Rule('Payment not found', 404);
  if (!['Pending Verification', 'Draft'].includes(p.status)) throw new Rule('Only an unverified payment can be rejected');
  if (!reason) throw new Rule('A reason is required', 400);
  for (const a of X().allocations.filter((x) => x.paymentId === p.id && x.status === 'Pending')) a.status = 'Void';
  p.status = 'Rejected'; p.rejectReason = reason; p.history.push({ at: now(), by: userName(user), action: 'rejected', note: reason }); save();
  audit('payment.reject', `${p.ref} rejected – ${reason}`, user, { paymentId: p.id, type: 'payment', id: p.id }, { reason });
  return paymentView(p);
}
export function reversePayment(id, reason, user) {
  const p = findPayment(id); if (!p) throw new Rule('Payment not found', 404);
  if (p.status !== 'Verified') throw new Rule('Only a verified payment can be reversed');
  if (!reason) throw new Rule('A reason is required (e.g. cheque bounced)', 400);
  const allocs = activeAllocs((a) => a.paymentId === p.id);
  const closed = [...new Set(allocs.map((a) => findInvoice(a.invoiceId).soNo))].filter(isClosed);
  if (closed.length) throw new Rule(`SO ${closed.join(', ')} is closed – reopen it before reversing a payment applied to it`, 409);
  for (const a of allocs) { a.status = 'Reversed'; a.reversedAt = now(); a.reversedBy = userName(user); }
  p.status = 'Reversed'; p.reverseReason = reason; p.reversedBy = userName(user); p.reversedAt = now();
  p.history.push({ at: now(), by: userName(user), action: `reversed – ${allocs.length} allocation(s) released`, note: reason }); save();
  audit('payment.reverse', `${p.ref} reversed (${rs(p.amount)}) – ${reason}; outstanding restored on ${allocs.map((a) => findInvoice(a.invoiceId).number).join(', ') || 'no invoices'}`, user, { soNo: p.soNo, paymentId: p.id, type: 'payment', id: p.id }, { before: 'Verified', after: 'Reversed', reason });
  return paymentView(p);
}
// Explicit, user-initiated allocation of a verified payment's unallocated balance (e.g. an advance).
export function allocate(paymentId, invoiceId, amount, user) {
  const p = findPayment(paymentId); if (!p) throw new Rule('Payment not found', 404);
  if (p.status !== 'Verified') throw new Rule('Only a verified payment can be allocated');
  const amt = r2(amount);
  const { unallocated } = paymentFigures(p);
  if (amt > unallocated + 0.004) throw new Rule(`${p.ref} has only ${rs(unallocated)} unallocated`, 409);
  const inv = findInvoice(invoiceId);
  checkAllocation(inv, amt, p.customerKey);
  const a = { id: uid('al_'), paymentId: p.id, invoiceId: inv.id, amount: amt, status: 'Active', by: userName(user), at: now(), activatedAt: now() };
  X().allocations.push(a);
  p.history.push({ at: now(), by: userName(user), action: `${rs(amt)} allocated to ${inv.number}` }); save();
  audit('payment.allocate', `${rs(amt)} from ${p.ref} allocated to invoice ${inv.number}`, user, { soNo: inv.soNo, invoiceId: inv.id, paymentId: p.id, type: 'allocation', id: a.id }, { after: { amount: amt } });
  return paymentView(p);
}
export function releaseAllocation(allocationId, reason, user) {
  const a = X().allocations.find((x) => x.id === allocationId); if (!a) throw new Rule('Allocation not found', 404);
  if (a.status !== 'Active') throw new Rule('Only an active allocation can be released');
  if (!reason) throw new Rule('A reason is required', 400);
  const inv = findInvoice(a.invoiceId); assertOpenOrder(inv.soNo);
  a.status = 'Reversed'; a.reversedAt = now(); a.reversedBy = userName(user); a.reverseReason = reason; save();
  audit('payment.allocation.release', `${rs(a.amount)} released from invoice ${inv.number} back to ${findPayment(a.paymentId).ref} – ${reason}`, user, { soNo: inv.soNo, invoiceId: inv.id, paymentId: a.paymentId, type: 'allocation', id: a.id }, { before: 'Active', after: 'Released', reason });
  return paymentView(findPayment(a.paymentId));
}
export function listPayments(f = {}) {
  let rows = X().payments.map(paymentView);
  if (f.customer) rows = rows.filter((p) => p.customerKey === f.customer);
  if (f.status) rows = rows.filter((p) => p.status === f.status);
  if (f.kind === 'advance') rows = rows.filter((p) => p.status === 'Verified' && p.unallocated > 0);
  if (f.from) rows = rows.filter((p) => p.paymentDate >= f.from);
  if (f.to) rows = rows.filter((p) => p.paymentDate <= f.to);
  return rows;
}

// ===========================================================================
// Credit notes & adjustments
// ===========================================================================
export function createAdjustment(body, user) {
  if (!M.ADJ_TYPES.includes(body.type)) throw new Rule('Unknown adjustment type', 400);
  const inv = findInvoice(body.invoiceId);
  if (!inv) throw new Rule('Adjustments must reference the invoice they adjust', 400);
  if (inv.state !== 'Issued') throw new Rule('Only an issued invoice can be adjusted');
  assertOpenOrder(inv.soNo);
  const amount = r2(body.amount);
  if (!(amount > 0)) throw new Rule('Amount must be greater than zero', 400);
  if (!body.reason) throw new Rule('Every adjustment needs a reason', 400);
  const adj = {
    id: uid('adj_'), number: `ADJ-${nextSeq('pay_adj')}`, type: body.type, invoiceId: inv.id, invoiceNumber: inv.number, soNo: inv.soNo, customer: inv.customer, customerKey: inv.customerKey,
    date: body.date || today(), amount, taxAdjustment: r2(body.taxAdjustment), documentNo: body.documentNo || '', reason: body.reason, fileIds: body.fileId ? [body.fileId] : [],
    status: 'Pending Approval', createdBy: userName(user), createdAt: now(), approvedBy: null, approvedAt: null,
  };
  X().adjustments.unshift(adj); save();
  audit('adjustment.create', `${adj.number}: ${adj.type} ${rs(amount)} on ${inv.number} – ${body.reason}`, user, { soNo: inv.soNo, invoiceId: inv.id, type: 'adjustment', id: adj.id }, { after: { type: adj.type, amount }, reason: body.reason });
  return adj;
}
export function decideAdjustment(id, decision, note, user) {
  const adj = findAdjustment(id); if (!adj) throw new Rule('Adjustment not found', 404);
  if (adj.status !== 'Pending Approval') throw new Rule('Adjustment is not pending approval');
  if (adj.createdBy === userName(user)) throw new Rule('The person who raised the adjustment cannot approve it (four-eyes rule)', 403);
  const inv = findInvoice(adj.invoiceId); assertOpenOrder(inv.soNo);
  if (decision === 'Approved' && adj.type !== 'Debit Adjustment') {
    const pending = r2(X().allocations.filter((a) => a.invoiceId === inv.id && a.status === 'Pending').reduce((s, a) => s + a.amount, 0));
    const room = r2(invoiceFigures(inv).outstanding - pending);
    if (adj.amount > room + 0.004) throw new Rule(`Approving this would take ${inv.number} below zero – only ${rs(room)} is outstanding (after payments pending verification)`, 409);
  }
  adj.status = decision === 'Approved' ? 'Approved' : 'Rejected'; adj.approvedBy = userName(user); adj.approvedAt = now(); adj.decisionNote = note || ''; save();
  audit('adjustment.decide', `${adj.number} ${adj.status.toLowerCase()} by ${userName(user)}${note ? ` – ${note}` : ''}`, user, { soNo: adj.soNo, invoiceId: adj.invoiceId, type: 'adjustment', id: adj.id }, { before: 'Pending Approval', after: adj.status, reason: note });
  return adj;
}

// ===========================================================================
// Follow-ups (nothing is ever sent automatically – these are records of human contact)
// ===========================================================================
export function createFollowUp(body, user) {
  const inv = body.invoiceId ? findInvoice(body.invoiceId) : null;
  if (!inv) throw new Rule('Select the invoice being followed up', 400);
  const fu = {
    id: uid('fu_'), number: `FU-${nextSeq('pay_fu')}`, invoiceId: inv.id, invoiceNumber: inv.number, soNo: inv.soNo, customer: inv.customer, customerKey: inv.customerKey,
    ownerId: body.ownerId || user.id, ownerName: db.users.find((u) => u.id === (body.ownerId || user.id))?.name || userName(user),
    contactPerson: body.contactPerson || '', contactNumber: body.contactNumber || '', nextFollowUpDate: body.nextFollowUpDate || today(), promisedDate: null, promisedAmount: null,
    status: 'Pending', interactions: [], createdBy: userName(user), createdAt: now(),
  };
  X().followUps.unshift(fu); save();
  audit('followup.create', `${fu.number} opened for invoice ${inv.number} (${inv.customer}), owner ${fu.ownerName}`, user, { soNo: inv.soNo, invoiceId: inv.id, type: 'followup', id: fu.id });
  return followUpView(fu);
}
export function logFollowUp(id, body, user) {
  const fu = findFollowUp(id); if (!fu) throw new Rule('Follow-up not found', 404);
  if (fu.status === 'Closed') throw new Rule('This follow-up is closed');
  if (body.status && !M.FOLLOWUP_STATUS.includes(body.status)) throw new Rule('Unknown status', 400);
  if (body.method && !M.FOLLOWUP_METHODS.includes(body.method)) throw new Rule('Unknown follow-up method', 400);
  if (body.status === 'Payment Promised' && !body.promisedDate) throw new Rule('Record the promised payment date', 400);
  if (body.status === 'Closed' && !body.response) throw new Rule('Record why the follow-up is being closed', 400);
  const before = fu.status;
  const entry = { at: now(), by: userName(user), date: body.date || today(), method: body.method || 'Phone Call', response: body.response || '', status: body.status || fu.status, promisedDate: body.promisedDate || null, promisedAmount: body.promisedAmount ? r2(body.promisedAmount) : null, nextFollowUpDate: body.nextFollowUpDate || null };
  fu.interactions.unshift(entry);
  fu.status = entry.status;
  if (entry.promisedDate) { fu.promisedDate = entry.promisedDate; fu.promisedAmount = entry.promisedAmount; }
  if (entry.nextFollowUpDate) fu.nextFollowUpDate = entry.nextFollowUpDate;
  if (body.contactPerson) fu.contactPerson = body.contactPerson;
  if (body.contactNumber) fu.contactNumber = body.contactNumber;
  save();
  audit('followup.update', `${fu.number}: ${entry.method} – ${entry.response || '(no response noted)'}${entry.promisedDate ? `; promised ${entry.promisedDate}` : ''}`, user, { soNo: fu.soNo, invoiceId: fu.invoiceId, type: 'followup', id: fu.id }, { before, after: fu.status });
  return followUpView(fu);
}
export function followUpView(fu) {
  const inv = findInvoice(fu.invoiceId);
  const fig = inv ? invoiceFigures(inv) : { outstanding: 0, status: '' };
  const t = today();
  return { ...fu, outstanding: fig.outstanding, invoiceStatus: fig.status, dueDate: inv?.dueDate, lastFollowUpDate: fu.interactions[0]?.date || null, overdue: fu.status !== 'Closed' && fu.nextFollowUpDate < t, dueToday: fu.status !== 'Closed' && fu.nextFollowUpDate === t, invoicePaid: fig.status === 'Fully Paid' };
}
export function listFollowUps() { return X().followUps.map(followUpView); }

// ===========================================================================
// Order closure – checklist derived from the other modules' records
// ===========================================================================
const shippedStates = ['Dispatched', 'In Transit', 'Delivered', 'Delivery Exception'];
export function orderLifecycle(soNo) {
  const so = salesOrder(soNo);
  const jobs = so.jobIds.map((id) => PS.getJob(id)).filter(Boolean);
  const q = QS.ensureQuality(); const Dd = DS.ensureDispatch();
  const perJob = jobs.map((j) => {
    const pkg = q.packages.find((p) => p.jobId === j.id) || null;
    const orders = Dd.orders.filter((o) => o.jobId === j.id && o.status !== 'Cancelled');
    const reports = q.reports.filter((r) => r.jobId === j.id);
    return {
      jobId: j.id, quantity: j.quantity, status: j.status, completed: /Production Completed|Handed to Quality/.test(j.status), completedOn: j.actualCompletionDate || null,
      qualityPackage: pkg ? { number: pkg.number, status: pkg.status } : null, qualityCleared: !!pkg && ['Approved for Submission', 'Submitted to Customer'].includes(pkg.status),
      qualityDocsSubmitted: (!!pkg && pkg.status === 'Submitted to Customer') || Dd.docPackages.some((d) => orders.some((o) => o.id === d.orderId) && d.status === 'Submitted'),
      approvedReports: reports.filter((r) => ['Approved', 'Ready for Submission', 'Submitted'].includes(r.status)).map((r) => r.number),
      pendingReports: reports.filter((r) => !['Approved', 'Ready for Submission', 'Submitted', 'Superseded'].includes(r.status)).map((r) => `${r.number} (${r.status})`),
      mtcs: q.mtcs.filter((m) => m.jobs.includes(j.id)).map((m) => ({ certNo: m.certNo, status: m.status })),
      dispatched: orders.filter((o) => shippedStates.includes(o.status)).reduce((n, o) => n + Number(o.quantity || 0), 0),
      delivered: orders.filter((o) => o.delivery?.approved).reduce((n, o) => n + Number(o.delivery.deliveredQty || 0), 0),
      exceptions: orders.filter((o) => o.status === 'Delivery Exception').map((o) => o.number),
      lastDispatchDate: orders.map((o) => o.dispatchDate).filter(Boolean).sort().at(-1) || null,
      dispatches: orders.map((o) => ({ id: o.id, number: o.number, status: o.status, quantity: o.quantity, dispatchDate: o.dispatchDate, challan: o.challan && !o.challan.cancelled ? o.challan.number : null, delivered: o.delivery?.deliveredQty ?? null })),
    };
  });
  const invoices = X().invoices.filter((i) => i.soNo === so.soNo).map(invoiceView);
  const live = invoices.filter((i) => !['Draft', 'Cancelled'].includes(i.state));
  const invoiced = r2(live.reduce((s, i) => s + i.total + i.debits - i.credits, 0));
  const received = r2(live.reduce((s, i) => s + i.allocated, 0));
  const outstanding = r2(live.reduce((s, i) => s + i.outstanding, 0));
  const overdue = r2(live.filter((i) => i.daysOverdue > 0).reduce((s, i) => s + i.outstanding, 0));
  const advances = r2(X().payments.filter((p) => p.soNo === so.soNo).map(paymentView).reduce((s, p) => s + p.unallocated, 0));
  const pendingAdj = X().adjustments.filter((a) => a.soNo === so.soNo && a.status === 'Pending Approval').map((a) => a.number);
  const openDisputes = live.filter((i) => i.disputed).map((i) => i.number);
  const escalated = X().followUps.filter((f) => f.soNo === so.soNo && ['Disputed', 'Escalated'].includes(f.status)).map((f) => f.number);
  const unverified = X().payments.filter((p) => p.soNo === so.soNo && ['Draft', 'Pending Verification'].includes(p.status)).map((p) => p.ref);
  const qty = so.confirmedQty || jobs.reduce((n, j) => n + j.quantity, 0);
  const made = perJob.filter((j) => j.completed).reduce((n, j) => n + j.quantity, 0);
  const dispatched = perJob.reduce((n, j) => n + j.dispatched, 0);
  const delivered = perJob.reduce((n, j) => n + j.delivered, 0);
  const retentionPct = so.retentionPct ?? X().settings.closure.defaultRetentionPct;
  const allowance = so.orderValue ? r2(so.orderValue * retentionPct / 100) : 0;
  const chk = (key, ok, detail) => ({ ...M.CHECKLIST.find((c) => c.key === key), ok, detail });
  const checklist = [
    chk('production', jobs.length > 0 && made >= qty, jobs.length ? `${made} of ${qty} unit(s) completed across ${jobs.length} job card(s)` : 'No job card exists for this order yet'),
    chk('quality', jobs.length > 0 && perJob.every((j) => j.qualityCleared), perJob.map((j) => `${j.jobId}: ${j.qualityPackage ? j.qualityPackage.status : 'no quality package'}`).join('; ') || '—'),
    chk('documents', jobs.length > 0 && perJob.every((j) => j.qualityDocsSubmitted), perJob.map((j) => `${j.jobId}: ${j.qualityDocsSubmitted ? 'submitted' : 'not submitted'}`).join('; ') || '—'),
    chk('dispatch', qty > 0 && dispatched >= qty, `${dispatched} of ${qty} dispatched`),
    chk('delivery', qty > 0 && delivered >= qty && !perJob.some((j) => j.exceptions.length), `${delivered} of ${qty} confirmed delivered${perJob.some((j) => j.exceptions.length) ? ` · open exception ${perJob.flatMap((j) => j.exceptions).join(', ')}` : ''}`),
    chk('invoices', so.orderValue ? invoiced >= so.orderValue - 0.5 : false, so.orderValue ? `${rs(invoiced)} invoiced of ${rs(so.orderValue)} order value` : 'Confirmed order value not recorded – cannot confirm invoicing is complete'),
    chk('payment', live.length > 0 && outstanding <= allowance + 0.004 && !unverified.length, `${rs(outstanding)} outstanding${allowance ? ` (allowed at closure: ${rs(allowance)} retention)` : ''}${unverified.length ? ` · unverified payment(s) ${unverified.join(', ')}` : ''}`),
    chk('disputes', !openDisputes.length && !pendingAdj.length && !escalated.length && !perJob.some((j) => j.exceptions.length), [openDisputes.length && `disputed: ${openDisputes.join(', ')}`, pendingAdj.length && `adjustments pending: ${pendingAdj.join(', ')}`, escalated.length && `follow-ups disputed/escalated: ${escalated.join(', ')}`, perJob.some((j) => j.exceptions.length) && 'delivery exception open'].filter(Boolean).join('; ') || 'None open'),
  ];
  const c = latestClosure(so.soNo);
  let status;
  if (c && ['Closed', 'Closed with Approved Exception', 'Pending Review'].includes(c.status)) status = c.status;
  else if (!jobs.length && !live.length) status = 'Open';
  else { const fail = checklist.find((x) => !x.ok); status = fail ? fail.awaiting : 'Ready for Closure'; }
  return {
    so, status, reopened: X().closures.some((x) => x.soNo === so.soNo && x.status === 'Reopened'), closure: c, closureHistory: X().closures.filter((x) => x.soNo === so.soNo),
    production: { jobs: perJob, orderedQty: qty, manufacturedQty: made, pendingQty: Math.max(0, qty - made), completedOn: perJob.map((j) => j.completedOn).filter(Boolean).sort().at(-1) || null },
    dispatch: { dispatched, delivered, pendingDelivery: Math.max(0, qty - delivered), lastDispatchDate: perJob.map((j) => j.lastDispatchDate).filter(Boolean).sort().at(-1) || null, exceptions: perJob.flatMap((j) => j.exceptions) },
    finance: { invoiced, invoiceCount: live.length, received, outstanding, overdue, advances, pendingInvoiceAmount: so.orderValue ? Math.max(0, r2(so.orderValue - invoiced)) : null, invoices },
    checklist,
  };
}
export function closureRegister() { return salesOrders().map((s) => { const l = orderLifecycle(s.soNo); return { soNo: s.soNo, customer: s.customer, customerKey: s.customerKey, ownerId: s.ownerId, orderDate: s.orderDate, orderValue: s.orderValue, status: l.status, reopened: l.reopened, checklist: Object.fromEntries(l.checklist.map((c) => [c.key, c.ok])), outstanding: l.finance.outstanding, invoiced: l.finance.invoiced, received: l.finance.received, closure: l.closure && ['Closed', 'Closed with Approved Exception'].includes(l.closure.status) ? { at: l.closure.approvedAt, by: l.closure.approvedBy, type: l.closure.status } : null, completedOn: l.production.completedOn, lastDispatchDate: l.dispatch.lastDispatchDate }; }); }
export function submitClosure(soNo, note, user) {
  const l = orderLifecycle(soNo);
  if (['Closed', 'Closed with Approved Exception', 'Pending Review'].includes(l.status)) throw new Rule(`Order is already ${l.status.toLowerCase()}`);
  const blocking = l.checklist.filter((c) => !c.ok && !c.waivable);
  if (blocking.length) throw new Rule(`Cannot submit for closure – ${blocking.map((c) => c.label.toLowerCase()).join(', ')} still pending (these cannot be waived)`, 409);
  const rec = { id: uid('cl_'), soNo: l.so.soNo, status: 'Pending Review', submittedBy: userName(user), submittedAt: now(), note: note || '', snapshot: l.checklist.map(({ key, ok, detail }) => ({ key, ok, detail })), exceptions: [], approvedBy: null, approvedAt: null };
  X().closures.unshift(rec); save();
  audit('closure.submit', `SO ${l.so.soNo} submitted for closure review${l.checklist.some((c) => !c.ok) ? ` with ${l.checklist.filter((c) => !c.ok).length} item(s) needing an exception` : ''}`, user, { soNo: l.so.soNo, type: 'closure', id: rec.id });
  return orderLifecycle(soNo);
}
export function decideClosure(soNo, body, user) {
  const rec = latestClosure(String(soNo).trim());
  if (!rec || rec.status !== 'Pending Review') throw new Rule('This order is not pending closure review');
  if (rec.submittedBy === userName(user)) throw new Rule('The person who submitted the order for closure cannot approve it (four-eyes rule)', 403);
  if (body.decision === 'Rejected') {
    if (!body.reason) throw new Rule('Give the reason for sending it back', 400);
    rec.status = 'Rejected'; rec.approvedBy = userName(user); rec.approvedAt = now(); rec.decisionNote = body.reason; save();
    audit('closure.reject', `Closure of SO ${rec.soNo} sent back – ${body.reason}`, user, { soNo: rec.soNo, type: 'closure', id: rec.id }, { reason: body.reason });
    return orderLifecycle(soNo);
  }
  // re-derive from live records – something may have changed since submission
  rec.status = 'Under decision';
  const l = orderLifecycle(soNo);
  const unmet = l.checklist.filter((c) => !c.ok);
  const blocking = unmet.filter((c) => !c.waivable);
  const reasons = body.exceptions || {};
  const missing = unmet.filter((c) => c.waivable && !String(reasons[c.key] || '').trim());
  if (blocking.length || missing.length) {
    rec.status = 'Pending Review'; save();
    if (blocking.length) throw new Rule(`Cannot close – ${blocking.map((c) => c.label.toLowerCase()).join(', ')} not met (cannot be waived)`, 409);
    throw new Rule(`Record an exception reason for: ${missing.map((c) => c.label.toLowerCase()).join(', ')}`, 400);
  }
  rec.exceptions = unmet.map((c) => ({ key: c.key, label: c.label, detail: c.detail, reason: String(reasons[c.key]).trim() }));
  rec.status = rec.exceptions.length ? 'Closed with Approved Exception' : 'Closed';
  rec.approvedBy = userName(user); rec.approvedAt = now(); rec.decisionNote = body.note || ''; rec.finalSnapshot = l.checklist.map(({ key, ok, detail }) => ({ key, ok, detail }));
  rec.financeAtClosure = { invoiced: l.finance.invoiced, received: l.finance.received, outstanding: l.finance.outstanding };
  save();
  audit('closure.approve', `SO ${rec.soNo} ${rec.status.toLowerCase()} by ${userName(user)}${rec.exceptions.length ? ` – exceptions: ${rec.exceptions.map((e) => `${e.label}: ${e.reason}`).join('; ')}` : ''}`, user, { soNo: rec.soNo, type: 'closure', id: rec.id }, { before: 'Pending Review', after: rec.status });
  return orderLifecycle(soNo);
}
export function reopenOrder(soNo, reason, user) {
  const rec = latestClosure(String(soNo).trim());
  if (!rec || !['Closed', 'Closed with Approved Exception'].includes(rec.status)) throw new Rule('Only a closed order can be reopened');
  if (!reason) throw new Rule('A reason is required to reopen an order', 400);
  const r = { id: uid('cl_'), soNo: rec.soNo, status: 'Reopened', submittedBy: userName(user), submittedAt: now(), note: reason, reopenedFrom: rec.id, approvedBy: userName(user), approvedAt: now(), exceptions: [] };
  X().closures.unshift(r); save();
  audit('closure.reopen', `SO ${rec.soNo} reopened – ${reason}`, user, { soNo: rec.soNo, type: 'closure', id: r.id }, { before: rec.status, after: 'Reopened', reason });
  return orderLifecycle(soNo);
}

// ===========================================================================
// Receivables, ageing, customer accounts, statements, dashboard
// ===========================================================================
export function ageingBucket(daysOverdue, buckets = X().settings.ageingBuckets) {
  if (daysOverdue <= 0) return 'Not Yet Due';
  let lo = 1;
  for (const b of buckets) { if (daysOverdue <= b) return `${lo}–${b} Days Overdue`; lo = b + 1; }
  return `More Than ${buckets.at(-1)} Days Overdue`;
}
export const bucketLabels = (buckets = X().settings.ageingBuckets) => ['Not Yet Due', ...buckets.map((b, i) => `${i ? buckets[i - 1] + 1 : 1}–${b} Days Overdue`), `More Than ${buckets.at(-1)} Days Overdue`];
const lastFollow = (invoiceId) => X().followUps.filter((f) => f.invoiceId === invoiceId).flatMap((f) => f.interactions.map((i) => i.date)).sort().at(-1) || null;
export function receivables(f = {}) {
  let rows = X().invoices.filter((i) => !['Draft', 'Cancelled'].includes(i.state)).map(invoiceView).filter((i) => i.outstanding > 0.004 || f.includePaid)
    .map((i) => ({ ...i, bucket: ageingBucket(i.daysOverdue), lastFollowUpDate: lastFollow(i.id) }));
  if (f.customer) rows = rows.filter((i) => i.customerKey === f.customer);
  if (f.soNo) rows = rows.filter((i) => i.soNo === f.soNo);
  if (f.status) rows = rows.filter((i) => i.status === f.status);
  if (f.bucket) rows = rows.filter((i) => i.bucket === f.bucket);
  if (f.min) rows = rows.filter((i) => i.outstanding >= Number(f.min));
  if (f.max) rows = rows.filter((i) => i.outstanding <= Number(f.max));
  if (f.dueFrom) rows = rows.filter((i) => i.dueDate >= f.dueFrom);
  if (f.dueTo) rows = rows.filter((i) => i.dueDate <= f.dueTo);
  return rows.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
}
export function ageing() {
  const labels = bucketLabels();
  const byCustomer = new Map();
  for (const r of receivables()) {
    const c = byCustomer.get(r.customerKey) || { customer: r.customer, customerKey: r.customerKey, total: 0, ...Object.fromEntries(labels.map((l) => [l, 0])) };
    c[r.bucket] = r2(c[r.bucket] + r.outstanding); c.total = r2(c.total + r.outstanding);
    byCustomer.set(r.customerKey, c);
  }
  const rows = [...byCustomer.values()];
  const totals = Object.fromEntries(['total', ...labels].map((k) => [k, r2(rows.reduce((s, r) => s + r[k], 0))]));
  return { labels, rows, totals };
}
export function customerAccount(key) {
  const c = customerProfile(key);
  const sos = salesOrders().filter((s) => s.customerKey === key);
  const invoices = X().invoices.filter((i) => i.customerKey === key).map(invoiceView);
  const live = invoices.filter((i) => !['Draft', 'Cancelled'].includes(i.state));
  const payments = X().payments.filter((p) => p.customerKey === key).map(paymentView);
  return {
    profile: c,
    summary: {
      totalOrderValue: r2(sos.reduce((s, o) => s + (o.orderValue || 0), 0)), ordersWithoutValue: sos.filter((o) => !o.orderValue).length,
      invoiced: r2(live.reduce((s, i) => s + i.total + i.debits - i.credits, 0)), received: r2(live.reduce((s, i) => s + i.allocated, 0)),
      outstanding: r2(live.reduce((s, i) => s + i.outstanding, 0)), overdue: r2(live.filter((i) => i.daysOverdue > 0).reduce((s, i) => s + i.outstanding, 0)),
      advances: r2(payments.reduce((s, p) => s + p.unallocated, 0)), openInvoices: live.filter((i) => i.outstanding > 0.004).length,
      creditLimitUsed: c.creditLimit ? r2(live.reduce((s, i) => s + i.outstanding, 0) / c.creditLimit * 100) : null,
    },
    salesOrders: sos.map((s) => ({ ...s, closureStatus: orderLifecycle(s.soNo).status })), invoices, payments,
    adjustments: X().adjustments.filter((a) => a.customerKey === key), followUps: X().followUps.filter((f) => f.customerKey === key).map(followUpView),
    closures: X().closures.filter((cl) => sos.some((s) => s.soNo === cl.soNo)),
  };
}
// Statement of account: running balance of invoices (debit) against verified receipts and approved credits.
export function statement(key, from, to) {
  const c = customerProfile(key);
  const lines = [];
  for (const i of X().invoices.filter((x) => x.customerKey === key && !['Draft', 'Cancelled'].includes(x.state))) lines.push({ date: i.invoiceDate, type: 'Invoice', ref: i.number, so: i.soNo, debit: i.total, credit: 0 });
  for (const a of X().adjustments.filter((x) => x.customerKey === key && x.status === 'Approved')) lines.push({ date: a.date, type: a.type, ref: `${a.number}${a.documentNo ? ` / ${a.documentNo}` : ''} (${a.invoiceNumber})`, so: a.soNo, debit: a.type === 'Debit Adjustment' ? a.amount : 0, credit: a.type === 'Debit Adjustment' ? 0 : a.amount });
  for (const p of X().payments.filter((x) => x.customerKey === key && ['Verified', 'Reversed'].includes(x.status))) {
    lines.push({ date: p.paymentDate, type: `Receipt (${p.mode})`, ref: `${p.ref}${p.transactionRef ? ` / ${p.transactionRef}` : ''}`, so: p.soNo, debit: 0, credit: p.amount });
    if (p.status === 'Reversed') lines.push({ date: p.reversedAt.slice(0, 10), type: 'Receipt reversed', ref: `${p.ref} – ${p.reverseReason}`, so: p.soNo, debit: p.amount, credit: 0 });
  }
  lines.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  let bal = 0, opening = 0;
  const out = [];
  for (const l of lines) {
    if (from && l.date < from) { opening = r2(opening + l.debit - l.credit); bal = opening; continue; }
    if (to && l.date > to) continue;
    bal = r2(bal + l.debit - l.credit); out.push({ ...l, balance: bal });
  }
  return { customer: c, from: from || null, to: to || null, opening, closing: bal, lines: out };
}
export function collections(period = 'month', count = 12) {
  const key = (d) => (period === 'day' ? d : period === 'year' ? d.slice(0, 4) : period === 'week' ? isoWeek(d) : d.slice(0, 7));
  const m = new Map();
  for (const p of X().payments.filter((x) => x.status === 'Verified')) m.set(key(p.paymentDate), r2((m.get(key(p.paymentDate)) || 0) + p.amount));
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-count).map(([label, amount]) => ({ label, amount }));
}
function isoWeek(d) {
  const t = new Date(`${d}T00:00:00Z`); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day + 3);
  const y = t.getUTCFullYear(); const first = new Date(Date.UTC(y, 0, 4));
  return `${y}-W${String(1 + Math.round(((t - first) / 864e5 - 3 + ((first.getUTCDay() + 6) % 7)) / 7)).padStart(2, '0')}`;
}
export function dashboard(f = {}) {
  const t = today();
  const inv = X().invoices.filter((i) => (!f.from || (i.invoiceDate || '') >= f.from) && (!f.to || (i.invoiceDate || '') <= f.to)).map(invoiceView);
  const live = inv.filter((i) => !['Draft', 'Cancelled'].includes(i.state));
  const sum = (rows, k) => r2(rows.reduce((s, x) => s + x[k], 0));
  const in7 = addDays(t, 7), in30 = addDays(t, 30);
  const open = live.filter((i) => i.outstanding > 0.004);
  const byStatus = Object.fromEntries(M.INVOICE_STATUS.map((s) => [s, { count: 0, value: 0 }]));
  for (const i of inv) { byStatus[i.status].count++; byStatus[i.status].value = r2(byStatus[i.status].value + i.total); }
  const topCust = new Map();
  for (const i of open) {
    const c = topCust.get(i.customerKey) || { customer: i.customer, customerKey: i.customerKey, invoices: 0, outstanding: 0, oldestOverdue: null, lastFollowUp: null };
    c.invoices++; c.outstanding = r2(c.outstanding + i.outstanding);
    if (i.daysOverdue > 0 && (!c.oldestOverdue || i.dueDate < c.oldestOverdue.dueDate)) c.oldestOverdue = { number: i.number, dueDate: i.dueDate, days: i.daysOverdue };
    const lf = lastFollow(i.id); if (lf && (!c.lastFollowUp || lf > c.lastFollowUp)) c.lastFollowUp = lf;
    topCust.set(i.customerKey, c);
  }
  const reg = closureRegister();
  return {
    kpis: {
      invoiced: r2(live.reduce((s, i) => s + i.total + i.debits - i.credits, 0)), received: sum(live, 'allocated'), outstanding: sum(open, 'outstanding'),
      overdue: sum(open.filter((i) => i.daysOverdue > 0), 'outstanding'), dueThisWeek: sum(open.filter((i) => i.dueDate >= t && i.dueDate <= in7), 'outstanding'),
      due30: sum(open.filter((i) => i.dueDate >= t && i.dueDate <= in30), 'outstanding'), partiallyPaid: live.filter((i) => i.partiallyPaid).length, unpaid: open.filter((i) => i.allocated === 0).length,
      awaitingClosure: reg.filter((r) => ['Ready for Closure', 'Pending Review'].includes(r.status)).length, advances: r2(X().payments.map(paymentFigures).reduce((s, p) => s + p.unallocated, 0)),
      pendingVerification: X().payments.filter((p) => p.status === 'Pending Verification').length,
    },
    byStatus, topCustomers: [...topCust.values()].sort((a, b) => b.outstanding - a.outstanding).slice(0, 8),
    upcoming: open.filter((i) => i.dueDate >= t).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 10).map((i) => ({ id: i.id, customer: i.customer, number: i.number, invoiceDate: i.invoiceDate, dueDate: i.dueDate, outstanding: i.outstanding, status: i.status })),
    recentPayments: X().payments.slice(0, 10).map((p) => ({ id: p.id, ref: p.ref, customer: p.customer, invoices: X().allocations.filter((a) => a.paymentId === p.id && a.status !== 'Void').map((a) => findInvoice(a.invoiceId)?.number).join(', '), paymentDate: p.paymentDate, amount: p.amount, mode: p.mode, recordedBy: p.recordedBy, status: p.status })),
    trend: collections(f.period || 'month'),
    reminders: reminders(),
  };
}
// In-app reminders only – nothing is emailed or messaged.
export function reminders() {
  const t = today(), ahead = addDays(t, X().settings.reminderDaysAhead);
  const live = X().invoices.filter((i) => i.state === 'Issued').map(invoiceView).filter((i) => i.outstanding > 0.004);
  const fus = listFollowUps().filter((f) => f.status !== 'Closed');
  return [
    ...live.filter((i) => i.dueDate >= t && i.dueDate <= ahead).map((i) => ({ kind: 'Due soon', text: `${i.number} · ${i.customer} – ${rs(i.outstanding)} due ${i.dueDate}`, invoiceId: i.id })),
    ...live.filter((i) => i.daysOverdue > 0).map((i) => ({ kind: 'Overdue', text: `${i.number} · ${i.customer} – ${rs(i.outstanding)}, ${i.daysOverdue} day(s) overdue`, invoiceId: i.id })),
    ...fus.filter((f) => f.promisedDate && f.promisedDate <= t && !f.invoicePaid).map((f) => ({ kind: 'Promise due', text: `${f.number} · ${f.customer} promised payment by ${f.promisedDate}`, followUpId: f.id })),
    ...fus.filter((f) => f.nextFollowUpDate <= t).map((f) => ({ kind: f.nextFollowUpDate === t ? 'Follow-up today' : 'Follow-up overdue', text: `${f.number} · ${f.customer} (${f.ownerName})`, followUpId: f.id })),
  ];
}

// ===========================================================================
// Reports – every report is rows + columns, so one CSV/print path serves all
// ===========================================================================
const money = (k, l) => ({ key: k, label: l, money: true });
const col = (k, l) => ({ key: k, label: l });
export const REPORTS = {
  invoices: 'Customer Invoice Register', collections: 'Payment Collection Report', outstanding: 'Outstanding Receivables Report', customerOutstanding: 'Customer-wise Outstanding Report',
  ageing: 'Invoice Ageing Report', overdue: 'Overdue Invoice Report', upcoming: 'Upcoming Payments Report', partial: 'Partial Payment Report', advances: 'Advance Payment Report',
  allocations: 'Payment Allocation Report', statement: 'Customer Statement of Account', followups: 'Payment Follow-up Report', promises: 'Promised Payment Report',
  adjustments: 'Credit Note and Adjustment Report', soFinance: 'Sales Order-wise Financial Summary', closure: 'Order Closure Report', closed: 'Closed Orders Report',
  soOutstanding: 'Orders with Outstanding Balances', soPending: 'Orders with Pending Operational Requirements',
};
export function report(type, f = {}) {
  const inRange = (d) => (!f.from || (d || '') >= f.from) && (!f.to || (d || '') <= f.to);
  const byCust = (r) => !f.customer || r.customerKey === f.customer;
  const bySo = (r) => !f.soNo || r.soNo === f.soNo;
  const t = today();
  const invCols = [col('number', 'Invoice'), col('invoiceDate', 'Date'), col('customer', 'Customer'), col('soNo', 'Sales Order'), col('dueDate', 'Due'), money('total', 'Invoice Amount'), money('allocated', 'Received'), money('credits', 'Credits'), money('outstanding', 'Outstanding'), col('daysOverdue', 'Days Overdue'), col('status', 'Status')];
  const invs = () => listInvoices({ ...f, from: undefined, to: undefined }).filter((i) => inRange(i.invoiceDate) && (!f.status || i.status === f.status));
  switch (type) {
    case 'invoices': return { columns: invCols, rows: invs() };
    case 'collections': return { columns: [col('ref', 'Receipt'), col('paymentDate', 'Date'), col('customer', 'Customer'), col('soNo', 'Sales Order'), col('mode', 'Mode'), col('transactionRef', 'Reference'), money('amount', 'Amount'), money('allocated', 'Allocated'), money('unallocated', 'Unallocated'), col('status', 'Status'), col('verifiedBy', 'Verified by')], rows: listPayments({ customer: f.customer }).filter((p) => inRange(p.paymentDate) && (!f.status || p.status === f.status) && bySo(p)) };
    case 'outstanding': return { columns: [...invCols, col('bucket', 'Ageing'), col('lastFollowUpDate', 'Last Follow-up')], rows: receivables(f).filter((r) => inRange(r.invoiceDate)) };
    case 'customerOutstanding': return { columns: [col('customer', 'Customer'), money('invoiced', 'Invoiced'), money('received', 'Received'), money('outstanding', 'Outstanding'), money('overdue', 'Overdue'), col('openInvoices', 'Open Invoices'), col('oldest', 'Oldest Outstanding')], rows: customers().filter(byCust).map((c) => { const a = customerAccount(c.key); const oldest = a.invoices.filter((i) => i.outstanding > 0.004 && i.dueDate).sort((x, y) => x.dueDate.localeCompare(y.dueDate))[0]; return { customer: c.name, customerKey: c.key, ...a.summary, oldest: oldest ? `${oldest.number} (due ${oldest.dueDate})` : '' }; }).filter((r) => r.invoiced > 0) };
    case 'ageing': { const a = ageing(); return { columns: [col('customer', 'Customer'), ...a.labels.map((l) => money(l, l)), money('total', 'Total')], rows: [...a.rows.filter(byCust), { customer: 'Total', ...a.totals }] }; }
    case 'overdue': return { columns: [...invCols, col('bucket', 'Ageing')], rows: receivables(f).filter((r) => r.daysOverdue > 0) };
    case 'upcoming': return { columns: invCols, rows: receivables(f).filter((r) => r.dueDate >= t && r.dueDate <= (f.to || addDays(t, 30))) };
    case 'partial': return { columns: invCols, rows: invs().filter((i) => i.partiallyPaid) };
    case 'advances': return { columns: [col('ref', 'Receipt'), col('paymentDate', 'Date'), col('customer', 'Customer'), col('soNo', 'Sales Order'), money('amount', 'Amount'), money('allocated', 'Allocated'), money('unallocated', 'Unallocated'), col('transactionRef', 'Reference')], rows: listPayments({ customer: f.customer }).filter((p) => p.status === 'Verified' && p.unallocated > 0 && inRange(p.paymentDate)) };
    case 'allocations': return { columns: [col('at', 'Recorded'), col('paymentRef', 'Receipt'), col('invoiceNumber', 'Invoice'), col('customer', 'Customer'), col('soNo', 'Sales Order'), money('amount', 'Amount'), col('status', 'Status'), col('by', 'By')], rows: X().allocations.filter((a) => a.status !== 'Void').map((a) => { const i = findInvoice(a.invoiceId), p = findPayment(a.paymentId); return { ...a, at: a.at.slice(0, 10), paymentRef: p?.ref, invoiceNumber: i?.number, customer: i?.customer, customerKey: i?.customerKey, soNo: i?.soNo }; }).filter((a) => byCust(a) && bySo(a) && inRange(a.at)) };
    case 'statement': { if (!f.customer) throw new Rule('Select a customer for the statement', 400); const s = statement(f.customer, f.from, f.to); return { columns: [col('date', 'Date'), col('type', 'Type'), col('ref', 'Reference'), col('so', 'Sales Order'), money('debit', 'Debit'), money('credit', 'Credit'), money('balance', 'Balance')], rows: [{ date: f.from || '', type: 'Opening balance', ref: '', so: '', debit: '', credit: '', balance: s.opening }, ...s.lines, { date: f.to || t, type: 'Closing balance', ref: '', so: '', debit: '', credit: '', balance: s.closing }], meta: s };
    }
    case 'followups': return { columns: [col('number', 'Follow-up'), col('customer', 'Customer'), col('invoiceNumber', 'Invoice'), money('outstanding', 'Outstanding'), col('ownerName', 'Owner'), col('status', 'Status'), col('lastFollowUpDate', 'Last Contact'), col('nextFollowUpDate', 'Next'), col('promisedDate', 'Promised')], rows: listFollowUps().filter((x) => byCust(x) && bySo(x) && (!f.status || x.status === f.status)) };
    case 'promises': return { columns: [col('number', 'Follow-up'), col('customer', 'Customer'), col('invoiceNumber', 'Invoice'), col('promisedDate', 'Promised Date'), money('promisedAmount', 'Promised Amount'), money('outstanding', 'Outstanding Now'), col('status', 'Status')], rows: listFollowUps().filter((x) => x.promisedDate && byCust(x) && inRange(x.promisedDate)) };
    case 'adjustments': return { columns: [col('number', 'Adjustment'), col('date', 'Date'), col('type', 'Type'), col('documentNo', 'Document No.'), col('customer', 'Customer'), col('invoiceNumber', 'Invoice'), money('amount', 'Amount'), col('reason', 'Reason'), col('status', 'Status'), col('approvedBy', 'Decided by')], rows: X().adjustments.filter((a) => byCust(a) && bySo(a) && inRange(a.date)) };
    case 'soFinance': case 'closure': case 'closed': case 'soOutstanding': case 'soPending': {
      let rows = closureRegister().filter((r) => byCust(r) && bySo(r));
      if (type === 'closed') rows = rows.filter((r) => r.closure && inRange(r.closure.at?.slice(0, 10)));
      if (type === 'soOutstanding') rows = rows.filter((r) => r.outstanding > 0.004);
      if (type === 'soPending') rows = rows.filter((r) => !r.closure && ['production', 'quality', 'documents', 'dispatch', 'delivery'].some((k) => !r.checklist[k]));
      const yes = (k) => (r) => (r.checklist[k] ? 'Done' : 'Pending');
      rows = rows.map((r) => ({ ...r, production: yes('production')(r), quality: yes('quality')(r), dispatch: yes('dispatch')(r), delivery: yes('delivery')(r), invoicesOk: yes('invoices')(r), paymentOk: yes('payment')(r), closedOn: r.closure?.at?.slice(0, 10) || '', closedBy: r.closure?.by || '', closureType: r.closure?.type || '' }));
      const base = [col('soNo', 'Sales Order'), col('customer', 'Customer'), col('orderDate', 'Order Date'), money('orderValue', 'Order Value'), money('invoiced', 'Invoiced'), money('received', 'Received'), money('outstanding', 'Outstanding')];
      const ops = [col('production', 'Production'), col('quality', 'Quality'), col('dispatch', 'Dispatch'), col('delivery', 'Delivery'), col('invoicesOk', 'Invoices'), col('paymentOk', 'Payment'), col('status', 'Closure Status')];
      const cl = [col('completedOn', 'Production Completed'), col('lastDispatchDate', 'Final Dispatch'), col('closedOn', 'Closed On'), col('closedBy', 'Closed By'), col('closureType', 'Closure Type')];
      return { columns: type === 'closed' ? [...base, ...cl] : type === 'soFinance' ? [...base, col('status', 'Closure Status')] : [...base, ...ops], rows };
    }
    default: throw new Rule('Unknown report', 404);
  }
}
export function toCsv({ columns, rows }) {
  const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + [columns.map((c) => cell(c.label)).join(','), ...rows.map((r) => columns.map((c) => cell(r[c.key])).join(','))].join('\r\n');
}

// Clean seam for a future accounting system: a neutral export of invoices, receipts and allocations.
// No accounting product is assumed; an adapter can read this, or an authorised import can feed records in.
export function accountingExport() {
  return {
    format: 'shivam-cast.receivables.v1', exportedAt: now(),
    invoices: X().invoices.filter((i) => i.state !== 'Draft').map((i) => ({ number: i.number, date: i.invoiceDate, soNo: i.soNo, customer: i.customer, gstin: i.customerGstin, taxable: i.taxable, cgst: i.cgst, sgst: i.sgst, igst: i.igst, otherCharges: i.otherCharges, total: i.total, state: i.state, dueDate: i.dueDate })),
    receipts: X().payments.filter((p) => ['Verified', 'Reversed'].includes(p.status)).map((p) => ({ ref: p.ref, date: p.paymentDate, customer: p.customer, amount: p.amount, mode: p.mode, transactionRef: p.transactionRef, status: p.status })),
    allocations: X().allocations.filter((a) => ['Active', 'Reversed'].includes(a.status)).map((a) => ({ receipt: findPayment(a.paymentId)?.ref, invoice: findInvoice(a.invoiceId)?.number, amount: a.amount, status: a.status })),
    adjustments: X().adjustments.filter((a) => a.status === 'Approved').map((a) => ({ number: a.number, documentNo: a.documentNo, type: a.type, invoice: a.invoiceNumber, amount: a.amount, date: a.date })),
  };
}
