// Demo data for Production & Job Cards. Clearly labelled; dates are relative to today.
import { db, save, uid, hashPassword } from '../store.js';
import * as S from './service.js';
import * as DS from '../design/service.js';

export const PRODUCTION_USERS = [
  { name: 'Ramesh Iyer', email: 'ramesh.iyer@shivamcast.demo', role: 'production_manager' },
  { name: 'Sunil Verma', email: 'sunil.verma@shivamcast.demo', role: 'production_supervisor' },
  { name: 'Manoj Kumar', email: 'manoj.kumar@shivamcast.demo', role: 'production_operator' },
  { name: 'Anita Desai', email: 'anita.desai@shivamcast.demo', role: 'quality' },
];

export function ensureProductionUsers() {
  let added = false;
  for (const u of PRODUCTION_USERS) if (!db.users.some((x) => x.email === u.email)) { db.users.push({ id: uid('usr_'), ...u, salespersonId: null, password: hashPassword('shivam123') }); added = true; }
  if (added) save();
}

const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const user = (email) => db.users.find((u) => u.email === email);

export async function seedProductionDemo() {
  ensureProductionUsers();
  const P = S.ensureProduction();
  if (P.jobs.length) return;
  const mgr = user('ramesh.iyer@shivamcast.demo'), sup = user('sunil.verma@shivamcast.demo'), op = user('manoj.kumar@shivamcast.demo');
  const mehul = user('mehul.trivedi@shivamcast.demo');

  // ---- Job 1: from the Design & Costing project with SO-2611-021 (Deccan Sugar & Power), in progress
  const dp = db.design?.projects?.find((p) => p.salesOrderNo === 'SO-2611-021');
  if (dp && mehul) {
    if (dp.approvals.bom?.status === 'Pending') DS.decide(dp, 'bom', mehul, 'Approved', 'Final BOM as per SO');
    if (dp.status !== 'Ready for Procurement / Production Handoff') DS.handoffToProduction(dp, mehul);
    const job = S.jobFromDesign(dp, { issueDate: d(-6), deliveryDatePO: d(20), committedDate: d(18), managerId: mgr.id, specialInstructions: ['Please refer address mentioned in PO to forward Invoice.', 'Customer TPI to witness hydro / air jet test – give 3 days notice.'] }, mgr);
    const sec = (no) => job.sections.find((s) => s.no === no);
    const st = (no, name) => sec(no).steps.find((x) => x.name === name);
    const plan = (no, start) => sec(no).steps.forEach((x, i) => { if (!x.na) S.updateStep(job, sec(no).key, x.key, { plan: d(start + i) }, mgr); });
    // raw materials: planned and mostly available
    plan('A', -5);
    const mats = sec('A').steps.filter((x) => !x.na);
    mats.forEach((x, i) => { if (i < mats.length - 1) S.updateStep(job, sec('A').key, x.key, { materialStatus: 'Available', actual: d(Math.min(-1, -5 + i)), remarks: i === 0 ? 'Mahalaxmi Steels – PO 4471' : '' }, sup); });
    S.updateStep(job, sec('A').key, mats.at(-1).key, { materialStatus: 'Ordered', remarks: 'Shipping angle – PO 4479, expected in 2 days' }, sup);
    // components
    S.setSection(job, sec('1').key, { person: 'Welder: R. Solanki', assigneeId: op.id }, mgr);
    plan('1', -3);
    ['Cutting', 'Shell welding', 'DP Test (Before Forming)'].forEach((n, i) => S.updateStep(job, sec('1').key, st('1', n).key, { status: 'Completed', actual: d(-3 + i) }, op));
    S.updateStep(job, sec('1').key, st('1', 'Forming').key, { status: 'In Progress', remarks: 'Hydraulic forming – die change took half a day' }, op);
    plan('2', -4);
    sec('2').steps.forEach((x, i) => S.updateStep(job, sec('2').key, x.key, { status: 'Completed', actual: d(-4 + i) }, sup));
    S.setSection(job, sec('2').key, { conclusion: 'Accepted' }, sup);
    S.setSection(job, sec('3').key, { person: 'Welder: A. Pathan' }, mgr);
    plan('3', -2);
    S.updateStep(job, sec('3').key, st('3', 'cutting').key, { status: 'Completed', actual: d(-2) }, sup);
    // tests as per QAP: only air jet test required (like the SO 2789 example)
    for (const x of sec('9').steps) S.setApplicability(job, sec('9').key, x.key, x.name === 'Air jet test' ? { na: false } : { na: true, reason: 'Not required as per QAP' }, mgr);
    S.setApplicability(job, sec('11').key, null, { na: true, reason: 'No insulation in PO' }, mgr);
    plan('8', 6); plan('9', 9); plan('10', 10); plan('12', 12); plan('13', 13);
    S.setSection(job, sec('9').key, { person: 'Testing: QC – S. Mehta' }, mgr);
  }

  // ---- Job 2: the exact sample card shared by Shivam Cast (SO 2789) – imported, used to compare the print
  const j2 = S.importedJob({
    soNo: '2789', customer: 'As per SO 2789', partDescription: 'METALLIC EXPANSION BELLOW, SIZE-  950x450NB X  475 MML', quantity: 2,
    deliveryDatePO: '2021-09-24', committedDate: '2021-09-24', drawingNo: 'SC-3563-216', drawingRev: '2', qapNo: '11094-00', drawingApprovalDate: '2021-08-23',
    specialInstructions: ['Please refer address mentioned in PO to forward Invoice.'], drawingApproved: true, issueDate: '2021-08-23',
  }, mgr);
  const s2 = (no) => j2.sections.find((s) => s.no === no);
  const na = (no, names, reason = 'Struck through on the original card') => s2(no).steps.filter((x) => names.includes(x.name)).forEach((x) => S.setApplicability(j2, s2(no).key, x.key, { na: true, reason }, mgr));
  na('A', ['Lugs ( Flat / Plate)', 'Tie Rod (Round bar / Rods)', 'Fasteners (Nut / bolt)', 'Gasket']);
  S.setApplicability(j2, s2('7').key, null, { na: true, reason: 'Struck through on the original card' }, mgr);
  na('8', ['Lug welding']);
  for (const x of s2('9').steps) S.setApplicability(j2, s2('9').key, x.key, x.name === 'Air jet test' ? { na: false } : { na: true, reason: 'Struck through on the original card' }, mgr);
  S.setApplicability(j2, s2('11').key, null, { na: true, reason: 'Struck through on the original card' }, mgr);
  S.setJobStatus(j2, 'On Hold', 'Reference copy of the paper job card shared by Shivam Cast (2021) – for format comparison only', mgr);
  save();
}
