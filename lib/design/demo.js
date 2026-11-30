// Fictional demo data for the Design & Costing module. Every value here is DEMO data, clearly labelled in the UI.
import fs from 'node:fs';
import path from 'node:path';
import { db, save, uid, hashPassword } from '../store.js';
import * as M from './model.js';
import * as S from './service.js';
import { absPath } from '../attachments.js';

export const DESIGN_USERS = [
  { name: 'Ketan Joshi', email: 'ketan.joshi@shivamcast.demo', role: 'design_engineer' },
  { name: 'Pooja Nair', email: 'pooja.nair@shivamcast.demo', role: 'design_engineer' },
  { name: 'Mehul Trivedi', email: 'mehul.trivedi@shivamcast.demo', role: 'design_manager' },
];

export function ensureDesignUsers() {
  let added = false;
  for (const u of DESIGN_USERS) {
    if (!db.users.some((x) => x.email === u.email)) { db.users.push({ id: uid('usr_'), ...u, salespersonId: null, password: hashPassword('shivam123') }); added = true; }
  }
  if (!db.design?.materialRates?.some((r) => r.grade === 'SA240 TP304')) {
    M.ensureDesign().materialRates.push({ id: uid('mr_'), grade: 'SA240 TP304', form: 'sheet', rate: 330, validated: false, updatedAt: new Date().toISOString(), updatedBy: 'Seed' }, { id: uid('mr_'), grade: 'SA240 TP304', form: 'pipe', rate: 460, validated: false, updatedAt: new Date().toISOString(), updatedBy: 'Seed' });
    added = true;
  }
  if (added) save();
}

function docPdf(title, lines) {
  const esc = (s) => s.replace(/([()\\])/g, '\\$1');
  const all = [title, '', ...lines, '', 'DEMO PLACEHOLDER – fictional document for the Shivam Cast Design & Costing demo'];
  const content = `BT /F1 12 Tf 50 790 Td 18 TL\n${all.map((l) => `(${esc(l)}) Tj T*`).join('\n')}\nET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n ').join('\n')}\ntrailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const user = (email) => db.users.find((u) => u.email === email);
const enqByCompany = (frag) => db.enquiries.find((e) => (e.fields?.company_name?.value || '').includes(frag));

function manual(p, vals, who) {
  for (const [k, v] of Object.entries(vals)) S.verifyField(p, k, 'edit', v, who);
}
function addDoc(p, type, number, rev, desc, final, who, approver) {
  const f = S.storeFile(p.id, `${number}_rev${rev}.pdf`, 'application/pdf', docPdf(`${S.docLabel(type).toUpperCase()} ${number} REV ${rev}`, [`Customer: ${p.customer}`, `Project: ${p.id} · ${p.productType} · ${p.size}`, desc]), who.name, { kind: type });
  const d = S.addDocument(p, { type, number, rev, description: desc, final, fileId: f.id }, who);
  if (approver && !type.startsWith('customer')) { S.docDecision(p, d.id, 'submit', '', who); if (approver !== 'submit-only') S.docDecision(p, d.id, 'Approved', 'Reviewed – OK', approver); }
  return d;
}

export async function seedDesignDemo() {
  ensureDesignUsers();
  const D = M.ensureDesign();
  if (D.projects.length) return;
  const ketan = user('ketan.joshi@shivamcast.demo'), pooja = user('pooja.nair@shivamcast.demo'), mehul = user('mehul.trivedi@shivamcast.demo');
  const admin = user('admin@shivamcast.demo');

  // ---- DP 1: Vindhya – Workflow A1 (customer GA drawing), legacy PDF extracted, costing awaiting manager approval
  const e1 = enqByCompany('Vindhya');
  if (e1) {
    const p = S.projectFromEnquiry(e1, admin, { workflow: 'A1', engineerId: ketan.id });
    p.targetDate = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    const ga = db.emails.find((m) => m.id === e1.emailId)?.attachments?.find((a) => /pdf$/i.test(a.filename));
    if (ga && fs.existsSync(absPath(ga))) {
      const f = S.storeFile(p.id, ga.filename, 'application/pdf', fs.readFileSync(absPath(ga)), 'Sales enquiry', { kind: 'customer_drawing' });
      S.addDocument(p, { type: 'customer_drawing', number: 'VTPL-MECH-2214', rev: '0', description: 'Customer GA drawing received with enquiry', fileId: f.id }, admin);
    }
    p.inputsReviewedAt = new Date().toISOString(); p.inputsReviewedBy = ketan.name;
    M.setStatus(p, 'Legacy PDF Pending', ketan.name);
    const buf = fs.readFileSync(path.resolve('samples/sample-legacy-design-text.pdf'));
    const f = S.storeFile(p.id, 'EJ-analysis_Q-26-1187.pdf', 'application/pdf', buf, ketan.name, { kind: 'legacy_pdf' });
    const rec = { id: uid('pdf_'), fileId: f.id, filename: f.filename, status: 'Queued', uploadedBy: ketan.name, at: new Date().toISOString() };
    p.pdfs.push(rec);
    await S.processPdf(p, rec, ketan);
    S.acceptHigh(p, ketan);
    manual(p, { tangent: 15, extra_one_side: 25, collar_thickness: 3, end_pipe_thickness: 8, liner_thickness: 3, liner_quantity: 1, cover_thickness: 0, cover_moc: 'IS2062', overall_length: 254, nominal_size: '250 NB' }, ketan);
    S.requestApproval(p, 'extraction', ketan, 'All values checked against EJ analysis printout');
    S.decide(p, 'extraction', mehul, 'Approved', '');
    S.editDataEntry(p, { 'comp.end_pipe.id': 262, 'comp.liner.id': 251, 'comp.liner.width': 99, 'comp.tie_rod.length': 399, 'comp.cover.qty': 0, 'comp.shipping_angle.length': 244 }, ketan);
    S.requestApproval(p, 'engineering', ketan, 'Data entry complete');
    S.decide(p, 'engineering', mehul, 'Approved', '');
    S.generateBom(p, ketan);
    S.requestApproval(p, 'costing', ketan, 'Price sheet ready for review');
  }

  // ---- DP 2: Kerala PowerGen – A2, waiting for technical information from the customer
  const e2 = enqByCompany('Kerala');
  if (e2) {
    const p = S.projectFromEnquiry(e2, admin, { workflow: 'A2', engineerId: pooja.id });
    p.targetDate = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
  }

  // ---- DP 3: Kutch Refinery – A2, Shivam Cast prepares drawing & QAP; scanned legacy PDF via OCR awaiting review
  const e3 = enqByCompany('Kutch');
  if (e3) {
    const p = S.projectFromEnquiry(e3, admin, { workflow: 'A2', engineerId: ketan.id });
    p.inputsReviewedAt = new Date().toISOString(); p.inputsReviewedBy = ketan.name;
    M.setStatus(p, 'Design In Progress', ketan.name);
    addDoc(p, 'drawing', 'SCP-DRG-0451', '0', 'GA drawing – universal expansion joint 18" NB, 3 sets', false, ketan, mehul);
    addDoc(p, 'qap', 'SCP-QAP-0451', '0', 'QAP – hydro test 1.5×DP, DP test on welds, 100% RT on L-seams', false, ketan, 'submit-only');
    const buf = fs.readFileSync(path.resolve('samples/sample-legacy-design-scanned.pdf'));
    const f = S.storeFile(p.id, 'EJ-analysis_Q-26-1191_scan.pdf', 'application/pdf', buf, ketan.name, { kind: 'legacy_pdf' });
    const rec = { id: uid('pdf_'), fileId: f.id, filename: f.filename, status: 'Queued', uploadedBy: ketan.name, at: new Date().toISOString() };
    p.pdfs.push(rec);
    await S.processPdf(p, rec, ketan);
  }

  // ---- DP 4: BlueFrost HVAC – A1 fully approved and handed to Sales (Ready for Sales Quotation)
  const e4 = enqByCompany('BlueFrost');
  if (e4) {
    const p = S.projectFromEnquiry(e4, admin, { workflow: 'A1', engineerId: pooja.id });
    const ds = db.emails.find((m) => m.id === e4.emailId)?.attachments?.find((x) => /xlsx$/i.test(x.filename));
    if (ds && fs.existsSync(absPath(ds))) {
      const f = S.storeFile(p.id, ds.filename, ds.mimeType, fs.readFileSync(absPath(ds)), 'Sales enquiry', { kind: 'customer_spec' });
      S.addDocument(p, { type: 'customer_spec', number: 'BF-DS-01', rev: '0', description: 'Customer bellows datasheet (Excel) received with enquiry', fileId: f.id }, admin);
    }
    p.inputsReviewedAt = new Date().toISOString(); p.inputsReviewedBy = pooja.name;
    manual(p, { bellows_id: 168, thickness: 0.5, plies: 1, convolutions: 6, conv_height: 14, pitch: 12, bellows_material: 'SA240 TP304', collar_material: 'SA240 TP304', tangent: 15, extra_one_side: 20, collar_thickness: 2, end_pipe_thickness: 4.5, liner_quantity: 0, cover_thickness: 0, axial_compression: 10, lateral: 5 }, pooja);
    S.mapToDataEntry(p, pooja);
    S.editDataEntry(p, { 'comp.end_pipe.id': 159, 'comp.end_pipe.material': 'SA240 TP304', 'comp.collar.material': 'SA240 TP304', 'comp.tie_rod.length': 330, 'comp.lugs.length': 50, 'comp.lugs.width': 60, 'comp.lugs.thk': 12, 'comp.tie_rod.dia': 16, 'comp.tie_rod_nuts.size': 16, 'comp.tie_rod_nuts.qty': 12, 'comp.shipping_angle.length': 230 }, pooja);
    S.requestApproval(p, 'engineering', pooja, 'Based on customer datasheet');
    S.decide(p, 'engineering', mehul, 'Approved', '');
    S.requestApproval(p, 'costing', pooja, '');
    S.decide(p, 'costing', mehul, 'Approved', 'Rates as per current master');
    S.generateBom(p, pooja);
    S.handoffToSales(p, mehul);
  }

  // ---- DP 5: Deccan Sugar & Power – Workflow B (sales order received), final BOM awaiting approval
  {
    const lead = db.crm?.leads?.find((l) => (db.crm.accounts.find((a) => a.id === l.accountId)?.name || '').includes('Deccan'));
    const p = M.blankProject({ customer: 'Deccan Sugar & Power Ltd', enquiryNo: 'ENQ-2610-0412 (phone)', customerRef: 'Boiler feed line – Unit 3', productType: 'Single Axial Bellows', description: 'Single bellows EJ with tie rods', quantity: 4, size: '600 NB', customerDrawing: true, customerSpec: true, workflow: 'A1', engineerId: ketan.id, leadId: lead?.id || null }, admin.name);
    p.inputsReviewedAt = new Date(Date.now() - 20 * 864e5).toISOString();
    addDoc(p, 'customer_drawing', 'DSPL-U3-EJ-07', '0', 'Customer drawing – boiler feed line expansion joint', false, admin);
    // Real legacy report layout (EJAnalysis job 14093) – extracted, high-confidence values accepted, manual fields added
    {
      const buf = fs.readFileSync(path.resolve('samples/legacy-EJA-14093.pdf'));
      const f = S.storeFile(p.id, 'EJAnalysis_14093.pdf', 'application/pdf', buf, ketan.name, { kind: 'legacy_pdf' });
      const rec = { id: uid('pdf_'), fileId: f.id, filename: f.filename, status: 'Queued', uploadedBy: ketan.name, at: new Date(Date.now() - 19 * 864e5).toISOString() };
      p.pdfs.push(rec);
      await S.processPdf(p, rec, ketan);
      S.acceptHigh(p, ketan);
    }
    manual(p, { enquiry_no: 'ENQ-2610-0412', bellows_material: 'SA240 TP321', collar_material: 'SA240 TP321', tangent: 20, extra_one_side: 25, collar_thickness: 1.5, end_pipe_thickness: 8, liner_thickness: 3, liner_quantity: 1, cover_thickness: 0 }, ketan);
    S.requestApproval(p, 'extraction', ketan, 'Checked against EJAnalysis printout 14093');
    S.decide(p, 'extraction', mehul, 'Approved', '');
    S.editDataEntry(p, { 'comp.end_pipe.material': 'SA240 TP321', 'comp.liner.material': 'SA240 TP321', 'comp.collar.material': 'SA240 TP321', 'comp.end_pipe.id': 594, 'comp.liner.id': 580, 'comp.liner.width': 140, 'comp.tie_rod.length': 520, 'comp.tie_rod.qty': 4, 'comp.tie_rod_nuts.qty': 32, 'comp.lugs.qty': 8, 'comp.shipping_angle.length': 420 }, ketan);
    S.requestApproval(p, 'engineering', ketan, ''); S.decide(p, 'engineering', mehul, 'Approved', '');
    S.requestApproval(p, 'costing', ketan, ''); S.decide(p, 'costing', mehul, 'Approved', '');
    S.generateBom(p, ketan);
    S.handoffToSales(p, mehul);
    S.acknowledgeHandoff(p, admin);
    S.linkSalesOrder(p, 'SO-2611-021', admin);
    S.finalReview(p, { changes: 'Customer confirmed OAL 380 mm; tie-rod qty changed 3 → 4' }, ketan);
    addDoc(p, 'drawing', 'SCP-DRG-0388', '1', 'Final manufacturing drawing (as per PO)', true, ketan, mehul);
    addDoc(p, 'qap', 'SCP-QAP-0388', '1', 'Final QAP approved by customer TPI', true, ketan, mehul);
    S.generateBom(p, ketan);
    S.requestApproval(p, 'bom', ketan, 'Final BOM as per SO-2611-021');
  }
  save();
}
