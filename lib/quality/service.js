// Quality & Inspection module – inspection reports (format-driven), serial-number-wise dimensional measurements,
// supplier MTC register, customer document packages, approvals, revisions and traceability.
import fs from 'node:fs';
import path from 'node:path';
import { db, save, uid, now, nextSeq, DATA_DIR } from '../store.js';
import { FORMATS, REPORT_TYPES } from './formats.js';
import * as PS from '../production/service.js';

export class Rule extends Error { constructor(msg, code = 409) { super(msg); this.code = code; } }
const today = () => new Date().toISOString().slice(0, 10);
const FILES = path.join(DATA_DIR, 'quality', 'files');
fs.mkdirSync(FILES, { recursive: true });

// ---------------- roles ----------------
export const ROLE_LABEL = { admin: 'Admin', quality_manager: 'Quality Manager', quality: 'Quality Inspector', production_manager: 'Production Manager', production_supervisor: 'Production Supervisor', design_engineer: 'Design / Engineering', design_manager: 'Design / Engineering', management: 'Management' };
const ALL_VIEW = ['admin', 'quality_manager', 'quality', 'production_manager', 'production_supervisor', 'design_engineer', 'design_manager', 'management'];
const PERMS = {
  view: ALL_VIEW,
  'report.create': ['admin', 'quality_manager', 'quality'],
  'report.edit': ['admin', 'quality_manager', 'quality'],
  'report.submit': ['admin', 'quality_manager', 'quality'],
  'report.approve': ['admin', 'quality_manager'],
  'report.customer': ['admin', 'quality_manager'],
  'mtc.upload': ['admin', 'quality_manager', 'quality'],
  'mtc.verify': ['admin', 'quality_manager'],
  'package.prepare': ['admin', 'quality_manager', 'quality'],
  'package.approve': ['admin', 'quality_manager'],
  'config.edit': ['admin'],
};
export const can = (u, a) => !!u && (PERMS[a] || []).includes(u.role);
export const permissionsFor = (u) => Object.keys(PERMS).filter((a) => can(u, a));
export const PERM_MATRIX = PERMS;

export function ensureQuality() {
  if (!db.quality) {
    db.quality = { reports: [], mtcs: [], packages: [], workspaces: {}, settings: { company: 'Shivam Cast Products', defaultApplicability: { dimensional: true, pmi: false, overlay: false, inprocess: true, final: true }, requiredDocs: ['dimensional', 'final', 'mtc'] }, audit: [] };
    save();
  }
  return db.quality;
}
const Q = () => ensureQuality();
export function log(ref, action, detail, by) {
  const e = { id: uid('qa_'), ref: ref?.id || null, jobId: ref?.jobId || null, action, detail, by, at: now() };
  Q().audit.unshift(e);
  if (ref?.history) ref.history.push(e);
  if (Q().audit.length > 20000) Q().audit.length = 20000;
  save();
  return e;
}

// ---------------- job context (Sales ← Design ← Production) ----------------
export function jobContext(jobId) {
  const job = PS.getJob(jobId);
  if (!job) throw new Rule('Job card not found', 404);
  const dp = job.designProjectId && db.design?.projects?.find((p) => p.id === job.designProjectId);
  const sec = (no) => job.sections.find((s) => s.no === no);
  const mtcs = Q().mtcs.filter((m) => m.jobs.includes(job.id) && ['Verified', 'Linked to Job', 'Submitted to Customer'].includes(m.status));
  const material = dp?.dataEntry?.bellows?.material || job.bomLines?.find((l) => l.name === 'Bellows')?.material || '';
  return {
    job, dp,
    values: {
      company: Q().settings.company, customer: job.customer, soNo: job.soNo, jobId: job.id, jobDate: job.issueDate, quantity: String(job.quantity), description: job.partDescription,
      drawingNo: job.drawingNo, drawingRev: job.drawingRev, qapNo: job.qapNo, size: dp?.size || '', material,
      heat: [...new Set(mtcs.map((m) => m.heat).filter(Boolean))].join(' / '),
      welder: (sec('1')?.person || '').replace(/^Welder:\s*/i, ''), weldDate: sec('1')?.steps.find((s) => /Shell welding/i.test(s.name))?.actual || '',
    },
  };
}
const workspace = (jobId) => (Q().workspaces[jobId] ||= { applicability: { ...Q().settings.defaultApplicability }, createdAt: now() });

// ---------------- reports ----------------
export const getReport = (id) => Q().reports.find((r) => r.id === id);
function newNumber(type) {
  const yy = String(new Date().getFullYear()).slice(2);
  return `${FORMATS[type].prefix}-${yy}-${String(nextSeq(`q_${type}`)).padStart(3, '0')}`;
}

function autoValue(auto, ctx, opts, user, number) {
  switch (auto) {
    case 'number': return number;
    case 'today': return today();
    case 'user': return user.name;
    case 'component': return opts.component || '';
    case 'serials': return (opts.serials || []).join(', ');
    case 'section': return opts.sectionName || '';
    case 'step': return opts.stepName || '';
    default: return ctx.values[auto] ?? '';
  }
}

export function createReport(type, jobId, opts, user) {
  if (!FORMATS[type]) throw new Rule('Unknown report type', 400);
  const ctx = jobContext(jobId);
  const { job } = ctx;
  if (['dimensional', 'final', 'pmi', 'overlay'].includes(type) && !['Production Completed – Awaiting Quality Handover', 'Handed to Quality'].includes(job.status) && !opts.allowEarly) {
    throw new Rule(`${FORMATS[type].label} needs the job handed over by Production (current: ${job.status}). Use In-Process Inspection for checkpoints during manufacturing.`);
  }
  const number = newNumber(type);
  const serials = opts.serials?.length ? opts.serials : job.serials.map((s) => s.sn);
  if (opts.serials) for (const sn of opts.serials) if (!job.serials.some((s) => s.sn === sn)) throw new Rule(`Serial ${sn} is not part of ${job.id}`, 400);
  const fields = {};
  for (const sec of FORMATS[type].sections) for (const f of sec.fields || []) fields[f.key] = autoValue(f.auto, ctx, { ...opts, serials }, user, number);
  const r = {
    id: uid('qr_'), number, type, rev: 0, jobId: job.id, soNo: job.soNo, customer: job.customer, component: opts.component || '', serials,
    sectionKey: opts.sectionKey || null, stepKey: opts.stepKey || null,
    fields, rows: {}, plan: [], measurements: {}, files: {}, status: 'Draft', customerStatus: null, result: type === 'inprocess' ? 'Pending' : null,
    createdBy: user.name, createdAt: now(), updatedAt: now(), submittedBy: null, reviewedBy: null, approvedBy: null, approvedAt: null, revisions: [], history: [],
  };
  if (type === 'final') {
    const testing = job.sections.find((s) => s.stage === 'testing');
    r.rows.tests = (testing?.steps || []).map((s) => ({ test: s.name, applicability: s.na ? 'Not Required' : 'Required', reference: '', actual: s.remarks || '', status: s.na ? 'Not Required' : s.status === 'Completed' ? 'Pending' : 'Pending', remarks: s.na ? s.naReason || '' : '', inspector: testing?.person?.replace(/^Testing:\s*/i, '') || '', naReason: s.na ? s.naReason || 'Not required as per job card / QAP' : '' }));
  }
  if (type === 'pmi') r.rows.readings = [];
  if (type === 'inprocess') r.rows.checks = [];
  if (type === 'dimensional') r.plan = job.sections.filter((s) => s.stage === 'component' && !s.na).map((s) => ({ component: s.name, characteristics: [] }));
  Q().reports.unshift(r);
  log(r, 'report.created', `${FORMATS[type].label} ${r.number} created for ${job.id} (SO ${job.soNo})${serials.length ? ` – serials ${serials.join(', ')}` : ''}`, user.name);
  return r;
}

export function assertEditable(r) {
  if (['Awaiting Review'].includes(r.status)) throw new Rule('Report is awaiting review – withdraw it or wait for the decision');
  if (['Approved', 'Ready for Submission', 'Submitted'].includes(r.status)) throw new Rule(`Report ${r.number} rev ${r.rev} is ${r.status.toLowerCase()} – start a new revision to change it`);
}

export function editReport(r, body, user) {
  assertEditable(r);
  const ch = [];
  if (body.fields) for (const [k, v] of Object.entries(body.fields)) if (r.fields[k] !== v) { r.fields[k] = String(v ?? ''); ch.push(k); }
  if (body.rows) for (const [k, rows] of Object.entries(body.rows)) {
    if (!Array.isArray(rows)) continue;
    if (r.type === 'final' && k === 'tests') {
      for (const [i, t] of rows.entries()) {
        const old = r.rows.tests?.[i];
        if (old && old.applicability !== t.applicability) {
          if (!t.naReason && t.applicability === 'Not Required') throw new Rule(`Give a reason for marking “${t.test}” Not Required`, 400);
          log(r, 'test.applicability', `${t.test}: ${old.applicability} → ${t.applicability}${t.naReason ? ` – ${t.naReason}` : ''}`, user.name);
        }
        if (t.applicability === 'Not Required') t.status = 'Not Required';
        else if (t.status === 'Not Required') t.status = 'Pending';
      }
    }
    r.rows[k] = rows; ch.push(k);
  }
  if ('result' in body && r.type === 'inprocess') { r.result = body.result; ch.push(`result ${body.result}`); }
  if (body.plan && r.type === 'dimensional') { r.plan = body.plan; ch.push('characteristics'); }
  if (ch.length) { r.updatedAt = now(); log(r, 'report.edit', `${r.number}: ${ch.join(', ')}`, user.name); }
}

// tolerance "±0.5", "+1/-0.5", "+0.5 -0", "0.5" (symmetric). Returns [lo, hi] or null when it can't be read.
export function tolRange(nominal, tol) {
  const n = Number(nominal);
  if (tol == null || String(tol).trim() === '' || isNaN(n)) return null;
  const t = String(tol).replace(/\s+/g, '').replace(/−/g, '-');
  let m;
  if ((m = t.match(/^±?(\d*\.?\d+)$/))) return [n - Number(m[1]), n + Number(m[1])];
  if ((m = t.match(/^\+(\d*\.?\d+)\/?-(\d*\.?\d+)$/))) return [n - Number(m[2]), n + Number(m[1])];
  if ((m = t.match(/^-(\d*\.?\d+)\/?\+(\d*\.?\d+)$/))) return [n - Number(m[1]), n + Number(m[2])];
  return null;
}

export function measure(r, body, user) {
  assertEditable(r);
  if (r.type !== 'dimensional') throw new Rule('Measurements belong to dimensional reports', 400);
  const { serial, component, index } = body;
  if (!r.serials.includes(serial)) throw new Rule('Serial not in this report', 400);
  const plan = r.plan.find((p) => p.component === component);
  const ch = plan?.characteristics[index];
  if (!ch) throw new Rule('Characteristic not found', 400);
  const rec = ((r.measurements[serial] ||= {})[component] ||= {})[index] ||= {};
  for (const k of ['m1', 'm2', 'm3', 'remarks']) if (k in body) rec[k] = String(body[k] ?? '').trim();
  for (const k of ['m1', 'm2', 'm3']) if (rec[k] && isNaN(Number(rec[k]))) throw new Rule(`Actual Meas. must be a number (${rec[k]})`, 400);
  const range = tolRange(ch.nominal, ch.tolerance);
  const vals = ['m1', 'm2', 'm3'].map((k) => rec[k]).filter((v) => v !== undefined && v !== '').map(Number);
  if ('status' in body && body.status) { rec.status = body.status; rec.statusSource = 'inspector'; }
  else if (range && vals.length) { rec.status = vals.every((v) => v >= range[0] - 1e-9 && v <= range[1] + 1e-9) ? 'Pass' : 'Fail'; rec.statusSource = 'tolerance'; }
  else if (!vals.length) { delete rec.status; }
  rec.by = user.name; rec.at = now();
  r.updatedAt = now();
  log(r, 'measure', `${r.number} · ${serial} · ${component} · ${ch.characteristic}: ${vals.join(' / ') || '—'}${rec.status ? ` → ${rec.status}` : ''}`, user.name);
}

export function serialProgress(r, sn) {
  const total = r.plan.reduce((n, p) => n + p.characteristics.length, 0);
  let done = 0, fail = 0;
  for (const p of r.plan) p.characteristics.forEach((_, i) => { const m = r.measurements[sn]?.[p.component]?.[i]; if (m?.m1 && m.status) { done++; if (m.status === 'Fail') fail++; } });
  return { total, done, fail, status: !total ? 'No characteristics' : done === 0 ? 'Not Started' : done < total ? 'In Progress' : fail ? 'Failed' : 'Completed' };
}

// Nominal dimensions from the approved design (engineering data) – tolerances must still come from the drawing.
export function planFromDesign(r, user) {
  assertEditable(r);
  const { dp } = jobContext(r.jobId);
  if (!dp?.calc || dp.approvals?.engineering?.status !== 'Approved') throw new Rule('No approved engineering data for this job – enter characteristics from the drawing');
  const de = dp.dataEntry, c = dp.calc;
  const r2 = (v) => (v == null ? '' : String(Math.round(v * 100) / 100));
  const comp = (k) => de.components.find((x) => x.key === k);
  const src = `Design ${dp.id} engineering rev ${dp.revisions.engineering}`;
  const defs = {
    Bellow: [['Bellows I.D.', de.bellows.id], ['Tangent O.D.', c.bellows.tangentOD], ['Convolution depth', de.bellows.depth], ['Convolution pitch', de.bellows.pitch], ['No. of convolutions', de.bellows.conv], ['Overall length', c.oal]],
    Collar: [['Collar I.D.', comp('collar')?.inputs.id], ['Collar width', comp('collar')?.inputs.width], ['Collar thickness', comp('collar')?.inputs.thk]],
    'Weld end': [['End pipe I.D.', comp('end_pipe')?.inputs.id], ['End pipe thickness', comp('end_pipe')?.inputs.thk], ['End pipe length', comp('end_pipe')?.inputs.width]],
    Lug: [['Lug length', comp('lugs')?.inputs.length], ['Lug width', comp('lugs')?.inputs.width], ['Lug thickness', comp('lugs')?.inputs.thk]],
  };
  let n = 0;
  for (const p of r.plan) {
    const list = defs[p.component];
    if (!list) continue;
    for (const [name, v] of list) if (v != null && v !== '' && !p.characteristics.some((x) => x.characteristic === name)) { p.characteristics.push({ characteristic: name, nominal: r2(Number(v)), tolerance: '', source: src }); n++; }
  }
  log(r, 'plan.design', `${n} characteristic(s) with nominal values loaded from ${src} – tolerances to be entered from drawing ${jobContext(r.jobId).values.drawingNo}`, user.name);
  return n;
}

export function submit(r, user) {
  assertEditable(r);
  if (r.type === 'dimensional') {
    if (!r.plan.some((p) => p.characteristics.length)) throw new Rule('Add the characteristics to inspect first');
    const open = r.serials.filter((sn) => !['Completed', 'Failed'].includes(serialProgress(r, sn).status));
    if (open.length) throw new Rule(`Measurements incomplete for serial(s) ${open.join(', ')}`);
  }
  if (r.type === 'pmi' && !(r.rows.readings || []).length) throw new Rule('Enter at least one PMI reading');
  if (r.type === 'final' && (r.rows.tests || []).some((t) => t.applicability === 'Required' && ['Pending', 'In Progress'].includes(t.status))) throw new Rule('Every required test needs a Passed / Failed result');
  if (r.type === 'inprocess' && !(r.rows.checks || []).length) throw new Rule('Add at least one inspection parameter');
  r.status = 'Awaiting Review'; r.submittedBy = user.name; r.submittedAt = now();
  log(r, 'report.submitted', `${r.number} rev ${r.rev} submitted for review`, user.name);
}
export function withdraw(r, user) { if (r.status !== 'Awaiting Review') throw new Rule('Not awaiting review'); r.status = 'Draft'; log(r, 'report.withdrawn', `${r.number} withdrawn`, user.name); }
export function review(r, decision, comment, user) {
  if (r.status !== 'Awaiting Review') throw new Rule('Report is not awaiting review');
  if (r.submittedBy === user.name && user.role !== 'admin') throw new Rule('The reviewer must be different from the inspector who submitted (four-eyes rule)', 403);
  if (decision !== 'Approved' && !comment) throw new Rule('A comment is required', 400);
  const fails = reportSummary(r).fails;
  if (decision === 'Approved' && fails > 0 && !comment) throw new Rule(`${fails} item(s) failed – record the disposition (e.g. concession / rework done) in the comment to approve`, 400);
  if (!['Approved', 'Rejected', 'Rework Required'].includes(decision)) throw new Rule('Unknown decision', 400);
  r.status = decision; r.reviewedBy = user.name; r.reviewedAt = now(); r.reviewComment = comment || '';
  if (decision === 'Approved') { r.approvedBy = user.name; r.approvedAt = now(); }
  log(r, 'report.reviewed', `${r.number} rev ${r.rev}: ${decision}${comment ? ` – ${comment}` : ''}`, user.name);
}
export function revise(r, reason, user) {
  if (!['Approved', 'Ready for Submission', 'Submitted'].includes(r.status)) throw new Rule('Only approved / submitted reports need a new revision');
  if (!reason) throw new Rule('Reason for revision is required', 400);
  r.revisions.push({ rev: r.rev, status: r.status, approvedBy: r.approvedBy, approvedAt: r.approvedAt, customerStatus: r.customerStatus, snapshot: JSON.parse(JSON.stringify({ fields: r.fields, rows: r.rows, plan: r.plan, measurements: r.measurements, result: r.result })), supersededAt: now(), by: user.name, reason });
  r.rev += 1; r.status = 'Draft'; r.approvedBy = null; r.approvedAt = null; r.customerStatus = null; r.submittedBy = null;
  log(r, 'report.revised', `${r.number}: revision ${r.rev} started – ${reason} (rev ${r.rev - 1} preserved)`, user.name);
}
export function customer(r, action, body, user) {
  if (action === 'submitted') {
    if (!['Approved', 'Ready for Submission'].includes(r.status)) throw new Rule('Only approved reports can be submitted to the customer');
    r.status = 'Submitted'; r.customerStatus = 'Submitted'; r.customerSubmittedAt = now(); r.customerRef = body.reference || '';
    log(r, 'report.customer', `${r.number} rev ${r.rev} recorded as submitted to customer${body.reference ? ` (${body.reference})` : ''}`, user.name);
  } else if (action === 'accepted') {
    if (r.status !== 'Submitted') throw new Rule('Record the submission first');
    r.customerStatus = 'Accepted'; log(r, 'report.customer', `${r.number}: customer accepted${body.reference ? ` (${body.reference})` : ''}`, user.name);
  } else if (action === 'rejected') {
    if (!body.reference) throw new Rule('Record the customer comment', 400);
    r.customerStatus = 'Rejected by customer'; log(r, 'report.customer', `${r.number}: customer rejected – ${body.reference}`, user.name);
  }
}

export function storeFile(name, mime, buf, by) {
  const id = uid('qf_');
  const rel = path.join('quality', 'files', `${id}_${name.replace(/[^\w.\- ()]/g, '_').slice(0, 100)}`);
  fs.writeFileSync(path.join(DATA_DIR, rel), buf, { mode: 0o600 });
  const f = { id, name, mime, size: buf.length, path: rel, by, at: now() };
  (Q().files ||= []).push(f);
  save();
  return f;
}
export const getFile = (id) => (Q().files || []).find((f) => f.id === id);
export const fileAbs = (f) => path.join(DATA_DIR, f.path);

// ---------------- MTC register ----------------
export function uploadMtc(meta, file, user) {
  const m = {
    id: uid('mtc_'), certNo: meta.certNo || '', supplier: meta.supplier || '', material: meta.material || '', grade: meta.grade || '', heat: meta.heat || '', certDate: meta.certDate || '',
    purchaseRef: meta.purchaseRef || '', quantity: meta.quantity || '', fileId: file?.id || null, fileName: file?.name || '', uploadedBy: user.name, uploadedAt: now(),
    status: file ? 'Uploaded' : 'Awaiting MTC', verifiedBy: null, verifiedAt: null, jobs: meta.jobs || [], suggestions: meta.suggestions || null, history: [],
  };
  Q().mtcs.unshift(m);
  log(m, 'mtc.uploaded', `MTC ${m.certNo || '(no cert no.)'} ${file ? `uploaded (${file.name})` : 'expected – awaiting document'}`, user.name);
  return m;
}

// Helper suggestions from the certificate's text layer – never applied without a person confirming.
export function mtcSuggestions(text) {
  const pick = (re) => (text.match(re)?.[1] || '').trim();
  return {
    certNo: pick(/(?:Certificate|Cert\.?|TC)\s*No\.?\s*[:\-]?\s*([A-Z0-9\/\-]+)/i),
    heat: pick(/Heat\s*(?:No\.?|Number)\s*[:\-]?\s*([A-Z0-9\/\-]+)/i),
    grade: pick(/(?:Grade|Specification)\s*[:\-]?\s*([A-Z0-9 \/\-]{3,30})/i),
    supplier: pick(/^\s*([A-Z][A-Za-z&.\s]+(?:Ltd|Limited|Steels?|Metals?|Pvt\.? Ltd)\.?)\s*$/m),
  };
}

export function updateMtc(m, body, user) {
  const ch = [];
  for (const k of ['certNo', 'supplier', 'material', 'grade', 'heat', 'certDate', 'purchaseRef', 'quantity']) if (k in body && body[k] !== m[k]) {
    if (['Verified', 'Linked to Job', 'Submitted to Customer'].includes(m.status) && !can(user, 'mtc.verify')) throw new Rule('Verified MTC details can only be corrected by a Quality Manager', 403);
    m[k] = String(body[k]); ch.push(k);
  }
  if (body.jobs) {
    for (const j of body.jobs) if (!PS.getJob(j)) throw new Rule(`Unknown job card ${j}`, 400);
    const added = body.jobs.filter((j) => !m.jobs.includes(j)), removed = m.jobs.filter((j) => !body.jobs.includes(j));
    m.jobs = body.jobs; if (added.length || removed.length) ch.push(`jobs +${added.join(',') || '–'} −${removed.join(',') || '–'}`);
    if (m.status === 'Verified' && m.jobs.length) m.status = 'Linked to Job';
    if (m.status === 'Linked to Job' && !m.jobs.length) m.status = 'Verified';
  }
  if (ch.length) log(m, 'mtc.edit', `MTC ${m.certNo}: ${ch.join(', ')}`, user.name);
}
export function mtcStatus(m, status, comment, user) {
  if (status === 'Under Verification') { if (!m.fileId) throw new Rule('Upload the certificate first'); }
  else if (status === 'Verified') {
    if (!m.fileId) throw new Rule('An MTC without the original document cannot be verified');
    for (const k of ['certNo', 'supplier', 'grade', 'heat']) if (!m[k]) throw new Rule(`Enter ${{ certNo: 'Certificate No.', supplier: 'Supplier', grade: 'Material Grade', heat: 'Heat / Batch No.' }[k]} before verifying`, 400);
    if (m.uploadedBy === user.name && user.role !== 'admin') throw new Rule('Verification must be done by someone other than the uploader', 403);
    m.verifiedBy = user.name; m.verifiedAt = now(); status = m.jobs.length ? 'Linked to Job' : 'Verified';
  } else if (status === 'Rejected') { if (!comment) throw new Rule('Give the reason for rejection', 400); }
  else throw new Rule('Unknown status', 400);
  m.status = status; m.statusComment = comment || '';
  log(m, 'mtc.status', `MTC ${m.certNo}: ${status}${comment ? ` – ${comment}` : ''}`, user.name);
}

// ---------------- packages ----------------
export function packageView(p) {
  const reports = p.docs.filter((d) => d.kind === 'report').map((d) => getReport(d.refId)).filter(Boolean);
  const mtcs = p.docs.filter((d) => d.kind === 'mtc').map((d) => Q().mtcs.find((m) => m.id === d.refId)).filter(Boolean);
  const missing = [];
  for (const t of p.required) {
    if (t === 'mtc') { if (!mtcs.length) missing.push('Supplier MTC'); continue; }
    if (!reports.some((r) => r.type === t)) missing.push(FORMATS[t].label);
  }
  const notApproved = reports.filter((r) => !['Approved', 'Ready for Submission', 'Submitted'].includes(r.status)).map((r) => `${r.number} (${r.status})`);
  const unverified = mtcs.filter((m) => !['Verified', 'Linked to Job', 'Submitted to Customer'].includes(m.status)).map((m) => `${m.certNo} (${m.status})`);
  return { ...p, reports, mtcs, missing, notApproved, unverified, complete: !missing.length && !notApproved.length && !unverified.length };
}
function refreshPackage(p) {
  if (['Approved for Submission', 'Submitted to Customer', 'Ready for Review'].includes(p.status)) return;
  const v = packageView(p);
  p.status = !p.docs.length ? 'Preparation Pending' : v.complete ? 'Preparation Pending' : 'Documents Incomplete';
}
export function createPackage(jobId, user) {
  const { job } = jobContext(jobId);
  const p = { id: uid('pkg_'), number: `PKG-${String(new Date().getFullYear()).slice(2)}-${String(nextSeq('q_pkg')).padStart(3, '0')}`, jobId: job.id, soNo: job.soNo, customer: job.customer, docs: [], other: [], required: [...Q().settings.requiredDocs], status: 'Preparation Pending', preparedBy: user.name, createdAt: now(), approvedBy: null, submission: null, history: [] };
  // pre-select everything approved for this job
  for (const r of Q().reports.filter((x) => x.jobId === job.id && ['Approved', 'Ready for Submission'].includes(x.status))) p.docs.push({ kind: 'report', refId: r.id });
  for (const m of Q().mtcs.filter((x) => x.jobs.includes(job.id) && ['Verified', 'Linked to Job'].includes(x.status))) p.docs.push({ kind: 'mtc', refId: m.id });
  refreshPackage(p);
  Q().packages.unshift(p);
  log(p, 'package.created', `Document package ${p.number} started for ${job.id} (SO ${job.soNo}) with ${p.docs.length} document(s)`, user.name);
  return p;
}
export function editPackage(p, body, user) {
  if (['Approved for Submission', 'Submitted to Customer'].includes(p.status)) throw new Rule(`Package is ${p.status.toLowerCase()} – it can no longer be changed`);
  if (body.docs) { p.docs = body.docs; if (p.status === 'Ready for Review') p.status = 'Preparation Pending'; }
  if (body.required) p.required = body.required;
  refreshPackage(p);
  log(p, 'package.edit', `${p.number}: ${p.docs.length} document(s) selected`, user.name);
}
export function packageAction(p, action, body, user) {
  const v = packageView(p);
  if (action === 'review') {
    if (!v.complete) throw new Rule(`Not ready: ${[...v.missing.map((x) => `missing ${x}`), ...v.notApproved.map((x) => `not approved ${x}`), ...v.unverified.map((x) => `MTC not verified ${x}`)].join('; ')}`);
    p.status = 'Ready for Review';
  } else if (action === 'approve') {
    if (p.status !== 'Ready for Review') throw new Rule('Package is not ready for review');
    if (p.preparedBy === user.name && user.role !== 'admin') throw new Rule('Approval must be by someone other than the preparer', 403);
    p.status = 'Approved for Submission'; p.approvedBy = user.name; p.approvedAt = now();
    for (const r of v.reports) if (r.status === 'Approved') r.status = 'Ready for Submission';
  } else if (action === 'reject') {
    if (!body.comment) throw new Rule('Comment required', 400);
    p.status = 'Documents Incomplete'; p.reviewComment = body.comment;
  } else if (action === 'submitted') {
    if (p.status !== 'Approved for Submission') throw new Rule('Approve the package before recording the submission');
    if (!body.date || !body.recipient) throw new Rule('Submission date and recipient are required', 400);
    p.status = 'Submitted to Customer';
    p.submission = { date: body.date, recipient: body.recipient, emailRef: body.emailRef || '', remarks: body.remarks || '', recordedBy: user.name, at: now() };
    for (const r of v.reports) { r.status = 'Submitted'; r.customerStatus = 'Submitted'; r.customerSubmittedAt = now(); r.customerRef = `${p.number}${body.emailRef ? ` / ${body.emailRef}` : ''}`; log(r, 'report.customer', `${r.number} submitted in package ${p.number}`, user.name); }
    for (const m of v.mtcs) { m.status = 'Submitted to Customer'; log(m, 'mtc.status', `MTC ${m.certNo} submitted in package ${p.number}`, user.name); }
  } else throw new Rule('Unknown action', 400);
  log(p, 'package.' + action, `${p.number}: ${p.status}${body.comment ? ` – ${body.comment}` : ''}`, user.name);
}

// ---------------- workspace, dashboard, traceability ----------------
export function workspaceView(jobId) {
  const { job, dp, values } = jobContext(jobId);
  const ws = workspace(jobId);
  const reports = Q().reports.filter((r) => r.jobId === jobId);
  const latest = (type) => reports.filter((r) => r.type === type);
  const statusFor = (type, sn) => {
    if (!ws.applicability[type]) return 'N/A';
    const rs = latest(type).filter((r) => r.serials.includes(sn));
    if (!rs.length) return 'Pending';
    const r = rs[0];
    if (type === 'dimensional') { const pr = serialProgress(r, sn); if (['Approved', 'Ready for Submission', 'Submitted'].includes(r.status)) return pr.fail ? 'Failed' : 'Completed'; return pr.status === 'Not Started' ? 'Pending' : pr.status === 'Completed' ? 'Awaiting approval' : pr.status; }
    return ['Approved', 'Ready for Submission', 'Submitted'].includes(r.status) ? 'Completed' : r.status === 'Rejected' || r.status === 'Rework Required' ? 'Failed' : 'In Progress';
  };
  const units = job.serials.map((s) => {
    const row = { sn: s.sn, dimensional: statusFor('dimensional', s.sn), pmi: statusFor('pmi', s.sn), overlay: statusFor('overlay', s.sn), final: statusFor('final', s.sn) };
    const vals = ['dimensional', 'pmi', 'overlay', 'final'].map((k) => row[k]).filter((x) => x !== 'N/A');
    row.overall = vals.includes('Failed') ? 'Failed' : vals.every((x) => x === 'Completed') ? 'Completed' : vals.every((x) => x === 'Pending') ? 'Pending' : 'In Progress';
    return row;
  });
  const mtcs = Q().mtcs.filter((m) => m.jobs.includes(jobId));
  return { job: PS.jobSummary(job), jobFull: { drawingNo: job.drawingNo, drawingRev: job.drawingRev, qapNo: job.qapNo, issueDate: job.issueDate, committedDate: job.committedDate, handover: job.handover, serials: job.serials, sections: job.sections.map((s) => ({ key: s.key, no: s.no, name: s.name, stage: s.stage, na: s.na, steps: s.steps.map((x) => ({ key: x.key, name: x.name, na: x.na, requiresQC: x.requiresQC, status: x.status, actual: x.actual })) })) }, design: dp ? { id: dp.id } : null, values, applicability: ws.applicability, units, reports: reports.map(reportSummary), mtcs, packages: Q().packages.filter((p) => p.jobId === jobId).map((p) => ({ id: p.id, number: p.number, status: p.status })) };
}
export function reportSummary(r) {
  const fails = r.type === 'dimensional' ? r.serials.reduce((n, sn) => n + serialProgress(r, sn).fail, 0) : r.type === 'final' ? (r.rows.tests || []).filter((t) => t.status === 'Failed').length : r.type === 'inprocess' ? (r.rows.checks || []).filter((c) => c.result === 'Failed').length + (r.result === 'Failed' ? 1 : 0) : 0;
  return { id: r.id, number: r.number, type: r.type, label: FORMATS[r.type].label, rev: r.rev, jobId: r.jobId, soNo: r.soNo, customer: r.customer, component: r.component, serials: r.serials, status: r.status, customerStatus: r.customerStatus, result: r.result, fails, createdBy: r.createdBy, createdAt: r.createdAt, updatedAt: r.updatedAt, approvedBy: r.approvedBy, approvedAt: r.approvedAt, inspector: r.fields.inspectorName || r.fields.inspectedBy || r.fields.inspector || r.createdBy, date: r.fields.inspectionDate || r.fields.date || r.fields.reportDate || r.fields.testingDate || r.createdAt.slice(0, 10) };
}
export function setApplicability(jobId, body, user) {
  const ws = workspace(jobId);
  for (const t of REPORT_TYPES) if (t in body) ws.applicability[t] = !!body[t];
  log({ id: jobId, jobId }, 'workspace.applicability', `${jobId}: applicable reports – ${REPORT_TYPES.filter((t) => ws.applicability[t]).join(', ')}`, user.name);
}

export function dashboard() {
  const jobs = PS.ensureProduction().jobs.filter((j) => j.status !== 'Cancelled');
  const R = Q().reports;
  const approved = (r) => ['Approved', 'Ready for Submission', 'Submitted'].includes(r.status);
  const summaries = R.map(reportSummary);
  const missingMtc = jobs.filter((j) => ['Production Completed – Awaiting Quality Handover', 'Handed to Quality'].includes(j.status) && !Q().mtcs.some((m) => m.jobs.includes(j.id) && ['Verified', 'Linked to Job', 'Submitted to Customer'].includes(m.status)));
  return {
    kpis: {
      activeJobs: jobs.filter((j) => j.status !== 'Handed to Quality' || !Q().packages.some((p) => p.jobId === j.id && p.status === 'Submitted to Customer')).length,
      awaitingInspection: jobs.filter((j) => j.status === 'Handed to Quality' && !R.some((r) => r.jobId === j.id && r.type === 'dimensional')).length,
      inProgress: R.filter((r) => ['Draft', 'Rework Required'].includes(r.status)).length,
      pendingApproval: R.filter((r) => r.status === 'Awaiting Review').length,
      completed: R.filter(approved).length,
      passed: summaries.filter((s) => approved(getReport(s.id)) && !s.fails).length,
      failed: summaries.filter((s) => s.fails > 0).length,
      generated: R.filter(approved).length,
      pendingSubmission: R.filter((r) => ['Approved', 'Ready for Submission'].includes(r.status)).length,
      missingMtc: missingMtc.length + Q().mtcs.filter((m) => m.status === 'Awaiting MTC').length,
      packagesReady: Q().packages.filter((p) => p.status === 'Approved for Submission').length,
      packagesSubmitted: Q().packages.filter((p) => p.status === 'Submitted to Customer').length,
    },
    recent: summaries.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 10),
    pending: [
      ...jobs.filter((j) => j.status === 'Handed to Quality' && !j.handover?.receivedBy).map((j) => ({ kind: 'Handover to acknowledge', ref: j.id, jobId: j.id, text: `${j.id} · SO ${j.soNo} – production handover not yet received` })),
      ...R.filter((r) => r.status === 'Awaiting Review').map((r) => ({ kind: 'Review', ref: r.number, reportId: r.id, text: `${r.number} ${FORMATS[r.type].label} awaiting review (${r.submittedBy})` })),
      ...Q().mtcs.filter((m) => ['Uploaded', 'Under Verification'].includes(m.status)).map((m) => ({ kind: 'MTC verification', ref: m.certNo, mtcId: m.id, text: `MTC ${m.certNo || m.fileName} (${m.supplier || 'supplier?'}) to verify` })),
      ...missingMtc.map((j) => ({ kind: 'Missing MTC', ref: j.id, jobId: j.id, text: `${j.id} · SO ${j.soNo} has no verified supplier MTC` })),
      ...summaries.filter((s) => s.fails > 0 && !['Submitted'].includes(s.status)).map((s) => ({ kind: 'Failed inspection', ref: s.number, reportId: s.id, text: `${s.number}: ${s.fails} failed item(s)` })),
    ],
    activity: Q().audit.slice(0, 20),
    jobs: jobs.map((j) => ({ id: j.id, soNo: j.soNo, customer: j.customer, status: j.status })),
  };
}

export function traceability(soNo) {
  const jobs = PS.ensureProduction().jobs.filter((j) => j.soNo === soNo);
  const dps = [...new Set(jobs.map((j) => j.designProjectId).filter(Boolean))];
  return {
    soNo, customer: jobs[0]?.customer || '', designProjects: dps,
    jobs: jobs.map((j) => ({
      id: j.id, status: j.status, drawing: `${j.drawingNo} rev ${j.drawingRev}`, qap: j.qapNo, components: j.sections.filter((s) => s.stage === 'component' && !s.na).map((s) => s.name),
      units: j.serials.map((s) => ({ sn: s.sn, reports: Q().reports.filter((r) => r.jobId === j.id && r.serials.includes(s.sn)).map((r) => ({ id: r.id, number: r.number, type: r.type, rev: r.rev, status: r.status, unit: r.type === 'dimensional' ? serialProgress(r, s.sn).status : null })) })),
      reports: Q().reports.filter((r) => r.jobId === j.id).map(reportSummary),
      revisions: Q().reports.filter((r) => r.jobId === j.id && r.revisions.length).map((r) => ({ number: r.number, revs: r.revisions.map((x) => ({ rev: x.rev, reason: x.reason, by: x.by })) })),
      mtcs: Q().mtcs.filter((m) => m.jobs.includes(j.id)).map((m) => ({ id: m.id, certNo: m.certNo, supplier: m.supplier, heat: m.heat, status: m.status })),
      packages: Q().packages.filter((p) => p.jobId === j.id).map((p) => ({ number: p.number, status: p.status, submission: p.submission })),
    })),
  };
}
