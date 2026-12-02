// Dispatch Management – business logic.
//
// Integration rules:
//  - Production completion comes from lib/production/service.js job records (read-only).
//  - Quality clearance comes from lib/quality/service.js document packages (read-only).
//  - Finished-goods stock is a real Inventory ledger, not a number Dispatch keeps itself.
//    Once Production + Quality clear a job, its cleared quantity is received into Inventory
//    as finished goods (lib/inventory/service.js receiveFinishedGoods). A dispatch request
//    reserves against that stock the moment it's created – closing the window where two
//    requests could both see the same "remaining" quantity – and the reservation becomes a
//    real deduction (issueFinishedGoods) only at the moment of physical dispatch. Dispatch
//    never edits a bin directly; every quantity change goes through Inventory's own ledger.
import fs from 'node:fs';
import { db, save, uid, now, nextSeq } from '../store.js';
import * as M from './model.js';
import * as PS from '../production/service.js';
import * as QS from '../quality/service.js';
import * as INV from '../inventory/service.js';
import { printChallan, printPackingList } from './print.js';
import { printReport } from '../quality/print.js';
import { buildZip } from './zip.js';

const { D, Rule, audit, findTransporter, findRequest, findOrder, findPacking } = M;
const userName = (u) => u?.name || 'system';
const round = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ---------------------------------------------------------------------------
// Transporters
// ---------------------------------------------------------------------------
export function listTransporters() { return D().transporters.filter((t) => t.active !== false); }
export function createTransporter(body, user) {
  if (!body.name) throw new Rule('Transporter name is required', 400);
  const code = body.code?.trim() || `TRN-${String(D().transporters.length + 1).padStart(3, '0')}`;
  const t = { id: uid('trn_'), code, name: body.name, contactPerson: body.contactPerson || '', phone: body.phone || '', email: body.email || '', address: body.address || '', gstin: body.gstin || '', transporterId: body.transporterId || '', vehicleTypes: body.vehicleTypes || '', serviceAreas: body.serviceAreas || '', remarks: body.remarks || '', active: true, createdAt: now(), createdBy: userName(user) };
  D().transporters.push(t); save();
  audit('transporter.create', `Transporter ${t.code} – ${t.name} added`, user, 'transporter', t.id);
  return t;
}
export function updateTransporter(id, body, user) {
  const t = findTransporter(id); if (!t) throw new Rule('Transporter not found', 404);
  for (const k of ['name', 'contactPerson', 'phone', 'email', 'address', 'gstin', 'transporterId', 'vehicleTypes', 'serviceAreas', 'remarks', 'active']) if (k in body) t[k] = body[k];
  save(); audit('transporter.update', `Transporter ${t.code} updated`, user, 'transporter', t.id);
  return t;
}
export function transporterDetail(id) {
  const t = findTransporter(id); if (!t) throw new Rule('Transporter not found', 404);
  const orders = D().orders.filter((o) => o.transporterId === t.id);
  return {
    ...t,
    dispatchHistory: orders.map(orderSummary),
    activeShipments: orders.filter((o) => ['Dispatched', 'In Transit'].includes(o.status)).map(orderSummary),
    completedDeliveries: orders.filter((o) => o.status === 'Delivered').length,
    delayedShipments: orders.filter((o) => isDelayed(o)).length,
  };
}

// ---------------------------------------------------------------------------
// Dispatch Readiness — read-only view over Production + Quality
// ---------------------------------------------------------------------------
function qualityClearance(jobId) {
  const q = QS.ensureQuality();
  const pkgs = q.packages.filter((p) => p.jobId === jobId);
  const latest = pkgs[0];
  if (!latest) return { status: 'Pending', packageId: null };
  const cleared = ['Approved for Submission', 'Submitted to Customer'].includes(latest.status);
  return { status: cleared ? 'Cleared' : latest.status, packageId: latest.id };
}
function dispatchedQtyFor(jobId) {
  // informational only (what has actually shipped) – not used to gate allocation any more,
  // since that is now enforced by Inventory's own reservation on the finished-goods bin.
  return D().orders.filter((o) => o.jobId === jobId && ['Dispatched', 'In Transit', 'Delivered', 'Delivery Exception'].includes(o.status)).reduce((s, o) => s + Number(o.quantity || 0), 0);
}
export function readinessRow(job) {
  const produced = /Production Completed|Handed to Quality/.test(job.status) ? job.quantity : 0;
  const qc = qualityClearance(job.id);
  const clearedQty = qc.status === 'Cleared' ? produced : 0;
  if (clearedQty > 0) INV.receiveFinishedGoods(job.id, clearedQty, job.partDescription, null);
  const pending = INV.finishedGoodsAvailable(job.id);
  const dispatched = dispatchedQtyFor(job.id);
  return {
    jobId: job.id, soNo: job.soNo, customer: job.customer, product: job.partDescription,
    orderedQty: job.quantity, manufacturedQty: produced, qualityStatus: qc.status, qualityPackageId: qc.packageId,
    dispatchedQty: dispatched, pendingQty: pending, committedDate: job.committedDate,
    ready: pending > 0,
  };
}
export function readinessList() {
  const jobs = PS.ensureProduction().jobs.filter((j) => j.status !== 'Cancelled');
  return jobs.map(readinessRow).filter((r) => r.manufacturedQty > 0);
}
export function readinessFor(jobId) {
  const job = PS.getJob(jobId); if (!job) throw new Rule('Job card not found', 404);
  return readinessRow(job);
}

// ---------------------------------------------------------------------------
// Dispatch Requests
// ---------------------------------------------------------------------------
export function createRequest(body, user) {
  const r = readinessFor(body.jobId);
  const qty = Number(body.qty) || 0;
  if (qty <= 0) throw new Rule('Requested quantity must be greater than zero', 400);
  if (qty > r.pendingQty + 0.001) throw new Rule(`Cannot request more than the available quantity (${r.pendingQty})`, 400);
  const number = `DR-${nextSeq('dreq')}`;
  // Reserve against the real finished-goods bin BEFORE creating the request record: this runs
  // synchronously end-to-end (no await between the read above and this write), so a second
  // request for the same job cannot see the stock as available until this one has claimed it –
  // closing the double-allocation window a read-only readiness check would leave open.
  INV.reserveFinishedGoods(r.jobId, qty, 'dispatch_request', null, user);
  const req = {
    id: uid('dreq_'), number, jobId: r.jobId, soNo: r.soNo, customer: r.customer, product: r.product,
    requestedBy: userName(user), requestedAt: now(), qty, deliveryAddress: body.deliveryAddress || '', destination: body.destination || '',
    requiredDate: body.requiredDate || null, expectedDeliveryDate: body.expectedDeliveryDate || null,
    customerContact: body.customerContact || '', specialInstructions: body.specialInstructions || '', remarks: body.remarks || '',
    status: 'Submitted', approval: null, fgIssued: false, history: [{ at: now(), by: userName(user), action: 'created' }],
  };
  D().requests.unshift(req); save();
  audit('request.create', `${number} requested for ${qty} units against ${r.soNo} (job ${r.jobId}) – reserved in finished-goods stock`, user, 'request', req.id);
  return req;
}
export function submitRequest(id, user) {
  const req = findRequest(id); if (!req) throw new Rule('Dispatch request not found', 404);
  if (req.status !== 'Submitted') throw new Rule('Only a submitted request can go for approval');
  req.status = 'Pending Approval'; req.approval = { decisions: [] };
  req.history.push({ at: now(), by: userName(user), action: 'submitted for approval' }); save();
  return req;
}
export function decideRequest(id, decision, note, user) {
  const req = findRequest(id); if (!req) throw new Rule('Dispatch request not found', 404);
  if (req.status !== 'Pending Approval') throw new Rule('Request is not pending approval');
  if (userName(user) === req.requestedBy) throw new Rule('The requester cannot also approve this request (four-eyes rule)', 403);
  req.approval.decisions.push({ by: userName(user), decision, note: note || '', at: now() });
  req.status = decision === 'Approved' ? 'Approved' : 'Rejected';
  if (decision === 'Rejected') INV.unreserveFinishedGoods(req.jobId, req.qty, 'dispatch_request', req.id, user);
  req.history.push({ at: now(), by: userName(user), action: decision.toLowerCase(), note }); save();
  audit('request.decide', `${req.number} ${decision.toLowerCase()} by ${userName(user)}${decision === 'Rejected' ? ' – finished-goods reservation released' : ''}`, user, 'request', req.id);
  return req;
}
export function cancelRequest(id, user) {
  const req = findRequest(id); if (!req) throw new Rule('Dispatch request not found', 404);
  if (['Dispatched', 'Cancelled'].includes(req.status)) throw new Rule('This request can no longer be cancelled');
  if (D().orders.some((o) => o.requestId === req.id && !['Draft', 'Cancelled'].includes(o.status))) throw new Rule('A dispatch order already exists against this request');
  INV.unreserveFinishedGoods(req.jobId, req.qty, 'dispatch_request', req.id, user);
  req.status = 'Cancelled'; req.history.push({ at: now(), by: userName(user), action: 'cancelled – finished-goods reservation released' }); save();
  audit('request.cancel', `${req.number} cancelled, reservation released`, user, 'request', req.id);
  return req;
}
export function listRequests() { return D().requests; }

// ---------------------------------------------------------------------------
// Packing
// ---------------------------------------------------------------------------
export function createPacking(body, user) {
  const req = findRequest(body.requestId); if (!req) throw new Rule('Dispatch request not found', 404);
  if (req.status !== 'Approved') throw new Rule('The dispatch request must be approved before packing');
  const number = `PKG-${nextSeq('dpack')}`;
  const rec = {
    id: uid('dpack_'), number, requestId: req.id, jobId: req.jobId, soNo: req.soNo, customer: req.customer, product: req.product,
    packingDate: body.packingDate || now().slice(0, 10), packedQty: Number(body.packedQty) || 0,
    packedBy: userName(user), verifiedBy: null, remarks: body.remarks || '',
    packages: (body.packages || []).map((p) => ({
      id: uid('pkgi_'), packageId: `${number}-${String(D().packingRecords.reduce((n, r) => n + r.packages.length, 0) + 1).padStart(3, '0')}`,
      type: p.type || 'Carton', count: Number(p.count) || 1, dimensions: p.dimensions || '', grossWeight: Number(p.grossWeight) || 0, netWeight: Number(p.netWeight) || 0,
      material: p.material || '', serialNos: p.serialNos || '', remarks: p.remarks || '',
    })),
    history: [{ at: now(), by: userName(user), action: 'created' }],
  };
  D().packingRecords.unshift(rec);
  req.status = 'Packing in Progress'; req.history.push({ at: now(), by: userName(user), action: 'packing started' });
  save();
  audit('packing.create', `${number} recorded for ${req.number} (${rec.packedQty} units, ${rec.packages.length} package(s))`, user, 'packing', rec.id);
  return packingView(rec);
}
export function verifyPacking(id, user) {
  const rec = findPacking(id); if (!rec) throw new Rule('Packing record not found', 404);
  if (rec.verifiedBy) throw new Rule('Already verified');
  if (userName(user) === rec.packedBy) throw new Rule('The verifier must differ from the person who packed it (four-eyes rule)', 403);
  rec.verifiedBy = userName(user); rec.verifiedAt = now();
  const req = findRequest(rec.requestId); if (req && req.status === 'Packing in Progress') { req.status = 'Ready for Dispatch'; req.history.push({ at: now(), by: userName(user), action: 'packing verified – ready for dispatch' }); }
  save();
  audit('packing.verify', `${rec.number} verified by ${userName(user)}`, user, 'packing', rec.id);
  return packingView(rec);
}
export function packingView(rec) { return rec; }
export function listPacking() { return D().packingRecords; }
export function packageList() { return D().packingRecords.flatMap((r) => r.packages.map((p) => ({ ...p, packingNumber: r.number, jobId: r.jobId, soNo: r.soNo }))); }

// ---------------------------------------------------------------------------
// Dispatch Orders (carries planning, challan, e-way, shipment, delivery confirmation)
// ---------------------------------------------------------------------------
export function createOrder(body, user) {
  const req = findRequest(body.requestId); if (!req) throw new Rule('Dispatch request not found', 404);
  if (req.status !== 'Ready for Dispatch') throw new Rule('Packing must be verified before a dispatch order can be created');
  if (D().orders.some((o) => o.requestId === req.id && !['Cancelled'].includes(o.status))) throw new Rule('A dispatch order already exists against this request');
  const number = `DO-${nextSeq('dord')}`;
  const order = {
    id: uid('dord_'), number, requestId: req.id, jobId: req.jobId, soNo: req.soNo, customer: req.customer, product: req.product,
    quantity: req.qty, deliveryAddress: req.deliveryAddress, destination: req.destination,
    status: 'Draft', createdBy: userName(user), createdAt: now(),
    // planning
    dispatchDate: null, transporterId: null, vehicleType: '', vehicleNumber: '', expectedPickupTime: null, expectedDeliveryDate: req.expectedDeliveryDate || null,
    specialHandling: '', dispatchManager: '', priority: body.priority || 'Normal',
    // challan
    challan: null,
    // e-way bill
    eway: null,
    // shipment
    lrNumber: '', shipmentStatus: null, events: [],
    // delivery confirmation
    delivery: null,
    fgIssued: false,
    history: [{ at: now(), by: userName(user), action: 'created from ' + req.number }],
  };
  D().orders.unshift(order);
  req.status = 'Dispatched'; // request lifecycle ends once converted; order carries the rest
  req.history.push({ at: now(), by: userName(user), action: `converted to ${number}` });
  save();
  audit('order.create', `${number} created from ${req.number} for ${req.qty} units`, user, 'order', order.id);
  return orderView(order);
}
export function planOrder(id, body, user) {
  const o = findOrder(id); if (!o) throw new Rule('Dispatch order not found', 404);
  if (['Dispatched', 'In Transit', 'Delivered', 'Cancelled'].includes(o.status)) throw new Rule('This dispatch order can no longer be replanned');
  for (const k of ['dispatchDate', 'transporterId', 'vehicleType', 'vehicleNumber', 'expectedPickupTime', 'expectedDeliveryDate', 'specialHandling', 'dispatchManager', 'priority']) if (k in body) o[k] = body[k];
  if (o.status === 'Draft') o.status = 'Pending Approval';
  o.history.push({ at: now(), by: userName(user), action: 'planning updated' }); save();
  audit('order.plan', `${o.number} planning updated`, user, 'order', o.id);
  return orderView(o);
}
export function decideOrder(id, decision, note, user) {
  const o = findOrder(id); if (!o) throw new Rule('Dispatch order not found', 404);
  if (o.status !== 'Pending Approval') throw new Rule('Order is not pending approval');
  o.status = decision === 'Approved' ? 'Approved' : 'Draft';
  o.history.push({ at: now(), by: userName(user), action: `dispatch ${decision.toLowerCase()}`, note }); save();
  audit('order.decide', `${o.number} ${decision.toLowerCase()} by ${userName(user)}`, user, 'order', o.id);
  return orderView(o);
}
export function cancelOrder(id, user) {
  const o = findOrder(id); if (!o) throw new Rule('Dispatch order not found', 404);
  if (['Dispatched', 'In Transit', 'Delivered'].includes(o.status)) throw new Rule('A dispatched order cannot be cancelled – record a delivery exception instead');
  if (!o.fgIssued) INV.unreserveFinishedGoods(o.jobId, o.quantity, 'order', o.id, user);
  o.status = 'Cancelled'; o.history.push({ at: now(), by: userName(user), action: 'cancelled – finished-goods reservation released' }); save();
  audit('order.cancel', `${o.number} cancelled, reservation released`, user, 'order', o.id);
  return orderView(o);
}

function isDelayed(o) {
  if (['Delivered', 'Cancelled'].includes(o.status)) return false;
  return o.expectedDeliveryDate && o.expectedDeliveryDate < now().slice(0, 10);
}
export function orderView(o) {
  const t = o.transporterId ? findTransporter(o.transporterId) : null;
  return { ...o, transporterName: t?.name || null, delayed: isDelayed(o) };
}
export function orderSummary(o) {
  const v = orderView(o);
  return { id: v.id, number: v.number, customer: v.customer, soNo: v.soNo, jobId: v.jobId, product: v.product, quantity: v.quantity, dispatchDate: v.dispatchDate, transporterName: v.transporterName, destination: v.destination, status: v.status, delayed: v.delayed, shipmentStatus: v.shipmentStatus, lrNumber: v.lrNumber, expectedDeliveryDate: v.expectedDeliveryDate, vehicleNumber: v.vehicleNumber };
}
export function listOrders() { return D().orders.map(orderView); }

// ---------------- Delivery Challan ----------------
export function generateChallan(orderId, body, user) {
  const o = findOrder(orderId); if (!o) throw new Rule('Dispatch order not found', 404);
  if (!['Approved', 'Packing', 'Ready for Dispatch'].includes(o.status) && !o.challan) throw new Rule('The dispatch order must be approved before a challan can be generated');
  if (o.challan && !o.challan.cancelled) throw new Rule('A challan already exists for this order – cancel it first to revise');
  const number = `${D().settings.challanPrefix}-${nextSeq('dc')}`;
  o.challan = {
    number, date: body.date || now().slice(0, 10), reasonForTransportation: body.reasonForTransportation || 'Supply of goods',
    preparedBy: userName(user), generatedAt: now(), cancelled: false, rev: (o.challan?.rev || 0) + 1,
  };
  if (['Approved', 'Packing'].includes(o.status)) o.status = 'Ready for Dispatch'; // packing was verified before the order existed
  o.history.push({ at: now(), by: userName(user), action: `delivery challan ${number} generated` }); save();
  audit('challan.generate', `${number} generated for ${o.number}`, user, 'order', o.id);
  return orderView(o);
}
export function cancelChallan(orderId, user) {
  const o = findOrder(orderId); if (!o) throw new Rule('Dispatch order not found', 404);
  if (!o.challan || o.challan.cancelled) throw new Rule('No active challan to cancel');
  o.challan.cancelled = true; o.history.push({ at: now(), by: userName(user), action: `delivery challan ${o.challan.number} cancelled` }); save();
  audit('challan.cancel', `${o.challan.number} cancelled for ${o.number}`, user, 'order', o.id);
  return orderView(o);
}

// ---------------- E-Way Bill (manual entry only — no portal integration) ----------------
export function recordEway(orderId, body, user) {
  const o = findOrder(orderId); if (!o) throw new Rule('Dispatch order not found', 404);
  if (!body.ewbNumber && body.status !== 'Not Required') throw new Rule('E-Way Bill number is required unless marked Not Required', 400);
  o.eway = {
    status: body.status || 'Available', ewbNumber: body.ewbNumber || '', ewbDate: body.ewbDate || null, validUntil: body.validUntil || null,
    approxDistance: body.approxDistance || '', transporterId: body.transporterId || o.transporterId || null, vehicleNumber: body.vehicleNumber || o.vehicleNumber || '',
    fileId: body.fileId || null, remarks: body.remarks || '', recordedBy: userName(user), recordedAt: now(),
  };
  o.history.push({ at: now(), by: userName(user), action: `e-way bill ${o.eway.ewbNumber || '(not required)'} recorded` }); save();
  audit('eway.record', `E-Way Bill recorded for ${o.number}`, user, 'order', o.id);
  return orderView(o);
}

// ---------------- Shipment tracking ----------------
export function updateShipment(orderId, body, user) {
  const o = findOrder(orderId); if (!o) throw new Rule('Dispatch order not found', 404);
  if (!M.SHIPMENT_STATUS.includes(body.status)) throw new Rule('Unknown shipment status', 400);
  if (['Draft', 'Pending Approval', 'Cancelled'].includes(o.status)) throw new Rule(`Order is ${o.status.toLowerCase()} – it must be approved before any shipment update`, 409);
  if (!o.fgIssued && body.status !== 'Awaiting Pickup' && (!o.challan || o.challan.cancelled)) throw new Rule('Generate the delivery challan before the goods leave', 409);
  // The actual finished-goods stock deduction happens here, once, at the moment of physical
  // dispatch – converting the reservation held since the request into a real ledger issue.
  // This is the one authorized inventory transaction the spec calls for; it is a hard backstop
  // (it throws if the reserved stock somehow isn't there) independent of Dispatch's own bookkeeping.
  if (!o.fgIssued && ['Picked Up', 'Dispatched', 'In Transit'].includes(body.status)) {
    INV.issueFinishedGoods(o.jobId, o.quantity, 'order', o.id, user);
    o.fgIssued = true;
  }
  o.shipmentStatus = body.status;
  if (body.lrNumber) o.lrNumber = body.lrNumber;
  if (body.vehicleNumber) o.vehicleNumber = body.vehicleNumber;
  if (!o.dispatchDate && ['Dispatched', 'Picked Up', 'In Transit'].includes(body.status)) o.dispatchDate = now().slice(0, 10);
  o.events.unshift({ id: uid('evt_'), status: body.status, at: now(), by: userName(user), remarks: body.remarks || '', attachmentId: body.attachmentId || null });
  if (['Dispatched', 'Picked Up'].includes(body.status) && ['Approved', 'Packing', 'Ready for Dispatch'].includes(o.status)) o.status = 'Dispatched';
  else if (['In Transit', 'Reached Destination', 'Out for Delivery'].includes(body.status)) o.status = 'In Transit';
  else if (body.status === 'Delivery Exception') o.status = 'Delivery Exception';
  o.history.push({ at: now(), by: userName(user), action: `shipment status → ${body.status}${o.fgIssued ? ' – finished goods issued in Inventory' : ''}` }); save();
  audit('shipment.update', `${o.number}: shipment status set to ${body.status}`, user, 'order', o.id);
  return orderView(o);
}

// ---------------- Delivery Confirmation ----------------
export function recordDelivery(orderId, body, user) {
  const o = findOrder(orderId); if (!o) throw new Rule('Dispatch order not found', 404);
  if (!['Dispatched', 'In Transit', 'Delivery Exception'].includes(o.status)) throw new Rule('This order is not in a deliverable state');
  const delivered = Number(body.deliveredQty) || 0, damaged = Number(body.damagedQty) || 0, shortage = Number(body.shortageQty) || 0;
  if (round(delivered + damaged + shortage) > o.quantity + 0.001) throw new Rule('Delivered + damaged + shortage cannot exceed the dispatched quantity', 400);
  o.delivery = {
    deliveryDate: body.deliveryDate || now().slice(0, 10), deliveredQty: delivered, damagedQty: damaged, shortageQty: shortage,
    pendingQty: round(o.quantity - delivered - damaged - shortage), receivedBy: body.receivedBy || '', customerContact: body.customerContact || '',
    podFileId: body.podFileId || null, acknowledgement: body.acknowledgement || '', remarks: body.remarks || '',
    exceptionReason: body.exceptionReason || '', recordedBy: userName(user), recordedAt: now(), approved: false, approvedBy: null,
  };
  const hasDiscrepancy = damaged > 0 || shortage > 0;
  o.status = hasDiscrepancy ? 'Delivery Exception' : delivered >= o.quantity - 0.001 ? 'Delivered' : 'In Transit';
  o.shipmentStatus = hasDiscrepancy ? 'Delivery Exception' : delivered >= o.quantity - 0.001 ? 'Delivered' : 'Out for Delivery';
  o.events.unshift({ id: uid('evt_'), status: o.shipmentStatus, at: now(), by: userName(user), remarks: `Delivery recorded: ${delivered} delivered, ${damaged} damaged, ${shortage} shortage` });
  o.history.push({ at: now(), by: userName(user), action: 'delivery confirmation recorded' }); save();
  audit('delivery.record', `${o.number}: delivery recorded (${delivered} delivered${hasDiscrepancy ? ', discrepancy flagged' : ''})`, user, 'order', o.id);
  return orderView(o);
}
export const EXCEPTION_RESOLUTIONS = ['Replacement dispatched', 'Credit / price adjustment agreed', 'Customer accepted as is', 'Balance delivered later', 'Written off'];
// A damaged or short delivery stays a Delivery Exception until a manager records how it was settled.
// `acceptedQty` is how many of the damaged/short units are now settled (replaced, accepted or credited);
// only that quantity is added to what counts as delivered. Nothing is closed automatically.
export function resolveException(orderId, body, user) {
  const o = findOrder(orderId); if (!o) throw new Rule('Dispatch order not found', 404);
  if (o.status !== 'Delivery Exception' || !o.delivery) throw new Rule('This order has no open delivery exception');
  if (!o.delivery.approved) throw new Rule('Approve the delivery confirmation first, then record the resolution', 409);
  if (!EXCEPTION_RESOLUTIONS.includes(body.resolution)) throw new Rule('Choose how the exception was resolved', 400);
  if (!String(body.note || '').trim()) throw new Rule('Describe how it was resolved (e.g. credit note number, replacement dispatch)', 400);
  const open = round((o.delivery.damagedQty || 0) + (o.delivery.shortageQty || 0));
  const accepted = body.acceptedQty === undefined || body.acceptedQty === '' ? open : Number(body.acceptedQty);
  if (!(accepted >= 0) || accepted > open + 0.001) throw new Rule(`Settled quantity must be between 0 and ${open}`, 400);
  if (accepted < open - 0.001 && body.resolution !== 'Balance delivered later') throw new Rule(`Only ${accepted} of ${open} unit(s) are settled – the rest stays open. Settle all of them, or choose "Balance delivered later"`, 409);
  o.delivery.resolution = { type: body.resolution, note: String(body.note).trim(), acceptedQty: accepted, by: userName(user), at: now() };
  o.delivery.deliveredQty = round((o.delivery.deliveredQty || 0) + accepted);
  o.delivery.damagedQty = 0; o.delivery.shortageQty = 0;
  o.delivery.pendingQty = round(o.quantity - o.delivery.deliveredQty);
  if (o.delivery.deliveredQty >= o.quantity - 0.001) { o.status = 'Delivered'; o.shipmentStatus = 'Delivered'; }
  else { o.status = 'In Transit'; o.shipmentStatus = 'Out for Delivery'; o.delivery.approved = false; }
  o.events.unshift({ id: uid('evt_'), status: o.shipmentStatus, at: now(), by: userName(user), remarks: `Exception resolved: ${body.resolution} – ${o.delivery.resolution.note}` });
  o.history.push({ at: now(), by: userName(user), action: `delivery exception resolved – ${body.resolution}`, note: o.delivery.resolution.note }); save();
  audit('delivery.resolve', `${o.number}: exception resolved (${body.resolution}) – ${o.delivery.resolution.note}`, user, 'order', o.id);
  return orderView(o);
}
export function approveDelivery(orderId, user) {
  const o = findOrder(orderId); if (!o) throw new Rule('Dispatch order not found', 404);
  if (!o.delivery) throw new Rule('No delivery confirmation recorded yet');
  if (o.delivery.approved) throw new Rule('Already approved');
  o.delivery.approved = true; o.delivery.approvedBy = userName(user); o.delivery.approvedAt = now();
  // Approving does not auto-close an unresolved discrepancy – that stays "Delivery Exception" until
  // an authorized user records a follow-up (replacement dispatch, credit, etc.) outside this call.
  o.history.push({ at: now(), by: userName(user), action: 'delivery confirmation approved' }); save();
  audit('delivery.approve', `${o.number}: delivery confirmation approved`, user, 'order', o.id);
  return orderView(o);
}

// ---------------- Customer Document Package ----------------
export function docPackageFor(orderId, user) {
  const o = findOrder(orderId); if (!o) throw new Rule('Dispatch order not found', 404);
  let pkg = D().docPackages.find((p) => p.orderId === o.id);
  if (!pkg) {
    const qview = QS.workspaceView(o.jobId);
    pkg = {
      id: uid('cdp_'), orderId: o.id, number: `CDP-${nextSeq('cdp')}`, jobId: o.jobId, soNo: o.soNo, customer: o.customer,
      docs: [
        { type: 'delivery_challan', status: o.challan && !o.challan.cancelled ? 'Available' : 'Pending', refId: o.challan?.number || null },
        { type: 'packing_list', status: D().packingRecords.some((p) => p.requestId === o.requestId) ? 'Available' : 'Pending', refId: null },
        ...qview.reports.filter((r) => ['Approved', 'Ready for Submission', 'Submitted'].includes(r.status)).map((r) => ({ type: r.type, status: 'Approved', refId: r.id, number: r.number })),
        ...qview.mtcs.length ? [{ type: 'mtc', status: 'Available', refId: qview.mtcs[0].id }] : [{ type: 'mtc', status: 'Pending', refId: null }],
        { type: 'eway_bill', status: o.eway ? (o.eway.status === 'Not Required' ? 'Not Required' : 'Available') : 'Pending', refId: o.eway?.ewbNumber || null },
      ],
      selected: [], status: 'Pending', createdAt: now(), createdBy: userName(user), submission: null,
    };
    D().docPackages.unshift(pkg); save();
  }
  return pkg;
}
export function updateDocPackage(orderId, body, user) {
  const pkg = docPackageFor(orderId, user);
  if (Array.isArray(body.selected)) pkg.selected = body.selected;
  pkg.status = pkg.selected.length ? 'Under Review' : 'Pending';
  save();
  audit('docpackage.update', `${pkg.number}: ${pkg.selected.length} document(s) selected`, user, 'docpackage', pkg.id);
  return pkg;
}
export function approveDocPackage(orderId, user) {
  const pkg = docPackageFor(orderId, user);
  if (!pkg.selected.length) throw new Rule('Select at least one document before approving');
  pkg.status = 'Approved'; save();
  audit('docpackage.approve', `${pkg.number} approved`, user, 'docpackage', pkg.id);
  return pkg;
}
export function submitDocPackage(orderId, body, user) {
  const pkg = docPackageFor(orderId, user);
  if (pkg.status !== 'Approved') throw new Rule('Approve the document package before recording submission');
  if (!body.date || !body.recipient) throw new Rule('Submission date and recipient are required', 400);
  pkg.status = 'Submitted'; pkg.submission = { date: body.date, recipient: body.recipient, remarks: body.remarks || '', recordedBy: userName(user), at: now() };
  save();
  audit('docpackage.submit', `${pkg.number} submitted to ${body.recipient}`, user, 'docpackage', pkg.id);
  return pkg;
}

// Captures what printChallan/printPackingList/printReport would have sent to an HTTP response,
// as an in-memory HTML string, so the same printing code backs both the print button and the ZIP.
function captureHtml(fn, ...args) {
  let html = '';
  fn({ writeHead() {}, end(body) { html = body; } }, ...args);
  return Buffer.from(html, 'utf8');
}
const slug = (s) => String(s || '').replace(/[^\w.\- ]+/g, '_').slice(0, 80);

// Builds the customer document package as a ZIP: only documents the user selected AND that are
// already Approved/Available are included – never a document still Pending, and never one the
// original module hasn't approved. Quality reports and MTC originals are read from their own
// modules' storage, never copied into or regenerated by Dispatch.
export function buildDocPackageZip(orderId, user) {
  const o = findOrder(orderId); if (!o) throw new Rule('Dispatch order not found', 404);
  const pkg = docPackageFor(orderId, user);
  if (!pkg.selected.length) throw new Rule('No documents selected for this package yet', 400);
  const entries = [];
  const q = QS.ensureQuality();
  for (const type of pkg.selected) {
    const doc = pkg.docs.find((d) => d.type === type);
    if (!doc || !['Approved', 'Available'].includes(doc.status)) continue;
    if (type === 'delivery_challan' && o.challan) {
      entries.push({ name: `${o.number}-delivery-challan.html`, data: captureHtml(printChallan, orderView(o)) });
    } else if (type === 'packing_list') {
      const rec = D().packingRecords.find((p) => p.requestId === o.requestId);
      if (rec) entries.push({ name: `${o.number}-packing-list.html`, data: captureHtml(printPackingList, rec) });
    } else if (['dimensional', 'pmi', 'overlay', 'final', 'inprocess'].includes(type)) {
      const r = QS.getReport(doc.refId);
      if (r) entries.push({ name: `${r.number}-${type}.html`, data: captureHtml(printReport, r, {}) });
    } else if (type === 'mtc') {
      const m = q.mtcs.find((x) => x.id === doc.refId);
      const file = m?.fileId && QS.getFile(m.fileId);
      if (file) { const ext = file.name.match(/\.[a-z0-9]+$/i)?.[0] || '.pdf'; entries.push({ name: `mtc-${slug(m.certNo || file.name)}${ext}`, data: fs.readFileSync(QS.fileAbs(file)) }); }
    } else if (type === 'eway_bill' && o.eway && o.eway.status !== 'Not Required') {
      const e = o.eway;
      const txt = [`E-Way Bill – manually recorded (no government portal integration)`, '', `Number: ${e.ewbNumber || '—'}`, `Date: ${e.ewbDate || '—'}`, `Valid until: ${e.validUntil || '—'}`, `Vehicle: ${e.vehicleNumber || '—'}`, `Approx. distance: ${e.approxDistance || '—'} km`, `Recorded by: ${e.recordedBy} on ${e.recordedAt}`].join('\n');
      entries.push({ name: `${o.number}-eway-bill.txt`, data: Buffer.from(txt, 'utf8') });
    }
  }
  if (!entries.length) throw new Rule('None of the selected documents are available to package yet', 400);
  audit('docpackage.zip', `${pkg.number}: ${entries.length} document(s) packaged as ZIP`, user, 'docpackage', pkg.id);
  return { filename: `${o.number}-customer-documents.zip`, buffer: buildZip(entries) };
}

// ---------------------------------------------------------------------------
// Dashboard / Reports / Audit
// ---------------------------------------------------------------------------
export function dashboard() {
  const orders = D().orders.map(orderView);
  const readiness = readinessList();
  return {
    kpis: {
      readyOrders: readiness.filter((r) => r.ready).length,
      pendingRequests: D().requests.filter((r) => ['Submitted', 'Pending Approval'].includes(r.status)).length,
      awaitingPacking: D().requests.filter((r) => r.status === 'Approved').length,
      scheduled: orders.filter((o) => ['Approved', 'Packing', 'Ready for Dispatch'].includes(o.status)).length,
      inTransit: orders.filter((o) => ['Dispatched', 'In Transit'].includes(o.status)).length,
      delivered: orders.filter((o) => o.status === 'Delivered').length,
      delayed: orders.filter((o) => o.delayed).length,
      pendingConfirmation: orders.filter((o) => ['Dispatched', 'In Transit'].includes(o.status) && !o.delivery).length,
    },
    readiness: readiness.filter((r) => r.ready).slice(0, 10),
    upcoming: orders.filter((o) => ['Approved', 'Packing', 'Ready for Dispatch'].includes(o.status)).map(orderSummary).slice(0, 10),
    tracking: orders.filter((o) => ['Dispatched', 'In Transit'].includes(o.status)).map(orderSummary).slice(0, 10),
    recentAudit: D().audit.slice(0, 15),
  };
}
export function history(filters = {}) {
  let rows = D().orders.map(orderView);
  if (filters.customer) rows = rows.filter((o) => o.customer?.toLowerCase().includes(filters.customer.toLowerCase()));
  if (filters.soNo) rows = rows.filter((o) => o.soNo?.toLowerCase().includes(filters.soNo.toLowerCase()));
  if (filters.status) rows = rows.filter((o) => o.status === filters.status);
  if (filters.transporterId) rows = rows.filter((o) => o.transporterId === filters.transporterId);
  if (filters.from) rows = rows.filter((o) => !o.dispatchDate || o.dispatchDate >= filters.from);
  if (filters.to) rows = rows.filter((o) => !o.dispatchDate || o.dispatchDate <= filters.to);
  return rows.map(orderSummary);
}
export function reports() {
  const orders = D().orders.map(orderView);
  const byKey = (keyFn) => { const m = new Map(); for (const o of orders) { const k = keyFn(o) || '—'; m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].map(([key, count]) => ({ key, count })); };
  return {
    byCustomer: byKey((o) => o.customer),
    bySalesOrder: byKey((o) => o.soNo),
    byProduct: byKey((o) => o.product),
    byTransporter: byKey((o) => o.transporterName),
    byStatus: byKey((o) => o.status),
    pending: D().requests.filter((r) => !['Dispatched', 'Cancelled', 'Rejected'].includes(r.status)).length,
    delayed: orders.filter((o) => o.delayed).map(orderSummary),
    exceptions: orders.filter((o) => o.status === 'Delivery Exception').map(orderSummary),
    partial: orders.filter((o) => o.delivery && (o.delivery.damagedQty > 0 || o.delivery.shortageQty > 0)).map(orderSummary),
    challanRegister: orders.filter((o) => o.challan).map((o) => ({ number: o.challan.number, date: o.challan.date, order: o.number, cancelled: o.challan.cancelled })),
    ewayRegister: orders.filter((o) => o.eway).map((o) => ({ number: o.eway.ewbNumber, status: o.eway.status, validUntil: o.eway.validUntil, order: o.number })),
  };
}
export function auditLog(limit = 500) { return D().audit.slice(0, limit); }
