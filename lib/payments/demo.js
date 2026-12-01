// Demo data for Payment Tracking & Order Closure – FICTIONAL customers, invoice numbers and amounts.
// Operational state (production, quality, dispatch, delivery) is created through those modules' own
// service functions, never written directly, so the closure checklist reads genuine records.
import { db, save, uid, hashPassword } from '../store.js';
import * as PS from '../production/service.js';
import * as QS from '../quality/service.js';
import * as DSV from '../dispatch/service.js';
import { clearJobForDispatch } from '../dispatch/demo.js';
import * as M from './model.js';
import * as S from './service.js';

export const PAYMENT_USERS = [
  { name: 'Deepa Menon', email: 'deepa.menon@shivamcast.demo', role: 'accounts_executive' },
  { name: 'Harish Agarwal', email: 'harish.agarwal@shivamcast.demo', role: 'accounts_manager' },
  { name: 'Sanjay Kapoor', email: 'sanjay.kapoor@shivamcast.demo', role: 'sales_manager' },
  { name: 'Meera Pillai', email: 'meera.pillai@shivamcast.demo', role: 'closure_approver' },
];
export function ensurePaymentUsers() {
  let added = false;
  for (const u of PAYMENT_USERS) if (!db.users.some((x) => x.email === u.email)) { db.users.push({ id: uid('usr_'), ...u, salespersonId: null, password: hashPassword('shivam123') }); added = true; }
  if (added) save();
}
const user = (email) => db.users.find((u) => u.email === email);
const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
// GST demo split: intra-state 9% + 9%
const gst = (subtotal) => ({ subtotal, discount: 0, cgst: Math.round(subtotal * 0.09), sgst: Math.round(subtotal * 0.09), igst: 0, otherCharges: 0 });

export async function seedPaymentsDemo() {
  ensurePaymentUsers();
  const X = M.ensurePayments();
  if (X.invoices.length || X.payments.length) return;
  const ae = user('deepa.menon@shivamcast.demo'), am = user('harish.agarwal@shivamcast.demo'), sm = user('sanjay.kapoor@shivamcast.demo'), ca = user('meera.pillai@shivamcast.demo');
  const prodMgr = user('ramesh.iyer@shivamcast.demo'), insp = user('anita.desai@shivamcast.demo'), qm = user('vikas.rao@shivamcast.demo');
  const dm = user('alok.bhatt@shivamcast.demo'), de = user('reena.kulkarni@shivamcast.demo'), ps = user('faisal.khan@shivamcast.demo');
  if (!prodMgr || !qm || !dm) return; // other modules' demo users not seeded yet

  // ---- Order A: fully made, cleared, shipped and delivered – walks the whole finance flow to closure-ready
  const job = PS.importedJob({ soNo: 'SO-2611-102', customer: 'Mahanadi Thermal Power Ltd (demo)', partDescription: 'METALLIC EXPANSION BELLOW, SIZE- 200NB X 300 MML', quantity: 2, deliveryDatePO: d(-5), committedDate: d(-8), drawingNo: 'SC-4201-007', drawingRev: '0', qapNo: '11201-00', drawingApprovalDate: d(-60), specialInstructions: [], drawingApproved: true, issueDate: d(-55) }, prodMgr);
  clearJobForDispatch(job, insp, qm, prodMgr);
  const rq = DSV.createRequest({ jobId: job.id, qty: 2, deliveryAddress: 'Unit 3, Talcher, Odisha 759100', destination: 'Talcher' }, de);
  DSV.submitRequest(rq.id, de); DSV.decideRequest(rq.id, 'Approved', '', dm);
  const pk = DSV.createPacking({ requestId: rq.id, packedQty: 2, packages: [{ type: 'Wooden Box', count: 1, dimensions: '900x500x500 mm', grossWeight: 140, netWeight: 120, serialNos: job.serials.map((s) => s.sn).join(', ') }] }, ps);
  DSV.verifyPacking(pk.id, dm);
  const od = DSV.createOrder({ requestId: rq.id }, de);
  DSV.planOrder(od.id, { dispatchDate: d(-40), vehicleNumber: 'OD-02-AK-5521', expectedDeliveryDate: d(-36) }, de);
  DSV.decideOrder(od.id, 'Approved', '', dm);
  DSV.generateChallan(od.id, { date: d(-40) }, de);
  DSV.recordEway(od.id, { status: 'Not Required', remarks: 'Recorded for demo' }, de);
  DSV.updateShipment(od.id, { status: 'Dispatched', lrNumber: 'LR-77310' }, de);
  DSV.recordDelivery(od.id, { deliveryDate: d(-36), deliveredQty: 2, receivedBy: 'Stores, Talcher' }, de);
  DSV.approveDelivery(od.id, dm);
  DSV.updateDocPackage(od.id, { selected: ['delivery_challan', 'packing_list', 'dimensional', 'final', 'mtc'] }, de);
  DSV.approveDocPackage(od.id, qm);
  DSV.submitDocPackage(od.id, { date: d(-36), recipient: 'qa@mahanadi.demo' }, de);
  const pkgQ = QS.ensureQuality().packages.find((p) => p.jobId === job.id);
  if (pkgQ) QS.packageAction(pkgQ, 'submitted', { date: d(-36), recipient: 'qa@mahanadi.demo' }, qm);

  S.setOrderTerms('SO-2611-102', { orderValue: 590000, customerPoRef: 'MTPL/PO/2611/0418', creditDays: 30, paymentTerms: '30 days from invoice', retentionPct: 0 }, sm);
  const invA = S.createInvoice({ soNo: 'SO-2611-102', number: 'SC/26-27/0412', invoiceDate: d(-40), ...gst(500000), dispatchIds: [od.id], customerGstin: '21AACCM4521K1Z3' }, ae);
  S.issueInvoice(invA.id, ae);
  const pay = (amt, days, ref, allocs) => { const p = S.recordPayment({ customerKey: invA.customerKey, amount: amt, paymentDate: d(days), mode: 'NEFT', transactionRef: ref, receivedInto: 'Current Account – primary', allocations: allocs }, ae); S.verifyPayment(p.id, am); return p; };
  pay(200000, -25, 'UTR-SBIN226118803', [{ invoiceId: invA.id, amount: 200000 }]);
  pay(200000, -12, 'UTR-SBIN226133170', [{ invoiceId: invA.id, amount: 200000 }]);
  pay(190000, -3, 'UTR-SBIN226141952', [{ invoiceId: invA.id, amount: 190000 }]);
  S.updateCustomer(invA.customerKey, { gstin: '21AACCM4521K1Z3', billingAddress: 'Unit 3, Talcher, Angul, Odisha 759100', creditDays: 30, paymentTerms: '30 days', creditLimit: 2500000 }, am);

  // ---- Order B: SO-2611-090 (from the Dispatch demo – 6 of 10 delivered). Part-invoiced, part-paid, follow-up running.
  const so090 = S.salesOrders().find((s) => s.soNo === 'SO-2611-090');
  if (so090) {
    S.setOrderTerms('SO-2611-090', { orderValue: 1770000, customerPoRef: 'DSPL/PO/7781', creditDays: 30, paymentTerms: '30 days from each invoice, 5% retention till commissioning', retentionPct: 5 }, sm);
    const dOrder = (db.dispatch?.orders || []).find((o) => o.soNo === 'SO-2611-090' && o.status === 'Delivered');
    const invB = S.createInvoice({ soNo: 'SO-2611-090', number: 'SC/26-27/0388', invoiceDate: d(-45), ...gst(900000), dispatchIds: dOrder ? [dOrder.id] : [] }, ae);
    S.issueInvoice(invB.id, ae);
    const pB = S.recordPayment({ customerKey: invB.customerKey, amount: 400000, paymentDate: d(-20), mode: 'RTGS', transactionRef: 'UTR-HDFC226120044', allocations: [{ invoiceId: invB.id, amount: 400000 }] }, ae);
    S.verifyPayment(pB.id, am);
    const fu = S.createFollowUp({ invoiceId: invB.id, contactPerson: 'Mr. R. Deshpande (Accounts)', contactNumber: '+91 98230 00111', nextFollowUpDate: d(-2) }, sm);
    S.logFollowUp(fu.id, { date: d(-9), method: 'Phone Call', response: 'Balance under internal approval at customer', status: 'Awaiting Customer Response', nextFollowUpDate: d(-2) }, sm);
    S.logFollowUp(fu.id, { date: d(-2), method: 'Email', response: 'Customer confirmed release next week', status: 'Payment Promised', promisedDate: d(5), promisedAmount: 662000, nextFollowUpDate: d(6) }, sm);
    // a receipt recorded but not yet verified – does NOT reduce the outstanding until an Accounts Manager verifies it
    S.recordPayment({ customerKey: invB.customerKey, amount: 150000, paymentDate: d(-1), mode: 'Cheque', chequeNo: '004417', bankName: 'HDFC Bank', allocations: [{ invoiceId: invB.id, amount: 150000 }] }, ae);
  }

  // ---- Order C: SO-2611-095 – goods not yet cleared; customer paid an advance which stays unallocated
  const so095 = S.salesOrders().find((s) => s.soNo === 'SO-2611-095');
  if (so095) {
    S.setOrderTerms('SO-2611-095', { orderValue: 420000, customerPoRef: 'KCL-PO-1192', creditDays: 45, paymentTerms: '25% advance, balance 45 days' }, sm);
    const adv = S.recordPayment({ customerKey: so095.customerKey, soNo: 'SO-2611-095', amount: 105000, paymentDate: d(-15), mode: 'NEFT', transactionRef: 'UTR-ICIC226125510', remarks: '25% advance against PO KCL-PO-1192' }, ae);
    S.verifyPayment(adv.id, am);
  }
  save();
}
