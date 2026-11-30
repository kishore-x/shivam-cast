// Demo data for Dispatch Management. Creates its own small, fully-cleared job (production complete +
// quality package approved) so the full dispatch lifecycle can be shown end-to-end, plus a second job
// still awaiting quality clearance so Dispatch Readiness has something to correctly exclude.
import { db, save, uid, hashPassword } from '../store.js';
import * as PS from '../production/service.js';
import * as QS from '../quality/service.js';
import * as M from './model.js';
import * as S from './service.js';

export const DISPATCH_USERS = [
  { name: 'Alok Bhatt', email: 'alok.bhatt@shivamcast.demo', role: 'dispatch_manager' },
  { name: 'Reena Kulkarni', email: 'reena.kulkarni@shivamcast.demo', role: 'dispatch_executive' },
  { name: 'Faisal Khan', email: 'faisal.khan@shivamcast.demo', role: 'packing_supervisor' },
];
export function ensureDispatchUsers() {
  let added = false;
  for (const u of DISPATCH_USERS) if (!db.users.some((x) => x.email === u.email)) { db.users.push({ id: uid('usr_'), ...u, salespersonId: null, password: hashPassword('shivam123') }); added = true; }
  if (added) save();
}
const user = (email) => db.users.find((u) => u.email === email);
const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

function demoPdf(title, lines) {
  const esc = (s) => s.replace(/([()\\])/g, '\\$1');
  const all = [title, '', ...lines, '', 'DEMO PLACEHOLDER – fictional document for the Shivam Cast dispatch demo'];
  const content = `BT /F1 12 Tf 50 790 Td 18 TL\n${all.map((l) => `(${esc(l)}) Tj T*`).join('\n')}\nET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n ').join('\n')}\ntrailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

function clearJobForDispatch(job, insp, qm, mgr) {
  const sec = (no) => job.sections.find((s) => s.no === no);
  for (const x of sec('9').steps) PS.setApplicability(job, sec('9').key, x.key, x.name === 'Air jet test' ? { na: false } : { na: true, reason: 'Not required as per QAP' }, mgr);
  for (const no of ['7', '11']) PS.setApplicability(job, sec(no).key, null, { na: true, reason: 'Not in this order' }, mgr);
  job.sections.forEach((s, si) => { if (s.na) return; s.steps.forEach((x) => { if (x.na) return; x.status = 'Completed'; x.actual = d(-10 + si); x.by = 'Sunil Verma'; x.at = new Date().toISOString(); if (x.materialStatus) x.materialStatus = 'Available'; }); if (s.conclusion) { s.conclusionValue = 'Accepted'; s.conclusionBy = 'Sunil Verma'; s.conclusionAt = new Date().toISOString(); } });
  PS.completeProduction(job, mgr);
  PS.handover(job, mgr);
  PS.receiveHandover(job, qm);

  const f1 = QS.storeFile('MTC_DISP_HT-77001.pdf', 'application/pdf', demoPdf('MATERIAL TEST CERTIFICATE', ['Certificate No: MTC/DISP/0091', 'Supplier: Mahalaxmi Steels Ltd', 'Heat No: HT-77001', 'Date: ' + d(-30)]), insp.name);
  const m1 = QS.uploadMtc({ certNo: 'MTC/DISP/0091', supplier: 'Mahalaxmi Steels Ltd', material: 'Stainless steel sheet', grade: 'SA240 TP316L', heat: 'HT-77001', certDate: d(-30), purchaseRef: 'PO 5510', quantity: '80 kg', jobs: [job.id] }, f1, insp);
  QS.mtcStatus(m1, 'Under Verification', '', insp); QS.mtcStatus(m1, 'Verified', 'Checked against heat marking', qm);

  const dim = QS.createReport('dimensional', job.id, {}, insp);
  if (dim.plan[0]) dim.plan[0].characteristics.push({ characteristic: 'Overall length', nominal: '380', tolerance: '±3', source: '' });
  else dim.plan.push({ component: 'Bellow', characteristics: [{ characteristic: 'Overall length', nominal: '380', tolerance: '±3', source: '' }] });
  for (const sn of dim.serials) QS.measure(dim, { serial: sn, component: dim.plan[0].component, index: 0, m1: 380.5 }, insp);
  QS.submit(dim, insp); QS.review(dim, 'Approved', 'Within tolerance', qm);

  const fin = QS.createReport('final', job.id, {}, insp);
  QS.editReport(fin, { rows: { tests: fin.rows.tests.map((t) => (t.applicability === 'Required' ? { ...t, reference: 'Per QAP', actual: 'No leakage observed', status: 'Passed', inspector: 'S. Mehta' } : t)) } }, insp);
  QS.submit(fin, insp); QS.review(fin, 'Approved', '', qm);

  const pkg = QS.createPackage(job.id, insp);
  QS.packageAction(pkg, 'review', {}, insp);
  QS.packageAction(pkg, 'approve', {}, qm);
  return job;
}

export async function seedDispatchDemo() {
  ensureDispatchUsers();
  const Dp = M.ensureDispatch();
  if (Dp.transporters.length) return;
  const dm = user('alok.bhatt@shivamcast.demo'), de = user('reena.kulkarni@shivamcast.demo'), ps = user('faisal.khan@shivamcast.demo');
  const prodMgr = user('ramesh.iyer@shivamcast.demo'), insp = user('anita.desai@shivamcast.demo'), qm = user('vikas.rao@shivamcast.demo');
  if (!prodMgr || !insp || !qm) return; // Production / Quality demo users not seeded yet

  const t1 = S.createTransporter({ name: 'Swift Road Carriers', gstin: '27AACCS9981F1Z1', contactPerson: 'Vinod Shetty', phone: '+91 98200 11223', address: 'Bhiwandi, Thane', vehicleTypes: 'Open truck, 14 ft; Container, 20 ft', serviceAreas: 'Maharashtra, Gujarat, Karnataka' }, dm);
  S.createTransporter({ name: 'Konkan Freight Lines', gstin: '27AACCK2210F1Z8', contactPerson: 'Ajit More', phone: '+91 98220 33445', address: 'Navi Mumbai', vehicleTypes: 'Flatbed, 32 ft', serviceAreas: 'Pan-India' }, dm);

  // ---- Job 1: fully cleared – runs through the entire dispatch lifecycle to "Delivered"
  const job1 = PS.importedJob({ soNo: 'SO-2611-090', customer: 'Deccan Sugar & Power Ltd (demo)', partDescription: 'METALLIC EXPANSION BELLOW, SIZE- 300NB X 380 MML', quantity: 10, deliveryDatePO: d(5), committedDate: d(3), drawingNo: 'SC-4188-010', drawingRev: '1', qapNo: '11180-00', drawingApprovalDate: d(-25), specialInstructions: [], drawingApproved: true, issueDate: d(-20) }, prodMgr);
  clearJobForDispatch(job1, insp, qm, prodMgr);

  const req1 = S.createRequest({ jobId: job1.id, qty: 6, deliveryAddress: 'Plot 14, MIDC Industrial Area, Solapur, Maharashtra 413006', destination: 'Solapur', requiredDate: d(2), expectedDeliveryDate: d(6), customerContact: 'Mr. R. Deshpande, +91 98230 00111', specialInstructions: 'Handle with care – thin-walled bellows.' }, de);
  S.submitRequest(req1.id, de);
  S.decideRequest(req1.id, 'Approved', 'Customer has confirmed receiving dock availability', dm);
  const pack1 = S.createPacking({ requestId: req1.id, packedQty: 6, remarks: 'Packed as per standard export crating', packages: [
    { type: 'Wooden Crate', count: 1, dimensions: '1200x600x600 mm', grossWeight: 420, netWeight: 380, material: 'Pine wood, fumigated', serialNos: job1.serials.slice(0, 6).map((s) => s.sn).join(', ') },
  ] }, ps);
  S.verifyPacking(pack1.id, dm);
  const order1 = S.createOrder({ requestId: req1.id }, de);
  S.planOrder(order1.id, { dispatchDate: d(1), transporterId: t1.id, vehicleType: 'Open truck, 14 ft', vehicleNumber: 'MH-04-AB-1234', expectedPickupTime: `${d(1)}T09:00`, expectedDeliveryDate: d(4), dispatchManager: dm.name, specialHandling: 'Upright orientation only' }, de);
  S.decideOrder(order1.id, 'Approved', 'Transporter and schedule confirmed', dm);
  S.generateChallan(order1.id, { date: d(1), reasonForTransportation: 'Supply of goods against sales order SO-2611-090' }, de);
  S.recordEway(order1.id, { status: 'Not Required', remarks: 'Intra-city movement below threshold' }, de);
  S.updateShipment(order1.id, { status: 'Dispatched', lrNumber: 'LR-99120', vehicleNumber: 'MH-04-AB-1234', remarks: 'Left factory gate' }, de);
  S.updateShipment(order1.id, { status: 'In Transit', remarks: 'En route via NH65' }, de);
  S.recordDelivery(order1.id, { deliveryDate: d(4), deliveredQty: 6, damagedQty: 0, shortageQty: 0, receivedBy: 'R. Deshpande (Stores)', customerContact: '+91 98230 00111', acknowledgement: 'Signed delivery challan copy received' }, de);
  S.approveDelivery(order1.id, dm);
  S.updateDocPackage(order1.id, { selected: ['delivery_challan', 'packing_list', 'dimensional', 'final', 'mtc'] }, de);
  S.approveDocPackage(order1.id, qm);
  S.submitDocPackage(order1.id, { date: d(4), recipient: 'customer.stores@deccansugar.demo' }, de);

  // ---- A second dispatch request against the SAME order for the remaining 4 units, left at
  // "Approved" so the UI shows packing/planning still pending – demonstrates partial dispatch.
  S.createRequest({ jobId: job1.id, qty: 4, deliveryAddress: 'Plot 14, MIDC Industrial Area, Solapur, Maharashtra 413006', destination: 'Solapur', requiredDate: d(10), expectedDeliveryDate: d(14) }, de);

  // ---- Job 2: production complete but quality clearance still pending – stays out of readiness
  const job2 = PS.importedJob({ soNo: 'SO-2611-095', customer: 'Konkan Chemicals Ltd (demo)', partDescription: 'METALLIC EXPANSION BELLOW, SIZE- 450NB X 420 MML', quantity: 2, deliveryDatePO: d(15), committedDate: d(12), drawingNo: 'SC-4190-002', drawingRev: '0', qapNo: '11182-00', drawingApprovalDate: d(-10), specialInstructions: [], drawingApproved: true, issueDate: d(-8) }, prodMgr);
  const j2sec = (no) => job2.sections.find((s) => s.no === no);
  for (const x of j2sec('9').steps) PS.setApplicability(job2, j2sec('9').key, x.key, x.name === 'Air jet test' ? { na: false } : { na: true, reason: 'Not required as per QAP' }, prodMgr);
  job2.sections.forEach((s) => { if (s.na) return; s.steps.forEach((x) => { if (x.na) return; x.status = 'Completed'; x.actual = d(-2); x.by = 'Sunil Verma'; x.at = new Date().toISOString(); if (x.materialStatus) x.materialStatus = 'Available'; }); if (s.conclusion) { s.conclusionValue = 'Accepted'; s.conclusionBy = 'Sunil Verma'; s.conclusionAt = new Date().toISOString(); } });
  PS.completeProduction(job2, prodMgr);
  PS.handover(job2, prodMgr);
  PS.receiveHandover(job2, qm);

  save();
}
