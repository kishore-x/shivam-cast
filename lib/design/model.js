// Design & Costing module – data model, configuration defaults, workflow rules and audit helpers.
// Storage lives in db.design (same JSON store as the Sales module; tables map 1:1 to the relational schema
// in docs/DESIGN-SCHEMA.md so it can move to PostgreSQL without changing the API).
import { db, save, uid, now, nextSeq } from '../store.js';
import { DEFAULT_CONSTANTS, DEFAULT_COST_RULES } from './calc.js';

// ---------- Copy-Paste field definitions (configurable) ----------
// group 'legacy' = comes from the legacy design software PDF; 'manual' = never in the PDF, entered by the engineer.
// pdfLabels are the label texts searched for in the PDF text layer / OCR text.
const F = (key, label, group, unit, type, pdfLabels = [], mapsTo = null, section = null) => ({ key, label, group, unit, type, pdfLabels, mapsTo, section, active: true });
export const DEFAULT_FIELD_DEFS = [
  F('customer', 'Customer (as printed on design PDF)', 'legacy', '', 'text', ['Customer']),
  F('report_date', 'Report date', 'legacy', '', 'text', ['Date']),
  F('job_quote', 'Job / Quote No.', 'legacy', '', 'text', ['Job/Quote', 'Job / Quote', 'Quote No']),
  F('design_no', 'Design No.', 'legacy', '', 'text', ['Design No']),
  F('designed_by', 'Designed by', 'legacy', '', 'text', ['Designed by']),
  F('joint_type', 'Type of Expansion Joint', 'legacy', '', 'text', ['Expansion Joint Type']),
  F('analysis_condition', 'Analysis condition / code', 'legacy', '', 'text', ['Analysis Condition']),
  F('nominal_size', 'Nominal Size', 'legacy', 'NB', 'text', ['Nominal Size']),
  F('bellows_id', 'Bellows Inside Diameter', 'legacy', 'mm', 'number', ['Inside Diameter'], 'bellows.id'),
  F('bellows_od', 'Bellows Outside Diameter', 'legacy', 'mm', 'number', ['Outside Diameter']),
  F('thickness', 'Nominal Thickness (one ply)', 'legacy', 'mm', 'number', ['Nominal Thickness'], 'bellows.thk'),
  F('plies', 'Number of Plies', 'legacy', '', 'number', ['Number of Plies'], 'bellows.ply'),
  F('convolutions', 'No. of Convolutions', 'legacy', '', 'number', ['Number of Convolutions'], 'bellows.conv'),
  F('conv_height', 'Height of Convolution (Depth)', 'legacy', 'mm', 'number', ['Height of convolution'], 'bellows.depth'),
  F('pitch', 'Pitch of Convolution', 'legacy', 'mm', 'number', ['Pitch of convolution'], 'bellows.pitch'),
  F('active_length', 'Bellows Active (Convoluted) Length', 'legacy', 'mm', 'number', ['Bellows Convoluted Length']),
  F('overall_length', 'Overall Length', 'legacy', 'mm', 'number', ['Overall Length']),
  F('installation_length', 'Installation Length', 'legacy', 'mm', 'number', ['Installation Length']),
  F('eff_area', 'Bellows Cross-sectional Effective Area', 'legacy', 'sq.mm', 'number', ['Bellows Effective Area']),
  F('bellows_material', 'Bellows Material', 'legacy', '', 'text', ['Bellows Material'], 'bellows.material'),
  F('collar_material', 'Collar Material', 'legacy', '', 'text', ['Collar Material'], 'comp.collar.material', 'COLLAR PROPERTIES'),
  F('collar_thickness_pdf', 'Collar Thickness (design PDF)', 'legacy', 'mm', 'number', ['Thickness'], null, 'COLLAR PROPERTIES'),
  F('collar_width', 'Collar Width', 'legacy', 'mm', 'number', ['Width'], 'comp.collar.width', 'COLLAR PROPERTIES'),
  F('design_pressure', 'Design Pressure', 'legacy', 'kg/sq.cm', 'number', ['re:Design\\s+Pressure(?!\\s+based)']),
  F('design_temperature', 'Design Temperature', 'legacy', '°C', 'number', ['Design Temperature']),
  F('axial_compression', 'Axial Compression', 'legacy', 'mm', 'number', ['Compression Design'], 'movements.axialComp'),
  F('axial_extension', 'Axial Extension', 'legacy', 'mm', 'number', ['Extension Design'], 'movements.axialExt'),
  F('lateral', 'Lateral Deflection (resultant)', 'legacy', 'mm', 'number', ['Lateral Resultant'], 'movements.lateral'),
  F('angular', 'Angular Rotation', 'legacy', 'deg', 'number', ['Angular Design'], 'movements.angular'),
  F('cycle_life', 'EJMA Cycle Life (Nc)', 'legacy', 'cycles', 'number', ['EJMA Cycle Life']),
  F('cycle_life_allow', 'Required cycles (allowable column)', 'legacy', 'cycles', 'number', ['re:EJMA\\s+Cycle\\s+Li[fe]{2}[^\\n]*?cycles\\s+']),
  F('axial_spring_rate', 'Axial Spring Rate', 'legacy', 'kg/mm', 'number', ['Axial Spring Rate']),
  F('lateral_spring_rate', 'Lateral Spring Rate', 'legacy', 'kg/mm', 'number', ['Lateral Spring Rate']),
  F('angular_spring_rate', 'Angular Spring Rate', 'legacy', 'kg-m/deg', 'number', ['Angular Spring Rate']),
  F('torsional_spring_rate', 'Torsional Spring Rate', 'legacy', 'kg-m/deg', 'number', ['Torsional Spring Rate']),
  F('max_pressure_squirm', 'Max. design pressure (squirm)', 'legacy', 'kg/sq.cm', 'number', ['Bellows maximum design pressure based upon squirm']),
  F('psc', 'Limiting design pressure – column instability (Psc)', 'legacy', 'kg/sq.cm', 'number', ['Limiting Design Pressure based on column instability']),
  F('psi', 'Limiting design pressure – in-plane instability (Psi)', 'legacy', 'kg/sq.cm', 'number', ['Limiting Design Pressure based on inplane instability', 'Limiting Design Pressure based on in-plane instability']),
  F('design_stress', 'Bellows design stress (allowable)', 'legacy', 'kg/sq.cm', 'number', ['Design Stress'], null, 'BELLOWS PROPERTIES'),
  F('elastic_modulus', 'Modulus of elasticity', 'legacy', 'kg/sq.cm', 'number', ['Mod. of Elasticity', 'Modulus of Elasticity'], null, 'BELLOWS PROPERTIES'),
  F('weld_efficiency', 'Weld joint efficiency', 'legacy', '%', 'number', ['Weld Joint Efficiency'], null, 'BELLOWS PROPERTIES'),
  F('live_length', 'Universal live length', 'legacy', 'mm', 'number', ['Universal Live Length']),
  F('torsion', 'Torsion', 'legacy', 'deg', 'number', ['re:Torsion(?!al)']),
  F('pre_extension', 'Pre-extension', 'legacy', 'mm', 'number', ['Pre-Extension']),
  F('pre_compression', 'Pre-compression', 'legacy', 'mm', 'number', ['Pre-Compression']),
  F('stress_s1', 'S1 Tangent circumferential membrane (pressure)', 'legacy', 'kg/sq.cm', 'number', ['Tangent Circumferential Membrane Stress due to Pressure']),
  F('stress_s1c', "S1' Collar circumferential membrane (pressure)", 'legacy', 'kg/sq.cm', 'number', ['Collar Circumferential Membrane Stress due to Pressure']),
  F('stress_s2', 'S2 Bellows circumferential membrane (pressure)', 'legacy', 'kg/sq.cm', 'number', ['Bellows Circumferential Membrane Stress due to Pressure']),
  F('stress_s3', 'S3 Bellows meridional membrane (pressure)', 'legacy', 'kg/sq.cm', 'number', ['Bellows Meridional Membrane Stress due to Pressure']),
  F('stress_s4', 'S4 Bellows meridional bending (pressure)', 'legacy', 'kg/sq.cm', 'number', ['Bellows Meridional Bending Stress due to Pressure']),
  F('stress_s34', 'S3+S4 Combined meridional (pressure)', 'legacy', 'kg/sq.cm', 'number', ['re:Combined\\s+Meridional\\s+Membrane\\s+and\\s+Bending\\s+Stress\\s+due\\s+to\\s+Pressure(?!\\s*\\(Creep)']),
  F('stress_s5', 'S5 Bellows meridional membrane (deflection)', 'legacy', 'kg/sq.cm', 'number', ['Bellows Meridional Membrane Stress due to Deflection']),
  F('stress_s6', 'S6 Bellows meridional bending (deflection)', 'legacy', 'kg/sq.cm', 'number', ['Bellows Meridional Bending Stress due to Deflection']),
  F('stress_total', 'St Total stress range', 'legacy', 'kg/sq.cm', 'number', ['Total Stress Range']),
  F('eq_axial_movement', 'Equivalent axial movement per convolution (e)', 'legacy', 'mm', 'number', ['Equivalent axial movement per convolution']),
  F('eq_axial_allow', 'Allowable axial movement per convolution', 'legacy', 'mm', 'number', ['re:Equivalent\\s+axial\\s+movement\\s+per\\s+convolution[^\\n]*?mm\\s+']),
  F('thinning', 'Thickness after forming (tp)', 'legacy', 'mm', 'number', ['Thinning thickness due to forming']),
  // Manual – not produced by the legacy software (from the "Copy Paste" sheet's blue box + Dhimant's list)
  F('enquiry_no', 'Inquiry No.', 'manual', '', 'text'),
  F('tangent', 'Tangent (one side)', 'manual', 'mm', 'number', [], 'bellows.tangent'),
  F('extra_one_side', 'Extra One Side', 'manual', 'mm', 'number', [], 'bellows.extra'),
  F('collar_thickness', 'Collar Thickness', 'manual', 'mm', 'number', [], 'comp.collar.thk'),
  F('end_pipe_thickness', 'End Pipe Thickness', 'manual', 'mm', 'number', [], 'comp.end_pipe.thk'),
  F('liner_thickness', 'Liner Thickness', 'manual', 'mm', 'number', [], 'comp.liner.thk'),
  F('liner_quantity', 'Liner Quantity', 'manual', 'Nos', 'number', [], 'comp.liner.qty'),
  F('cover_thickness', 'Cover Thickness', 'manual', 'mm', 'number', [], 'comp.cover.thk'),
  F('cover_moc', 'Cover MOC', 'manual', '', 'text', [], 'comp.cover.material'),
  F('id_thk_range', 'Range of I.D. / thickness', 'manual', '', 'text'),
];

// ---------- Component library (configurable; mirrors the Data Entry sheet blocks) ----------
const C = (key, code, name, shape, material, form, description, defaults = {}) => ({ key, code, name, shape, material, form, description, uom: 'Nos', defaults, active: true });
export const DEFAULT_COMPONENTS = [
  C('collar', 'CMP-COL', 'Collar', 'ring', 'SA240 TP304/316', 'sheet', 'Reinforcing collar at bellows tangent', { width: 15, qty: 2 }),
  C('end_pipe', 'CMP-EP', 'End Pipe', 'ring', 'SA240 TP316', 'pipe', 'Weld-end pipe each side', { width: 100, qty: 2 }),
  C('spool', 'CMP-SP', 'Spool Piece', 'ring', 'SA240 TP316', 'pipe', 'Intermediate spool (universal joints)', { qty: 0 }),
  C('liner', 'CMP-LIN', 'Liner', 'ring', 'SA240 TP316', 'sheet', 'Internal sleeve / flow liner', { qty: 1 }),
  C('cover', 'CMP-COV', 'Cover', 'ring', 'IS2062', 'sheet', 'External protective cover', { qty: 0 }),
  C('collar_extra', 'CMP-COLX', 'Collar Extra', 'ring', 'A 240 SS304', 'sheet', 'Additional collar', { qty: 0 }),
  C('spacer', 'CMP-SPC', 'Spacer', 'ring', 'A 240 SS304', 'sheet', 'Spacer ring', { qty: 0 }),
  C('flange', 'CMP-FLG', 'Flange', 'disc', 'A 240 SS304', 'plate', 'Plate flange', { qty: 0 }),
  C('flange_2', 'CMP-FLG2', 'Flange (2nd)', 'disc', 'SS304', 'plate', 'Second flange size', { qty: 0 }),
  C('circular_plate', 'CMP-CP', 'Circular Plate', 'disc', 'A 240 SS304', 'plate', 'Blind / circular plate', { qty: 0 }),
  C('flat_flange', 'CMP-FF', 'Flat Flange', 'flatring', 'A 240 SS304', 'flat', 'Rolled flat flange (rectangular ducts / large dia)', { qty: 0 }),
  C('angle_flange', 'CMP-AF', 'Angle Flange', 'flatring', 'A 240 SS304', 'angle', 'Rolled angle flange', { qty: 0 }),
  C('lugs', 'CMP-LUG', 'Lugs', 'plate', 'MS', 'plate', 'Tie-rod lugs', { length: 60, width: 80, thk: 25, qty: 6 }),
  C('triangle_flange', 'CMP-TF', 'Triangle Flange', 'plate', 'A 240 SS304', 'plate', 'Gusset / triangle flange', { qty: 0 }),
  C('flange_segments', 'CMP-FS', 'Flange Segments', 'plate', 'A 240 SS304', 'plate', 'Segmented flange (large dia)', { qty: 0 }),
  C('pad_plate', 'CMP-PP', 'Pad Plate', 'plate', 'A 240 SS304', 'plate', 'Pad plate', { qty: 0 }),
  C('shipping_bar', 'CMP-SB', 'Shipping Bar', 'plate', 'A 240 SS304', 'flat', 'Transit bar', { qty: 0 }),
  C('shipping_angle', 'CMP-SA', 'Shipping Angle', 'angle', 'MS', 'angle', 'Transit angle', { leg: 25, thk: 5, qty: 3 }),
  C('tie_rod', 'CMP-TR', 'Tie Rod', 'rod', 'A193 GR B7', 'bar', 'Tie / limit rods', { dia: 24, qty: 3 }),
  C('tie_rod_nuts', 'CMP-TRN', 'Nuts for Tie Rod', 'nut', 'A193 GR B7', 'hardware', 'Hex nuts for tie rods', { size: 24, qty: 24 }),
  C('bolt', 'CMP-BLT', 'Bolt', 'bolt', 'A 240 SS304', 'bar', 'Flange bolts', { qty: 0 }),
  C('bolt_nuts', 'CMP-BLN', 'Nuts for Bolt', 'nut', 'A 240 SS304', 'hardware', 'Nuts for flange bolts', { qty: 0 }),
  C('reinforcing_ring', 'CMP-RR', 'Reinforcing Ring', 'ring', 'A 240 SS304', 'sheet', 'Root / reinforcing ring', { qty: 0 }),
];

export const DEFAULT_MATERIAL_RATES = [
  // ₹/kg. From the sample Price Sheet: bellows & collar sheet ₹350, end pipe ₹500. Others are placeholders to confirm.
  { grade: 'SA240 TP316', form: 'sheet', rate: 350, validated: true },
  { grade: 'SA240 TP304/316', form: 'sheet', rate: 350, validated: true },
  { grade: 'SA240 TP316', form: 'pipe', rate: 500, validated: true },
  { grade: 'SA240 TP321', form: 'sheet', rate: 420, validated: false },
  { grade: 'A 240 SS304', form: 'sheet', rate: 300, validated: false },
  { grade: 'A 240 SS304', form: 'plate', rate: 300, validated: false },
  { grade: 'SS304', form: 'plate', rate: 300, validated: false },
  { grade: 'IS2062', form: 'sheet', rate: 75, validated: false },
  { grade: 'MS', form: 'plate', rate: 75, validated: false },
  { grade: 'MS', form: 'angle', rate: 80, validated: false },
  { grade: 'A193 GR B7', form: 'bar', rate: 180, validated: false },
  { grade: 'A193 GR B7', form: 'hardware', rate: 220, validated: false },
  { grade: 'Inconel 625', form: 'sheet', rate: 4200, validated: false },
].map((r) => ({ id: uid('mr_'), ...r, updatedAt: now(), updatedBy: 'Seed' }));

// ---------- Workflow ----------
export const STATUSES = [
  'New Design Project', 'Awaiting Customer Drawing', 'Awaiting Technical Information', 'Design Under Review', 'Design In Progress',
  'Legacy PDF Pending', 'PDF Processing', 'Extraction Review Required', 'Data Entry Pending', 'Engineering Verification Pending',
  'Costing In Progress', 'Costing Review Pending', 'Costing Approved', 'Drawing Pending', 'QAP Pending', 'Engineering Approval Pending',
  'Ready for Sales Quotation', 'Sales Handoff Completed', 'Awaiting Sales Order', 'Sales Order Received', 'Final Design Verification',
  'Final Drawing Pending', 'Final QAP Pending', 'BOM Review Pending', 'BOM Approved', 'Ready for Procurement / Production Handoff', 'On Hold', 'Rejected',
];

export const WORKFLOWS = {
  A1: { name: 'A1 · Enquiry – customer drawing & specs provided', stage: 'enquiry' },
  A2: { name: 'A2 · Enquiry – Shivam Cast prepares design, drawing & QAP', stage: 'enquiry' },
  B: { name: 'B · Sales order – final design, BOM & production handoff', stage: 'order' },
};

// Checklist per workflow. `done(p)` decides completion from real data – no step is forced on a workflow that doesn't need it.
const approved = (p, item) => p.approvals?.[item]?.status === 'Approved';
const hasDoc = (p, type, final) => (p.documents || []).some((d) => d.type === type && (!final || d.final) && !d.superseded);
const docApproved = (p, type, final) => (p.documents || []).some((d) => d.type === type && (!final || d.final) && !d.superseded && d.status === 'Approved');
export function checklist(p) {
  const common = {
    project: { label: 'Design project created', done: () => true },
    inputs: { label: 'Customer inputs reviewed', done: (p) => !!p.inputsReviewedAt },
    custDrawing: { label: 'Customer drawing / technical specification attached', done: (p) => hasDoc(p, 'customer_drawing') || hasDoc(p, 'customer_spec') },
    pdf: { label: 'Legacy design PDF uploaded & extracted', done: (p) => (p.pdfs || []).some((x) => x.status === 'Extracted') },
    extraction: { label: 'Extracted values verified by engineer', done: (p) => approved(p, 'extraction') },
    dataEntry: { label: 'Engineering data entry complete', done: (p) => p.calc?.complete },
    engineering: { label: 'Engineering data & calculations approved', done: (p) => approved(p, 'engineering') },
    costing: { label: 'Costing prepared & approved', done: (p) => approved(p, 'costing') },
    drawing: { label: 'Drawing prepared & approved', done: (p) => docApproved(p, 'drawing') },
    qap: { label: 'QAP prepared & approved', done: (p) => docApproved(p, 'qap') },
    bomDraft: { label: 'BOM generated', done: (p) => !!p.bom },
    ready: { label: 'Ready for Sales Quotation → handed to Sales', done: (p) => ['Ready for Sales Quotation', 'Sales Handoff Completed', 'Awaiting Sales Order'].includes(p.status) || !!p.salesHandoff },
    so: { label: 'Sales order linked', done: (p) => !!p.salesOrderNo },
    finalReview: { label: 'Final design verified (changes recorded)', done: (p) => !!p.finalReviewAt },
    finalDrawing: { label: 'Final manufacturing drawing approved', done: (p) => docApproved(p, 'drawing', true) },
    finalQap: { label: 'Final QAP approved', done: (p) => docApproved(p, 'qap', true) },
    bomApproved: { label: 'Final BOM approved', done: (p) => approved(p, 'bom') },
    handoff: { label: 'Ready for Procurement / Production handoff', done: (p) => p.status === 'Ready for Procurement / Production Handoff' },
  };
  const keys = {
    A1: ['project', 'inputs', 'custDrawing', 'pdf', 'extraction', 'dataEntry', 'engineering', 'costing', 'bomDraft', 'ready'],
    A2: ['project', 'inputs', 'drawing', 'qap', 'pdf', 'extraction', 'dataEntry', 'engineering', 'costing', 'bomDraft', 'ready'],
    B: ['so', 'finalReview', 'finalDrawing', 'finalQap', 'bomApproved', 'handoff'],
  }[p.workflow] || [];
  // A1: PDF is optional when the legacy software output isn't available
  return keys.map((k) => ({ key: k, label: common[k].label, done: !!common[k].done(p), optional: p.workflow === 'A1' && (k === 'pdf' || k === 'extraction') }));
}

export function nextAction(p) {
  const step = checklist(p).find((s) => !s.done && !s.optional);
  if (step) return step.label;
  if (p.status === 'Ready for Procurement / Production Handoff') return 'Released – procurement / production (separate module)';
  if (p.salesHandoff && p.workflow !== 'B') return p.status === 'Ready for Sales Quotation' ? 'Sales: prepare quotation & acknowledge' : 'Awaiting sales order';
  return p.workflow === 'B' ? 'Hand off to procurement / production' : 'Hand off to Sales';
}

// ---------- Roles ----------
export const ROLE_LABEL = { admin: 'Admin', design_engineer: 'Design Engineer', design_manager: 'Design Manager', salesperson: 'Sales User' };
const PERMS = {
  'project.create': ['admin', 'design_engineer', 'design_manager', 'salesperson'],
  'project.edit': ['admin', 'design_engineer', 'design_manager'],
  'project.assign': ['admin', 'design_manager'],
  'pdf.upload': ['admin', 'design_engineer', 'design_manager'],
  'data.edit': ['admin', 'design_engineer', 'design_manager'],
  'costing.edit': ['admin', 'design_engineer', 'design_manager'],
  'costing.override': ['admin', 'design_manager'],
  'docs.upload': ['admin', 'design_engineer', 'design_manager'],
  'bom.generate': ['admin', 'design_engineer', 'design_manager'],
  'approval.request': ['admin', 'design_engineer', 'design_manager'],
  'approval.decide': ['admin', 'design_manager'],
  'handoff.sales': ['admin', 'design_manager'],
  'handoff.production': ['admin', 'design_manager'],
  'so.link': ['admin', 'design_manager', 'salesperson'],
  'config.edit': ['admin'],
  'rates.edit': ['admin', 'design_manager'],
  'view': ['admin', 'design_engineer', 'design_manager', 'salesperson'],
};
export const can = (user, action) => !!user && (PERMS[action] || []).includes(user.role);
export const permissionsFor = (user) => Object.keys(PERMS).filter((a) => can(user, a));

// ---------- Store helpers ----------
export function ensureDesign() {
  if (!db.design) {
    db.design = {
      projects: [],
      fieldDefs: DEFAULT_FIELD_DEFS.map((f) => ({ id: uid('fd_'), ...f })),
      components: DEFAULT_COMPONENTS.map((c) => ({ id: uid('cl_'), ...c })),
      materialRates: DEFAULT_MATERIAL_RATES,
      costRules: DEFAULT_COST_RULES.map((r) => ({ ...r })),
      constants: JSON.parse(JSON.stringify(DEFAULT_CONSTANTS)),
      settings: { usdRate: 78, defaultWorkflow: 'A2' },
      files: [],
      approvalsLog: [],
      audit: [],
    };
    save();
  }
  // migrate: add field definitions introduced after this database was created (never touches edited ones)
  const have = new Set(db.design.fieldDefs.map((f) => f.key));
  const missing = DEFAULT_FIELD_DEFS.filter((f) => !have.has(f.key));
  if (missing.length) { db.design.fieldDefs.push(...missing.map((f) => ({ id: uid('fd_'), ...f }))); save(); }
  for (const f of db.design.fieldDefs) { const d = DEFAULT_FIELD_DEFS.find((x) => x.key === f.key); if (d && f.key === 'design_pressure' && f.pdfLabels[0] === 'Design Pressure') f.pdfLabels = d.pdfLabels; }
  return db.design;
}

export function audit(projectId, action, detail, by) {
  const D = ensureDesign();
  const e = { id: uid('au_'), projectId, action, detail, by, at: now() };
  D.audit.unshift(e);
  if (D.audit.length > 10000) D.audit.length = 10000;
  const p = projectId && D.projects.find((x) => x.id === projectId);
  if (p) p.updatedAt = e.at;
  save();
  return e;
}

export function setStatus(p, status, by, note) {
  if (!STATUSES.includes(status) || p.status === status) return;
  const from = p.status;
  p.status = status;
  p.statusHistory.push({ from, to: status, by, at: now(), note: note || '' });
  audit(p.id, 'status', `${from} → ${status}${note ? ` (${note})` : ''}`, by);
}

export function newProjectId() {
  const d = new Date();
  return `DP-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}-${String(nextSeq('designProject')).padStart(3, '0')}`;
}

export function blankProject(fields, by) {
  const D = ensureDesign();
  const id = newProjectId();
  const p = {
    id,
    enquiryNo: fields.enquiryNo || '',
    enquiryId: fields.enquiryId || null,
    leadId: fields.leadId || null,
    customer: fields.customer || '',
    customerRef: fields.customerRef || '',
    productType: fields.productType || 'Single Axial Bellows',
    description: fields.description || '',
    quantity: Number(fields.quantity) || 1,
    size: fields.size || '',
    customerDrawing: !!fields.customerDrawing,
    customerSpec: !!fields.customerSpec,
    salesOrderNo: fields.salesOrderNo || '',
    engineerId: fields.engineerId || null,
    salespersonId: fields.salespersonId || null,
    targetDate: fields.targetDate || null,
    workflow: fields.workflow || (fields.customerDrawing ? 'A1' : 'A2'),
    status: 'New Design Project',
    statusHistory: [{ from: null, to: 'New Design Project', by, at: now() }],
    createdAt: now(),
    updatedAt: now(),
    createdBy: by,
    copyPaste: {},
    dataEntry: null,
    calc: null,
    costing: null,
    bom: null,
    pdfs: [],
    documents: [],
    approvals: {},
    revisions: { engineering: 0, costing: 0, bom: 0 },
    snapshots: [],
    changes: [],
  };
  D.projects.unshift(p);
  audit(id, 'created', `Design project created (${WORKFLOWS[p.workflow].name})`, by);
  return p;
}

// Copy-paste value record. Verified values are never overwritten by a re-extraction.
export const VERIFIED = ['accepted', 'edited', 'manual'];
export function setCopyField(p, key, rec, by) {
  const prev = p.copyPaste[key];
  const next = { ...prev, ...rec, updatedAt: now(), updatedBy: by };
  next.history = [...(prev?.history || []), { at: now(), by, value: rec.value ?? prev?.value ?? '', status: rec.status || prev?.status }].slice(-30);
  p.copyPaste[key] = next;
}
