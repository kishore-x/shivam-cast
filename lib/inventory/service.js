// Inventory & Procurement – business logic and the stock ledger.
//
// Critical rules enforced here (see docs/inventory):
//  - POs never directly change stock; only an accepted GRN/inspection does.
//  - Only INSPECT_ACCEPT quantities become Available (issuable) stock.
//  - Rejected / Hold / Quarantine bins can never be reserved or issued.
//  - Every issue carries batch + heat number from the bin it was picked from.
//  - Every stock-changing call appends to I().ledger (immutable) before updating the bin.
//  - No negative stock, no duplicate postings (each op uses a lock + bin recomputation).
import * as XLSX from 'xlsx';
import { db, save, uid, now, nextSeq } from '../store.js';
import * as M from './model.js';
const { I, Rule, can, audit, withLock, findBin, findMaterial, findSupplier, findLocation, findMR, findPR, findPO, findGRN, findIssue, locByType } = M;

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const userName = (u) => u?.name || 'system';

// ---------------------------------------------------------------------------
// Ledger primitive – the only place that mutates a bin's qty.
// ---------------------------------------------------------------------------
function postLedger(bin, type, qty, { refType, refId, by, note } = {}) {
  const signed = qty; // caller passes signed qty (+in / -out)
  bin.qtyOnHand = round2(bin.qtyOnHand + signed);
  if (bin.qtyOnHand < -0.001) throw new Rule(`Stock cannot go negative for ${bin.materialId} / batch ${bin.batchNo}`);
  if (bin.qtyOnHand < 0) bin.qtyOnHand = 0;
  const entry = {
    id: uid('led_'), materialId: bin.materialId, binId: bin.id, type, qty: signed,
    batchNo: bin.batchNo, heatNo: bin.heatNo, unitCost: bin.unitCost,
    balanceAfter: bin.qtyOnHand, refType: refType || null, refId: refId || null,
    at: now(), by: by || 'system', note: note || null,
  };
  I().ledger.unshift(entry);
  return entry;
}

function recomputeStatus(bin) {
  if (bin.qtyOnHand <= 0 && !['Rejected', 'Scrapped'].includes(bin.status)) {
    // keep terminal statuses even at zero qty for traceability; otherwise mark Consumed
    if (['Available', 'Quarantine', 'Hold'].includes(bin.status)) bin.status = 'Consumed';
  }
}

// ---------------------------------------------------------------------------
// Material Master
// ---------------------------------------------------------------------------
export function listMaterials() { return I().materials.filter((m) => m.active !== false); }
function nextMaterialCode(taken = new Set()) {
  for (let n = I().materials.length + 1; ; n++) {
    const c = `MAT-${String(n).padStart(4, '0')}`;
    if (!taken.has(c) && !I().materials.some((m) => m.code === c)) return c;
  }
}
export function createMaterial(body, user) {
  if (!body.name) throw new Rule('Material name is required', 400);
  const code = body.code?.trim() || nextMaterialCode();
  if (I().materials.some((m) => m.code === code)) throw new Rule(`Material code ${code} already exists`, 409);
  const m = {
    id: uid('mat_'), code, name: body.name, category: body.category || 'Raw Material',
    uom: body.uom || 'Kg', hsn: body.hsn || '', trackBatch: body.trackBatch !== false, trackHeat: !!body.trackHeat,
    reorderMin: Number(body.reorderMin) || 0, reorderQty: Number(body.reorderQty) || 0,
    valuationMethod: 'WAC', avgCost: 0, designComponentKey: body.designComponentKey || null,
    active: true, createdAt: now(), createdBy: userName(user),
  };
  I().materials.push(m); save();
  audit('material.create', `Material ${m.code} – ${m.name} created`, user, 'material', m.id);
  return m;
}
export function updateMaterial(id, body, user) {
  const m = findMaterial(id); if (!m) throw new Rule('Material not found', 404);
  for (const k of ['name', 'category', 'uom', 'hsn', 'trackBatch', 'trackHeat', 'reorderMin', 'reorderQty', 'designComponentKey', 'active']) if (k in body) m[k] = body[k];
  save(); audit('material.update', `Material ${m.code} updated`, user, 'material', m.id);
  return m;
}

// ---------- Bulk import from Excel ----------
export const IMPORT_COLUMNS = ['Code', 'Name', 'Category', 'UoM', 'HSN', 'Track Batch', 'Track Heat', 'Reorder Min', 'Reorder Qty'];
export function materialTemplate() {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([IMPORT_COLUMNS, ['', 'SA240 TP321 Sheet (example – delete this row)', 'Raw Material', 'Kg', '7219', 'Yes', 'Yes', 100, 300]]);
  ws['!cols'] = IMPORT_COLUMNS.map((c) => ({ wch: c === 'Name' ? 40 : 14 }));
  XLSX.utils.book_append_sheet(wb, ws, 'Materials');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
const yesNo = (v, dflt) => {
  if (v === undefined || v === null || String(v).trim() === '') return dflt;
  const s = String(v).trim().toLowerCase();
  if (['yes', 'y', 'true', '1'].includes(s)) return true;
  if (['no', 'n', 'false', '0'].includes(s)) return false;
  return null;
};
// Validates every row first; writes nothing unless the whole sheet is clean (commit=true and no
// errors), so a bad file never leaves a half-imported master.
export function importMaterials(buf, { commit }, user) {
  let rows;
  try {
    const wb = XLSX.read(buf, { type: 'buffer' });
    rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  } catch { throw new Rule('Could not read the file – upload an .xlsx or .xls workbook', 400); }
  if (!rows.length) throw new Rule('The first sheet has no data rows', 400);
  const key = (r, col) => { const k = Object.keys(r).find((x) => x.trim().toLowerCase() === col.toLowerCase()); return k ? r[k] : ''; };
  const seen = new Set();
  const preview = rows.map((r, i) => {
    const errors = [];
    const code = String(key(r, 'Code')).trim();
    const name = String(key(r, 'Name')).trim();
    if (!name) errors.push('Name is required');
    if (code) {
      if (seen.has(code)) errors.push(`Code ${code} appears twice in this file`);
      else if (I().materials.some((m) => m.code === code)) errors.push(`Code ${code} already exists`);
      seen.add(code);
    }
    const trackBatch = yesNo(key(r, 'Track Batch'), true), trackHeat = yesNo(key(r, 'Track Heat'), false);
    if (trackBatch === null) errors.push('Track Batch must be Yes or No');
    if (trackHeat === null) errors.push('Track Heat must be Yes or No');
    const num = (col) => { const v = key(r, col); if (v === '') return 0; const n = Number(v); if (!Number.isFinite(n) || n < 0) errors.push(`${col} must be a number ≥ 0`); return n; };
    const reorderMin = num('Reorder Min'), reorderQty = num('Reorder Qty');
    return { row: i + 2, code, name, category: String(key(r, 'Category')).trim() || 'Raw Material', uom: String(key(r, 'UoM')).trim() || 'Kg', hsn: String(key(r, 'HSN')).trim(), trackBatch, trackHeat, reorderMin, reorderQty, errors };
  });
  const bad = preview.filter((p) => p.errors.length);
  if (!commit || bad.length) return { committed: false, total: preview.length, errorCount: bad.length, rows: preview };
  const taken = new Set(preview.map((p) => p.code).filter(Boolean));
  const created = preview.map((p) => {
    const code = p.code || nextMaterialCode(taken); taken.add(code);
    return createMaterial({ ...p, code }, user);
  });
  audit('material.import', `${created.length} material(s) imported from Excel`, user, 'material', null);
  return { committed: true, total: created.length, errorCount: 0, rows: preview.map((p, i) => ({ ...p, code: created[i].code })) };
}

// ---------------------------------------------------------------------------
// Supplier Master
// ---------------------------------------------------------------------------
export function listSuppliers() { return I().suppliers.filter((s) => s.active !== false); }
export function createSupplier(body, user) {
  if (!body.name) throw new Rule('Supplier name is required', 400);
  const code = body.code?.trim() || `SUP-${String(I().suppliers.length + 1).padStart(4, '0')}`;
  const s = { id: uid('sup_'), code, name: body.name, gstin: body.gstin || '', contacts: body.contacts || [], paymentTerms: body.paymentTerms || '', address: body.address || '', active: true, createdAt: now(), createdBy: userName(user) };
  I().suppliers.push(s); save();
  audit('supplier.create', `Supplier ${s.code} – ${s.name} created`, user, 'supplier', s.id);
  return s;
}
export function updateSupplier(id, body, user) {
  const s = findSupplier(id); if (!s) throw new Rule('Supplier not found', 404);
  for (const k of ['name', 'gstin', 'contacts', 'paymentTerms', 'address', 'active']) if (k in body) s[k] = body[k];
  save(); audit('supplier.update', `Supplier ${s.code} updated`, user, 'supplier', s.id);
  return s;
}

// ---------------------------------------------------------------------------
// Stock overview helpers
// ---------------------------------------------------------------------------
export function availableQty(materialId) {
  return round2(I().bins.filter((b) => b.materialId === materialId && b.status === 'Available').reduce((s, b) => s + b.qtyOnHand - (b.qtyReserved || 0), 0));
}
export function onHandQty(materialId) {
  return round2(I().bins.filter((b) => b.materialId === materialId && ['Available', 'Quarantine', 'Hold'].includes(b.status)).reduce((s, b) => s + b.qtyOnHand, 0));
}
export function stockOverview() {
  return listMaterials().map((m) => {
    const bins = I().bins.filter((b) => b.materialId === m.id);
    const available = round2(bins.filter((b) => b.status === 'Available').reduce((s, b) => s + b.qtyOnHand - (b.qtyReserved || 0), 0));
    const onHand = round2(bins.filter((b) => ['Available', 'Quarantine', 'Hold'].includes(b.status)).reduce((s, b) => s + b.qtyOnHand, 0));
    const reserved = round2(bins.reduce((s, b) => s + (b.qtyReserved || 0), 0));
    const quarantine = round2(bins.filter((b) => b.status === 'Quarantine').reduce((s, b) => s + b.qtyOnHand, 0));
    const hold = round2(bins.filter((b) => b.status === 'Hold').reduce((s, b) => s + b.qtyOnHand, 0));
    const value = round2(bins.filter((b) => ['Available', 'Quarantine', 'Hold'].includes(b.status)).reduce((s, b) => s + b.qtyOnHand * (b.unitCost || 0), 0));
    return { id: m.id, code: m.code, name: m.name, uom: m.uom, category: m.category, onHand, available, reserved, quarantine, hold, value, avgCost: m.avgCost, belowReorder: m.reorderMin > 0 && onHand <= m.reorderMin };
  });
}
export function binsFor(materialId) { return I().bins.filter((b) => b.materialId === materialId).sort((a, b) => (a.receivedAt || '').localeCompare(b.receivedAt || '')); }
export function ledgerFor(materialId, limit = 500) { return I().ledger.filter((l) => l.materialId === materialId).slice(0, limit); }

// ---------------------------------------------------------------------------
// Material Request (demand) — from a job card's BOM, or ad-hoc
// ---------------------------------------------------------------------------
export function createMR(body, user) {
  if (!Array.isArray(body.lines) || !body.lines.length) throw new Rule('At least one material line is required', 400);
  const number = `MR-${nextSeq('mr')}`;
  const mr = {
    id: uid('mr_'), number, jobId: body.jobId || null, jobLabel: body.jobLabel || null,
    requestedBy: userName(user), requestedAt: now(), dueBy: body.dueBy || null, status: 'Submitted',
    lines: body.lines.map((l) => ({
      id: uid('mrl_'), materialId: l.materialId, qtyRequested: Number(l.qty) || 0,
      qtyReserved: 0, qtyIssued: 0,
    })),
    history: [{ at: now(), by: userName(user), action: 'created', note: body.jobId ? `From job ${body.jobId}` : 'Ad-hoc request' }],
  };
  I().mrs.unshift(mr); save();
  audit('mr.create', `${number} created (${mr.lines.length} line(s))`, user, 'mr', mr.id);
  return mrView(mr);
}
export function mrView(mr) {
  const lines = mr.lines.map((l) => {
    const mat = findMaterial(l.materialId);
    const avail = availableQty(l.materialId);
    const shortage = round2(Math.max(0, l.qtyRequested - l.qtyReserved - l.qtyIssued - Math.min(avail, l.qtyRequested)));
    return { ...l, materialCode: mat?.code, materialName: mat?.name, uom: mat?.uom, available: avail, shortage };
  });
  const status = lines.every((l) => l.qtyIssued >= l.qtyRequested) ? 'Fulfilled'
    : lines.some((l) => l.qtyIssued > 0 || l.qtyReserved > 0) ? 'Partially Fulfilled' : mr.status;
  if (mr.status !== 'Cancelled' && mr.status !== status) { mr.status = status; save(); }
  return { ...mr, lines, status: mr.status };
}
export function listMRs() { return I().mrs.map(mrView); }
export function cancelMR(id, user) {
  const mr = findMR(id); if (!mr) throw new Rule('Material Request not found', 404);
  if (mr.lines.some((l) => l.qtyIssued > 0)) throw new Rule('Cannot cancel – material already issued against this request');
  mr.status = 'Cancelled'; mr.history.push({ at: now(), by: userName(user), action: 'cancelled' }); save();
  audit('mr.cancel', `${mr.number} cancelled`, user, 'mr', mr.id);
  return mrView(mr);
}

// ---------------------------------------------------------------------------
// Purchase Requisition
// ---------------------------------------------------------------------------
export function createPR(body, user) {
  if (!Array.isArray(body.lines) || !body.lines.length) throw new Rule('At least one material line is required', 400);
  const number = `PR-${nextSeq('pr')}`;
  const pr = {
    id: uid('pr_'), number, status: 'Draft', sourceMrIds: body.sourceMrIds || [],
    requestedBy: userName(user), requestedAt: now(), neededBy: body.neededBy || null,
    lines: body.lines.map((l) => ({ id: uid('prl_'), materialId: l.materialId, qty: Number(l.qty) || 0, targetRate: Number(l.targetRate) || 0, suggestedSupplierId: l.suggestedSupplierId || null })),
    approval: null, history: [{ at: now(), by: userName(user), action: 'created' }],
  };
  I().prs.unshift(pr); save();
  audit('pr.create', `${number} created (${pr.lines.length} line(s))`, user, 'pr', pr.id);
  return prView(pr);
}
export function submitPR(id, user) {
  const pr = findPR(id); if (!pr) throw new Rule('PR not found', 404);
  if (pr.status !== 'Draft') throw new Rule('Only a draft PR can be submitted');
  pr.status = 'Pending Approval'; pr.approval = { chain: I().settings.pr.approvers, decisions: [] };
  pr.history.push({ at: now(), by: userName(user), action: 'submitted' }); save();
  audit('pr.submit', `${pr.number} submitted for approval`, user, 'pr', pr.id);
  return prView(pr);
}
function assertInChain(chain, user, what) {
  if (!chain?.includes(user?.role)) throw new Rule(`Approving ${what} is limited to: ${chain.join(', ')}. Your role (${user?.role}) is not in that list`, 403);
}
export function decidePR(id, decision, note, user) {
  const pr = findPR(id); if (!pr) throw new Rule('PR not found', 404);
  if (pr.status !== 'Pending Approval') throw new Rule('PR is not pending approval');
  assertInChain(pr.approval.chain, user, `this requisition`);
  if (userName(user) === pr.requestedBy) throw new Rule('The requester cannot also approve this PR (four-eyes rule)', 403);
  pr.approval.decisions.push({ by: userName(user), decision, note: note || '', at: now() });
  pr.status = decision === 'Approved' ? 'Approved' : 'Rejected';
  pr.history.push({ at: now(), by: userName(user), action: decision.toLowerCase(), note }); save();
  audit('pr.decide', `${pr.number} ${decision.toLowerCase()} by ${userName(user)}`, user, 'pr', pr.id);
  return prView(pr);
}
export function prView(pr) {
  const lines = pr.lines.map((l) => { const m = findMaterial(l.materialId); return { ...l, materialCode: m?.code, materialName: m?.name, uom: m?.uom }; });
  return { ...pr, lines };
}
export function listPRs() { return I().prs.map(prView); }

// ---------------------------------------------------------------------------
// Purchase Order
// ---------------------------------------------------------------------------
function poApprovalChain(totalValue) {
  const tiers = I().settings.po.tiers;
  const tier = tiers.find((t) => t.upto == null || totalValue <= t.upto) || tiers[tiers.length - 1];
  return tier.approvers;
}
export function createPO(body, user) {
  if (!body.supplierId) throw new Rule('Supplier is required', 400);
  if (!Array.isArray(body.lines) || !body.lines.length) throw new Rule('At least one material line is required', 400);
  const supplier = findSupplier(body.supplierId); if (!supplier) throw new Rule('Supplier not found', 404);
  const number = `PO-${nextSeq('po')}`;
  const lines = body.lines.map((l) => {
    const qty = Number(l.qty) || 0, rate = Number(l.rate) || 0, taxPct = Number(l.taxPct) || 0;
    return { id: uid('pol_'), materialId: l.materialId, qty, rate, taxPct, deliveryDate: l.deliveryDate || null, receivedQty: 0, rejectedQty: 0 };
  });
  const totalValue = round2(lines.reduce((s, l) => s + l.qty * l.rate * (1 + l.taxPct / 100), 0));
  const po = {
    id: uid('po_'), number, supplierId: supplier.id, status: 'Draft', prIds: body.prIds || [],
    currency: I().settings.defaultCurrency, totalValue, lines,
    createdBy: userName(user), createdAt: now(), approval: null, history: [{ at: now(), by: userName(user), action: 'created' }],
  };
  I().pos.unshift(po); save();
  if (po.prIds.length) for (const prId of po.prIds) { const pr = findPR(prId); if (pr && pr.status === 'Approved') { pr.status = 'Converted to PO'; } }
  save();
  audit('po.create', `${number} created for ${supplier.name} (₹${totalValue})`, user, 'po', po.id);
  return poView(po);
}
export function submitPO(id, user) {
  const po = findPO(id); if (!po) throw new Rule('PO not found', 404);
  if (po.status !== 'Draft') throw new Rule('Only a draft PO can be submitted');
  po.status = 'Pending Approval'; po.approval = { chain: poApprovalChain(po.totalValue), decisions: [] };
  po.history.push({ at: now(), by: userName(user), action: 'submitted' }); save();
  audit('po.submit', `${po.number} submitted for approval`, user, 'po', po.id);
  return poView(po);
}
export function decidePO(id, decision, note, user) {
  const po = findPO(id); if (!po) throw new Rule('PO not found', 404);
  if (po.status !== 'Pending Approval') throw new Rule('PO is not pending approval');
  assertInChain(po.approval.chain, user, `a purchase order of ${po.totalValue}`);
  if (userName(user) === po.createdBy) throw new Rule('The creator cannot also approve this PO (four-eyes rule)', 403);
  po.approval.decisions.push({ by: userName(user), decision, note: note || '', at: now() });
  po.status = decision === 'Approved' ? 'Approved' : 'Rejected';
  po.history.push({ at: now(), by: userName(user), action: decision.toLowerCase(), note }); save();
  audit('po.decide', `${po.number} ${decision.toLowerCase()} by ${userName(user)}`, user, 'po', po.id);
  return poView(po);
}
export function sendPO(id, user) {
  const po = findPO(id); if (!po) throw new Rule('PO not found', 404);
  if (po.status !== 'Approved') throw new Rule('PO must be approved before it is sent');
  po.status = 'Sent to Supplier'; po.sentAt = now();
  po.history.push({ at: now(), by: userName(user), action: 'sent' }); save();
  audit('po.send', `${po.number} marked sent to supplier`, user, 'po', po.id);
  return poView(po);
}
export function cancelPO(id, user) {
  const po = findPO(id); if (!po) throw new Rule('PO not found', 404);
  if (po.lines.some((l) => l.receivedQty > 0)) throw new Rule('Cannot cancel a PO that already has receipts');
  po.status = 'Cancelled'; po.history.push({ at: now(), by: userName(user), action: 'cancelled' }); save();
  audit('po.cancel', `${po.number} cancelled`, user, 'po', po.id);
  return poView(po);
}
export function poView(po) {
  const supplier = findSupplier(po.supplierId);
  const lines = po.lines.map((l) => { const m = findMaterial(l.materialId); return { ...l, materialCode: m?.code, materialName: m?.name, uom: m?.uom }; });
  return { ...po, lines, supplierName: supplier?.name, supplierCode: supplier?.code };
}
export function listPOs() { return I().pos.map(poView); }

// ---------------------------------------------------------------------------
// GRN + Incoming Inspection
// ---------------------------------------------------------------------------
export function createGRN(body, user) {
  return withLock(() => {
    const po = findPO(body.poId); if (!po) throw new Rule('Purchase Order not found', 404);
    if (!['Sent to Supplier', 'Partially Received'].includes(po.status)) throw new Rule('PO must be sent to the supplier before a GRN can be recorded against it');
    if (!Array.isArray(body.lines) || !body.lines.length) throw new Rule('At least one received line is required', 400);
    const number = `GRN-${nextSeq('grn')}`;
    const quarantine = locByType('quarantine');
    const grnLines = [];
    for (const l of body.lines) {
      const poLine = po.lines.find((x) => x.id === l.poLineId); if (!poLine) throw new Rule('PO line not found', 400);
      if (!(Number(l.qty) > 0)) throw new Rule('Received quantity must be greater than zero', 400);
      const qty = toStockQty(findMaterial(poLine.materialId), l.qty, l.unit).qty; // converted to the stock unit
      const remaining = poLine.qty - poLine.receivedQty;
      if (qty > remaining + 0.001) throw new Rule(`Received qty (${qty}) exceeds remaining PO qty (${remaining}) for this line`, 400);
      if (!l.batchNo) throw new Rule('Batch number is required for every received line', 400);
      const landedPct = I().settings.landedCostPct || 0;
      const unitCost = round2(poLine.rate * (1 + landedPct / 100));
      const bin = {
        id: uid('bin_'), materialId: poLine.materialId, locationId: quarantine.id, batchNo: l.batchNo, heatNo: l.heatNo || null,
        status: 'Quarantine', qtyOnHand: 0, qtyReserved: 0, unitCost, receivedAt: now(), grnLineId: null, mtcFileId: l.mtcFileId || null,
      };
      I().bins.push(bin);
      postLedger(bin, 'GRN_QUARANTINE', qty, { refType: 'grn', refId: null, by: userName(user), note: `${number} against ${po.number}` });
      poLine.receivedQty = round2(poLine.receivedQty + qty);
      grnLines.push({ id: uid('grnl_'), poLineId: poLine.id, materialId: poLine.materialId, qtyReceived: qty, batchNo: l.batchNo, heatNo: l.heatNo || null, mtcFileId: l.mtcFileId || null, unitCost, binId: bin.id, qtyAccepted: 0, qtyRejected: 0, qtyHold: 0 });
    }
    const grn = { id: uid('grn_'), number, poId: po.id, supplierChallanNo: body.supplierChallanNo || '', receivedBy: userName(user), receivedAt: now(), status: 'Awaiting Inspection', lines: grnLines };
    for (const gl of grn.lines) gl.binId = gl.binId; // already set
    I().grns.unshift(grn);
    for (const gl of grn.lines) { const l = I().ledger.find((e) => e.binId === gl.binId && e.refType === 'grn' && !e.refId); if (l) l.refId = grn.id; }
    po.status = po.lines.every((l) => l.receivedQty >= l.qty - 0.001) ? 'Fully Received' : 'Partially Received';
    save();
    audit('grn.create', `${number} recorded against ${po.number} (${grnLines.length} line(s), quarantined)`, user, 'grn', grn.id);
    return grnView(grn);
  });
}
export function grnView(grn) {
  const po = findPO(grn.poId);
  const lines = grn.lines.map((l) => { const m = findMaterial(l.materialId); const bin = findBin(l.binId); return { ...l, materialCode: m?.code, materialName: m?.name, uom: m?.uom, binStatus: bin?.status }; });
  return { ...grn, poNumber: po?.number, lines };
}
export function listGRNs() { return I().grns.map(grnView); }
export function pendingInspections() { return I().grns.filter((g) => g.status === 'Awaiting Inspection' || g.status === 'Partially Accepted').map(grnView); }

export function recordInspection(grnId, body, user) {
  return withLock(() => {
    const grn = findGRN(grnId); if (!grn) throw new Rule('GRN not found', 404);
    if (!Array.isArray(body.results) || !body.results.length) throw new Rule('At least one inspection result is required', 400);
    const inspection = { id: uid('ins_'), grnId: grn.id, inspectorId: user?.id, inspectorName: userName(user), at: now(), results: [] };
    const store = locByType('store'), hold = locByType('hold'), rejected = locByType('rejected');
    for (const r of body.results) {
      const gl = grn.lines.find((x) => x.id === r.grnLineId); if (!gl) throw new Rule('GRN line not found', 400);
      const bin = findBin(gl.binId); if (!bin) throw new Rule('Quarantine bin not found', 404);
      const accepted = Number(r.qtyAccepted) || 0, rejectedQty = Number(r.qtyRejected) || 0, hold_ = Number(r.qtyHold) || 0;
      const total = round2(accepted + rejectedQty + hold_);
      if (total > bin.qtyOnHand + 0.001) throw new Rule(`Disposed quantity (${total}) exceeds quarantined quantity (${bin.qtyOnHand})`, 400);
      if (total <= 0) throw new Rule('Enter at least one disposed quantity', 400);
      const by = userName(user);
      // move quarantine -> disposition, each disposition is its OWN bin so traceability + status stay clean
      if (accepted > 0) {
        postLedger(bin, 'INSPECT_REJECT', -accepted, { refType: 'inspection', refId: inspection.id, by, note: `moved to Available` }); // out of quarantine bin
        const abin = { id: uid('bin_'), materialId: bin.materialId, locationId: store.id, batchNo: bin.batchNo, heatNo: bin.heatNo, status: 'Available', qtyOnHand: 0, qtyReserved: 0, unitCost: bin.unitCost, receivedAt: bin.receivedAt, grnLineId: gl.id, mtcFileId: bin.mtcFileId };
        I().bins.push(abin);
        postLedger(abin, 'INSPECT_ACCEPT', accepted, { refType: 'inspection', refId: inspection.id, by, note: `${grn.number} accepted` });
        applyWeightedAverage(bin.materialId, accepted, bin.unitCost);
        gl.qtyAccepted = round2(gl.qtyAccepted + accepted);
      }
      if (rejectedQty > 0) {
        postLedger(bin, 'INSPECT_REJECT', -rejectedQty, { refType: 'inspection', refId: inspection.id, by, note: 'moved to Rejected' });
        const rbin = { id: uid('bin_'), materialId: bin.materialId, locationId: rejected.id, batchNo: bin.batchNo, heatNo: bin.heatNo, status: 'Rejected', qtyOnHand: 0, qtyReserved: 0, unitCost: bin.unitCost, receivedAt: bin.receivedAt, grnLineId: gl.id, mtcFileId: bin.mtcFileId };
        I().bins.push(rbin);
        postLedger(rbin, 'INSPECT_REJECT', rejectedQty, { refType: 'inspection', refId: inspection.id, by, note: `${grn.number} rejected: ${r.reason || 'no reason given'}` });
        gl.qtyRejected = round2(gl.qtyRejected + rejectedQty);
      }
      if (hold_ > 0) {
        postLedger(bin, 'INSPECT_HOLD', -hold_, { refType: 'inspection', refId: inspection.id, by, note: 'moved to Hold' });
        const hbin = { id: uid('bin_'), materialId: bin.materialId, locationId: hold.id, batchNo: bin.batchNo, heatNo: bin.heatNo, status: 'Hold', qtyOnHand: 0, qtyReserved: 0, unitCost: bin.unitCost, receivedAt: bin.receivedAt, grnLineId: gl.id, mtcFileId: bin.mtcFileId };
        I().bins.push(hbin);
        postLedger(hbin, 'INSPECT_HOLD', hold_, { refType: 'inspection', refId: inspection.id, by, note: `${grn.number} held: ${r.reason || 'pending decision'}` });
        gl.qtyHold = round2(gl.qtyHold + hold_);
      }
      recomputeStatus(bin);
      inspection.results.push({ grnLineId: gl.id, qtyAccepted: accepted, qtyRejected: rejectedQty, qtyHold: hold_, reason: r.reason || '' });
    }
    I().inspections.unshift(inspection);
    const fullyDisposed = grn.lines.every((l) => round2(l.qtyAccepted + l.qtyRejected + l.qtyHold) >= round2(l.qtyReceived) - 0.001);
    grn.status = !fullyDisposed ? 'Partially Accepted' : grn.lines.every((l) => l.qtyAccepted > 0 && l.qtyRejected === 0 && l.qtyHold === 0) ? 'Accepted' : grn.lines.some((l) => l.qtyAccepted > 0) ? 'Partially Accepted' : 'Rejected';
    save();
    audit('inspect.record', `Inspection recorded for ${grn.number} by ${userName(user)}`, user, 'grn', grn.id);
    return grnView(grn);
  });
}

function applyWeightedAverage(materialId, qty, unitCost) {
  const m = findMaterial(materialId); if (!m) return;
  // Average over accepted (Available) stock only – quarantined/held parts of the same receipt carry no
  // accepted value yet. Available already includes the newly accepted bin, hence the subtraction.
  const available = I().bins.filter((b) => b.materialId === materialId && b.status === 'Available').reduce((s, b) => s + b.qtyOnHand, 0);
  const priorQty = Math.max(0, available - qty);
  const priorValue = priorQty * (m.avgCost || 0);
  const newValue = priorValue + qty * unitCost;
  const newQty = priorQty + qty;
  m.avgCost = newQty > 0 ? round2(newValue / newQty) : unitCost;
}

// ---------------------------------------------------------------------------
// Reservation + Issue (FIFO by receipt date unless bin specified)
// ---------------------------------------------------------------------------
function pickBins(materialId, qty, preferredBinId) {
  const candidates = I().bins.filter((b) => b.materialId === materialId && b.status === 'Available' && (b.qtyOnHand - (b.qtyReserved || 0)) > 0)
    .sort((a, b) => (a.receivedAt || '').localeCompare(b.receivedAt || ''));
  if (preferredBinId) { const b = candidates.find((x) => x.id === preferredBinId); if (b) return [[b, Math.min(qty, b.qtyOnHand - (b.qtyReserved || 0))]]; }
  const picks = []; let remaining = qty;
  for (const b of candidates) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, b.qtyOnHand - (b.qtyReserved || 0));
    if (take > 0) { picks.push([b, round2(take)]); remaining = round2(remaining - take); }
  }
  if (remaining > 0.001) throw new Rule('Not enough available stock to fulfil this quantity');
  return picks;
}

export function reserveForMR(mrId, body, user) {
  return withLock(() => {
    const mr = findMR(mrId); if (!mr) throw new Rule('Material Request not found', 404);
    const line = mr.lines.find((l) => l.id === body.lineId); if (!line) throw new Rule('MR line not found', 404);
    const qty = Number(body.qty) || 0; if (qty <= 0) throw new Rule('Quantity must be greater than zero', 400);
    const remaining = round2(line.qtyRequested - line.qtyReserved - line.qtyIssued);
    if (qty > remaining + 0.001) throw new Rule(`Cannot reserve more than the outstanding quantity (${remaining})`, 400);
    const picks = pickBins(line.materialId, qty, body.binId);
    const by = userName(user);
    for (const [bin, take] of picks) {
      bin.qtyReserved = round2((bin.qtyReserved || 0) + take);
      postLedger(bin, 'RESERVE', 0, { refType: 'mr', refId: mr.id, by, note: `${take} reserved for ${mr.number}` });
      I().reservations.unshift({ id: uid('rsv_'), mrId: mr.id, mrLineId: line.id, materialId: line.materialId, binId: bin.id, qty: take, status: 'Active', by, at: now() });
    }
    line.qtyReserved = round2(line.qtyReserved + qty);
    save();
    audit('stock.reserve', `${qty} of material reserved for ${mr.number}`, user, 'mr', mr.id);
    return mrView(mr);
  });
}

export function issueForMR(mrId, body, user) {
  return withLock(() => {
    const mr = findMR(mrId); if (!mr) throw new Rule('Material Request not found', 404);
    const line = mr.lines.find((l) => l.id === body.lineId); if (!line) throw new Rule('MR line not found', 404);
    let qty = Number(body.qty) || 0; if (qty <= 0) throw new Rule('Quantity must be greater than zero', 400);
    const by = userName(user);
    const number = `ISS-${nextSeq('iss')}`;
    const issueLines = [];
    // first consume reservations tied to this line, then free stock
    let reservedPool = I().reservations.filter((r) => r.mrLineId === line.id && r.status === 'Active');
    let remaining = qty;
    for (const r of reservedPool) {
      if (remaining <= 0) break;
      const bin = findBin(r.binId); if (!bin || bin.status !== 'Available') continue;
      const take = Math.min(remaining, r.qty);
      bin.qtyReserved = round2(Math.max(0, bin.qtyReserved - take));
      postLedger(bin, 'ISSUE', -take, { refType: 'mr', refId: mr.id, by, note: `${number} issued for ${mr.number}` });
      recomputeStatus(bin);
      r.qty = round2(r.qty - take); if (r.qty <= 0) r.status = 'Issued';
      issueLines.push({ id: uid('issl_'), materialId: line.materialId, binId: bin.id, batchNo: bin.batchNo, heatNo: bin.heatNo, qty: take, unitCost: bin.unitCost, serialNo: body.serialNo || null });
      remaining = round2(remaining - take);
      line.qtyReserved = round2(Math.max(0, line.qtyReserved - take));
    }
    if (remaining > 0) {
      const picks = pickBins(line.materialId, remaining);
      for (const [bin, take] of picks) {
        postLedger(bin, 'ISSUE', -take, { refType: 'mr', refId: mr.id, by, note: `${number} issued for ${mr.number}` });
        recomputeStatus(bin);
        issueLines.push({ id: uid('issl_'), materialId: line.materialId, binId: bin.id, batchNo: bin.batchNo, heatNo: bin.heatNo, qty: take, unitCost: bin.unitCost, serialNo: body.serialNo || null });
      }
    }
    line.qtyIssued = round2(line.qtyIssued + qty);
    const issue = { id: uid('iss_'), number, mrId: mr.id, jobId: mr.jobId, issuedBy: by, issuedAt: now(), status: 'Issued', lines: issueLines };
    I().issues.unshift(issue);
    save();
    audit('stock.issue', `${number}: ${qty} issued against ${mr.number}${mr.jobId ? ` (job ${mr.jobId})` : ''}`, user, 'issue', issue.id);
    return issueView(issue);
  });
}
export function issueView(iss) {
  const lines = iss.lines.map((l) => { const m = findMaterial(l.materialId); return { ...l, materialCode: m?.code, materialName: m?.name, uom: m?.uom }; });
  return { ...iss, lines };
}
export function listIssues(jobId) { return I().issues.filter((i) => !jobId || i.jobId === jobId).map(issueView); }

export function unreserve(mrId, lineId, user) {
  return withLock(() => {
    const mr = findMR(mrId); if (!mr) throw new Rule('Material Request not found', 404);
    const line = mr.lines.find((l) => l.id === lineId); if (!line) throw new Rule('MR line not found', 404);
    const res = I().reservations.filter((r) => r.mrLineId === lineId && r.status === 'Active');
    const by = userName(user);
    for (const r of res) {
      const bin = findBin(r.binId); if (!bin) continue;
      bin.qtyReserved = round2(Math.max(0, bin.qtyReserved - r.qty));
      postLedger(bin, 'UNRESERVE', 0, { refType: 'mr', refId: mr.id, by, note: `released ${r.qty}` });
      r.status = 'Released';
    }
    line.qtyReserved = 0; save();
    audit('stock.unreserve', `Reservation released for ${mr.number}`, user, 'mr', mr.id);
    return mrView(mr);
  });
}

// ---------------------------------------------------------------------------
// Returns, Scrap
// ---------------------------------------------------------------------------
export function createReturn(body, user) {
  return withLock(() => {
    if (!Array.isArray(body.lines) || !body.lines.length) throw new Rule('At least one return line is required', 400);
    const number = `RET-${nextSeq('ret')}`;
    const quarantine = locByType('quarantine');
    const by = userName(user);
    const lines = [];
    for (const l of body.lines) {
      const srcBin = findBin(l.binId); if (!srcBin) throw new Rule('Original bin not found', 404);
      const qty = Number(l.qty) || 0; if (qty <= 0) throw new Rule('Return quantity must be greater than zero', 400);
      const rbin = { id: uid('bin_'), materialId: srcBin.materialId, locationId: quarantine.id, batchNo: srcBin.batchNo, heatNo: srcBin.heatNo, status: 'Quarantine', qtyOnHand: 0, qtyReserved: 0, unitCost: srcBin.unitCost, receivedAt: now(), grnLineId: srcBin.grnLineId };
      I().bins.push(rbin);
      postLedger(rbin, 'RETURN_QUARANTINE', qty, { refType: 'return', refId: null, by, note: `Returned from job ${body.jobId || ''}` });
      lines.push({ id: uid('retl_'), materialId: srcBin.materialId, originalBinId: srcBin.id, binId: rbin.id, qty, reason: l.reason || '' });
    }
    const ret = { id: uid('ret_'), number, jobId: body.jobId || null, issueId: body.issueId || null, returnedBy: by, returnedAt: now(), status: 'Awaiting Inspection', lines };
    I().returns.unshift(ret);
    for (const l of lines) { const e = I().ledger.find((x) => x.binId === l.binId && x.refType === 'return' && !x.refId); if (e) e.refId = ret.id; }
    save();
    audit('stock.return', `${number}: material returned from job ${body.jobId || '—'}, awaiting re-inspection`, user, 'return', ret.id);
    return returnView(ret);
  });
}
export function decideReturn(id, body, user) {
  return withLock(() => {
    const ret = I().returns.find((r) => r.id === id || r.number === id); if (!ret) throw new Rule('Return not found', 404);
    if (ret.status !== 'Awaiting Inspection') throw new Rule('This return has already been dispositioned');
    const store = locByType('store'), scrap = locByType('scrap');
    const by = userName(user);
    for (const r of body.results || []) {
      const line = ret.lines.find((l) => l.id === r.lineId); if (!line) continue;
      const bin = findBin(line.binId); if (!bin) continue;
      const toStock = Number(r.qtyAccepted) || 0, toScrap = Number(r.qtyScrapped) || 0;
      if (round2(toStock + toScrap) > bin.qtyOnHand + 0.001) throw new Rule('Disposed quantity exceeds returned quantity', 400);
      if (toStock > 0) {
        postLedger(bin, 'RETURN_ACCEPT', -toStock, { refType: 'return', refId: ret.id, by, note: 'accepted back to stock' });
        const abin = { id: uid('bin_'), materialId: bin.materialId, locationId: store.id, batchNo: bin.batchNo, heatNo: bin.heatNo, status: 'Available', qtyOnHand: 0, qtyReserved: 0, unitCost: bin.unitCost, receivedAt: bin.receivedAt, grnLineId: bin.grnLineId };
        I().bins.push(abin);
        postLedger(abin, 'RETURN_ACCEPT', toStock, { refType: 'return', refId: ret.id, by, note: `${ret.number} re-accepted` });
      }
      if (toScrap > 0) {
        postLedger(bin, 'SCRAP', -toScrap, { refType: 'return', refId: ret.id, by, note: 'scrapped on return inspection' });
        const sbin = { id: uid('bin_'), materialId: bin.materialId, locationId: scrap.id, batchNo: bin.batchNo, heatNo: bin.heatNo, status: 'Scrapped', qtyOnHand: 0, qtyReserved: 0, unitCost: bin.unitCost, receivedAt: bin.receivedAt, grnLineId: bin.grnLineId };
        I().bins.push(sbin);
        postLedger(sbin, 'SCRAP', toScrap, { refType: 'return', refId: ret.id, by, note: `${ret.number} scrapped: ${r.reason || ''}` });
      }
      recomputeStatus(bin);
    }
    ret.status = (body.results || []).some((r) => Number(r.qtyScrapped) > 0) && !(body.results || []).some((r) => Number(r.qtyAccepted) > 0) ? 'Scrapped' : 'Accepted back to stock';
    save();
    audit('stock.return.decide', `${ret.number} dispositioned by ${userName(user)}`, user, 'return', ret.id);
    return returnView(ret);
  });
}
export function returnView(ret) {
  const lines = ret.lines.map((l) => { const m = findMaterial(l.materialId); return { ...l, materialCode: m?.code, materialName: m?.name, uom: m?.uom }; });
  return { ...ret, lines };
}
export function listReturns() { return I().returns.map(returnView); }

export function scrapDirect(body, user) {
  return withLock(() => {
    const bin = findBin(body.binId); if (!bin) throw new Rule('Bin not found', 404);
    if (!['Available', 'Hold'].includes(bin.status)) throw new Rule('Only Available or Hold stock can be scrapped directly');
    const qty = Number(body.qty) || 0; if (qty <= 0 || qty > bin.qtyOnHand - (bin.qtyReserved || 0) + 0.001) throw new Rule('Invalid scrap quantity', 400);
    const scrap = locByType('scrap'); const by = userName(user);
    postLedger(bin, 'SCRAP', -qty, { refType: 'scrap', refId: null, by, note: body.reason || 'Wastage' });
    const sbin = { id: uid('bin_'), materialId: bin.materialId, locationId: scrap.id, batchNo: bin.batchNo, heatNo: bin.heatNo, status: 'Scrapped', qtyOnHand: 0, qtyReserved: 0, unitCost: bin.unitCost, receivedAt: bin.receivedAt, grnLineId: bin.grnLineId };
    I().bins.push(sbin);
    const e = postLedger(sbin, 'SCRAP', qty, { refType: 'scrap', refId: null, by, note: body.reason || 'Wastage' });
    recomputeStatus(bin); save();
    audit('stock.scrap', `${qty} ${bin.materialId} scrapped: ${body.reason || ''}`, user, 'bin', bin.id);
    return { ok: true, binId: sbin.id };
  });
}

// ---------------------------------------------------------------------------
// Stock Transfer (between locations) and Adjustment (authorized correction)
// ---------------------------------------------------------------------------
export function createTransfer(body, user) {
  return withLock(() => {
    const toLoc = findLocation(body.toLocationId); if (!toLoc) throw new Rule('Destination location not found', 404);
    if (!Array.isArray(body.lines) || !body.lines.length) throw new Rule('At least one line is required', 400);
    const number = `XFER-${nextSeq('xfer')}`;
    const by = userName(user);
    const lines = [];
    for (const l of body.lines) {
      const bin = findBin(l.binId); if (!bin) throw new Rule('Bin not found', 404);
      if (bin.status !== 'Available') throw new Rule('Only Available stock can be transferred');
      const qty = Number(l.qty) || 0; if (qty <= 0 || qty > bin.qtyOnHand - (bin.qtyReserved || 0) + 0.001) throw new Rule('Invalid transfer quantity', 400);
      postLedger(bin, 'XFER_OUT', -qty, { refType: 'transfer', refId: null, by, note: `to ${toLoc.name}` });
      const nbin = { id: uid('bin_'), materialId: bin.materialId, locationId: toLoc.id, batchNo: bin.batchNo, heatNo: bin.heatNo, status: 'Available', qtyOnHand: 0, qtyReserved: 0, unitCost: bin.unitCost, receivedAt: bin.receivedAt, grnLineId: bin.grnLineId };
      I().bins.push(nbin);
      postLedger(nbin, 'XFER_IN', qty, { refType: 'transfer', refId: null, by, note: `from bin ${bin.id}` });
      recomputeStatus(bin);
      lines.push({ id: uid('xfl_'), materialId: bin.materialId, fromBinId: bin.id, toBinId: nbin.id, qty });
    }
    const xfer = { id: uid('xfer_'), number, fromLocationId: lines[0] ? findBin(lines[0].fromBinId).locationId : null, toLocationId: toLoc.id, status: 'Completed', by, at: now(), lines };
    I().transfers.unshift(xfer); save();
    audit('stock.transfer', `${number}: moved to ${toLoc.name}`, user, 'transfer', xfer.id);
    return xfer;
  });
}

export function createAdjustment(body, user) {
  const qtyDelta = Number(body.qtyDelta);
  if (!qtyDelta) throw new Rule('A non-zero quantity delta is required', 400);
  if (!body.reason) throw new Rule('A reason is required for a stock adjustment', 400);
  const bin = findBin(body.binId); if (!bin) throw new Rule('Bin not found', 404);
  const number = `ADJ-${nextSeq('adj')}`;
  const needsApproval = Math.abs(qtyDelta) > (I().settings.adj.requireAboveQty || 0);
  const adj = { id: uid('adj_'), number, binId: bin.id, materialId: bin.materialId, qtyDelta, reason: body.reason, status: needsApproval ? 'Pending Approval' : 'Approved', requestedBy: userName(user), requestedAt: now(), approval: null };
  if (needsApproval) adj.approval = { chain: I().settings.adj.approvers, decisions: [] };
  else applyAdjustment(adj, user);
  I().adjustments.unshift(adj); save();
  audit('stock.adjust', `${number}: ${qtyDelta > 0 ? '+' : ''}${qtyDelta} on bin ${bin.id} – ${body.reason}`, user, 'adjustment', adj.id);
  return adj;
}
function applyAdjustment(adj, user) {
  const bin = findBin(adj.binId); const by = userName(user);
  postLedger(bin, adj.qtyDelta > 0 ? 'ADJ_IN' : 'ADJ_OUT', adj.qtyDelta, { refType: 'adjustment', refId: adj.id, by, note: adj.reason });
  recomputeStatus(bin);
}
export function decideAdjustment(id, decision, note, user) {
  return withLock(() => {
    const adj = I().adjustments.find((a) => a.id === id || a.number === id); if (!adj) throw new Rule('Adjustment not found', 404);
    if (adj.status !== 'Pending Approval') throw new Rule('This adjustment is not pending approval');
    assertInChain(adj.approval.chain, user, 'this stock adjustment');
    if (userName(user) === adj.requestedBy) throw new Rule('The requester cannot also approve this adjustment (four-eyes rule)', 403);
    adj.approval.decisions.push({ by: userName(user), decision, note: note || '', at: now() });
    adj.status = decision === 'Approved' ? 'Approved' : 'Rejected';
    if (adj.status === 'Approved') applyAdjustment(adj, user);
    save();
    audit('stock.adjust.decide', `${adj.number} ${decision.toLowerCase()} by ${userName(user)}`, user, 'adjustment', adj.id);
    return adj;
  });
}
export function listAdjustments() { return I().adjustments; }

// ---------------------------------------------------------------------------
// Finished Goods — the one authorized path between Dispatch and the stock
// ledger. Dispatch never edits a bin directly: it calls these, which are the
// same postLedger/bin machinery every other transaction uses, so finished
// goods reconcile the same way raw materials do.
//   receiveFinishedGoods  – idempotent top-up once Production + Quality clear a job
//   reserveFinishedGoods  – holds qty the moment a dispatch request is made/approved
//   unreserveFinishedGoods – releases that hold if the request/order is rejected/cancelled
//   issueFinishedGoods    – the actual stock deduction, posted at physical dispatch
// ---------------------------------------------------------------------------
const fgCode = (jobId) => `FG-${jobId}`;
function ensureFgMaterial(jobId, label) {
  const code = fgCode(jobId);
  let m = I().materials.find((x) => x.code === code);
  if (!m) {
    m = { id: uid('mat_'), code, name: label || `Finished goods – ${jobId}`, category: 'Finished Goods', uom: 'Nos', trackBatch: false, trackHeat: false, reorderMin: 0, reorderQty: 0, valuationMethod: 'WAC', avgCost: 0, designComponentKey: null, jobId, active: true, createdAt: now(), createdBy: 'system' };
    I().materials.push(m); save();
  }
  return m;
}
function fgBin(jobId) {
  const m = I().materials.find((x) => x.code === fgCode(jobId));
  if (!m) return null;
  return I().bins.find((b) => b.materialId === m.id && b.status === 'Available') || null;
}
export function finishedGoodsAvailable(jobId) {
  const b = fgBin(jobId); return b ? round2(b.qtyOnHand - (b.qtyReserved || 0)) : 0;
}
export function finishedGoodsOnHand(jobId) {
  const b = fgBin(jobId); return b ? b.qtyOnHand : 0;
}
// Tops up to `clearedQty` only — never decreases. Safe to call on every readiness read:
// the first call creates the receipt, later calls are no-ops once the job is fully topped up.
export function receiveFinishedGoods(jobId, clearedQty, label, user) {
  const qty = round2(clearedQty);
  if (qty <= 0) return;
  const m = ensureFgMaterial(jobId, label);
  const store = M.locByType('store');
  let bin = fgBin(jobId);
  if (!bin) {
    bin = { id: uid('bin_'), materialId: m.id, locationId: store.id, batchNo: null, heatNo: null, status: 'Available', qtyOnHand: 0, qtyReserved: 0, unitCost: 0, receivedAt: now(), grnLineId: null };
    I().bins.push(bin);
  }
  // Compare against cumulative receipts, never against current on-hand: on-hand legitimately
  // drops once units are issued (dispatched), and re-topping-up to the original cleared qty
  // would silently re-create stock that has already physically left the building.
  const alreadyReceived = round2(I().ledger.filter((l) => l.materialId === m.id && l.type === 'FG_RECEIPT').reduce((s, l) => s + l.qty, 0));
  const delta = round2(qty - alreadyReceived);
  if (delta <= 0) return; // already received up to this cleared quantity
  postLedger(bin, 'FG_RECEIPT', delta, { refType: 'job', refId: jobId, by: userName(user) || 'system', note: `Production + Quality cleared ${delta} unit(s) of ${jobId}` });
  save();
}
export function reserveFinishedGoods(jobId, qty, refType, refId, user) {
  const bin = fgBin(jobId);
  const avail = bin ? round2(bin.qtyOnHand - (bin.qtyReserved || 0)) : 0;
  if (!bin || qty > avail + 0.001) throw new Rule(`Only ${avail} finished unit(s) of ${jobId} are available to dispatch`, 409);
  bin.qtyReserved = round2((bin.qtyReserved || 0) + qty);
  postLedger(bin, 'FG_RESERVE', 0, { refType, refId, by: userName(user), note: `${qty} reserved for dispatch` });
  save();
}
export function unreserveFinishedGoods(jobId, qty, refType, refId, user) {
  const bin = fgBin(jobId); if (!bin) return;
  bin.qtyReserved = round2(Math.max(0, (bin.qtyReserved || 0) - qty));
  postLedger(bin, 'FG_UNRESERVE', 0, { refType, refId, by: userName(user), note: `${qty} released` });
  save();
}
export function issueFinishedGoods(jobId, qty, refType, refId, user) {
  const bin = fgBin(jobId);
  if (!bin || qty > bin.qtyOnHand + 0.001) throw new Rule(`Cannot dispatch ${qty} units of ${jobId} – only ${bin ? bin.qtyOnHand : 0} in finished-goods stock`, 409);
  bin.qtyReserved = round2(Math.max(0, (bin.qtyReserved || 0) - qty));
  postLedger(bin, 'FG_ISSUE', -qty, { refType, refId, by: userName(user), note: `${qty} dispatched` });
  recomputeStatus(bin);
  save();
}

// ---------------------------------------------------------------------------
// Dashboard / Reports
// ---------------------------------------------------------------------------
export function dashboard() {
  const overview = stockOverview();
  const belowReorder = overview.filter((m) => m.belowReorder);
  const totalValue = round2(overview.reduce((s, m) => s + m.value, 0));
  return {
    kpis: {
      materials: overview.length,
      totalStockValue: totalValue,
      belowReorder: belowReorder.length,
      pendingInspections: pendingInspections().length,
      openPRs: I().prs.filter((p) => p.status === 'Pending Approval').length,
      openPOs: I().pos.filter((p) => ['Pending Approval', 'Approved', 'Sent to Supplier', 'Partially Received'].includes(p.status)).length,
      pendingAdjustments: I().adjustments.filter((a) => a.status === 'Pending Approval').length,
      quarantineQty: round2(I().bins.filter((b) => b.status === 'Quarantine').reduce((s, b) => s + b.qtyOnHand, 0)),
    },
    belowReorder: belowReorder.slice(0, 10),
    recentLedger: I().ledger.slice(0, 15),
    openMRs: listMRs().filter((m) => !['Fulfilled', 'Cancelled'].includes(m.status)).slice(0, 10),
  };
}
export function valuationReport() {
  return stockOverview().map((m) => ({ code: m.code, name: m.name, uom: m.uom, onHand: m.onHand, avgCost: m.avgCost, value: m.value }));
}
export function auditLog(limit = 500) { return I().audit.slice(0, limit); }

// ---------------------------------------------------------------------------
// Settings: approval limits
// ---------------------------------------------------------------------------
const APPROVER_ROLES = ['admin', 'purchase_manager', 'inventory_manager', 'accounts_manager'];
export function updateApprovalSettings(body, user) {
  const S = I().settings; const before = JSON.parse(JSON.stringify({ pr: S.pr, po: S.po, adj: S.adj, landedCostPct: S.landedCostPct }));
  const roles = (r, what) => {
    if (!Array.isArray(r) || !r.length) throw new Rule(`${what}: choose at least one approver role`, 400);
    const bad = r.filter((x) => !APPROVER_ROLES.includes(x)); if (bad.length) throw new Rule(`${what}: ${bad.join(', ')} cannot be an approver`, 400);
    if (!r.includes('admin')) throw new Rule(`${what}: keep admin as an approver so nothing can get stuck`, 400);
    return r;
  };
  if (body.pr) S.pr = { ...S.pr, approvers: roles(body.pr.approvers, 'Purchase requisition') };
  if (body.po) {
    const tiers = body.po.tiers;
    if (!Array.isArray(tiers) || !tiers.length) throw new Rule('Add at least one purchase order approval tier', 400);
    let prev = 0;
    const clean = tiers.map((t, i) => {
      const last = i === tiers.length - 1;
      if (last) { if (t.upto != null && t.upto !== '') throw new Rule('The last tier must have no upper limit', 400); }
      else { const v = Number(t.upto); if (!(v > prev)) throw new Rule(`Tier ${i + 1}: the limit must be above the previous one`, 400); prev = v; }
      return { upto: last ? null : Number(t.upto), approvers: roles(t.approvers, `PO tier ${i + 1}`) };
    });
    S.po = { tiers: clean };
  }
  if (body.adj) {
    const v = Number(body.adj.requireAboveQty); if (!(v >= 0)) throw new Rule('Adjustment threshold must be zero or more', 400);
    S.adj = { requireAboveQty: v, approvers: roles(body.adj.approvers, 'Stock adjustment') };
  }
  if ('landedCostPct' in body) { const v = Number(body.landedCostPct); if (!(v >= 0 && v <= 100)) throw new Rule('Landed cost uplift must be 0–100%', 400); S.landedCostPct = v; }
  save();
  audit('settings.update', 'Approval limits updated', user, 'settings', null);
  return { ...S, approverRoles: APPROVER_ROLES, before };
}

// ---------------------------------------------------------------------------
// Unit conversion: a material is stocked in one unit; suppliers may deliver in another
// (e.g. stocked in Kg, delivered as Sheets). Conversions are defined per material.
// ---------------------------------------------------------------------------
export function setConversions(id, list, user) {
  const m = findMaterial(id); if (!m) throw new Rule('Material not found', 404);
  const clean = [];
  for (const c of list || []) {
    const unit = String(c.unit || '').trim(); const factor = Number(c.factor);
    if (!unit) continue;
    if (unit.toLowerCase() === m.uom.toLowerCase()) throw new Rule(`${unit} is already the stock unit`, 400);
    if (!(factor > 0)) throw new Rule(`1 ${unit} must equal a positive number of ${m.uom}`, 400);
    if (clean.some((x) => x.unit.toLowerCase() === unit.toLowerCase())) throw new Rule(`${unit} is listed twice`, 400);
    clean.push({ unit, factor });
  }
  const before = m.conversions || [];
  m.conversions = clean; save();
  audit('material.conversions', `${m.code}: conversions ${clean.map((c) => `1 ${c.unit} = ${c.factor} ${m.uom}`).join('; ') || 'cleared'}`, user, 'material', m.id);
  return m;
}
export function toStockQty(material, qty, unit) {
  if (!unit || unit.toLowerCase() === material.uom.toLowerCase()) return { qty: Number(qty), factor: 1 };
  const c = (material.conversions || []).find((x) => x.unit.toLowerCase() === unit.toLowerCase());
  if (!c) throw new Rule(`No conversion from ${unit} to ${material.uom} is defined for ${material.code} – add it on the material first`, 400);
  return { qty: round2(Number(qty) * c.factor), factor: c.factor };
}
