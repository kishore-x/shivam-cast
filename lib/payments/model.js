// Payment Tracking & Order Closure – data model, RBAC, enums, settings, audit.
// Storage lives in db.payments. Sales orders and customers are NOT duplicated here: a sales order is
// read from Design projects / Production job cards by its number, a customer from the CRM account.
// This module only stores what no other module holds – invoice records, payments, allocations,
// adjustments, follow-ups, closure decisions, plus the order's commercial terms and the customer's
// finance-only fields (GSTIN, billing address, credit terms), each keyed to the existing record.
import { db, save, uid, now } from '../store.js';

export const PAY_ROLES = {
  accounts_executive: 'Accounts Executive',
  accounts_manager: 'Accounts Manager',
  sales_manager: 'Sales Manager',
  closure_approver: 'Closure Approver',
};

const P = (...r) => r;
const ACC = ['admin', 'accounts_executive', 'accounts_manager'];
const PERMS = {
  'view': P(...ACC, 'sales_manager', 'closure_approver', 'management', 'salesperson'),
  'view.all': P(...ACC, 'sales_manager', 'closure_approver', 'management'), // salesperson sees own customers only
  'invoice.create': P(...ACC),
  'invoice.issue': P(...ACC),
  'invoice.cancel': P('admin', 'accounts_manager'),
  'invoice.dispute': P(...ACC, 'sales_manager'),
  'payment.record': P(...ACC),
  'payment.verify': P('admin', 'accounts_manager'),
  'payment.reverse': P('admin', 'accounts_manager'),
  'payment.allocate': P(...ACC),
  'payment.duplicate.override': P('admin', 'accounts_manager'),
  'adjustment.create': P(...ACC),
  'adjustment.approve': P('admin', 'accounts_manager'),
  'followup.manage': P(...ACC, 'sales_manager', 'salesperson'),
  'terms.edit': P(...ACC, 'sales_manager'),
  'customer.edit': P(...ACC),
  'closure.initiate': P('admin', 'sales_manager', 'accounts_manager'),
  'closure.approve': P('admin', 'closure_approver'),
  'closure.reopen': P('admin', 'closure_approver'),
  'reports.view': P(...ACC, 'sales_manager', 'closure_approver', 'management'),
  'audit.view': P('admin', 'accounts_manager', 'management', 'closure_approver'),
  'config.edit': P('admin'),
};
export const can = (u, a) => !!u && (PERMS[a] || []).includes(u.role);
export const permissionsFor = (u) => Object.keys(PERMS).filter((a) => can(u, a));
export const PERM_MATRIX = PERMS;

export class Rule extends Error { constructor(msg, code = 409) { super(msg); this.code = code; } }

export const INVOICE_STATUS = ['Draft', 'Issued', 'Partially Paid', 'Fully Paid', 'Overdue', 'Cancelled', 'Disputed'];
export const INVOICE_TYPES = ['Tax Invoice', 'Proforma (reference only)', 'Export Invoice', 'Service Invoice', 'Other'];
export const PAYMENT_STATUS = ['Draft', 'Submitted', 'Pending Verification', 'Verified', 'Rejected', 'Reversed'];
export const PAYMENT_KINDS = ['Against invoice', 'Advance'];
export const ADJ_TYPES = ['Credit Note', 'Debit Adjustment', 'Approved Discount', 'Write-off'];
export const ADJ_STATUS = ['Pending Approval', 'Approved', 'Rejected'];
export const FOLLOWUP_METHODS = ['Phone Call', 'Email', 'WhatsApp', 'In-person Meeting', 'Other'];
export const FOLLOWUP_STATUS = ['Pending', 'Contacted', 'Awaiting Customer Response', 'Payment Promised', 'Payment Received', 'Disputed', 'Escalated', 'Closed'];
export const CLOSURE_STATUS = ['Open', 'In Progress', 'Awaiting Production', 'Awaiting Quality Clearance', 'Awaiting Dispatch', 'Awaiting Delivery Confirmation', 'Awaiting Invoice', 'Awaiting Payment', 'Pending Review', 'Ready for Closure', 'Closed', 'Closed with Approved Exception', 'Reopened'];
// Checklist items, in lifecycle order. `waivable` items may be closed over with an approved exception;
// production, quality and delivery never can (an order is not complete until the goods are).
export const CHECKLIST = [
  { key: 'production', label: 'Production completed', waivable: false, awaiting: 'Awaiting Production' },
  { key: 'quality', label: 'Required quality inspections approved', waivable: false, awaiting: 'Awaiting Quality Clearance' },
  { key: 'documents', label: 'Required customer documents submitted', waivable: true, awaiting: 'Awaiting Quality Clearance' },
  { key: 'dispatch', label: 'Dispatch completed', waivable: false, awaiting: 'Awaiting Dispatch' },
  { key: 'delivery', label: 'Delivery confirmation received', waivable: false, awaiting: 'Awaiting Delivery Confirmation' },
  { key: 'invoices', label: 'Required invoices recorded', waivable: true, awaiting: 'Awaiting Invoice' },
  { key: 'payment', label: 'Payment requirements satisfied', waivable: true, awaiting: 'Awaiting Payment' },
  { key: 'disputes', label: 'Disputes and exceptions resolved', waivable: true, awaiting: 'Pending Review' },
];

export const DEFAULT_SETTINGS = () => ({
  paymentModes: ['NEFT', 'RTGS', 'IMPS', 'UPI', 'Cheque', 'Bank Transfer', 'Cash', 'Other'],
  receivedInto: ['Current Account – primary', 'Cash'],
  ageingBuckets: [30, 60, 90], // Not yet due · 1–30 · 31–60 · 61–90 · >90
  defaultCreditDays: 30,
  reminderDaysAhead: 7,
  closure: { defaultRetentionPct: 0 }, // outstanding allowed at closure without an exception, as % of order value
  currency: 'INR',
});

export function ensurePayments() {
  if (!db.payments) {
    db.payments = { invoices: [], payments: [], allocations: [], adjustments: [], followUps: [], closures: [], orderTerms: {}, customers: {}, files: [], audit: [], settings: DEFAULT_SETTINGS() };
    save();
  }
  const X = db.payments;
  for (const k of ['invoices', 'payments', 'allocations', 'adjustments', 'followUps', 'closures', 'files', 'audit']) X[k] ||= [];
  X.orderTerms ||= {}; X.customers ||= {};
  X.settings = { ...DEFAULT_SETTINGS(), ...(X.settings || {}) };
  return X;
}
export const X = () => ensurePayments();

// One audit line per financial action, with before/after where a value changes.
export function audit(action, detail, user, ref = {}, change = null) {
  const e = { id: uid('pa_'), action, detail, by: user?.name || 'system', byId: user?.id || null, at: now(), soNo: ref.soNo || null, invoiceId: ref.invoiceId || null, paymentId: ref.paymentId || null, refType: ref.type || null, refId: ref.id || null, before: change?.before ?? null, after: change?.after ?? null, reason: change?.reason || null };
  X().audit.unshift(e);
  if (X().audit.length > 50000) X().audit.length = 50000;
  save();
  return e;
}

export const findInvoice = (id) => X().invoices.find((i) => i.id === id || i.number === id || i.ref === id);
export const findPayment = (id) => X().payments.find((p) => p.id === id || p.ref === id);
export const findAdjustment = (id) => X().adjustments.find((a) => a.id === id || a.number === id);
export const findFollowUp = (id) => X().followUps.find((f) => f.id === id || f.number === id);
