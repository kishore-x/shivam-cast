// Deterministic engineering & costing engine for the Design & Costing module.
//
// Every formula here was reconstructed from Shivam Cast's "COSTING MASTER – Circular Metallic Bellows"
// workbook screenshots (Data Entry, Price Sheet, Bill of Material tabs) and is tagged:
//   validated: true  → reproduces the sample sheet values exactly (see VALIDATION_CASES below)
//   validated: false → configurable implementation, AWAITING VALIDATION against the real workbook
// Nothing here is produced by an LLM. Inputs in, numbers out, with the formula text kept for audit.

export const ENGINE_VERSION = 'calc-2026.11.1';

export const DEFAULT_CONSTANTS = {
  density: { value: 8.0, unit: 'g/cm³ (kg/dm³)', validated: true, note: 'Sample weights for SS and MS parts both reproduce with 8.0' },
  cutAllowance: { value: 10, unit: 'mm', validated: true, note: 'Added to developed length and width on the Price Sheet (e.g. bellows 887→897, 219→229)' },
  collarClearance: { value: 1, unit: 'mm', validated: true, note: 'Collar I.D. = Tangent O.D. + 1 (282.20 → 283.20)' },
  bomPlyIncrement: { value: 8, unit: 'mm', validated: false, note: 'BOM ply lengths step 879, 887, 895… in the sample. Rule behind the 8 mm step not yet confirmed.' },
  nutWeights: { value: { 12: 0.05, 16: 0.11, 20: 0.22, 24: 0.44, 30: 0.82, 36: 1.4 }, unit: 'kg per nut by size', validated: false, note: 'M24 = 0.44 kg matches the sample (24 nuts = 10.56 kg). Other sizes are placeholders awaiting the real table.' },
};

// Component shapes → how a weight is derived.
export const SHAPES = {
  ring: { label: 'Rolled ring / shell (I.D., thk, width, qty)', inputs: ['id', 'thk', 'width', 'qty'] },
  disc: { label: 'Flange / plate ring (O.D., I.D., thk, qty)', inputs: ['od', 'id', 'thk', 'qty'] },
  plate: { label: 'Flat plate (length, width, thk, qty)', inputs: ['length', 'width', 'thk', 'qty'] },
  angle: { label: 'Equal angle (length, leg, thk, qty)', inputs: ['length', 'leg', 'thk', 'qty'] },
  flatring: { label: 'Flat / angle flange (size, thk, flange I.D., extra, qty)', inputs: ['size', 'thk', 'id', 'extra', 'qty'] },
  rod: { label: 'Round bar / rod (dia, length, qty)', inputs: ['dia', 'length', 'qty'] },
  nut: { label: 'Nut (size, qty)', inputs: ['size', 'qty'] },
  bolt: { label: 'Bolt (dia, length, qty)', inputs: ['dia', 'length', 'qty'] },
};

const PI = Math.PI;
const n = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
const r2 = (v) => Math.round(v * 100) / 100;

function step(label, value, formula, validated = true, unit = '') {
  return { label, value: value == null || !isFinite(value) ? null : value, formula, validated, unit };
}

function constants(cfg) {
  const c = {};
  for (const [k, v] of Object.entries({ ...DEFAULT_CONSTANTS, ...(cfg || {}) })) c[k] = v && typeof v === 'object' && 'value' in v ? v.value : v;
  return c;
}

// ---- Bellows ----
export function calcBellows(b, cfg, label = 'Bellows') {
  const k = constants(cfg);
  const id = n(b.id), thk = n(b.thk), ply = n(b.ply), depth = n(b.depth), pitch = n(b.pitch), conv = n(b.conv), tangent = n(b.tangent), extra = n(b.extra), qty = n(b.qty) ?? 1;
  const out = { label, missing: [], steps: {} };
  for (const [f, v] of Object.entries({ 'I.D.': id, 'Thk. of one ply': thk, 'No. of ply': ply, Depth: depth, Pitch: pitch, 'No. of convolutions': conv, 'Tangent (one side)': tangent, 'Extra (one side)': extra })) if (v == null) out.missing.push(f);
  if (out.missing.length) return out;
  const tod = id + 2 * ply * thk;
  const dev = (PI * pitch) / 2 + 2 * (depth - pitch / 2);
  const width = conv * dev + 2 * tangent + 2 * extra;
  const psL = PI * tod + k.cutAllowance;
  const psW = width + k.cutAllowance;
  const wt = (psL * psW * thk * ply * qty * k.density) / 1e6;
  const ply1 = Math.round(PI * (id + thk));
  out.steps = {
    tangentOD: step('Tangent O.D.', tod, `I.D. + 2 × ply × thk = ${id} + 2 × ${ply} × ${thk}`, true, 'mm'),
    devOneConv: step('Development of one convolution', dev, `π × pitch / 2 + 2 × (depth − pitch / 2) = π × ${pitch} / 2 + 2 × (${depth} − ${pitch / 2})`, true, 'mm'),
    width: step('Developed width (BOM)', width, `conv × development + 2 × tangent + 2 × extra = ${conv} × ${r2(dev)} + 2 × ${tangent} + 2 × ${extra}`, true, 'mm'),
    psLength: step('Blank length (Price Sheet)', psL, `π × tangent O.D. + allowance = π × ${r2(tod)} + ${k.cutAllowance}`, true, 'mm'),
    psWidth: step('Blank width (Price Sheet)', psW, `developed width + allowance = ${r2(width)} + ${k.cutAllowance}`, true, 'mm'),
    weight: step('Weight', wt, `L × W × thk × ply × qty × ρ = ${r2(psL)} × ${r2(psW)} × ${thk} × ${ply} × ${qty} × ${k.density} / 10⁶`, true, 'kg'),
    bomPly1: step('BOM ply-1 length', ply1, `round(π × (I.D. + thk)) = round(π × ${id + thk})`, true, 'mm'),
  };
  out.plies = Array.from({ length: Math.min(ply, 7) }, (_, i) => ({ ply: i + 1, length: ply1 + i * k.bomPlyIncrement, width: Math.round(width), thk, qty: 1 }));
  out.plyRuleValidated = ply <= 1;
  out.weight = wt;
  out.tangentOD = tod;
  out.devOneConv = dev;
  out.width = width;
  return out;
}

// ---- Generic components ----
export function calcComponent(c, cfg) {
  const k = constants(cfg);
  const i = c.inputs || {};
  const g = (x) => n(i[x]);
  const need = (SHAPES[c.shape]?.inputs || []).filter((x) => x !== 'extra' && g(x) == null);
  const qty = g('qty') ?? 0;
  const base = { key: c.key, name: c.name, shape: c.shape, material: c.material, form: c.form, qty, missing: need, weight: 0, length: null, width: null, thk: g('thk'), steps: [] };
  if (!qty) return { ...base, missing: [], skipped: true };
  if (need.length) return base;
  const ρ = k.density;
  switch (c.shape) {
    case 'ring': {
      const L = PI * (g('id') + g('thk')) + k.cutAllowance;
      const w = (L * g('width') * g('thk') * qty * ρ) / 1e6;
      return { ...base, length: L, width: g('width'), weight: w, validated: true, steps: [step('Blank length', L, `π × (I.D. + thk) + allowance = π × (${g('id')} + ${g('thk')}) + ${k.cutAllowance}`, true, 'mm'), step('Weight', w, `L × width × thk × qty × ρ`, true, 'kg')] };
    }
    case 'disc': {
      const w = ((PI / 4) * (g('od') ** 2 - g('id') ** 2) * g('thk') * qty * ρ) / 1e6;
      return { ...base, length: g('od'), width: g('id'), weight: w, validated: false, steps: [step('Weight', w, `π/4 × (O.D.² − I.D.²) × thk × qty × ρ — awaiting validation (sheet may cost a square blank)`, false, 'kg')] };
    }
    case 'plate': {
      const w = (g('length') * g('width') * g('thk') * qty * ρ) / 1e6;
      return { ...base, length: g('length'), width: g('width'), weight: w, validated: true, steps: [step('Weight', w, `L × W × thk × qty × ρ = ${g('length')} × ${g('width')} × ${g('thk')} × ${qty} × ${ρ} / 10⁶`, true, 'kg')] };
    }
    case 'angle': {
      const w = (g('length') * 2 * g('leg') * g('thk') * qty * ρ) / 1e6;
      return { ...base, length: g('length'), width: g('leg'), weight: w, validated: true, steps: [step('Weight', w, `L × (2 × leg) × thk × qty × ρ = ${g('length')} × ${2 * g('leg')} × ${g('thk')} × ${qty} × ${ρ} / 10⁶`, true, 'kg')] };
    }
    case 'flatring': {
      const L = PI * (g('id') + g('size')) + (g('extra') || 0);
      const w = (L * g('size') * g('thk') * qty * ρ) / 1e6;
      return { ...base, length: L, width: g('size'), weight: w, validated: false, steps: [step('Weight', w, `π × (flange I.D. + size) + extra, × size × thk × qty × ρ — awaiting validation`, false, 'kg')] };
    }
    case 'rod':
    case 'bolt': {
      const w = ((PI / 4) * g('dia') ** 2 * g('length') * qty * ρ) / 1e6;
      return { ...base, length: g('dia'), width: g('length'), weight: w, validated: c.shape === 'rod', steps: [step('Weight', w, `π/4 × dia² × length × qty × ρ = π/4 × ${g('dia')}² × ${g('length')} × ${qty} × ${ρ} / 10⁶`, c.shape === 'rod', 'kg')] };
    }
    case 'nut': {
      const unit = k.nutWeights[g('size')];
      if (unit == null) return { ...base, missing: [`unit weight for M${g('size')} nut`] };
      const w = unit * qty;
      return { ...base, length: g('size'), weight: w, validated: g('size') === 24, steps: [step('Weight', w, `qty × unit weight (M${g('size')} = ${unit} kg)`, g('size') === 24, 'kg')] };
    }
    default:
      return { ...base, missing: ['unknown shape'] };
  }
}

export function calcProject(de, cfg) {
  const bellows = calcBellows(de.bellows || {}, cfg);
  const balancing = de.balancing && n(de.balancing.qty) ? calcBellows(de.balancing, cfg, 'Balancing Bellows') : null;
  const comps = (de.components || []).map((c) => calcComponent(c, cfg));
  const endPipe = (de.components || []).find((c) => c.key === 'end_pipe');
  const conv = n(de.bellows?.conv), pitch = n(de.bellows?.pitch), epw = n(endPipe?.inputs?.width);
  const oal = conv != null && pitch != null && epw != null ? conv * pitch + 2 * epw : null;
  const steps = { oal: step('Overall length (OAL)', oal, `conv × pitch + 2 × end-pipe width = ${conv} × ${pitch} + 2 × ${epw}`, true, 'mm') };
  const issues = [];
  if (bellows.missing.length) issues.push(`Bellows: missing ${bellows.missing.join(', ')}`);
  for (const c of comps) if (!c.skipped && c.missing.length) issues.push(`${c.name}: missing ${c.missing.join(', ')}`);
  const totalWeight = (bellows.weight || 0) + (balancing?.weight || 0) + comps.reduce((s, c) => s + (c.weight || 0), 0);
  return { engine: ENGINE_VERSION, bellows, balancing, components: comps, steps, oal, totalWeight, issues, complete: !issues.length };
}

// ---- Costing ----
export const DEFAULT_COST_RULES = [
  { key: 'labour', name: 'Labour', type: 'pct', value: 25, base: 'rm' },
  { key: 'consumables', name: 'Consumables', type: 'pct', value: 12.5, base: 'rm' },
  { key: 'marketing', name: 'Marketing', type: 'pct', value: 1, base: 'running' },
  { key: 'overhead', name: 'Overhead', type: 'pct', value: 6, base: 'running' },
  { key: 'sub_total', name: 'Total', type: 'subtotal' },
  { key: 'profit', name: 'Profit', type: 'pct', value: 40, base: 'running' },
  { key: 'sub_price', name: 'Price with Profit', type: 'subtotal' },
  { key: 'matching_flanges', name: 'Matching Flanges', type: 'fixed', value: 0 },
  { key: 'hardware', name: 'Hardware', type: 'fixed', value: 0 },
  { key: 'gasket', name: 'Gasket', type: 'fixed', value: 0 },
  { key: 'sub_total2', name: 'Total', type: 'subtotal' },
  { key: 'pf', name: 'Packing & Forwarding', type: 'pct', value: 2.5, base: 'running' },
  { key: 'excise', name: 'Excise + Cess', type: 'pct', value: 0, base: 'running' },
  { key: 'sales_tax', name: 'Sales Tax', type: 'pct', value: 0, base: 'running' },
  { key: 'freight', name: 'Freight', type: 'pct', value: 3, base: 'running' },
  { key: 'grand', name: 'Grand Total', type: 'subtotal' },
  { key: 'commission', name: "Representative's Commission", type: 'pct', value: 0, base: 'running' },
  { key: 'final', name: 'Final Price for Quotation', type: 'subtotal', final: true },
];

// Material lines: [{name, weight, rate, fixedPrice}] ; rules as above ; overrides {key: {value, reason}}
export function calcCosting({ lines, rules = DEFAULT_COST_RULES, overrides = {}, usdRate = 78, qty = 1 }) {
  const rmLines = lines.map((l) => {
    const price = l.fixedPrice != null ? Number(l.fixedPrice) : (Number(l.weight) || 0) * (Number(l.rate) || 0);
    return { ...l, price };
  });
  const rm = rmLines.reduce((s, l) => s + l.price, 0);
  let running = rm;
  const rows = [{ key: 'rm', name: 'Total Raw Material Cost', type: 'subtotal', amount: rm }];
  for (const r of rules) {
    if (r.type === 'subtotal') { rows.push({ ...r, amount: running }); continue; }
    const o = overrides[r.key];
    const value = o && o.value !== '' && o.value != null ? Number(o.value) : Number(r.value) || 0;
    const amount = r.type === 'pct' ? ((r.base === 'rm' ? rm : running) * value) / 100 : value;
    running += amount;
    rows.push({ ...r, value, amount, overridden: !!o, overrideReason: o?.reason });
  }
  const final = running;
  return { rmLines, rawMaterial: rm, rows, finalPrice: final, perUnit: final, totalForQty: final * qty, usdRate, inUsd: usdRate ? final / usdRate : null };
}

// ---- Validation against the sample workbook (screenshots) ----
export const VALIDATION_CASES = [
  { name: 'Tangent O.D.', sheet: 'Data Entry E14', expected: 282.2, tol: 0.005, fn: () => calcBellows({ id: 279, thk: 0.8, ply: 2, depth: 18, pitch: 18, conv: 3, tangent: 15, extra: 25, qty: 1 }).tangentOD },
  { name: 'Development of one convolution', sheet: 'Data Entry M13', expected: 46.27433388, tol: 1e-6, fn: () => calcBellows({ id: 279, thk: 0.8, ply: 2, depth: 18, pitch: 18, conv: 3, tangent: 15, extra: 25, qty: 1 }).devOneConv },
  { name: 'Bellows developed width', sheet: 'Bill of Material E5 (219)', expected: 219, tol: 0.5, fn: () => calcBellows({ id: 279, thk: 0.8, ply: 2, depth: 18, pitch: 18, conv: 3, tangent: 15, extra: 25, qty: 1 }).width },
  { name: 'BOM ply-1 length', sheet: 'Bill of Material (879)', expected: 879, tol: 0, fn: () => calcBellows({ id: 279, thk: 0.8, ply: 2, depth: 18, pitch: 18, conv: 3, tangent: 15, extra: 25, qty: 1 }).steps.bomPly1.value },
  { name: 'Bellows weight', sheet: 'Price Sheet (2.63 kg)', expected: 2.63, tol: 0.005, fn: () => calcBellows({ id: 279, thk: 0.8, ply: 2, depth: 18, pitch: 18, conv: 3, tangent: 15, extra: 25, qty: 1 }).weight },
  { name: 'Collar weight (I.D. 283.2 × 15 × 3 × 2)', sheet: 'Price Sheet (0.65 kg)', expected: 0.65, tol: 0.005, fn: () => calcComponent({ shape: 'ring', inputs: { id: 283.2, thk: 3, width: 15, qty: 2 } }).weight },
  { name: 'End pipe weight (I.D. 262 × 100 × 8 × 2)', sheet: 'Price Sheet (10.99 kg)', expected: 10.99, tol: 0.005, fn: () => calcComponent({ shape: 'ring', inputs: { id: 262, thk: 8, width: 100, qty: 2 } }).weight },
  { name: 'Lugs weight (60 × 80 × 25 × 6)', sheet: 'Bill of Material (5.76 kg)', expected: 5.76, tol: 0.005, fn: () => calcComponent({ shape: 'plate', inputs: { length: 60, width: 80, thk: 25, qty: 6 } }).weight },
  { name: 'Shipping angle weight (244 × 25 × 5 × 3)', sheet: 'Bill of Material (1.46 kg)', expected: 1.46, tol: 0.005, fn: () => calcComponent({ shape: 'angle', inputs: { length: 244, leg: 25, thk: 5, qty: 3 } }).weight },
  { name: 'Tie rod weight (Ø24 × 399 × 3)', sheet: 'Bill of Material (4.33 kg)', expected: 4.33, tol: 0.005, fn: () => calcComponent({ shape: 'rod', inputs: { dia: 24, length: 399, qty: 3 } }).weight },
  { name: 'Nuts for tie rod (M24 × 24)', sheet: 'Bill of Material (10.56 kg)', expected: 10.56, tol: 0.005, fn: () => calcComponent({ shape: 'nut', inputs: { size: 24, qty: 24 } }).weight },
  { name: 'Overall length', sheet: 'Data Entry OAL (254)', expected: 254, tol: 0, fn: () => calcProject({ bellows: { conv: 3, pitch: 18 }, components: [{ key: 'end_pipe', shape: 'ring', inputs: { width: 100 } }] }).oal },
  { name: 'Costing chain: RM ₹10,326 → Final price', sheet: 'Price Sheet (₹22,467)', expected: 22467, tol: 0.5, fn: () => calcCosting({ lines: [{ fixedPrice: 10326 }] }).finalPrice },
  { name: 'Costing chain: Total before profit', sheet: 'Price Sheet (₹15,200)', expected: 15200, tol: 1, fn: () => calcCosting({ lines: [{ fixedPrice: 10326 }] }).rows.find((r) => r.key === 'sub_total').amount },
  { name: 'Final price in USD @ 78', sheet: 'Price Sheet (288.04)', expected: 288.04, tol: 0.005, fn: () => calcCosting({ lines: [{ fixedPrice: 10326 }] }).inUsd },
  { name: 'Bellows material price (2.63 kg × ₹350)', sheet: 'Price Sheet (₹919)', expected: 919, tol: 0.5, fn: () => calcBellows({ id: 279, thk: 0.8, ply: 2, depth: 18, pitch: 18, conv: 3, tangent: 15, extra: 25, qty: 1 }).weight * 350 },
];

export function runValidation() {
  return VALIDATION_CASES.map((c) => {
    let actual = null, error = null;
    try { actual = c.fn(); } catch (e) { error = e.message; }
    const pass = actual != null && Math.abs(actual - c.expected) <= c.tol;
    return { name: c.name, sheet: c.sheet, expected: c.expected, actual: actual == null ? null : Math.round(actual * 10000) / 10000, pass, note: c.note || '', error };
  });
}
