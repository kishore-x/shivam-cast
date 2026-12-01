// Payment Tracking & Order Closure – the spec's 27 acceptance scenarios plus the money rules behind them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, today, addDays } from './helpers.mjs';

let srv, ae, am, sm, ca, op, sp, admin;
const S = {}; // state shared across the ordered steps
const inv = async (id) => (await am.get(`payments/invoices/${id}`)).body;
const byNumber = async (n) => (await am.get('payments/invoices')).body.find((i) => i.number === n);

before(async () => {
  srv = await startServer();
  [ae, am, sm, ca, op, sp, admin] = await Promise.all(['ae', 'am', 'sm', 'ca', 'op', 'sp', 'admin'].map((w) => srv.login(w)));
});
after(() => srv?.stop());

test('1–2 fetch a sales order and its CRM customer', async () => {
  const sos = (await am.get('payments/orders')).body;
  S.so = sos.find((s) => s.soNo === 'SO-2611-090');
  assert.equal(S.so.orderValue, 1770000);
  assert.ok(S.so.jobIds.length);
  const cu = (await am.get(`payments/customers/${S.so.customerKey}`)).body;
  assert.ok(cu.profile.crmAccountId, 'customer is the CRM account, not a copy');
});

test('3, 5 manual invoice: draft → issued, linked to its SO and dispatch only', async () => {
  const dorders = (await admin.get('dispatch/orders')).body;
  const d090 = dorders.find((o) => o.soNo === 'SO-2611-090'); const d102 = dorders.find((o) => o.soNo === 'SO-2611-102');
  const wrong = await ae.post('payments/invoices', { soNo: 'SO-2611-090', subtotal: 100, dispatchIds: [d102.id] });
  assert.equal(wrong.status, 400);
  const draft = (await ae.post('payments/invoices', { soNo: 'SO-2611-090', number: 'T/0440', invoiceDate: today(), subtotal: 300000, cgst: 27000, sgst: 27000, dispatchIds: [d090.id] })).body;
  assert.equal(draft.state, 'Draft');
  const dash0 = (await am.get('payments/dashboard')).body.kpis.invoiced;
  const issued = (await ae.post(`payments/invoices/${draft.id}/issue`)).body;
  assert.equal(issued.state, 'Issued'); assert.equal(issued.total, 354000); assert.equal(issued.dueDate, addDays(30));
  assert.equal((await am.get('payments/dashboard')).body.kpis.invoiced, dash0 + 354000, 'counts only once issued');
  assert.equal(issued.dispatches[0].number, d090.number);
  S.inv440 = issued;
});

test('issued invoices are never edited; duplicate numbers refused', async () => {
  assert.equal((await ae.put(`payments/invoices/${S.inv440.id}`, { subtotal: 1 })).status, 409);
  const dup = (await ae.post('payments/invoices', { soNo: 'SO-2611-090', number: 'T/0440', invoiceDate: today(), subtotal: 10 })).body;
  assert.equal((await ae.post(`payments/invoices/${dup.id}/issue`)).status, 409);
  const noNumber = (await ae.post('payments/invoices', { soNo: 'SO-2611-090', subtotal: 10 })).body;
  assert.equal((await ae.post(`payments/invoices/${noNumber.id}/issue`)).status, 400, 'nothing is numbered for the user');
});

test('4 upload and view an invoice PDF; text suggestions are offered, never applied', async () => {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj 4 0 obj<</Length 99>>stream\nBT /F1 12 Tf 50 790 Td (Tax Invoice  Invoice No: T/0440  Grand Total: Rs. 3,54,000.00) Tj ET\nendstream endobj 5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
  const f = await ae.post('payments/files', { filename: 'T-0440.pdf', mime: 'application/pdf', data: pdf.toString('base64') });
  assert.equal(f.status, 201);
  assert.equal(f.body.suggestions.total, 354000);
  assert.equal((await ae.post(`payments/invoices/${S.inv440.id}/files`, { fileId: f.body.id })).status, 200);
  const view = await am.get(`payments/files/${f.body.id}`);
  assert.equal(view.status, 200); assert.equal(view.body.subarray(0, 4).toString(), '%PDF');
  assert.equal((await ae.post('payments/files', { filename: 'x.exe', data: Buffer.from('MZ....').toString('base64') })).status, 400);
});

test('only verified payments reduce outstanding; pending ones still hold their claim', async () => {
  S.i388 = await byNumber('SC/26-27/0388');
  assert.equal(S.i388.outstanding, 662000, 'the seeded ₹1,50,000 cheque awaiting verification is not counted');
  assert.equal(S.i388.allocatable, 512000, 'but it is not free to allocate either');
  const over = await ae.post('payments/payments', { customerKey: S.so.customerKey, amount: 600000, paymentDate: today(), mode: 'NEFT', transactionRef: 'T-OVER', allocations: [{ invoiceId: S.i388.id, amount: 600000 }] });
  assert.equal(over.status, 409);
});

test('8 one payment across two invoices; four-eyes verification', async () => {
  const p = (await ae.post('payments/payments', { customerKey: S.so.customerKey, amount: 500000, paymentDate: today(), mode: 'NEFT', transactionRef: 'T-MULTI', allocations: [{ invoiceId: S.i388.id, amount: 300000 }, { invoiceId: S.inv440.id, amount: 200000 }] })).body;
  assert.equal(p.status, 'Pending Verification');
  assert.equal((await ae.post(`payments/payments/${p.id}/verify`)).status, 403, 'accounts executive cannot verify');
  const own = (await am.post('payments/payments', { customerKey: S.so.customerKey, amount: 10, paymentDate: today(), mode: 'Cash' })).body;
  const self = await am.post(`payments/payments/${own.id}/verify`);
  assert.equal(self.status, 403); assert.match(self.body.error, /four-eyes/);
  await admin.post(`payments/payments/${own.id}/reject`, { reason: 'test entry' });
  assert.equal((await am.post(`payments/payments/${p.id}/verify`)).status, 200);
  assert.equal((await inv(S.i388.id)).outstanding, 362000);
  assert.equal((await inv(S.inv440.id)).outstanding, 154000);
  S.multi = p;
});

test('duplicate transaction reference needs a manager reason', async () => {
  const body = { customerKey: S.so.customerKey, amount: 1000, paymentDate: today(), mode: 'NEFT', transactionRef: 'T-MULTI' };
  assert.equal((await ae.post('payments/payments', body)).status, 409);
  assert.equal((await ae.post('payments/payments', { ...body, duplicateReason: 'x' })).status, 409, 'executive cannot override');
  const ok = await am.post('payments/payments', { ...body, duplicateReason: 'Customer split one UTR across two remittances – confirmed with bank' });
  assert.equal(ok.status, 201);
  await admin.post(`payments/payments/${ok.body.id}/reject`, { reason: 'test' });
});

test('future-dated payments refused', async () => {
  assert.equal((await ae.post('payments/payments', { customerKey: S.so.customerKey, amount: 5, paymentDate: addDays(2), mode: 'Cash' })).status, 400);
});

test('9–10 advance stays unallocated until a user allocates it; no over-allocation', async () => {
  const adv = (await ae.post('payments/payments', { customerKey: S.so.customerKey, soNo: 'SO-2611-090', amount: 100000, paymentDate: today(), mode: 'UPI', transactionRef: 'T-ADV' })).body;
  assert.equal(adv.kind, 'Advance');
  await am.post(`payments/payments/${adv.id}/verify`);
  assert.equal((await inv(S.inv440.id)).outstanding, 154000, 'advance does not touch any invoice by itself');
  assert.equal((await ae.post(`payments/payments/${adv.id}/allocate`, { invoiceId: S.inv440.id, amount: 150000 })).status, 409, 'cannot allocate more than the advance');
  const a = (await ae.post(`payments/payments/${adv.id}/allocate`, { invoiceId: S.inv440.id, amount: 100000 })).body;
  assert.equal(a.unallocated, 0);
  assert.equal((await inv(S.inv440.id)).outstanding, 54000);
});

test('6–7, 11 the spec example: ₹5,00,000 paid 2L + 1.5L + 1.5L', async () => {
  const i5 = (await ae.post('payments/invoices', { soNo: 'SO-2611-090', number: 'T/0441', invoiceDate: today(), subtotal: 500000 })).body;
  await ae.post(`payments/invoices/${i5.id}/issue`);
  let mid;
  for (const [amt, ref] of [[200000, 'T-E1'], [150000, 'T-E2'], [150000, 'T-E3']]) {
    const p = (await ae.post('payments/payments', { customerKey: S.so.customerKey, amount: amt, paymentDate: today(), mode: 'RTGS', transactionRef: ref, allocations: [{ invoiceId: i5.id, amount: amt }] })).body;
    await am.post(`payments/payments/${p.id}/verify`);
    if (ref === 'T-E2') mid = await inv(i5.id);
  }
  assert.equal(mid.status, 'Partially Paid'); assert.equal(mid.outstanding, 150000);
  const done = await inv(i5.id);
  assert.equal(done.status, 'Fully Paid'); assert.equal(done.outstanding, 0); assert.equal(done.allocated, 500000);
  assert.equal((await ae.post('payments/payments', { customerKey: S.so.customerKey, amount: 1, paymentDate: today(), mode: 'Cash', allocations: [{ invoiceId: i5.id, amount: 1 }] })).status, 409, 'nothing left to allocate');
});

test('12 reversal restores outstanding on every invoice the payment touched', async () => {
  assert.equal((await ae.post(`payments/payments/${S.multi.id}/reverse`, { reason: 'x' })).status, 403);
  assert.equal((await am.post(`payments/payments/${S.multi.id}/reverse`, {})).status, 400, 'reason required');
  assert.equal((await am.post(`payments/payments/${S.multi.id}/reverse`, { reason: 'Bank returned the transfer' })).status, 200);
  assert.equal((await inv(S.i388.id)).outstanding, 662000);
  assert.equal((await inv(S.inv440.id)).outstanding, 254000);
  assert.equal((await am.post(`payments/invoices/${S.inv440.id}/cancel`, { reason: 'test' })).status, 409, 'allocations must be released first');
});

test('credit note: separate record, approved by someone else, never changes the invoice amount', async () => {
  const cn = (await ae.post('payments/adjustments', { type: 'Credit Note', invoiceId: S.i388.id, amount: 12000, reason: 'Short supply', documentNo: 'CN/014' })).body;
  assert.equal((await ae.post(`payments/adjustments/${cn.id}/decide`, { decision: 'Approved' })).status, 403);
  assert.equal((await ae.post('payments/adjustments', { type: 'Credit Note', invoiceId: S.i388.id, amount: 1 })).status, 400, 'reason required');
  assert.equal((await am.post(`payments/adjustments/${cn.id}/decide`, { decision: 'Approved' })).status, 200);
  const i = await inv(S.i388.id);
  assert.equal(i.total, 1062000); assert.equal(i.credits, 12000); assert.equal(i.outstanding, 650000);
  const big = (await ae.post('payments/adjustments', { type: 'Write-off', invoiceId: S.i388.id, amount: 9e6, reason: 'too much' })).body;
  assert.equal((await am.post(`payments/adjustments/${big.id}/decide`, { decision: 'Approved' })).status, 409, 'cannot push outstanding below zero');
  await am.post(`payments/adjustments/${big.id}/decide`, { decision: 'Rejected' });
});

test('13–15 follow-up: record contact, promised date required for a promise', async () => {
  const fu = (await sm.post('payments/followups', { invoiceId: S.i388.id, nextFollowUpDate: today() })).body;
  assert.equal((await sm.post(`payments/followups/${fu.id}/log`, { status: 'Payment Promised', response: 'x' })).status, 400);
  const logged = (await sm.post(`payments/followups/${fu.id}/log`, { method: 'Phone Call', response: 'Will pay after month-end', status: 'Payment Promised', promisedDate: addDays(7), promisedAmount: 300000, nextFollowUpDate: addDays(8) })).body;
  assert.equal(logged.promisedDate, addDays(7)); assert.equal(logged.interactions.length, 1);
});

test('16–17 statement balances to outstanding minus advances; ageing buckets', async () => {
  const st = (await am.get(`payments/customers/${S.so.customerKey}/statement`)).body;
  const acct = (await am.get(`payments/customers/${S.so.customerKey}`)).body.summary;
  assert.ok(Math.abs(st.closing - (acct.outstanding - acct.advances)) < 0.01);
  const csv = await am.get(`payments/customers/${S.so.customerKey}/statement?format=csv`);
  assert.match(csv.body.toString(), /Closing balance/);
  const ag = (await am.get('payments/ageing')).body;
  assert.equal(ag.labels.length, 5); assert.ok(ag.totals['1–30 Days Overdue'] > 0);
});

test('18–22 lifecycle read from Production/Quality/Dispatch; incomplete orders cannot be closed', async () => {
  const l = (await ca.get('payments/orders/SO-2611-090')).body;
  assert.equal(l.production.manufacturedQty, 10);
  assert.equal(l.dispatch.dispatched, 6); assert.equal(l.dispatch.delivered, 6);
  assert.equal(l.checklist.length, 8);
  assert.equal(l.checklist.find((c) => c.key === 'delivery').ok, false);
  const r = await sm.post('payments/closure/SO-2611-090/submit', {});
  assert.equal(r.status, 409); assert.match(r.body.error, /cannot be waived/);
});

test('23–25 exception closure, read-only when closed, reopen, clean close', async () => {
  const i102 = (await am.get('payments/invoices')).body.find((i) => i.soNo === 'SO-2611-102');
  const dbt = (await ae.post('payments/adjustments', { type: 'Debit Adjustment', invoiceId: i102.id, amount: 8500, reason: 'Freight re-delivery' })).body;
  await am.post(`payments/adjustments/${dbt.id}/decide`, { decision: 'Approved' });
  assert.equal((await sm.post('payments/closure/SO-2611-102/submit', {})).status, 200);
  assert.equal((await sm.post('payments/closure/SO-2611-102/decide', { decision: 'Approved' })).status, 403, 'sales manager is not a closure approver');
  assert.equal((await ca.post('payments/closure/SO-2611-102/decide', { decision: 'Approved' })).status, 400, 'exception reason required');
  const closed = (await ca.post('payments/closure/SO-2611-102/decide', { decision: 'Approved', exceptions: { payment: 'Freight recoverable against next order' } })).body;
  assert.equal(closed.status, 'Closed with Approved Exception');
  assert.equal((await ae.post('payments/adjustments', { type: 'Credit Note', invoiceId: i102.id, amount: 1, reason: 'x' })).status, 409, 'closed order is read-only');
  assert.equal((await ca.post('payments/closure/SO-2611-102/reopen', {})).status, 400, 'reason required');
  const re = (await ca.post('payments/closure/SO-2611-102/reopen', { reason: 'Freight received' })).body;
  assert.equal(re.status, 'Awaiting Payment'); assert.ok(re.reopened);
  const p = (await ae.post('payments/payments', { customerKey: i102.customerKey, amount: 8500, paymentDate: today(), mode: 'IMPS', transactionRef: 'T-FRT', allocations: [{ invoiceId: i102.id, amount: 8500 }] })).body;
  await am.post(`payments/payments/${p.id}/verify`);
  await sm.post('payments/closure/SO-2611-102/submit', {});
  const final = (await ca.post('payments/closure/SO-2611-102/decide', { decision: 'Approved' })).body;
  assert.equal(final.status, 'Closed');
  assert.deepEqual(final.closureHistory.map((c) => c.status), ['Closed', 'Reopened', 'Closed with Approved Exception']);
});

test('paying an invoice in full never closes the order by itself', async () => {
  const l = (await ca.get('payments/orders/SO-2611-090')).body;
  assert.notEqual(l.status, 'Closed');
  assert.ok(!l.closure || !/Closed/.test(l.closure.status));
});

test('26 audit history covers the whole order lifecycle', async () => {
  const au = (await admin.get('payments/audit?soNo=SO-2611-102')).body;
  const acts = new Set(au.map((a) => a.action));
  for (const a of ['terms.update', 'invoice.create', 'invoice.issue', 'payment.record', 'payment.verify', 'adjustment.create', 'adjustment.decide', 'closure.submit', 'closure.approve', 'closure.reopen']) assert.ok(acts.has(a), `missing ${a}`);
  assert.ok(au.every((a) => a.by && a.at));
});

test('27 unauthorised roles are refused on the server; salesperson sees only own customers', async () => {
  assert.equal((await op.get('payments/invoices')).status, 403);
  assert.equal((await sp.post('payments/payments', { customerKey: S.so.customerKey, amount: 1, paymentDate: today(), mode: 'Cash' })).status, 403);
  assert.equal((await sp.get('payments/audit')).status, 403);
  assert.equal((await sm.post('payments/settings', {})).status, 404);
  assert.equal((await sm.put('payments/settings', { defaultCreditDays: 1 })).status, 403);
  const mine = (await sp.get('payments/invoices')).body;
  assert.ok(mine.length > 0 && mine.every((i) => i.soNo === 'SO-2611-090'));
  const other = (await am.get('payments/invoices')).body.find((i) => i.soNo === 'SO-2611-102');
  assert.equal((await sp.get(`payments/invoices/${other.id}`)).status, 403);
});

test('reports: all 19 build, and export as CSV', async () => {
  const meta = (await am.get('payments/meta')).body;
  for (const r of Object.keys(meta.reports)) {
    const q = r === 'statement' ? `?customer=${S.so.customerKey}` : '';
    const res = await am.get(`payments/reports/${r}${q}`);
    assert.equal(res.status, 200, `${r}: ${JSON.stringify(res.body).slice(0, 200)}`);
    assert.ok(Array.isArray(res.body.columns) && Array.isArray(res.body.rows), r);
    const csv = await am.get(`payments/reports/${r}${q ? q + '&' : '?'}format=csv`);
    assert.equal(csv.status, 200); assert.match(csv.headers.get('content-type'), /text\/csv/);
  }
});
