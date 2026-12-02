// Inventory & Procurement – stock moves only through the ledger; quarantine is never issuable.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { startServer } from './helpers.mjs';

let srv, im, pe, pm, op, admin;
const S = {};
const mat = async (id) => (await im.get(`inventory/materials/${id}`)).body;
const xlsx = (rows) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'M'); return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }).toString('base64'); };

before(async () => {
  srv = await startServer();
  [im, pe, pm, op, admin] = await Promise.all(['im', 'pe', 'pm', 'op', 'admin'].map((w) => srv.login(w)));
  S.m = (await im.post('inventory/materials', { name: 'Test SS321 sheet', uom: 'Kg', trackBatch: true, trackHeat: true })).body;
  S.sup = (await pe.post('inventory/suppliers', { name: 'Test Steels' })).body;
});
after(() => srv?.stop());

test('PR → PO approval chain: four-eyes, and sub-action routes are reachable over HTTP', async () => {
  const pr = (await pe.post('inventory/prs', { lines: [{ materialId: S.m.id, qty: 100, targetRate: 400 }] })).body;
  assert.equal((await pe.post(`inventory/prs/${pr.id}/submit`)).status, 200);
  assert.equal((await pe.post(`inventory/prs/${pr.id}/decide`, { decision: 'Approved' })).status, 403);
  assert.equal((await pm.post(`inventory/prs/${pr.id}/decide`, { decision: 'Approved' })).body.status, 'Approved');
  const po = (await pe.post('inventory/pos', { supplierId: S.sup.id, prIds: [pr.id], lines: [{ materialId: S.m.id, qty: 100, rate: 400, taxPct: 18 }] })).body;
  assert.equal((await pe.post(`inventory/pos/${po.id}/submit`)).status, 200);
  assert.equal((await pe.post(`inventory/pos/${po.id}/decide`, { decision: 'Approved' })).status, 403, 'purchase executive cannot approve');
  assert.equal((await pm.post(`inventory/pos/${po.id}/decide`, { decision: 'Approved' })).status, 200);
  assert.equal((await pe.post(`inventory/pos/${po.id}/send`)).body.status, 'Sent to Supplier');
  S.po = po;
});

test('a purchase order never changes stock', async () => {
  const m = await mat(S.m.id);
  assert.equal(m.onHand, 0); assert.equal(m.available, 0);
});

test('partial receipt lands in quarantine and is not available', async () => {
  const po = (await pe.get(`inventory/pos/${S.po.id}`)).body;
  assert.equal((await pe.post('inventory/grns', { poId: po.id, lines: [{ poLineId: po.lines[0].id, qty: 60 }] })).status, 400, 'batch number required');
  const grn = (await pe.post('inventory/grns', { poId: po.id, lines: [{ poLineId: po.lines[0].id, qty: 60, batchNo: 'TB-1', heatNo: 'TH-1' }] })).body;
  assert.equal(grn.status, 'Awaiting Inspection');
  assert.equal((await pe.get(`inventory/pos/${po.id}`)).body.status, 'Partially Received');
  assert.equal((await pe.post('inventory/grns', { poId: po.id, lines: [{ poLineId: po.lines[0].id, qty: 41, batchNo: 'TB-2' }] })).status, 400, 'cannot receive more than ordered');
  const m = await mat(S.m.id);
  assert.equal(m.available, 0, 'quarantined stock is not available');
  S.grn = grn;
});

test('inspection: only accepted quantity becomes issuable; rejected and held stay out', async () => {
  const r = (await im.post(`inventory/grns/${S.grn.id}/inspect`, { results: [{ grnLineId: S.grn.lines[0].id, qtyAccepted: 40, qtyRejected: 15, qtyHold: 5, reason: 'edge pitting' }] })).body;
  assert.ok(r.number);
  const m = await mat(S.m.id);
  assert.equal(m.available, 40);
  const st = {};
  for (const b of m.bins) st[b.status] = (st[b.status] || 0) + b.qtyOnHand;
  assert.equal(st.Available, 40); assert.equal(st.Rejected, 15); assert.equal(st.Hold, 5);
  assert.equal(m.avgCost, 400, 'weighted-average cost from the accepted receipt');
  assert.equal((await im.post(`inventory/grns/${S.grn.id}/inspect`, { results: [{ grnLineId: S.grn.lines[0].id, qtyAccepted: 1 }] })).status, 400, 'cannot dispose more than was quarantined');
});

test('reserve and issue: never more than available; issue keeps batch and heat', async () => {
  const mr = (await im.post('inventory/mrs', { jobId: 'JC-T', lines: [{ materialId: S.m.id, qty: 50 }] })).body;
  const line = mr.lines[0].id;
  assert.equal((await im.post(`inventory/mrs/${mr.id}/reserve`, { lineId: line, qty: 45 })).status, 409, 'only 40 available – hold/rejected/quarantine never count');
  assert.equal((await im.post(`inventory/mrs/${mr.id}/reserve`, { lineId: line, qty: 30 })).status, 201);
  assert.equal((await mat(S.m.id)).available, 10);
  const iss = (await im.post(`inventory/mrs/${mr.id}/issue`, { lineId: line, qty: 30 })).body;
  assert.equal(iss.lines[0].batchNo, 'TB-1'); assert.equal(iss.lines[0].heatNo, 'TH-1');
  const m = await mat(S.m.id);
  assert.equal(m.onHand, 10 + 5, 'available 10 + hold 5 on hand');
  assert.ok(m.ledger.every((l) => l.balanceAfter >= 0), 'no negative balance anywhere in the ledger');
  assert.equal((await op.post(`inventory/mrs/${mr.id}/issue`, { lineId: line, qty: 1 })).status, 403, 'operator cannot issue stock');
  S.issBin = iss.lines[0].binId;
});

test('returns go back to quarantine and need re-inspection before reuse', async () => {
  const ret = (await im.post('inventory/returns', { jobId: 'JC-T', lines: [{ binId: S.issBin, qty: 5, reason: 'unused' }] })).body;
  assert.equal(ret.status, 'Awaiting Inspection');
  assert.equal((await mat(S.m.id)).available, 10, 'returned stock is not available yet');
  assert.equal((await im.post(`inventory/returns/${ret.id}/decide`, { results: [{ lineId: ret.lines[0].id, qtyAccepted: 5, qtyScrapped: 0 }] })).status, 200);
  assert.equal((await mat(S.m.id)).available, 15);
});

test('weighted-average cost: 15 kg at ₹400 + 10 kg at ₹500 → ₹440', async () => {
  const po = (await pe.post('inventory/pos', { supplierId: S.sup.id, lines: [{ materialId: S.m.id, qty: 10, rate: 500 }] })).body;
  await pe.post(`inventory/pos/${po.id}/submit`); await pm.post(`inventory/pos/${po.id}/decide`, { decision: 'Approved' }); await pe.post(`inventory/pos/${po.id}/send`);
  const grn = (await pe.post('inventory/grns', { poId: po.id, lines: [{ poLineId: po.lines[0].id, qty: 10, batchNo: 'TB-3', heatNo: 'TH-3' }] })).body;
  await im.post(`inventory/grns/${grn.id}/inspect`, { results: [{ grnLineId: grn.lines[0].id, qtyAccepted: 10 }] });
  const m = await mat(S.m.id);
  assert.equal(m.available, 25); assert.equal(m.avgCost, 440);
});

test('ledger reconciles: each bin balance equals the sum of its entries', async () => {
  const m = await mat(S.m.id);
  for (const b of m.bins) {
    const sum = m.ledger.filter((l) => l.binId === b.id).reduce((s, l) => s + l.qty, 0);
    assert.ok(Math.abs(sum - b.qtyOnHand) < 0.001, `bin ${b.id}: ledger ${sum} vs ${b.qtyOnHand}`);
  }
});

test('cancel routes reach their handlers (MR, PO)', async () => {
  const mr = (await im.post('inventory/mrs', { lines: [{ materialId: S.m.id, qty: 1 }] })).body;
  assert.equal((await im.post(`inventory/mrs/${mr.id}/cancel`)).body.status, 'Cancelled');
  const po = (await pe.post('inventory/pos', { supplierId: S.sup.id, lines: [{ materialId: S.m.id, qty: 1, rate: 1 }] })).body;
  assert.equal((await pm.post(`inventory/pos/${po.id}/cancel`)).body.status, 'Cancelled');
});

test('Excel import is all-or-nothing', async () => {
  const before = (await im.get('inventory/materials')).body.length;
  const H = ['Code', 'Name', 'Category', 'UoM', 'HSN', 'Track Batch', 'Track Heat', 'Reorder Min', 'Reorder Qty'];
  const bad = (await im.post('inventory/materials/import', { data: xlsx([H, ['IMP-1', 'Good row', 'Raw Material', 'Kg', '', 'Yes', 'No', 1, 1], ['', '', '', '', '', 'maybe', '', -1, '']]), commit: true })).body;
  assert.equal(bad.committed, false); assert.equal(bad.errorCount, 1);
  assert.equal((await im.get('inventory/materials')).body.length, before, 'nothing written');
  const good = (await im.post('inventory/materials/import', { data: xlsx([H, ['IMP-1', 'Good row', 'Raw Material', 'Kg', '', 'Yes', 'No', 1, 1], ['', 'Auto-coded row', 'Consumable', 'Nos', '', 'No', 'No', '', '']]), commit: true })).body;
  assert.equal(good.committed, true); assert.equal(good.total, 2);
  assert.equal((await im.get('inventory/materials')).body.length, before + 2);
  assert.equal((await op.post('inventory/materials/import', { data: xlsx([H]), commit: true })).status, 403);
});

test('approval limits: a purchase order above the limit can only be approved by the roles configured for it', async () => {
  const bad = await admin.put('inventory/settings', { po: { tiers: [{ upto: 50000, approvers: ['purchase_manager'] }, { upto: null, approvers: ['admin'] }] } });
  assert.equal(bad.status, 400, 'admin must stay on every tier');
  assert.equal((await admin.put('inventory/settings', { po: { tiers: [{ upto: 5000, approvers: ['admin'] }, { upto: 100, approvers: ['admin'] }, { upto: null, approvers: ['admin'] }] } })).status, 400, 'limits must increase');
  assert.equal((await pm.put('inventory/settings', {})).status, 403, 'only admin edits limits');
  const ok = await admin.put('inventory/settings', { po: { tiers: [{ upto: 50000, approvers: ['admin', 'purchase_manager'] }, { upto: null, approvers: ['admin'] }] } });
  assert.equal(ok.status, 200);
  const mk = async (qty) => { const po = (await pe.post('inventory/pos', { supplierId: S.sup.id, lines: [{ materialId: S.m.id, qty, rate: 1000 }] })).body; await pe.post(`inventory/pos/${po.id}/submit`); return po; };
  const small = await mk(10);  // ₹10,000
  const large = await mk(100); // ₹1,00,000
  assert.equal((await pm.post(`inventory/pos/${small.id}/decide`, { decision: 'Approved' })).status, 200, 'within the manager\'s tier');
  const refused = await pm.post(`inventory/pos/${large.id}/decide`, { decision: 'Approved' });
  assert.equal(refused.status, 403); assert.match(refused.body.error, /limited to: admin/);
  assert.equal((await admin.post(`inventory/pos/${large.id}/decide`, { decision: 'Approved' })).status, 200);
  assert.equal((await admin.get('inventory/audit')).body.some((a) => a.action === 'settings.update'), true);
});

test('unit conversion: goods delivered in sheets are stocked in kilograms', async () => {
  assert.equal((await im.put(`inventory/materials/${S.m.id}/conversions`, { conversions: [{ unit: 'Kg', factor: 2 }] })).status, 400, 'stock unit is not a conversion');
  assert.equal((await im.put(`inventory/materials/${S.m.id}/conversions`, { conversions: [{ unit: 'Sheet', factor: 0 }] })).status, 400);
  assert.equal((await im.put(`inventory/materials/${S.m.id}/conversions`, { conversions: [{ unit: 'Sheet', factor: 24.5 }] })).status, 200);
  const po = (await pe.post('inventory/pos', { supplierId: S.sup.id, lines: [{ materialId: S.m.id, qty: 100, rate: 400 }] })).body;
  await pe.post(`inventory/pos/${po.id}/submit`); await admin.post(`inventory/pos/${po.id}/decide`, { decision: 'Approved' }); await pe.post(`inventory/pos/${po.id}/send`);
  const line = (await pe.get(`inventory/pos/${po.id}`)).body.lines[0].id;
  assert.equal((await pe.post('inventory/grns', { poId: po.id, lines: [{ poLineId: line, qty: 2, unit: 'Drum', batchNo: 'U-0' }] })).status, 400, 'unknown unit refused');
  assert.equal((await pe.post('inventory/grns', { poId: po.id, lines: [{ poLineId: line, qty: 5, unit: 'Sheet', batchNo: 'U-0' }] })).status, 400, '5 sheets = 122.5 kg exceeds the 100 kg ordered');
  const grn = (await pe.post('inventory/grns', { poId: po.id, lines: [{ poLineId: line, qty: 2, unit: 'Sheet', batchNo: 'U-1', heatNo: 'UH-1' }] })).body;
  assert.equal(grn.lines[0].qtyReceived, 49, '2 sheets × 24.5 kg');
  assert.equal((await pe.get(`inventory/pos/${po.id}`)).body.lines[0].receivedQty, 49);
});
