// Demo data for Quality & Inspection – FICTIONAL customer, heat numbers, tolerances and readings.
// (Tolerances and measurements below are demo values only; real ones come from the drawing / QAP.)
import { db, save, uid, hashPassword } from '../store.js';
import * as PS from '../production/service.js';
import * as S from './service.js';

export const QUALITY_USERS = [
  { name: 'Vikas Rao', email: 'vikas.rao@shivamcast.demo', role: 'quality_manager' },
  { name: 'Neelam Joshi', email: 'neelam.joshi@shivamcast.demo', role: 'management' },
];
export function ensureQualityUsers() {
  let added = false;
  for (const u of QUALITY_USERS) if (!db.users.some((x) => x.email === u.email)) { db.users.push({ id: uid('usr_'), ...u, salespersonId: null, password: hashPassword('shivam123') }); added = true; }
  if (added) save();
}
const u = (email) => db.users.find((x) => x.email === email);
const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

function demoPdf(title, lines) {
  const esc = (s) => s.replace(/([()\\])/g, '\\$1');
  const all = [title, '', ...lines, '', 'DEMO PLACEHOLDER – fictional document for the Shivam Cast quality demo'];
  const content = `BT /F1 12 Tf 50 790 Td 18 TL\n${all.map((l) => `(${esc(l)}) Tj T*`).join('\n')}\nET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n ').join('\n')}\ntrailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

export async function seedQualityDemo() {
  ensureQualityUsers();
  const Q = S.ensureQuality();
  if (Q.reports.length || Q.mtcs.length) return;
  const mgr = u('ramesh.iyer@shivamcast.demo'), insp = u('anita.desai@shivamcast.demo'), qm = u('vikas.rao@shivamcast.demo');

  // ---- a finished job handed over by Production (fictional order, 4 units)
  const job = PS.importedJob({ soNo: '2794', customer: 'Kaveri Valves Pvt Ltd (demo)', partDescription: 'METALLIC EXPANSION BELLOW, SIZE- 300NB X 380 MML', quantity: 4, deliveryDatePO: d(10), committedDate: d(8), drawingNo: 'SC-4120-044', drawingRev: '1', qapNo: '11120-01', drawingApprovalDate: d(-30), specialInstructions: ['Customer TPI to witness final inspection.'], drawingApproved: true, issueDate: d(-24) }, mgr);
  const sec = (no) => job.sections.find((s) => s.no === no);
  for (const x of sec('9').steps) PS.setApplicability(job, sec('9').key, x.key, x.name === 'Air jet test' ? { na: false } : { na: true, reason: 'Not required as per QAP' }, mgr);
  for (const no of ['7', '11']) PS.setApplicability(job, sec(no).key, null, { na: true, reason: 'Not in this order' }, mgr);
  sec('1').person = 'Welder: R. Solanki'; sec('9').person = 'Testing: QC – S. Mehta';
  job.sections.forEach((s, si) => { if (s.na) return; s.steps.forEach((x, i) => { if (x.na) return; x.status = 'Completed'; x.plan = d(-22 + si); x.actual = d(-21 + si); x.by = 'Sunil Verma'; x.at = new Date().toISOString(); if (x.materialStatus) x.materialStatus = 'Available'; }); if (s.conclusion) { s.conclusionValue = 'Accepted'; s.conclusionBy = 'Sunil Verma'; s.conclusionAt = new Date().toISOString(); } });
  PS.completeProduction(job, mgr);
  PS.handover(job, mgr);
  PS.receiveHandover(job, qm);

  // ---- supplier MTCs
  const f1 = S.storeFile('MTC_SA240-316L_HT-88412.pdf', 'application/pdf', demoPdf('MATERIAL TEST CERTIFICATE', ['Certificate No: MTC/22/6641', 'Supplier: Mahalaxmi Steels Ltd', 'Material: SA240 TP316L sheet 0.5 mm', 'Heat No: HT-88412', 'Date: ' + d(-40)]), insp.name);
  const m1 = S.uploadMtc({ certNo: 'MTC/22/6641', supplier: 'Mahalaxmi Steels Ltd', material: 'Stainless steel sheet 0.5 mm', grade: 'SA240 TP316L', heat: 'HT-88412', certDate: d(-40), purchaseRef: 'PO 4471', quantity: '120 kg', jobs: [job.id] }, f1, insp);
  S.mtcStatus(m1, 'Under Verification', '', insp); S.mtcStatus(m1, 'Verified', 'Checked against heat marking on plates', qm);
  const f2 = S.storeFile('MTC_pipe_HT-5521.pdf', 'application/pdf', demoPdf('MATERIAL TEST CERTIFICATE', ['Certificate No: TC-2291', 'Supplier: Bharat Pipes & Tubes Pvt Ltd', 'Material: SA312 TP316L pipe 300 NB', 'Heat No: HT-5521', 'Date: ' + d(-33)]), insp.name);
  S.uploadMtc({ certNo: 'TC-2291', supplier: 'Bharat Pipes & Tubes Pvt Ltd', material: 'Seamless pipe 300 NB', grade: 'SA312 TP316L', heat: 'HT-5521', certDate: d(-33), purchaseRef: 'PO 4476', quantity: '4 m', jobs: [job.id] }, f2, insp);
  S.uploadMtc({ certNo: '', supplier: 'Mahalaxmi Steels Ltd', material: 'Flange plate 20 mm', grade: 'SA240 TP304', heat: '', purchaseRef: 'PO 4479', jobs: [job.id] }, null, insp);

  // ---- Dimensional report (approved, 4 serial numbers, Bellow + Collar)
  const dim = S.createReport('dimensional', job.id, {}, insp);
  S.editReport(dim, { fields: { gauge: 'RE/01/26-27', visualInspection: 'Satisfactory', materialCode: 'SA240 TP316L' } }, insp);
  S.editReport(dim, { plan: [
    { component: 'Bellow', characteristics: [
      { characteristic: 'Bellows I.D.', nominal: '305', tolerance: '±1', source: 'Drawing SC-4120-044 (demo)' }, { characteristic: 'Tangent O.D.', nominal: '326.2', tolerance: '±1', source: '' },
      { characteristic: 'Convolution depth', nominal: '21', tolerance: '±1', source: '' }, { characteristic: 'Overall length', nominal: '380', tolerance: '±3', source: '' } ] },
    { component: 'Collar', characteristics: [
      { characteristic: 'Collar I.D.', nominal: '327.2', tolerance: '±0.5', source: '' }, { characteristic: 'Collar width', nominal: '15', tolerance: '±0.5', source: '' }, { characteristic: 'Collar thickness', nominal: '3', tolerance: '±0.2', source: '' } ] },
    { component: 'Weld end', characteristics: [{ characteristic: 'End pipe I.D.', nominal: '300', tolerance: '±1', source: '' }, { characteristic: 'End pipe length', nominal: '100', tolerance: '±2', source: '' }] },
  ] }, insp);
  const reads = { Bellow: [[305.2, 326.0, 21.1, 379], [304.6, 326.5, 20.8, 381], [305.4, 326.1, 21.4, 378], [305.9, 326.3, 21.0, 380]], Collar: [[327.3, 15.1, 3.05], [327.0, 14.9, 3.0], [327.5, 15.2, 3.1], [327.2, 15.0, 2.95]], 'Weld end': [[300.4, 100.5], [299.8, 101.0], [300.2, 99.6], [300.9, 100.2]] };
  for (const [i, sn] of dim.serials.entries()) for (const p of dim.plan) p.characteristics.forEach((_, ci) => S.measure(dim, { serial: sn, component: p.component, index: ci, m1: reads[p.component][i][ci] }, insp));
  S.submit(dim, insp); S.review(dim, 'Approved', 'Verified against drawing', qm);

  // ---- PMI (draft – still being measured)
  const pmi = S.createReport('pmi', job.id, { component: 'Bellow', serials: [job.serials[0].sn] }, insp);
  S.editReport(pmi, { fields: { instrument: 'PMI analyser (demo)', instrumentSerial: 'RE/01/26-27', calibrationDue: d(120), overlayMaterial: 'N/A' }, rows: { readings: [{ location: 'Location A', heat: 'HT-88412', reading: '1', ni: '11.9', cr: '16.8', mo: '2.1', fe: '68.4', nb: '0.00', ti: '0.00' }, { location: '', heat: '', reading: '2', ni: '12.0', cr: '16.7', mo: '2.2', fe: '68.3', nb: '0.00', ti: '0.00' }] } }, insp);

  // ---- Final testing (approved, only the air jet test applicable)
  const fin = S.createReport('final', job.id, {}, insp);
  S.editReport(fin, { rows: { tests: fin.rows.tests.map((t) => (t.applicability === 'Required' ? { ...t, reference: 'Per QAP 11120-01', actual: 'No leakage observed', status: 'Passed', inspector: 'S. Mehta' } : t)) } }, insp);
  S.submit(fin, insp); S.review(fin, 'Approved', '', qm);

  // ---- In-process inspection with a failed checkpoint (visible on dashboards)
  const ip = S.createReport('inprocess', job.id, { component: 'Bellow', allowEarly: true, sectionName: '1 Bellow', stepName: 'Forming', serials: [job.serials[2].sn] }, insp);
  S.editReport(ip, { rows: { checks: [{ parameter: 'Convolution pitch after forming', reference: 'Drawing SC-4120-044 (demo)', actual: 'Pitch out by 1.5 mm', result: 'Failed', remarks: 'Reformed after die adjustment' }, { parameter: 'Surface finish', reference: 'Per QAP', actual: 'No scratches', result: 'Passed', remarks: '' }] }, result: 'Rework Required' }, insp);
  S.submit(ip, insp); S.review(ip, 'Rework Required', 'Re-form and re-check', qm);

  // ---- Customer document package (incomplete: PMI draft, one MTC unverified)
  const pkg = S.createPackage(job.id, insp);
  save();
}
