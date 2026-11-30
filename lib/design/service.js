// Design & Costing service layer: project lifecycle, copy-paste → data entry mapping, calculations, costing,
// BOM, documents, approvals with locking + revisions, and the two handoffs (Sales quotation / Production).
import fs from 'node:fs';
import path from 'node:path';
import { db, save, uid, now, DATA_DIR } from '../store.js';
import * as M from './model.js';
import { calcProject, calcCosting, ENGINE_VERSION } from './calc.js';
import { extractPdf, extractImages } from './pdf.js';
import * as crm from '../crm.js';

const FILE_DIR = path.join(DATA_DIR, 'design', 'files');
fs.mkdirSync(FILE_DIR, { recursive: true });

export const D = () => M.ensureDesign();
export const getProject = (id) => D().projects.find((p) => p.id === id);
const userName = (u) => u?.name || 'System';
export class Rule extends Error { constructor(msg, code = 409) { super(msg); this.code = code; } }

// ---------- files ----------
export function storeFile(projectId, filename, mime, buffer, by, meta = {}) {
  const id = uid('df_');
  const dir = path.join(FILE_DIR, projectId);
  fs.mkdirSync(dir, { recursive: true });
  const safe = filename.replace(/[^\w.\- ()]/g, '_').slice(0, 120) || 'file';
  const rel = path.relative(DATA_DIR, path.join(dir, `${id}_${safe}`));
  fs.writeFileSync(path.join(DATA_DIR, rel), buffer, { mode: 0o600 });
  const f = { id, projectId, filename, mime: mime || 'application/octet-stream', size: buffer.length, path: rel, uploadedBy: by, at: now(), ...meta };
  D().files.push(f);
  save();
  return f;
}
export const fileAbs = (f) => path.join(DATA_DIR, f.path);
export const getFile = (id) => D().files.find((f) => f.id === id);

// ---------- locks & revisions ----------
const LOCK_OF = { copy: 'engineering', data: 'engineering', costing: 'costing', bom: 'bom' };
export function assertUnlocked(p, area) {
  const item = LOCK_OF[area] || area;
  if (p.approvals[item]?.status === 'Approved') throw new Rule(`${label(item)} is approved and locked (rev ${p.revisions[item] || 0}). Start a new revision to change it.`);
  if (p.approvals[item]?.status === 'Pending') throw new Rule(`${label(item)} is awaiting approval. Withdraw or wait for the decision before editing.`);
}
const label = (item) => ({ extraction: 'PDF extraction', engineering: 'Engineering data', costing: 'Costing', bom: 'BOM' })[item] || item;

export function newRevision(p, item, user, reason) {
  if (!reason) throw new Rule('A reason is required to start a new revision', 400);
  const ap = p.approvals[item];
  if (!ap || ap.status !== 'Approved') throw new Rule(`${label(item)} is not approved – edit it directly`);
  p.snapshots.push({ id: uid('snap_'), item, rev: p.revisions[item] || 0, at: now(), approvedBy: ap.history.at(-1)?.by, data: JSON.parse(JSON.stringify(item === 'costing' ? p.costing : item === 'bom' ? p.bom : { copyPaste: p.copyPaste, dataEntry: p.dataEntry, calc: p.calc })) });
  p.revisions[item] = (p.revisions[item] || 0) + 1;
  ap.status = 'Draft';
  ap.history.push({ decision: 'New revision', by: userName(user), comment: reason, at: now(), rev: p.revisions[item] });
  M.audit(p.id, 'revision', `${label(item)} revision ${p.revisions[item]} started – ${reason}`, userName(user));
}

// ---------- approvals ----------
export function requestApproval(p, item, user, note) {
  const ap = (p.approvals[item] ||= { status: 'Draft', history: [] });
  if (ap.status === 'Pending') throw new Rule('Already awaiting approval');
  if (ap.status === 'Approved') throw new Rule('Already approved');
  if (item === 'engineering' && !p.calc?.complete) throw new Rule(`Engineering data is incomplete: ${(p.calc?.issues || ['not calculated']).slice(0, 3).join('; ')}`);
  if (item === 'costing' && !p.costing?.result) throw new Rule('Prepare the costing first');
  if (item === 'costing' && p.approvals.engineering?.status !== 'Approved') throw new Rule('Engineering data must be approved before costing can be approved');
  if (item === 'bom' && !p.bom) throw new Rule('Generate the BOM first');
  if (item === 'extraction' && !(p.pdfs || []).some((x) => x.status === 'Extracted')) throw new Rule('No extracted PDF to verify');
  if (item === 'extraction') {
    const low = Object.entries(p.copyPaste).filter(([, f]) => f.status === 'extracted' && f.confidence === 'Low');
    if (low.length) throw new Rule(`${low.length} low-confidence value(s) still unverified – accept, edit or reject them first`);
  }
  ap.status = 'Pending';
  ap.rev = p.revisions[item] || 0;
  ap.requestedBy = userName(user);
  ap.requestedAt = now();
  ap.history.push({ decision: 'Submitted', by: userName(user), comment: note || '', at: now(), rev: ap.rev });
  const st = { extraction: 'Extraction Review Required', engineering: 'Engineering Verification Pending', costing: 'Costing Review Pending', bom: 'BOM Review Pending' }[item];
  if (st) M.setStatus(p, st, userName(user));
  M.audit(p.id, 'approval.request', `${label(item)} submitted for approval (rev ${ap.rev})`, userName(user));
}

export function decide(p, item, user, decision, comment) {
  const ap = p.approvals[item];
  if (!ap || ap.status !== 'Pending') throw new Rule('Nothing pending for approval');
  if (!['Approved', 'Rejected', 'Changes Requested'].includes(decision)) throw new Rule('Unknown decision', 400);
  if (decision !== 'Approved' && !comment) throw new Rule('A comment is required when rejecting or requesting changes', 400);
  if (ap.requestedBy === userName(user) && user.role !== 'admin') throw new Rule('Approver must be different from the person who submitted (four-eyes rule)', 403);
  ap.status = decision === 'Approved' ? 'Approved' : decision === 'Rejected' ? 'Rejected' : 'Draft';
  ap.history.push({ decision, by: userName(user), comment: comment || '', at: now(), rev: ap.rev });
  D().approvalsLog.unshift({ id: uid('apl_'), projectId: p.id, item, rev: ap.rev, decision, by: userName(user), comment: comment || '', at: now() });
  M.audit(p.id, 'approval.decision', `${label(item)} rev ${ap.rev}: ${decision}${comment ? ` – ${comment}` : ''}`, userName(user));
  if (decision === 'Approved') afterApproval(p, item, user);
  else M.setStatus(p, { extraction: 'Extraction Review Required', engineering: 'Data Entry Pending', costing: 'Costing In Progress', bom: 'BOM Review Pending' }[item] || p.status, userName(user), `${label(item)} ${decision.toLowerCase()}`);
}

function afterApproval(p, item, user) {
  const by = userName(user);
  if (item === 'extraction') { mapToDataEntry(p, user); M.setStatus(p, 'Data Entry Pending', by); }
  if (item === 'engineering') { buildCosting(p); M.setStatus(p, 'Costing In Progress', by); }
  if (item === 'costing') {
    M.setStatus(p, 'Costing Approved', by);
    if (p.workflow === 'A2') {
      const dOk = p.documents.some((d) => d.type === 'drawing' && d.status === 'Approved' && !d.superseded);
      const qOk = p.documents.some((d) => d.type === 'qap' && d.status === 'Approved' && !d.superseded);
      if (!dOk) M.setStatus(p, 'Drawing Pending', by); else if (!qOk) M.setStatus(p, 'QAP Pending', by);
    }
  }
  if (item === 'bom') M.setStatus(p, 'BOM Approved', by);
}

// ---------- copy-paste ----------
export function verifyField(p, key, action, value, user) {
  assertUnlocked(p, 'copy');
  const def = D().fieldDefs.find((d) => d.key === key);
  if (!def) throw new Rule('Unknown field', 400);
  const cur = p.copyPaste[key] || { value: '', status: 'missing' };
  if (action === 'accept') {
    if (!cur.value) throw new Rule('Nothing to accept – enter a value');
    M.setCopyField(p, key, { status: 'accepted', verifiedBy: userName(user), verifiedAt: now() }, userName(user));
  } else if (action === 'reject') {
    M.setCopyField(p, key, { status: 'rejected', value: '', verifiedBy: userName(user), verifiedAt: now() }, userName(user));
  } else if (action === 'edit') {
    const v = String(value ?? '').trim();
    if (def.type === 'number' && v !== '' && isNaN(Number(v))) throw new Rule(`${def.label} must be a number`, 400);
    M.setCopyField(p, key, { value: v, status: v ? (def.group === 'manual' ? 'manual' : 'edited') : 'missing', verifiedBy: userName(user), verifiedAt: now(), originalValue: cur.originalValue ?? (cur.status === 'extracted' ? cur.value : undefined) }, userName(user));
  } else throw new Rule('Unknown action', 400);
  M.audit(p.id, 'copy.' + action, `${def.label}: ${action}${action === 'edit' ? ` → "${value}"` : ''}`, userName(user));
}

export function acceptHigh(p, user) {
  assertUnlocked(p, 'copy');
  let n = 0;
  for (const [k, f] of Object.entries(p.copyPaste)) if (f.status === 'extracted' && f.confidence === 'High' && f.value) { M.setCopyField(p, k, { status: 'accepted', verifiedBy: userName(user), verifiedAt: now() }, userName(user)); n++; }
  M.audit(p.id, 'copy.accept_high', `Accepted ${n} high-confidence value(s)`, userName(user));
  return n;
}

// ---------- PDF ----------
export async function processPdf(p, pdfRec, user) {
  const by = userName(user);
  const file = getFile(pdfRec.fileId);
  pdfRec.status = 'Processing';
  pdfRec.startedAt = now();
  M.setStatus(p, 'PDF Processing', by);
  save();
  try {
    const r = pdfRec.kind === 'images'
      ? await extractImages(pdfRec.fileIds.map((id) => getFile(id)).map((f) => ({ path: fileAbs(f), filename: f.filename, mime: f.mime })), D().fieldDefs)
      : await extractPdf(fileAbs(file), D().fieldDefs);
    pdfRec.quality = r.quality || null;
    pdfRec.method = r.method;
    pdfRec.pages = r.pages;
    pdfRec.log = r.log;
    pdfRec.fields = r.fields;
    pdfRec.checks = r.checks;
    pdfRec.status = 'Extracted';
    pdfRec.finishedAt = now();
    // Merge into copy-paste, never overwriting a verified value.
    let applied = 0, kept = 0;
    for (const [k, f] of Object.entries(r.fields)) {
      const cur = p.copyPaste[k];
      if (cur && M.VERIFIED.includes(cur.status)) {
        if (f.value && String(f.value) !== String(cur.value)) { cur.pdfConflict = { value: f.value, pdfId: pdfRec.id, at: now() }; kept++; }
        continue;
      }
      M.setCopyField(p, k, { value: f.value, originalValue: f.value, status: f.status, confidence: f.confidence, source: f.source ? { ...f.source, pdfId: pdfRec.id, filename: file.filename } : null, note: f.note || '' }, `Extraction (${r.method})`);
      applied++;
    }
    pdfRec.summary = { applied, keptVerified: kept };
    M.setStatus(p, 'Extraction Review Required', by);
    M.audit(p.id, 'pdf.extracted', `${file.filename}: ${r.log.join(' · ')}${kept ? ` · ${kept} verified value(s) kept (PDF differs – flagged)` : ''}`, by);
    p.approvals.extraction = { ...(p.approvals.extraction || { history: [] }), status: 'Draft' };
  } catch (e) {
    pdfRec.status = 'Failed';
    pdfRec.error = e.message;
    M.audit(p.id, 'pdf.failed', `${file.filename}: extraction failed – ${e.message}`, by);
  }
  save();
}

// ---------- data entry ----------
function setPath(de, pathStr, value) {
  const [a, b, c] = pathStr.split('.');
  if (a === 'comp') {
    const comp = de.components.find((x) => x.key === b);
    if (!comp) return false;
    if (c === 'material') comp.material = value; else comp.inputs[c] = value;
    return true;
  }
  de[a] ||= {};
  de[a][b] = value;
  return true;
}

export function initDataEntry(p) {
  if (p.dataEntry) return p.dataEntry;
  const lib = D().components.filter((c) => c.active);
  p.dataEntry = {
    movements: { axialExt: '', axialComp: '', lateral: '', angular: '' },
    bellows: { id: '', depth: '', pitch: '', thk: '', ply: '', conv: '', tangent: '', extra: '', qty: 1, material: '' }, // per assembly; order quantity is applied in costing
    balancing: { id: '', depth: '', pitch: '', thk: '', ply: '', conv: '', tangent: '', extra: '', qty: 0, material: '' },
    components: lib.map((c) => ({ key: c.key, code: c.code, name: c.name, shape: c.shape, material: c.material, form: c.form, inputs: { ...c.defaults } })),
    src: {},
  };
  return p.dataEntry;
}

// Copy-Paste (verified values only) → Data Entry. Values the engineer typed directly in Data Entry are kept.
export function mapToDataEntry(p, user) {
  const de = initDataEntry(p);
  let n = 0;
  for (const def of D().fieldDefs.filter((d) => d.mapsTo)) {
    const f = p.copyPaste[def.key];
    if (!f || !M.VERIFIED.includes(f.status) || f.value === '') continue;
    if (de.src[def.mapsTo] === 'manual') continue;
    const v = def.type === 'number' ? Number(f.value) : f.value;
    if (setPath(de, def.mapsTo, v)) { de.src[def.mapsTo] = 'copy'; n++; }
  }
  recalc(p);
  // Collar I.D. follows tangent O.D. + clearance unless set manually
  const collar = de.components.find((c) => c.key === 'collar');
  if (collar && de.src['comp.collar.id'] !== 'manual' && p.calc?.bellows?.tangentOD) {
    collar.inputs.id = Math.round((p.calc.bellows.tangentOD + Number(D().constants.collarClearance.value)) * 100) / 100;
    de.src['comp.collar.id'] = 'calc';
    recalc(p);
  }
  M.audit(p.id, 'data.mapped', `${n} verified Copy-Paste value(s) mapped into Engineering Data Entry`, userName(user));
  return n;
}

export function editDataEntry(p, changes, user) {
  assertUnlocked(p, 'data');
  const de = initDataEntry(p);
  const done = [];
  for (const [pathStr, raw] of Object.entries(changes || {})) {
    const value = raw === '' || raw == null ? '' : isNaN(Number(raw)) || /material|form/.test(pathStr) ? String(raw) : Number(raw);
    if (setPath(de, pathStr, value)) { de.src[pathStr] = 'manual'; done.push(`${pathStr}=${value}`); }
  }
  recalc(p);
  if (done.length) M.audit(p.id, 'data.edit', done.join(', ').slice(0, 400), userName(user));
  if (['New Design Project', 'Data Entry Pending', 'Design In Progress', 'Extraction Review Required'].includes(p.status) && done.length) M.setStatus(p, 'Data Entry Pending', userName(user));
}

export function recalc(p) {
  if (!p.dataEntry) return null;
  p.calc = { ...calcProject(p.dataEntry, D().constants), at: now() };
  if (p.costing && p.approvals.costing?.status !== 'Approved') refreshCosting(p);
  return p.calc;
}

// ---------- costing ----------
function rateFor(material, form) {
  const rates = D().materialRates;
  return rates.find((r) => r.grade === material && r.form === form) || rates.find((r) => r.grade === material) || null;
}

export function buildCosting(p) {
  if (!p.calc) recalc(p);
  const prev = p.costing;
  const lines = [];
  const push = (key, name, material, form, weight) => {
    const old = prev?.lines?.find((l) => l.key === key);
    const master = rateFor(material, form);
    lines.push({ key, name, material, form, weight, rate: old?.rateOverride ? old.rate : master?.rate ?? null, rateSource: old?.rateOverride ? 'override' : master ? 'master' : 'missing', rateOverride: old?.rateOverride || null });
  };
  const c = p.calc;
  if (c?.bellows?.weight) push('bellows', 'Bellows', p.dataEntry.bellows.material, 'sheet', c.bellows.weight);
  if (c?.balancing?.weight) push('balancing', 'Balancing Bellows', p.dataEntry.balancing.material, 'sheet', c.balancing.weight);
  for (const k of c?.components || []) if (!k.skipped && k.weight) push(k.key, k.name, k.material, k.form, k.weight);
  p.costing = { lines, extras: prev?.extras || [{ key: 'buffing', name: 'Buffing & Polishing', amount: 125 }], overrides: prev?.overrides || {}, usdRate: prev?.usdRate || D().settings.usdRate, result: null };
  refreshCosting(p);
  return p.costing;
}

export function refreshCosting(p) {
  const cs = p.costing;
  if (!cs) return;
  // keep line weights in sync with the latest calculation
  for (const l of cs.lines) {
    const w = l.key === 'bellows' ? p.calc?.bellows?.weight : l.key === 'balancing' ? p.calc?.balancing?.weight : p.calc?.components?.find((x) => x.key === l.key)?.weight;
    if (w != null) l.weight = w;
  }
  const lines = [...cs.lines.map((l) => ({ name: l.name, weight: l.weight, rate: l.rate })), ...cs.extras.map((e) => ({ name: e.name, fixedPrice: Number(e.amount) || 0 }))];
  cs.result = calcCosting({ lines, rules: D().costRules, overrides: cs.overrides, usdRate: cs.usdRate, qty: p.quantity });
  cs.result.missingRates = cs.lines.filter((l) => l.rate == null).map((l) => `${l.name} (${l.material || 'no material'} / ${l.form})`);
  cs.engine = ENGINE_VERSION;
  cs.at = now();
}

export function editCosting(p, body, user) {
  assertUnlocked(p, 'costing');
  if (!p.costing) buildCosting(p);
  const cs = p.costing;
  const by = userName(user);
  if (body.lineRate) {
    const l = cs.lines.find((x) => x.key === body.lineRate.key);
    if (!l) throw new Rule('Unknown costing line', 400);
    const master = rateFor(l.material, l.form);
    const rate = Number(body.lineRate.rate);
    if (!(rate >= 0)) throw new Rule('Rate must be a number', 400);
    if (master && rate !== master.rate) {
      if (!M.can(user, 'costing.override')) throw new Rule('Only a Design Manager or Admin can override master material rates', 403);
      if (!body.lineRate.reason) throw new Rule('A reason is required to override the master rate', 400);
      l.rateOverride = { reason: body.lineRate.reason, by, at: now(), master: master.rate };
      l.rateSource = 'override';
    } else { l.rateOverride = null; l.rateSource = master ? 'master' : 'manual'; }
    l.rate = rate;
    M.audit(p.id, 'costing.rate', `${l.name}: rate ₹${rate}/kg${l.rateOverride ? ` (override, master ₹${master.rate}) – ${body.lineRate.reason}` : ''}`, by);
  }
  if (body.ruleOverride) {
    if (!M.can(user, 'costing.override')) throw new Rule('Only a Design Manager or Admin can override cost components', 403);
    const { key, value, reason } = body.ruleOverride;
    if (!D().costRules.some((r) => r.key === key && r.type !== 'subtotal')) throw new Rule('Unknown cost component', 400);
    if (value === '' || value == null) delete cs.overrides[key];
    else { if (!reason) throw new Rule('A reason is required for an override', 400); cs.overrides[key] = { value: Number(value), reason, by, at: now() }; }
    M.audit(p.id, 'costing.override', `${key} → ${value === '' || value == null ? 'default' : value} ${reason ? `– ${reason}` : ''}`, by);
  }
  if (body.extras) { cs.extras = body.extras.map((e) => ({ key: e.key || uid('x_'), name: String(e.name), amount: Number(e.amount) || 0 })); M.audit(p.id, 'costing.extras', 'Additional cost lines updated', by); }
  if (body.usdRate) cs.usdRate = Number(body.usdRate);
  refreshCosting(p);
  if (['Costing Approved', 'Costing Review Pending'].includes(p.status) === false && p.approvals.engineering?.status === 'Approved') M.setStatus(p, 'Costing In Progress', by);
}

// ---------- BOM ----------
export function generateBom(p, user) {
  assertUnlocked(p, 'bom');
  if (!p.calc?.complete) throw new Rule('Complete the engineering data entry before generating the BOM');
  const c = p.calc, de = p.dataEntry;
  const lines = [];
  let row = 1;
  lines.push({ row: row++, name: 'Bellows', sub: c.bellows.plies.map((x) => ({ name: x.ply === 1 ? 'Bellows (ply 1)' : `${x.ply}${['', 'st', 'nd', 'rd'][x.ply] || 'th'} Ply`, length: x.length, width: x.width, thk: x.thk, qty: x.qty })), length: c.bellows.plies[0]?.length, width: c.bellows.plies[0]?.width, thk: de.bellows.thk, qty: c.bellows.plies.length, weight: c.bellows.weight, material: de.bellows.material, uom: 'Nos', note: c.plyRuleValidated ? '' : 'Ply-length step awaiting validation' });
  if (c.balancing?.weight) lines.push({ row: row++, name: 'Balancing Bellows', length: c.balancing.plies[0]?.length, width: c.balancing.plies[0]?.width, thk: de.balancing.thk, qty: c.balancing.plies.length, weight: c.balancing.weight, material: de.balancing.material, uom: 'Nos' });
  for (const k of c.components) {
    if (k.skipped) continue;
    lines.push({ row: row++, name: k.name, length: k.length != null ? Math.round(k.length) : null, width: k.width != null ? Math.round(k.width * 10) / 10 : null, thk: k.thk, qty: k.qty, weight: k.weight, material: k.material, uom: 'Nos', note: k.validated === false ? 'Weight formula awaiting validation' : '' });
  }
  const prev = p.bom;
  p.bom = {
    header: { enquiryNo: p.enquiryNo, salesOrderNo: p.salesOrderNo || '', item: p.productType, description: p.description, size: p.size, quantity: p.quantity, plies: de.bellows.ply, depth: de.bellows.depth, pitch: de.bellows.pitch, dist: Math.round(c.bellows.devOneConv * 100) / 100, oal: c.oal },
    lines,
    totalWeight: lines.reduce((s, l) => s + (l.weight || 0), 0),
    corrections: prev?.corrections || [],
    generatedAt: now(),
    generatedBy: userName(user),
    rev: p.revisions.bom || 0,
    engine: ENGINE_VERSION,
  };
  for (const corr of p.bom.corrections) applyCorrection(p.bom, corr);
  M.audit(p.id, 'bom.generated', `BOM rev ${p.bom.rev} generated (${lines.length} rows, ${p.bom.totalWeight.toFixed(2)} kg)`, userName(user));
  if (p.workflow === 'B' && ['Sales Order Received', 'Final Design Verification', 'Final Drawing Pending', 'Final QAP Pending'].includes(p.status)) M.setStatus(p, 'BOM Review Pending', userName(user));
  return p.bom;
}
function applyCorrection(bom, corr) {
  const l = bom.lines.find((x) => x.row === corr.row);
  if (l) { l[corr.field] = corr.value; l.corrected = true; }
}
export function correctBom(p, { row, field, value, reason }, user) {
  assertUnlocked(p, 'bom');
  if (!p.bom) throw new Rule('Generate the BOM first');
  if (!['length', 'width', 'thk', 'qty', 'weight', 'material'].includes(field)) throw new Rule('Field cannot be corrected', 400);
  if (!reason) throw new Rule('A reason is required for a BOM correction', 400);
  const corr = { row: Number(row), field, value: field === 'material' ? String(value) : Number(value), reason, by: userName(user), at: now() };
  p.bom.corrections = [...p.bom.corrections.filter((c) => !(c.row === corr.row && c.field === field)), corr];
  applyCorrection(p.bom, corr);
  p.bom.totalWeight = p.bom.lines.reduce((s, l) => s + (Number(l.weight) || 0), 0);
  M.audit(p.id, 'bom.correction', `Row ${row} ${field} → ${value} – ${reason}`, userName(user));
}

// ---------- documents (drawings & QAP) ----------
export function addDocument(p, { type, number, rev, description, final, fileId }, user) {
  if (!['customer_drawing', 'drawing', 'qap', 'customer_spec'].includes(type)) throw new Rule('Unknown document type', 400);
  const by = userName(user);
  // A new revision of the same number supersedes the previous one
  const same = p.documents.filter((d) => d.type === type && d.number && d.number === number && !d.superseded);
  for (const d of same) d.superseded = true;
  const doc = { id: uid('doc_'), type, number: number || '', rev: rev ?? (same.length ? `${Number(same.at(-1).rev || 0) + 1}` : '0'), description: description || '', final: !!final, fileId: fileId || null, status: type.startsWith('customer') ? 'Received' : 'Draft', history: [{ action: 'uploaded', by, at: now() }], uploadedBy: by, at: now(), superseded: false, previous: same.map((d) => d.id) };
  p.documents.push(doc);
  M.audit(p.id, 'doc.added', `${docLabel(type)} ${doc.number} rev ${doc.rev}${doc.final ? ' (final)' : ''} added`, by);
  return doc;
}
export const docLabel = (t) => ({ customer_drawing: 'Customer drawing', customer_spec: 'Customer specification', drawing: 'Drawing', qap: 'QAP' })[t] || t;

export function docDecision(p, docId, action, comment, user) {
  const d = p.documents.find((x) => x.id === docId);
  if (!d) throw new Rule('Document not found', 404);
  const by = userName(user);
  if (action === 'submit') { if (d.status !== 'Draft' && d.status !== 'Changes Requested') throw new Rule('Only drafts can be submitted'); d.status = 'Pending'; d.submittedBy = by; }
  else {
    if (!M.can(user, 'approval.decide')) throw new Rule('Only a Design Manager can approve documents', 403);
    if (d.status !== 'Pending') throw new Rule('Document is not awaiting approval');
    if (action !== 'Approved' && !comment) throw new Rule('A comment is required', 400);
    if (d.submittedBy === by && user.role !== 'admin') throw new Rule('Approver must be different from the submitter (four-eyes rule)', 403);
    d.status = action === 'Approved' ? 'Approved' : action === 'Rejected' ? 'Rejected' : 'Changes Requested';
    D().approvalsLog.unshift({ id: uid('apl_'), projectId: p.id, item: `${d.type}:${d.number}`, rev: d.rev, decision: action, by, comment: comment || '', at: now() });
  }
  d.history.push({ action, by, comment: comment || '', at: now() });
  M.audit(p.id, 'doc.' + action.toLowerCase().replace(/\s/g, '_'), `${docLabel(d.type)} ${d.number} rev ${d.rev}: ${action}${comment ? ` – ${comment}` : ''}`, by);
  if (action === 'Approved' && p.status === 'Drawing Pending' && d.type === 'drawing') M.setStatus(p, p.documents.some((x) => x.type === 'qap' && x.status === 'Approved' && !x.superseded) ? 'Engineering Approval Pending' : 'QAP Pending', by);
  else if (action === 'Approved' && p.status === 'QAP Pending' && d.type === 'qap') M.setStatus(p, 'Engineering Approval Pending', by);
  if (p.workflow === 'B' && action === 'Approved') {
    if (d.type === 'drawing' && d.final && p.status === 'Final Drawing Pending') M.setStatus(p, 'Final QAP Pending', by);
    if (d.type === 'qap' && d.final && p.status === 'Final QAP Pending') M.setStatus(p, 'BOM Review Pending', by);
  }
}

// ---------- handoffs ----------
export function handoffToSales(p, user) {
  if (p.workflow === 'B') throw new Rule('This project is already in the sales-order workflow');
  const open = M.checklist(p).filter((s) => !s.done && !s.optional && s.key !== 'ready');
  if (open.length) throw new Rule(`Not ready: ${open.map((s) => s.label).join('; ')}`);
  const by = userName(user);
  const r = p.costing.result;
  p.salesHandoff = { at: now(), by, costingRev: p.revisions.costing || 0, unitPrice: Math.round(r.finalPrice), total: Math.round(r.finalPrice * p.quantity), usd: r.inUsd, documents: p.documents.filter((d) => !d.superseded && ['drawing', 'qap'].includes(d.type) && d.status === 'Approved').map((d) => `${docLabel(d.type)} ${d.number} rev ${d.rev}`) };
  M.setStatus(p, 'Ready for Sales Quotation', by, `Final price ₹${p.salesHandoff.unitPrice.toLocaleString('en-IN')} per unit`);
  // Tell the Sales module: CRM lead gets the value and an activity; nothing is sent to the customer from here.
  const lead = p.leadId && crm.ensure().leads.find((l) => l.id === p.leadId);
  if (lead) {
    lead.value = p.salesHandoff.total;
    crm.addActivity(lead.id, { type: 'system', text: `Design & costing package ${p.id} ready for quotation – ₹${p.salesHandoff.unitPrice.toLocaleString('en-IN')} × ${p.quantity} = ₹${p.salesHandoff.total.toLocaleString('en-IN')} (costing rev ${p.salesHandoff.costingRev}). ${p.salesHandoff.documents.join(', ')}`, by });
  }
  M.audit(p.id, 'handoff.sales', `Design/costing package handed to Sales – ₹${p.salesHandoff.total.toLocaleString('en-IN')}`, by);
}

export function acknowledgeHandoff(p, user) {
  if (p.status !== 'Ready for Sales Quotation') throw new Rule('No sales handoff waiting');
  M.setStatus(p, 'Sales Handoff Completed', userName(user));
  M.setStatus(p, 'Awaiting Sales Order', userName(user));
}

export function linkSalesOrder(p, soNo, user) {
  if (!soNo) throw new Rule('Sales order number is required', 400);
  const by = userName(user);
  p.salesOrderNo = String(soNo).trim();
  p.workflow = 'B';
  p.salesOrderLinkedAt = now();
  M.setStatus(p, 'Sales Order Received', by, `SO ${p.salesOrderNo}`);
  if (p.bom) p.bom.header.salesOrderNo = p.salesOrderNo;
  const lead = p.leadId && crm.ensure().leads.find((l) => l.id === p.leadId);
  if (lead && crm.OPEN_STAGES.includes(lead.stage)) crm.setStage(lead, 'Won', by, `Sales order ${p.salesOrderNo}`);
  M.audit(p.id, 'so.linked', `Sales order ${p.salesOrderNo} linked – post-order workflow (B) started`, by);
}

export function finalReview(p, { changes }, user) {
  if (p.workflow !== 'B') throw new Rule('Link a sales order first');
  const by = userName(user);
  p.finalReviewAt = now();
  p.finalReviewBy = by;
  if (changes) p.changes.push({ at: now(), by, text: changes });
  M.setStatus(p, 'Final Design Verification', by);
  const fd = p.documents.some((d) => d.type === 'drawing' && d.final && d.status === 'Approved' && !d.superseded);
  const fq = p.documents.some((d) => d.type === 'qap' && d.final && d.status === 'Approved' && !d.superseded);
  M.setStatus(p, !fd ? 'Final Drawing Pending' : !fq ? 'Final QAP Pending' : 'BOM Review Pending', by);
  M.audit(p.id, 'final.review', `Final design verified${changes ? ` – changes: ${changes}` : ' – no changes'}`, by);
}

export function handoffToProduction(p, user) {
  if (p.workflow !== 'B') throw new Rule('Production handoff is only for projects with a sales order');
  const open = M.checklist(p).filter((s) => !s.done && s.key !== 'handoff');
  if (open.length) throw new Rule(`Not ready: ${open.map((s) => s.label).join('; ')}`);
  const by = userName(user);
  p.productionHandoff = { at: now(), by, bomRev: p.revisions.bom || 0, salesOrderNo: p.salesOrderNo };
  M.setStatus(p, 'Ready for Procurement / Production Handoff', by, `BOM rev ${p.productionHandoff.bomRev}`);
  M.audit(p.id, 'handoff.production', `Final BOM rev ${p.productionHandoff.bomRev} released for procurement / production (SO ${p.salesOrderNo}). No procurement or inventory actions are executed by this module.`, by);
}

// ---------- create from Sales enquiry ----------
export function projectFromEnquiry(enq, user, extra = {}) {
  const f = enq.fields || {};
  const v = (k) => (f[k] && f[k].status !== 'Missing' ? f[k].value : '');
  const lead = crm.leadForEnquiry(enq.id);
  const drawing = /attached/i.test(v('drawing_availability'));
  const p = M.blankProject({
    enquiryNo: enq.id, enquiryId: enq.id, leadId: lead?.id || null,
    customer: v('company_name') || v('customer_name') || v('email'), customerRef: v('project_name'),
    productType: v('joint_type') || v('product_name') || 'Expansion Joint', description: [v('product_name'), v('application')].filter(Boolean).join(' – '),
    quantity: parseInt(v('quantity')) || 1, size: v('nominal_diameter'), customerDrawing: drawing, customerSpec: enq.missingFields?.length < 4,
    salespersonId: enq.assignedTo, workflow: extra.workflow || (drawing ? 'A1' : 'A2'), engineerId: extra.engineerId || null, targetDate: extra.targetDate || null,
  }, userName(user));
  M.setCopyField(p, 'enquiry_no', { value: enq.id, status: 'manual' }, 'Sales enquiry');
  if (enq.missingFields?.length >= 4) M.setStatus(p, 'Awaiting Technical Information', userName(user), `${enq.missingFields.length} required specs missing in enquiry`);
  else if (!drawing && p.workflow === 'A1') M.setStatus(p, 'Awaiting Customer Drawing', userName(user));
  else M.setStatus(p, 'Design Under Review', userName(user));
  return p;
}

// ---------- views ----------
export function projectSummary(p) {
  const eng = db.users.find((u) => u.id === p.engineerId);
  const sp = db.salespersons.find((s) => s.id === p.salespersonId);
  return { id: p.id, enquiryNo: p.enquiryNo, customer: p.customer, productType: p.productType, size: p.size, quantity: p.quantity, workflow: p.workflow, status: p.status, engineer: eng?.name || null, engineerId: p.engineerId, salesperson: sp?.name || null, salesOrderNo: p.salesOrderNo, updatedAt: p.updatedAt, createdAt: p.createdAt, targetDate: p.targetDate, nextAction: M.nextAction(p), finalPrice: p.costing?.result ? Math.round(p.costing.result.finalPrice) : null, approvals: Object.fromEntries(Object.entries(p.approvals).map(([k, a]) => [k, a.status])) };
}
