// Production & Job Card module.
// The job card structure is a 1:1 digital copy of Shivam Cast's "JOB CARD - EXPANSION BELLOW" format:
// header block → Special Instructions → table (SR. | Part details | Process steps | Plan completion | Actual date |
// Remarks (Reasons for Delay or Deviation)) with section A (raw materials) and numbered sections, each closed by
// "Conclusion: Accepted / Rework / Rejected". Rows that don't apply are struck through on paper → `na` here.
import { db, save, uid, now, nextSeq } from '../store.js';

// ---------------------------------------------------------------------------
// Default route = the attached format. Section numbers are kept as printed (4–6 were not visible in the
// screenshots and are deliberately NOT invented – they can be added in Process Configuration).
// stage drives the workflow: material → component → assembly → testing → finishing.
// ---------------------------------------------------------------------------
const step = (name, extra = {}) => ({ key: uid('st_'), name, active: true, requiresQC: false, requiresApproval: false, ...extra });
const section = (no, name, stage, steps, extra = {}) => ({ key: uid('sec_'), no, name, stage, personLabel: '', conclusion: true, active: true, steps, ...extra });

export function formatRoute() {
  return {
    id: uid('rt_'),
    name: 'Expansion Bellow – standard (Shivam Cast job card format)',
    productMatch: 'bellow|expansion joint|expansion bellow',
    source: 'Copied from the JOB CARD - EXPANSION BELLOW format (SO 2789 example). Sections 4–6 were not visible in the shared screenshots.',
    sections: [
      section('A', 'Raw materials', 'material', [
        step('Bellows (Coil / Sheet)', { bom: ['Bellows', 'Balancing Bellows'] }),
        step('Collar (Strip / Sheet)', { bom: ['Collar', 'Collar Extra'] }),
        step('End Pipe+Spool Pipe (Pipe/ Flats)', { bom: ['End Pipe', 'Spool Piece'] }),
        step('Liner (Coil / Sheet)', { bom: ['Liner'] }),
        step('Flanges ( Circle / Flange)', { bom: ['Flange', 'Flange (2nd)', 'Circular Plate', 'Flat Flange', 'Angle Flange', 'Flange Segments'] }),
        step('Lugs ( Flat / Plate)', { bom: ['Lugs', 'Triangle Flange', 'Pad Plate'] }),
        step('Tie Rod (Round bar / Rods)', { bom: ['Tie Rod'] }),
        step('Fasteners (Nut / bolt)', { bom: ['Nuts for Tie Rod', 'Bolt', 'Nuts for Bolt'] }),
        step('Gasket', { bom: [] }),
        step('Shipping angle (Angles)', { bom: ['Shipping Angle', 'Shipping Bar'] }),
        step('Others / Miscellaneous', { bom: ['Cover', 'Spacer', 'Reinforcing Ring'] }),
      ], { personLabel: 'Mention Supplier name / PO no. if available or if to be procured', conclusion: false, remarksHint: 'Supplier name / PO no.' }),
      section('1', 'Bellow', 'component', ['Cutting', 'Shell welding', 'DP Test (Before Forming)', 'Forming', 'DP Test (After Forming)', 'Sizing', 'Tangent cutting'].map((n) => step(n, { requiresQC: /DP Test/.test(n) })), { personLabel: 'Mention Welder name', bom: ['Bellows'] }),
      section('2', 'Collar', 'component', ['Collar cutting', 'Collar fusing', 'DP Test'].map((n) => step(n, { requiresQC: n === 'DP Test' })), { bom: ['Collar'] }),
      section('3', 'Weld end', 'component', ['cutting', 'bending', 'welding', 'DP Test', 'Re-rolling'].map((n) => step(n, { requiresQC: n === 'DP Test' })), { personLabel: 'Mention Welder name', bom: ['End Pipe'] }),
      section('7', 'Lug', 'component', ['Cutting', 'Grinding', 'Drilling'].map((n) => step(n)), { bom: ['Lugs'] }),
      section('8', 'Bellow assly.', 'assembly', ['Bellow to collar welding', 'End pipe to Bellow welding', 'End pipe to Flange welding', 'Liner welding', 'Lug welding', 'DP Test'].map((n) => step(n, { requiresQC: n === 'DP Test' })), { personLabel: 'Mention Welder name' }),
      section('9', 'Testing', 'testing', ['Hydro Test', 'Air jet test', 'Pneumatic test', 'cycle test', 'Radio graphy test'].map((n) => step(n, { requiresQC: true, selectable: true })), { personLabel: 'Mention Testing person name' }),
      section('10', 'Liner Assly.', 'finishing', ['Cutting', 'Shell welding', 'DP Test'].map((n) => step(n, { requiresQC: n === 'DP Test' })), { bom: ['Liner'] }),
      section('11', 'Insulation', 'finishing', [step('Ceramic wool suitable for 460 Degree Temp')], { conclusion: false, descriptive: true }),
      section('12', 'Painting', 'finishing', [step('All exterior C.S. surface to be painted with Aluminium Heat Resistant paint suitable for 400 degree C, Apply 2 Coats')], { conclusion: false, descriptive: true }),
      section('13', 'Packing', 'finishing', [step('Wooden Crates / Corrugated Plastic Sheet Box')], { conclusion: false, descriptive: true }),
    ],
  };
}

export const STAGES = ['material', 'component', 'assembly', 'testing', 'finishing'];
export const STAGE_LABEL = { material: 'Raw Material Planning', component: 'Part-wise Manufacturing', assembly: 'Assembly', testing: 'Final Testing', finishing: 'Finishing' };
export const STEP_STATUS = ['Not Started', 'Pending', 'In Progress', 'On Hold', 'Completed', 'Rejected / Rework Required'];
export const JOB_STATUS = ['Not Started', 'In Progress', 'On Hold', 'Production Completed – Awaiting Quality Handover', 'Handed to Quality', 'Cancelled'];
export const MATERIAL_STATUS = ['Pending', 'To be procured', 'Ordered', 'Available', 'Issued to production'];

export const ROLE_LABEL = { admin: 'Admin', production_manager: 'Production Manager', production_supervisor: 'Production Supervisor', production_operator: 'Production Operator', quality: 'Quality Inspector', quality_manager: 'Quality Manager', management: 'Management', design_engineer: 'Design Engineer', design_manager: 'Design Manager', salesperson: 'Sales User' };
const PERMS = {
  'view': ['admin', 'production_manager', 'production_supervisor', 'production_operator', 'quality', 'quality_manager', 'management', 'design_engineer', 'design_manager'],
  'job.create': ['admin', 'production_manager'],
  'job.edit': ['admin', 'production_manager'],
  'job.assign': ['admin', 'production_manager'],
  'plan.edit': ['admin', 'production_manager', 'production_supervisor'],
  'step.update': ['admin', 'production_manager', 'production_supervisor', 'production_operator'],
  'step.approve': ['admin', 'production_manager'],
  'material.update': ['admin', 'production_manager', 'production_supervisor'],
  'applicability.edit': ['admin', 'production_manager'],
  'conclusion.set': ['admin', 'production_manager', 'production_supervisor'],
  'assembly.start': ['admin', 'production_manager'],
  'override': ['admin', 'production_manager'],
  'complete': ['admin', 'production_manager'],
  'handover.receive': ['admin', 'quality', 'quality_manager'],
  'config.edit': ['admin'],
  'users.manage': ['admin'],
};
export const can = (u, a) => !!u && (PERMS[a] || []).includes(u.role);
export const permissionsFor = (u) => Object.keys(PERMS).filter((a) => can(u, a));
export const PERM_MATRIX = PERMS;

export class Rule extends Error { constructor(msg, code = 409) { super(msg); this.code = code; } }

export function ensureProduction() {
  if (!db.production) {
    db.production = { jobs: [], routes: [formatRoute()], settings: { serialPattern: '{SO}-{N}', warnDays: 7 }, audit: [] };
    save();
  }
  return db.production;
}
const P = () => ensureProduction();
export const getJob = (id) => P().jobs.find((j) => j.id === id);
const today = () => new Date().toISOString().slice(0, 10);

export function log(job, action, detail, by) {
  const e = { id: uid('pa_'), jobId: job?.id || null, action, detail, by, at: now() };
  P().audit.unshift(e);
  if (job) { job.history.push(e); job.updatedAt = e.at; }
  if (P().audit.length > 20000) P().audit.length = 20000;
  save();
  return e;
}

// ---------------------------------------------------------------------------
// Derived state (never stored → can't drift): step delay, section progress, job stage/progress.
// A step is Delayed only as a *flag* when its plan date passed without an actual date. It is never completed
// automatically.
// ---------------------------------------------------------------------------
export function stepView(s) {
  const delayed = !s.na && s.status !== 'Completed' && s.plan && s.plan < today();
  return { ...s, delayed, effectiveStatus: s.na ? 'Not Required' : delayed ? 'Delayed' : s.status };
}
export function sectionView(sec) {
  const steps = sec.steps.map(stepView);
  const app = steps.filter((s) => !s.na && (s.applicability !== 'pending'));
  const done = app.filter((s) => s.status === 'Completed').length;
  const undecided = steps.filter((s) => s.applicability === 'pending').length;
  let status = 'Not Started';
  if (sec.na) status = 'Not Required';
  else if (sec.conclusionValue === 'Rejected') status = 'Rejected';
  else if (sec.conclusionValue === 'Rework') status = 'Rework';
  else if (app.length && done === app.length && (!sec.conclusion || sec.conclusionValue === 'Accepted') && !undecided) status = 'Completed';
  else if (app.length && done === app.length && sec.conclusion) status = 'Awaiting conclusion';
  else if (steps.some((s) => s.status === 'In Progress' || s.status === 'Completed')) status = 'In Progress';
  if (status !== 'Completed' && status !== 'Not Required' && steps.some((s) => s.delayed)) status = status === 'Not Started' ? 'Delayed' : status;
  return { ...sec, steps, applicable: app.length, done, undecided, status, delayedSteps: steps.filter((s) => s.delayed).length, progress: app.length ? done / app.length : sec.na ? 1 : 0 };
}
export function jobView(j) {
  const sections = j.sections.map(sectionView);
  const live = sections.filter((s) => !s.na && s.active !== false);
  const stageDone = (st) => live.filter((s) => s.stage === st).every((s) => s.status === 'Completed');
  const totalApp = live.reduce((n, s) => n + s.applicable, 0);
  const totalDone = live.reduce((n, s) => n + s.done, 0);
  let stage = 'material';
  for (const st of STAGES) { if (!stageDone(st)) { stage = st; break; } stage = 'done'; }
  const delayedSteps = live.reduce((n, s) => n + s.delayedSteps, 0);
  const daysToCommit = j.committedDate ? Math.round((new Date(j.committedDate) - new Date(today())) / 864e5) : null;
  return {
    ...j, sections, stage, stageLabel: stage === 'done' ? 'All activities completed' : STAGE_LABEL[stage],
    progress: totalApp ? totalDone / totalApp : 0, totalApp, totalDone, delayedSteps,
    delayed: delayedSteps > 0 || (daysToCommit != null && daysToCommit < 0 && !['Production Completed – Awaiting Quality Handover', 'Handed to Quality'].includes(j.status)),
    daysToCommit,
    materialsPending: (sections.find((s) => s.stage === 'material' && !s.na)?.steps || []).filter((s) => !s.na && s.status !== 'Completed').length,
    componentsReady: stageDone('material') && stageDone('component'),
    readyToComplete: STAGES.every(stageDone),
  };
}
export function jobSummary(j) {
  const v = jobView(j);
  return { id: v.id, soNo: v.soNo, customer: v.customer, partDescription: v.partDescription, quantity: v.quantity, committedDate: v.committedDate, issueDate: v.issueDate, status: v.status, stage: v.stage, stageLabel: v.stageLabel, progress: v.progress, delayed: v.delayed, delayedSteps: v.delayedSteps, daysToCommit: v.daysToCommit, materialsPending: v.materialsPending, imported: !!v.imported, designProjectId: v.designProjectId, managerName: userName(v.managerId), updatedAt: v.updatedAt, sections: v.sections.filter((s) => !s.na).map((s) => ({ no: s.no, name: s.name, stage: s.stage, status: s.status, progress: s.progress })) };
}
const userName = (id) => db.users.find((u) => u.id === id)?.name || null;

// ---------------------------------------------------------------------------
// Creation
// ---------------------------------------------------------------------------
export function newJobId() {
  const d = new Date();
  return `JC-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}-${String(nextSeq('jobCard')).padStart(3, '0')}`;
}

function instantiate(route) {
  return route.sections.filter((s) => s.active !== false).map((s) => ({
    key: s.key, no: s.no, name: s.name, stage: s.stage, personLabel: s.personLabel, conclusion: s.conclusion, descriptive: !!s.descriptive, remarksHint: s.remarksHint || '', bom: s.bom || null,
    na: false, person: '', assigneeId: null, conclusionValue: null, conclusionBy: null, conclusionAt: null,
    steps: s.steps.filter((x) => x.active !== false).map((x) => ({ key: x.key, name: x.name, requiresQC: !!x.requiresQC, requiresApproval: !!x.requiresApproval, selectable: !!x.selectable, bom: x.bom || null, na: false, applicability: x.selectable ? 'pending' : 'applicable', plan: null, actual: null, start: null, status: 'Not Started', remarks: '', by: null, at: null, requiredQty: '', materialStatus: s.stage === 'material' ? 'Pending' : undefined, attachments: [] })),
  }));
}

function serials(soNo, qty) {
  const pat = P().settings.serialPattern || '{SO}-{N}';
  const w = String(qty).length < 2 ? 2 : String(qty).length;
  return Array.from({ length: qty }, (_, i) => ({ sn: pat.replace('{SO}', String(soNo).replace(/\s+/g, '')).replace('{N}', String(i + 1).padStart(w, '0')), status: 'In production', notes: '' }));
}

const fmtDate = (iso) => (iso ? iso.split('-').reverse().join('.') : '');

// From an approved design project (Design & Costing → Ready for Procurement / Production Handoff).
export function jobFromDesign(project, body, user) {
  if (!project.salesOrderNo) throw new Rule('The design project has no sales order – production needs a confirmed SO');
  if (project.status !== 'Ready for Procurement / Production Handoff') throw new Rule(`Design project ${project.id} is "${project.status}". Production can start only after the final BOM, drawing and QAP are approved and the project is handed off to production.`);
  if (P().jobs.some((j) => j.designProjectId === project.id && j.status !== 'Cancelled')) throw new Rule(`A job card already exists for ${project.id}`);
  const drawing = project.documents.filter((d) => d.type === 'drawing' && d.final && d.status === 'Approved' && !d.superseded).at(-1);
  const qap = project.documents.filter((d) => d.type === 'qap' && d.final && d.status === 'Approved' && !d.superseded).at(-1);
  if (!drawing || !qap) throw new Rule('Approved final drawing and QAP are required before a job card can be issued');
  const route = P().routes.find((r) => r.id === body.routeId) || P().routes.find((r) => new RegExp(r.productMatch || '.', 'i').test(project.productType)) || P().routes[0];
  const qty = Number(body.quantity) || project.quantity;
  const job = {
    id: newJobId(), soNo: project.salesOrderNo, designProjectId: project.id, customer: project.customer, leadId: project.leadId || null,
    title: 'JOB CARD - EXPANSION BELLOW',
    partDescription: body.partDescription || `${project.productType.toUpperCase()}, SIZE- ${project.size}${project.calc?.oal ? ` X ${Math.round(project.calc.oal)} MML` : ''}`,
    quantity: qty, issueDate: body.issueDate || today(), deliveryDatePO: body.deliveryDatePO || null, committedDate: body.committedDate || null, actualCompletionDate: null,
    drawingNo: drawing.number, drawingRev: drawing.rev, qapNo: `${qap.number}-${String(qap.rev).padStart(2, '0')}`, drawingApprovalDate: drawing.history.filter((h) => h.action === 'Approved').at(-1)?.at?.slice(0, 10) || null, drawingExpectedDate: null,
    specialInstructions: body.specialInstructions?.length ? body.specialInstructions : ['Please refer address mentioned in PO to forward Invoice.'],
    routeId: route.id, routeName: route.name, sections: instantiate(route), status: 'Not Started', managerId: body.managerId || user.id,
    serials: serials(project.salesOrderNo, qty), serialTracking: body.serialTracking || 'job', handover: null, overrides: [], revisions: [], history: [],
    bomRev: project.revisions?.bom ?? 0, bomLines: (project.bom?.lines || []).map((l) => ({ name: l.name, length: l.length, width: l.width, thk: l.thk, qty: l.qty, weight: l.weight, material: l.material })),
    createdAt: now(), updatedAt: now(), createdBy: user.name,
  };
  applyBom(job);
  P().jobs.unshift(job);
  log(job, 'job.created', `Job card issued from ${project.id} (SO ${job.soNo}, drawing ${job.drawingNo} rev ${job.drawingRev}, QAP ${job.qapNo}, BOM rev ${job.bomRev}) – route "${route.name}"`, user.name);
  return job;
}

// For orders that pre-date the system: the SO and approved drawing/QAP references are entered manually and
// the card is clearly flagged as imported. Only a Production Manager / Admin can do this.
export function importedJob(body, user) {
  for (const k of ['soNo', 'customer', 'partDescription', 'drawingNo', 'qapNo']) if (!body[k]) throw new Rule(`${{ soNo: 'SO No.', customer: 'Customer', partDescription: 'Part Description', drawingNo: 'Drawing No.', qapNo: 'QAP No. with Revision' }[k]} is required`, 400);
  if (!body.drawingApproved) throw new Rule('Confirm that the drawing and QAP revisions are approved for production', 400);
  const route = P().routes.find((r) => r.id === body.routeId) || P().routes[0];
  const qty = Math.max(1, Number(body.quantity) || 1);
  const job = {
    id: newJobId(), soNo: String(body.soNo).trim(), designProjectId: null, imported: true, customer: body.customer, title: 'JOB CARD - EXPANSION BELLOW',
    partDescription: body.partDescription, quantity: qty, issueDate: body.issueDate || today(), deliveryDatePO: body.deliveryDatePO || null, committedDate: body.committedDate || null, actualCompletionDate: null,
    drawingNo: body.drawingNo, drawingRev: body.drawingRev || '0', qapNo: body.qapNo, drawingApprovalDate: body.drawingApprovalDate || null, drawingExpectedDate: body.drawingExpectedDate || null,
    specialInstructions: (body.specialInstructions || []).filter(Boolean), routeId: route.id, routeName: route.name, sections: instantiate(route), status: 'Not Started', managerId: user.id,
    serials: serials(body.soNo, qty), serialTracking: 'job', handover: null, overrides: [], revisions: [], history: [], bomLines: [], bomRev: null, createdAt: now(), updatedAt: now(), createdBy: user.name,
  };
  P().jobs.unshift(job);
  log(job, 'job.created', `Imported job card for SO ${job.soNo} (no design project – drawing ${job.drawingNo} rev ${job.drawingRev} and QAP ${job.qapNo} confirmed approved by ${user.name})`, user.name);
  return job;
}

// Raw-material rows & applicable component sections from the approved BOM. Anything not in the BOM is marked
// Not Required (struck through, as on the paper card) – the Production Manager can reinstate it.
function applyBom(job) {
  if (!job.bomLines?.length) return;
  const names = job.bomLines.map((l) => l.name);
  for (const sec of job.sections) {
    if (sec.stage === 'material') {
      for (const st of sec.steps) {
        if (!st.bom) continue;
        const lines = job.bomLines.filter((l) => st.bom.includes(l.name));
        if (!lines.length && st.bom.length) { st.na = true; st.naReason = 'Not in approved BOM'; continue; }
        if (!st.bom.length) { st.na = true; st.naReason = 'Not in approved BOM'; continue; }
        st.requiredQty = lines.map((l) => `${l.name}: ${[l.length && Math.round(l.length), l.width && Math.round(l.width * 10) / 10, l.thk].filter(Boolean).join(' × ')} × ${l.qty} Nos (${Number(l.weight || 0).toFixed(2)} kg) ${l.material || ''}`).join('\n');
        st.requiredKg = lines.reduce((n, l) => n + (Number(l.weight) || 0), 0) * job.quantity;
      }
    } else if (sec.bom?.length && !sec.bom.some((b) => names.includes(b))) {
      sec.na = true; sec.naReason = 'Component not in approved BOM';
    }
  }
}

// ---------------------------------------------------------------------------
// Updates
// ---------------------------------------------------------------------------
const findSec = (job, key) => { const s = job.sections.find((x) => x.key === key); if (!s) throw new Rule('Section not found', 404); return s; };
const findStep = (sec, key) => { const s = sec.steps.find((x) => x.key === key); if (!s) throw new Rule('Process step not found', 404); return s; };
function assertOpen(job) {
  if (['Production Completed – Awaiting Quality Handover', 'Handed to Quality', 'Cancelled'].includes(job.status)) throw new Rule(`Job card is "${job.status}" – reopen it (Production Manager) to change production records`);
}
function stagePrereq(job, sec) {
  const v = jobView(job);
  const order = STAGES.indexOf(sec.stage);
  if (order <= 1) return null; // material & components can run in parallel
  const blockers = v.sections.filter((s) => !s.na && STAGES.indexOf(s.stage) < order && s.status !== 'Completed' && !(sec.stage === 'finishing' && s.stage === 'finishing'));
  return blockers.length ? blockers : null;
}

export function updateStep(job, secKey, stepKey, body, user) {
  assertOpen(job);
  const sec = findSec(job, secKey), st = findStep(sec, stepKey);
  if (sec.na || st.na) throw new Rule('This activity is marked Not Required');
  if (st.applicability === 'pending') throw new Rule('Decide first whether this test is required for this job (as per QAP)');
  const isOperator = user.role === 'production_operator';
  if (isOperator && sec.assigneeId !== user.id) throw new Rule('Operators can update only the sections assigned to them', 403);
  const changes = [];
  if ('plan' in body) {
    if (isOperator) throw new Rule('Operators cannot change planned dates', 403);
    if (st.plan && st.plan !== body.plan) { st.planHistory = [...(st.planHistory || []), { from: st.plan, to: body.plan || null, by: user.name, at: now(), reason: body.reason || '' }]; }
    changes.push(`plan ${st.plan || '—'} → ${body.plan || '—'}`); st.plan = body.plan || null;
  }
  if ('start' in body) { st.start = body.start || null; changes.push(`start ${body.start || '—'}`); }
  if ('remarks' in body) { st.remarks = String(body.remarks); changes.push('remarks'); }
  if ('requiredQty' in body && sec.stage === 'material') { st.requiredQty = String(body.requiredQty); changes.push('required qty'); }
  if ('materialStatus' in body && sec.stage === 'material') { st.materialStatus = body.materialStatus; changes.push(`material ${body.materialStatus}`); if (body.materialStatus === 'Available' || body.materialStatus === 'Issued to production') { if (!st.actual) st.actual = body.actual || today(); st.status = 'Completed'; st.by = user.name; st.at = now(); } }
  if ('status' in body || 'actual' in body) {
    const status = body.status || (body.actual ? 'Completed' : st.status);
    if (!STEP_STATUS.includes(status)) throw new Rule('Unknown status', 400);
    if (status === 'Completed' || status === 'In Progress') {
      const blockers = stagePrereq(job, sec);
      if (blockers && !job.overrides.some((o) => o.stage === sec.stage)) throw new Rule(`${sec.name} cannot start yet – waiting for: ${blockers.map((b) => `${b.no} ${b.name} (${b.status})`).join(', ')}. A Production Manager can record an override.`);
    }
    if (status === 'Completed') {
      const actual = body.actual || today();
      if (actual > today()) throw new Rule('Actual completion date cannot be in the future', 400);
      if (st.requiresApproval && !can(user, 'step.approve')) { st.status = 'Pending'; st.pendingApproval = { actual, by: user.name, at: now() }; changes.push(`completion ${actual} submitted for approval`); }
      else { st.status = 'Completed'; st.actual = actual; st.by = user.name; st.at = now(); st.pendingApproval = null; changes.push(`completed ${actual}`); }
    } else {
      if (st.status === 'Completed' && status !== 'Completed') { if (!body.reason) throw new Rule('Give a reason to reopen a completed activity', 400); st.reopened = [...(st.reopened || []), { from: st.actual, by: user.name, at: now(), reason: body.reason }]; st.actual = null; }
      st.status = status; changes.push(`status ${status}`);
    }
    if (status === 'Rejected / Rework Required' && !body.remarks && !st.remarks) throw new Rule('Record the reason for rework in Remarks', 400);
  }
  if (!changes.length) return;
  if (job.status === 'Not Started' && (st.status === 'In Progress' || st.status === 'Completed')) { job.status = 'In Progress'; log(job, 'job.status', 'Not Started → In Progress', user.name); }
  log(job, 'step.update', `${sec.no} ${sec.name} › ${st.name}: ${changes.join(', ')}`, user.name);
}

export function approveStep(job, secKey, stepKey, user) {
  const sec = findSec(job, secKey), st = findStep(sec, stepKey);
  if (!st.pendingApproval) throw new Rule('Nothing awaiting approval');
  Object.assign(st, { status: 'Completed', actual: st.pendingApproval.actual, by: st.pendingApproval.by, at: now(), approvedBy: user.name });
  st.pendingApproval = null;
  log(job, 'step.approved', `${sec.no} ${sec.name} › ${st.name}: completion approved`, user.name);
}

export function setApplicability(job, secKey, stepKey, { na, reason }, user) {
  assertOpen(job);
  const sec = findSec(job, secKey);
  if (stepKey) {
    const st = findStep(sec, stepKey);
    if (st.status === 'Completed' && na) throw new Rule('A completed activity cannot be marked Not Required');
    st.na = !!na; st.applicability = 'decided'; st.naReason = na ? reason || 'Not required for this job' : ''; st.naBy = user.name; st.naAt = now();
    log(job, 'applicability', `${sec.no} ${sec.name} › ${st.name}: ${na ? `Not Required (${st.naReason})` : 'Required'}`, user.name);
  } else {
    if (na && sec.steps.some((s) => s.status === 'Completed')) throw new Rule('Section has completed activities – it cannot be marked Not Required');
    sec.na = !!na; sec.naReason = na ? reason || 'Not required for this job' : '';
    log(job, 'applicability', `Section ${sec.no} ${sec.name}: ${na ? `Not Required (${sec.naReason})` : 'Required'}`, user.name);
  }
}

export function setSection(job, secKey, body, user) {
  const sec = findSec(job, secKey);
  const ch = [];
  if ('person' in body) { sec.person = String(body.person); ch.push(`${sec.personLabel || 'Responsible'}: ${body.person}`); }
  if ('assigneeId' in body) { if (!can(user, 'job.assign')) throw new Rule('Only a Production Manager can assign sections', 403); sec.assigneeId = body.assigneeId || null; ch.push(`assigned to ${userName(body.assigneeId) || 'nobody'}`); }
  if ('conclusion' in body) {
    assertOpen(job);
    if (!can(user, 'conclusion.set')) throw new Rule('Your role cannot record a conclusion', 403);
    const v = sectionView(sec);
    if (body.conclusion === 'Accepted' && v.done < v.applicable) throw new Rule(`${sec.name}: ${v.applicable - v.done} activity(ies) not completed – cannot be Accepted`);
    if (body.conclusion === 'Accepted' && v.undecided) throw new Rule(`${sec.name}: decide which tests are required first`);
    if (['Rework', 'Rejected'].includes(body.conclusion) && !body.reason) throw new Rule('Give the reason for Rework / Rejected', 400);
    sec.conclusionValue = body.conclusion || null; sec.conclusionBy = user.name; sec.conclusionAt = now(); sec.conclusionReason = body.reason || '';
    if (body.conclusion === 'Rework') for (const s of sec.steps) if (!s.na && body.reworkSteps?.includes(s.key)) { s.status = 'Rejected / Rework Required'; s.reopened = [...(s.reopened || []), { from: s.actual, by: user.name, at: now(), reason: body.reason }]; s.actual = null; }
    ch.push(`Conclusion: ${body.conclusion || 'cleared'}${body.reason ? ` – ${body.reason}` : ''}`);
  }
  if (ch.length) log(job, 'section.update', `${sec.no} ${sec.name}: ${ch.join(', ')}`, user.name);
}

export function override(job, stage, reason, user) {
  if (!STAGES.includes(stage) || stage === 'material' || stage === 'component') throw new Rule('Overrides apply to assembly, testing or finishing', 400);
  if (!reason) throw new Rule('A reason is required for an override', 400);
  job.overrides.push({ stage, reason, by: user.name, at: now() });
  log(job, 'override', `Override: ${STAGE_LABEL[stage]} allowed to start before prerequisites are complete – ${reason}`, user.name);
}

export function editHeader(job, body, user) {
  const fields = ['partDescription', 'quantity', 'issueDate', 'deliveryDatePO', 'committedDate', 'drawingExpectedDate', 'specialInstructions', 'managerId', 'title', 'serialTracking'];
  const ch = [];
  const before = {};
  for (const k of fields) if (k in body && JSON.stringify(body[k]) !== JSON.stringify(job[k])) { before[k] = job[k]; ch.push(k); }
  if (!ch.length) return;
  if (ch.includes('quantity')) {
    const q = Math.max(1, Number(body.quantity) || 1);
    if (q < job.serials.length && job.serials.slice(q).some((s) => s.status !== 'In production')) throw new Rule('Cannot reduce quantity below units that already have records');
    const add = serials(job.soNo, q).slice(job.serials.length);
    job.serials = [...job.serials.slice(0, q), ...add];
    body.quantity = q;
  }
  job.revisions.push({ rev: job.revisions.length + 1, at: now(), by: user.name, reason: body.reason || '', before });
  for (const k of ch) job[k] = body[k];
  log(job, 'job.edit', `Job card revised (rev ${job.revisions.length}): ${ch.map((k) => `${k}: ${JSON.stringify(before[k]) ?? '—'} → ${JSON.stringify(job[k])}`).join('; ').slice(0, 600)}`, user.name);
}

export function setJobStatus(job, status, reason, user) {
  if (!['On Hold', 'In Progress', 'Not Started', 'Cancelled'].includes(status)) throw new Rule('Use Complete production / Handover for completion statuses', 400);
  if (!reason) throw new Rule('A reason is required', 400);
  if (['Handed to Quality'].includes(job.status)) throw new Rule('Job already handed to Quality');
  const from = job.status;
  job.status = status;
  log(job, 'job.status', `${from} → ${status} – ${reason}`, user.name);
}

export function completeProduction(job, user) {
  assertOpen(job);
  const v = jobView(job);
  const open = v.sections.filter((s) => !s.na && s.status !== 'Completed');
  if (open.length) throw new Rule(`Not complete: ${open.map((s) => `${s.no} ${s.name} (${s.status})`).join(', ')}`);
  job.status = 'Production Completed – Awaiting Quality Handover';
  job.actualCompletionDate = today();
  log(job, 'job.completed', `Production completed – all applicable activities done (${v.totalDone}/${v.totalApp}); awaiting Quality handover`, user.name);
}

// Structured handover to the (future) Quality & Inspection module. Serial-number-wise, component-wise records are
// prepared with EMPTY measurement lists – dimensions to be measured come from the Inspection Report format, which
// has not been received yet, so none are invented.
export function handover(job, user, inspectionComponents) {
  if (job.status !== 'Production Completed – Awaiting Quality Handover') throw new Rule('Complete production first');
  const v = jobView(job);
  const comps = inspectionComponents?.length ? inspectionComponents : v.sections.filter((s) => !s.na && s.stage === 'component').map((s) => s.name);
  job.handover = {
    at: now(), by: user.name, receivedBy: null, receivedAt: null,
    package: {
      jobCard: job.id, soNo: job.soNo, customer: job.customer, product: job.partDescription, quantity: job.quantity, drawing: `${job.drawingNo} rev ${job.drawingRev}`, qap: job.qapNo, designProject: job.designProjectId,
      specialInstructions: job.specialInstructions, bomRev: job.bomRev,
      processHistory: v.sections.filter((s) => !s.na).map((s) => ({ no: s.no, name: s.name, person: s.person, conclusion: s.conclusionValue, conclusionBy: s.conclusionBy, steps: s.steps.filter((x) => !x.na).map((x) => ({ name: x.name, plan: x.plan, actual: x.actual, by: x.by, remarks: x.remarks })) })),
      testsRequired: (v.sections.find((s) => s.stage === 'testing')?.steps || []).map((s) => ({ name: s.name, required: !s.na, actual: s.actual, by: s.by, remarks: s.remarks })),
      units: job.serials.map((u) => ({ sn: u.sn, components: comps.map((c) => ({ component: c, measurements: [] })) })),
      inspectionFormat: 'AWAITING ORIGINAL INSPECTION REPORT FORMAT – components listed, dimensions to be defined from the format',
    },
  };
  job.status = 'Handed to Quality';
  log(job, 'handover', `Handed over to Quality: ${job.quantity} unit(s) ${job.serials.map((s) => s.sn).join(', ')}`, user.name);
}

export function receiveHandover(job, user) {
  if (!job.handover) throw new Rule('No handover to receive');
  job.handover.receivedBy = user.name; job.handover.receivedAt = now();
  log(job, 'handover.received', 'Quality acknowledged receipt of the production handover', user.name);
}

export function reopen(job, reason, user) {
  if (!['Production Completed – Awaiting Quality Handover'].includes(job.status)) throw new Rule('Only a completed job that is not yet handed to Quality can be reopened');
  if (!reason) throw new Rule('A reason is required', 400);
  job.status = 'In Progress'; job.actualCompletionDate = null;
  log(job, 'job.reopened', `Reopened – ${reason}`, user.name);
}

// ---------------------------------------------------------------------------
// Aggregates
// ---------------------------------------------------------------------------
export function dashboard() {
  const jobs = P().jobs.filter((j) => j.status !== 'Cancelled').map(jobView);
  const active = jobs.filter((j) => !['Handed to Quality'].includes(j.status));
  const t = today();
  const in7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const steps = [];
  for (const j of active) for (const s of j.sections) if (!s.na) for (const x of s.steps) if (!x.na) steps.push({ job: j.id, so: j.soNo, customer: j.customer, section: `${s.no} ${s.name}`, stage: s.stage, step: x.name, plan: x.plan, actual: x.actual, status: x.effectiveStatus, person: s.person });
  return {
    kpis: {
      active: active.filter((j) => j.status !== 'Production Completed – Awaiting Quality Handover').length,
      notStarted: active.filter((j) => j.status === 'Not Started').length,
      inProgress: active.filter((j) => j.status === 'In Progress').length,
      onHold: active.filter((j) => j.status === 'On Hold').length,
      delayed: active.filter((j) => j.delayed && j.status !== 'Production Completed – Awaiting Quality Handover').length,
      completed: jobs.filter((j) => ['Production Completed – Awaiting Quality Handover', 'Handed to Quality'].includes(j.status)).length,
      awaitingAssembly: active.filter((j) => j.stage === 'assembly' && j.status === 'In Progress').length,
      awaitingHandover: active.filter((j) => j.status === 'Production Completed – Awaiting Quality Handover').length,
    },
    jobs: jobs.map((j) => jobSummary(j)),
    delayedSteps: steps.filter((s) => s.status === 'Delayed').sort((a, b) => a.plan.localeCompare(b.plan)),
    upcoming: steps.filter((s) => s.plan && s.plan >= t && s.plan <= in7 && s.status !== 'Completed').sort((a, b) => a.plan.localeCompare(b.plan)),
    nearCommit: active.filter((j) => j.daysToCommit != null && j.daysToCommit <= (P().settings.warnDays || 7) && j.status !== 'Production Completed – Awaiting Quality Handover').map(jobSummary),
    awaitingMaterial: active.filter((j) => j.materialsPending > 0).map(jobSummary),
    awaitingTesting: active.filter((j) => j.stage === 'testing').map(jobSummary),
    componentStatus: active.flatMap((j) => j.sections.filter((s) => !s.na && s.stage === 'component').map((s) => ({ job: j.id, component: s.name, status: s.status, progress: s.progress }))),
  };
}

export function calendar(from, to) {
  const out = [];
  for (const j of P().jobs.filter((x) => x.status !== 'Cancelled').map(jobView)) for (const s of j.sections) if (!s.na) for (const x of s.steps) {
    if (x.na) continue;
    const d = x.actual || x.plan;
    if (!d || d < from || d > to) continue;
    out.push({ job: j.id, so: j.soNo, customer: j.customer, section: `${s.no} ${s.name}`, stage: s.stage, step: x.name, plan: x.plan, actual: x.actual, status: x.effectiveStatus, person: s.person, late: x.actual && x.plan && x.actual > x.plan });
  }
  return out;
}

export function reports() {
  const jobs = P().jobs.map(jobView);
  const lead = (j) => (j.actualCompletionDate ? Math.round((new Date(j.actualCompletionDate) - new Date(j.issueDate)) / 864e5) : null);
  const pva = [];
  for (const j of jobs) for (const s of j.sections) if (!s.na) for (const x of s.steps) if (!x.na && x.plan) pva.push({ job: j.id, section: `${s.no} ${s.name}`, step: x.name, plan: x.plan, actual: x.actual, varianceDays: x.actual ? Math.round((new Date(x.actual) - new Date(x.plan)) / 864e5) : null, status: x.effectiveStatus, remarks: x.remarks });
  return {
    register: jobs.map((j) => ({ ...jobSummary(j), drawing: `${j.drawingNo} rev ${j.drawingRev}`, qap: j.qapNo, leadDays: lead(j), actualCompletionDate: j.actualCompletionDate })),
    planVsActual: pva,
    delayed: pva.filter((r) => r.status === 'Delayed' || (r.varianceDays != null && r.varianceDays > 0)),
    componentStatus: jobs.flatMap((j) => j.sections.filter((s) => !s.na && ['component', 'assembly'].includes(s.stage)).map((s) => ({ job: j.id, so: j.soNo, no: s.no, component: s.name, stage: s.stage, status: s.status, done: s.done, applicable: s.applicable, conclusion: s.conclusionValue, person: s.person }))),
  };
}
