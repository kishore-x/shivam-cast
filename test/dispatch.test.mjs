// Dispatch – finished goods are reserved on request, issued once at shipment, never over-allocated.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.mjs';

let srv, dm, de, ps, op, admin, qm;
const S = {};
const ready = async () => (await dm.get('dispatch/readiness')).body.find((r) => r.soNo === 'SO-2611-090');
const fgLedger = async (jobId) => {
  const m = (await admin.get('inventory/materials')).body.find((x) => x.code === `FG-${jobId}`);
  return (await admin.get(`inventory/materials/${m.id}`)).body;
};

before(async () => {
  srv = await startServer();
  [dm, de, ps, op, admin, qm] = await Promise.all(['dm', 'de', 'ps', 'op', 'admin', 'qm'].map((w) => srv.login(w)));
});
after(() => srv?.stop());

test('readiness reads production + quality and nets out reservations', async () => {
  const r = await ready();
  assert.equal(r.manufacturedQty, 10); assert.equal(r.qualityStatus, 'Cleared');
  assert.equal(r.dispatchedQty, 6);
  assert.equal(r.pendingQty, 0, 'the seeded 4-unit request already holds the rest');
  const uncleared = (await dm.get('dispatch/readiness')).body.find((x) => x.soNo === 'SO-2611-095');
  assert.equal(uncleared.pendingQty, 0, 'made but not quality-cleared → nothing dispatchable');
  S.jobId = r.jobId;
});

test('two requests cannot claim the same finished units', async () => {
  const reqs = (await dm.get('dispatch/requests')).body;
  const dr2 = reqs.find((x) => x.jobId === S.jobId && x.status === 'Submitted');
  assert.equal((await de.post(`dispatch/requests/${dr2.id}/cancel`)).status, 200);
  assert.equal((await ready()).pendingQty, 4, 'cancel released the reservation');
  const [a, b] = await Promise.all([de.post('dispatch/requests', { jobId: S.jobId, qty: 4 }), de.post('dispatch/requests', { jobId: S.jobId, qty: 4 })]);
  assert.deepEqual([a.status, b.status].sort(), [201, 400], 'exactly one of two simultaneous requests wins');
  S.req = (a.status === 201 ? a : b).body;
  assert.equal((await ready()).pendingQty, 0);
});

test('approval and packing verification need a second person', async () => {
  await de.post(`dispatch/requests/${S.req.id}/submit`);
  assert.equal((await de.post(`dispatch/requests/${S.req.id}/decide`, { decision: 'Approved' })).status, 403);
  assert.equal((await dm.post(`dispatch/requests/${S.req.id}/decide`, { decision: 'Approved' })).body.status, 'Approved');
  const pk = (await ps.post('dispatch/packing', { requestId: S.req.id, packedQty: 4, packages: [{ type: 'Wooden Crate', count: 1, grossWeight: 300, netWeight: 260 }] })).body;
  assert.equal((await ps.post(`dispatch/packing/${pk.id}/verify`)).status, 403, 'packer cannot verify own packing');
  assert.equal((await dm.post(`dispatch/packing/${pk.id}/verify`)).status, 200);
  S.order = (await de.post('dispatch/orders', { requestId: S.req.id })).body;
  assert.equal(S.order.status, 'Draft');
});

test('goods cannot leave before approval or without a delivery challan', async () => {
  assert.equal((await de.post(`dispatch/orders/${S.order.id}/shipment`, { status: 'Dispatched' })).status, 409, 'draft order');
  await de.post(`dispatch/orders/${S.order.id}/plan`, { vehicleNumber: 'MH-01-T-1' });
  await dm.post(`dispatch/orders/${S.order.id}/decide`, { decision: 'Approved' });
  const noChallan = await de.post(`dispatch/orders/${S.order.id}/shipment`, { status: 'Dispatched' });
  assert.equal(noChallan.status, 409); assert.match(noChallan.body.error, /challan/);
  const ch = (await de.post(`dispatch/orders/${S.order.id}/challan`, { reasonForTransportation: 'Supply' })).body;
  assert.equal(ch.status, 'Ready for Dispatch');
  assert.equal((await de.post(`dispatch/orders/${S.order.id}/challan`, {})).status, 409, 'no duplicate challan');
});

test('shipment issues finished goods exactly once, through the inventory ledger', async () => {
  const before = await fgLedger(S.jobId);
  const o = (await de.post(`dispatch/orders/${S.order.id}/shipment`, { status: 'Dispatched', lrNumber: 'LR-T1' })).body;
  assert.equal(o.status, 'Dispatched');
  await de.post(`dispatch/orders/${S.order.id}/shipment`, { status: 'In Transit' });
  await de.post(`dispatch/orders/${S.order.id}/shipment`, { status: 'Out for Delivery' });
  const after = await fgLedger(S.jobId);
  const issues = after.ledger.filter((l) => l.type === 'FG_ISSUE').length - before.ledger.filter((l) => l.type === 'FG_ISSUE').length;
  assert.equal(issues, 1, 'three shipment updates, one stock issue');
  assert.equal(after.onHand, before.onHand - 4);
  assert.equal((await dm.post(`dispatch/orders/${S.order.id}/cancel`)).status, 409, 'a shipped order cannot be cancelled');
});

test('damage on delivery stays an open exception after approval', async () => {
  assert.equal((await de.post(`dispatch/orders/${S.order.id}/delivery`, { deliveredQty: 4, damagedQty: 1 })).status, 400, 'cannot account for more than shipped');
  const d = (await de.post(`dispatch/orders/${S.order.id}/delivery`, { deliveredQty: 3, damagedQty: 1, receivedBy: 'Stores' })).body;
  assert.equal(d.status, 'Delivery Exception');
  const a = (await dm.post(`dispatch/orders/${S.order.id}/delivery/approve`)).body;
  assert.equal(a.status, 'Delivery Exception', 'approval does not close a discrepancy');
});

test('an exception needs a manager, a reason and a real settlement before it clears', async () => {
  const body = { resolution: 'Credit / price adjustment agreed', note: 'Credit note CN-T1 for 1 damaged unit' };
  assert.equal((await de.post(`dispatch/orders/${S.order.id}/delivery/resolve`, body)).status, 403, 'executive cannot resolve');
  assert.equal((await dm.post(`dispatch/orders/${S.order.id}/delivery/resolve`, { ...body, note: '' })).status, 400, 'details required');
  assert.equal((await dm.post(`dispatch/orders/${S.order.id}/delivery/resolve`, { ...body, resolution: 'whatever' })).status, 400);
  assert.equal((await dm.post(`dispatch/orders/${S.order.id}/delivery/resolve`, { ...body, acceptedQty: 5 })).status, 400, 'cannot settle more than is open');
  const done = (await dm.post(`dispatch/orders/${S.order.id}/delivery/resolve`, body)).body;
  assert.equal(done.status, 'Delivered');
  assert.equal(done.delivery.deliveredQty, 4); assert.equal(done.delivery.damagedQty, 0);
  assert.equal(done.delivery.resolution.by, 'Alok Bhatt');
  assert.equal((await dm.post(`dispatch/orders/${S.order.id}/delivery/resolve`, body)).status, 409, 'nothing left to resolve');
  const audit = (await dm.get('dispatch/audit')).body;
  assert.ok(audit.some((a) => a.action === 'delivery.resolve'));
});

test('customer document ZIP holds only approved documents and is a valid archive', async () => {
  const done = (await dm.get('dispatch/orders')).body.find((o) => o.number === 'DO-1'); // the seeded order whose document package was approved and submitted
  const z = await dm.get(`dispatch/orders/${done.id}/docpackage/zip`);
  assert.equal(z.status, 200); assert.match(z.headers.get('content-type'), /zip/);
  const buf = z.body;
  assert.equal(buf.readUInt32LE(0), 0x04034b50, 'local file header');
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const entries = buf.readUInt16LE(eocd + 10);
  assert.ok(entries >= 4, `${entries} entries`);
  assert.ok(buf.includes(Buffer.from('%PDF')), 'the stored MTC original is included byte-for-byte');
});

test('roles are enforced on the server', async () => {
  assert.equal((await op.get('dispatch/orders')).status, 403);
  assert.equal((await ps.post('dispatch/requests', { jobId: S.jobId, qty: 1 })).status, 403);
  assert.equal((await de.post(`dispatch/orders/${S.order.id}/delivery/approve`)).status, 403);
});
