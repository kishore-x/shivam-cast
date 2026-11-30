// Demo data for Inventory & Procurement. Clearly labelled, deterministic, runs through the full
// lifecycle once: Material Master -> Supplier -> PR -> PO -> GRN -> Inspection -> Reserve -> Issue.
import { db, save, uid, hashPassword } from '../store.js';
import * as M from './model.js';
import * as S from './service.js';

export const INVENTORY_USERS = [
  { name: 'Kavita Shah', email: 'kavita.shah@shivamcast.demo', role: 'inventory_manager' },
  { name: 'Rohan Mehta', email: 'rohan.mehta@shivamcast.demo', role: 'purchase_executive' },
  { name: 'Suresh Patil', email: 'suresh.patil@shivamcast.demo', role: 'purchase_manager' },
];

export function ensureInventoryUsers() {
  let added = false;
  for (const u of INVENTORY_USERS) if (!db.users.some((x) => x.email === u.email)) { db.users.push({ id: uid('usr_'), ...u, salespersonId: null, password: hashPassword('shivam123') }); added = true; }
  if (added) save();
}

const user = (email) => db.users.find((u) => u.email === email);

export async function seedInventoryDemo() {
  ensureInventoryUsers();
  const I = M.ensureInventory();
  if (I.materials.length) return;
  const im = user('kavita.shah@shivamcast.demo'), pe = user('rohan.mehta@shivamcast.demo'), pm = user('suresh.patil@shivamcast.demo');

  const mats = [
    S.createMaterial({ code: 'MAT-SS316-SHT', name: 'SA240 TP316 Sheet (Bellows)', category: 'Raw Material', uom: 'Kg', trackBatch: true, trackHeat: true, reorderMin: 200, reorderQty: 500 }, im),
    S.createMaterial({ code: 'MAT-SS304-SHT', name: 'A240 SS304 Sheet (Collar/Flange)', category: 'Raw Material', uom: 'Kg', trackBatch: true, trackHeat: true, reorderMin: 150, reorderQty: 400 }, im),
    S.createMaterial({ code: 'MAT-MS-PLT', name: 'MS Plate (Lugs)', category: 'Raw Material', uom: 'Kg', trackBatch: true, trackHeat: false, reorderMin: 100, reorderQty: 300 }, im),
    S.createMaterial({ code: 'MAT-PIPE-316', name: 'SA240 TP316 Pipe (End Pipe)', category: 'Raw Material', uom: 'Meter', trackBatch: true, trackHeat: true, reorderMin: 20, reorderQty: 60 }, im),
    S.createMaterial({ code: 'MAT-GASKET', name: 'Gasket Sheet', category: 'Consumable', uom: 'Nos', trackBatch: false, trackHeat: false, reorderMin: 10, reorderQty: 50 }, im),
  ];
  const [ss316, ss304, ms, pipe, gasket] = mats;

  const sup1 = S.createSupplier({ name: 'Mahalaxmi Steels Pvt. Ltd.', code: 'SUP-0001', gstin: '27AACCM1234F1Z5', paymentTerms: 'Net 30', address: 'MIDC, Ambernath, Maharashtra' }, pe);
  const sup2 = S.createSupplier({ name: 'Konkan Metal Suppliers', code: 'SUP-0002', gstin: '27AACCK5678G1Z2', paymentTerms: 'Net 45', address: 'Taloja, Navi Mumbai' }, pe);

  // ---- Lifecycle 1: MR from a (simulated) job card -> shortage -> PR -> PO -> GRN -> Inspection -> Reserve -> Issue
  const mr1 = S.createMR({ jobId: 'JC-DEMO-01', jobLabel: 'Demo Job Card – SO-2611-021', dueBy: null, lines: [
    { materialId: ss316.id, qty: 320 },
    { materialId: ss304.id, qty: 120 },
    { materialId: ms.id, qty: 40 },
  ] }, im);

  const pr1 = S.createPR({ sourceMrIds: [mr1.id], lines: [
    { materialId: ss316.id, qty: 320, targetRate: 410, suggestedSupplierId: sup1.id },
    { materialId: ss304.id, qty: 120, targetRate: 365, suggestedSupplierId: sup1.id },
  ] }, pe);
  S.submitPR(pr1.id, pe);
  S.decidePR(pr1.id, 'Approved', 'Rates within budget', pm);

  const po1 = S.createPO({ supplierId: sup1.id, prIds: [pr1.id], lines: [
    { materialId: ss316.id, qty: 320, rate: 410, taxPct: 18, deliveryDate: null },
    { materialId: ss304.id, qty: 120, rate: 365, taxPct: 18, deliveryDate: null },
  ] }, pe);
  S.submitPO(po1.id, pe);
  S.decidePO(po1.id, 'Approved', 'Within tier 1 limit', pm);
  S.sendPO(po1.id, pe);

  const grn1 = S.createGRN({ poId: po1.id, supplierChallanNo: 'DC-9981', lines: [
    { poLineId: M.findPO(po1.id).lines[0].id, qty: 320, batchNo: 'B-SS316-0001', heatNo: 'HT-55214' },
    { poLineId: M.findPO(po1.id).lines[1].id, qty: 120, batchNo: 'B-SS304-0001', heatNo: 'HT-66310' },
  ] }, pe);

  S.recordInspection(grn1.id, { results: [
    { grnLineId: grn1.lines[0].id, qtyAccepted: 310, qtyRejected: 10, reason: 'Surface pitting on 10 kg at edge of coil' },
    { grnLineId: grn1.lines[1].id, qtyAccepted: 120, qtyRejected: 0 },
  ] }, im);

  S.reserveForMR(mr1.id, { lineId: M.findMR(mr1.id).lines[0].id, qty: 200 }, im);
  S.issueForMR(mr1.id, { lineId: M.findMR(mr1.id).lines[0].id, qty: 150 }, im);
  S.issueForMR(mr1.id, { lineId: M.findMR(mr1.id).lines[1].id, qty: 120 }, im);

  // ---- Lifecycle 2: a second, smaller job still awaiting shortage -> open PR pending approval
  S.createMR({ jobId: 'JC-DEMO-02', jobLabel: 'Demo Job Card – SO-2611-030', lines: [
    { materialId: pipe.id, qty: 30 },
    { materialId: gasket.id, qty: 8 },
  ] }, im);
  const pr2 = S.createPR({ lines: [{ materialId: pipe.id, qty: 30, targetRate: 1450, suggestedSupplierId: sup2.id }] }, pe);
  S.submitPR(pr2.id, pe);

  // ---- A stray GRN awaiting inspection, to populate the pending-inspection queue
  const po2 = S.createPO({ supplierId: sup2.id, lines: [{ materialId: ms.id, qty: 100, rate: 95, taxPct: 18 }] }, pe);
  S.submitPO(po2.id, pe); S.decidePO(po2.id, 'Approved', 'Routine restock', pm); S.sendPO(po2.id, pe);
  S.createGRN({ poId: po2.id, supplierChallanNo: 'DC-4420', lines: [{ poLineId: M.findPO(po2.id).lines[0].id, qty: 100, batchNo: 'B-MS-0002' }] }, pe);

  save();
}
