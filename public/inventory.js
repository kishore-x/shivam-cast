// Inventory & Procurement module UI (fifth module in the sidebar switch).
let $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router;
let META = null;

export function registerInventory(SC) {
  ({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router } = SC);
  return {
    nav: [
      ['i-dashboard', 'Dashboard', 'dash'],
      ['i-materials', 'Material Master', 'building'],
      ['i-stock', 'Stock Overview', 'target'],
      ['i-mrs', 'Material Requests', 'enq'],
      ['i-prs', 'Purchase Requisitions', 'route'],
      ['i-pos', 'Purchase Orders', 'assign'],
      ['i-grns', 'Goods Receipt & Inspection', 'check'],
      ['i-returns', 'Returns & Scrap', 'alert'],
      ['i-transfers', 'Stock Transfers / Adjustments', 'cal'],
      ['i-suppliers', 'Suppliers', 'people'],
      ['i-reports', 'Reports', 'logs'],
      ['i-audit', 'Audit Log', 'logs'],
      ['i-settings', 'Approval Limits', 'settings'],
    ],
    routes: {
      'i-dashboard': viewDashboard, 'i-materials': viewMaterials, 'i-stock': viewStock, 'i-mrs': viewMRs,
      'i-prs': viewPRs, 'i-pos': viewPOs, 'i-grns': viewGRNs, 'i-returns': viewReturns,
      'i-transfers': viewTransfers, 'i-suppliers': viewSuppliers, 'i-reports': viewReports, 'i-audit': viewAudit, 'i-settings': viewSettings,
    },
    detail: { 'i-materials': viewMaterialDetail, 'i-mrs': viewMRDetail, 'i-prs': viewPRDetail, 'i-pos': viewPODetail, 'i-grns': viewGRNDetail },
  };
}

async function meta(force) { if (!META || force) META = await api('inventory/meta'); return META; }
const can = (p) => META?.permissions?.includes(p);
const dmy = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('.') : '—');
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const num = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const SCOLOR = {
  Draft: 'grey', Submitted: 'blue', 'Pending Approval': 'amber', Approved: 'green', Rejected: 'red', Cancelled: 'grey',
  'Converted to PO': 'green', 'Sent to Supplier': 'blue', 'Partially Received': 'amber', 'Fully Received': 'green', Closed: 'grey',
  'Awaiting Inspection': 'amber', 'Partially Accepted': 'amber', Accepted: 'green', 'Partially Fulfilled': 'amber', Fulfilled: 'green',
  Available: 'green', Quarantine: 'amber', Hold: 'amber', 'Scrapped': 'grey', 'Accepted back to stock': 'green',
};
const sp = (s) => pill(s, SCOLOR[s] || 'grey');

// ======================================================================
// Dashboard
// ======================================================================
async function viewDashboard(view) {
  await meta();
  const d = await api('inventory/dashboard');
  const k = d.kpis;
  const cell = (l, v, s, href, red) => `<div class="kpi" ${href ? `data-href="${href}"` : ''}><div class="k-label">${l}</div><div class="k-val">${v}</div><div class="k-sub ${red ? 'red' : ''}">${s}</div></div>`;
  view.innerHTML = `
  <div class="page-head"><div><h2>Inventory &amp; Procurement</h2><p>Material master, purchasing, goods receipt, incoming inspection and the stock ledger for raw materials and components.</p></div></div>
  <div class="kpis kpi-strip" style="grid-template-columns:repeat(4,minmax(0,1fr))!important;margin-bottom:0;border-bottom-left-radius:0;border-bottom-right-radius:0">
    ${cell('Materials tracked', k.materials, 'Active in Material Master', '#/i-materials')}
    ${cell('Stock value on hand', inr(k.totalStockValue), 'Weighted-average cost', '#/i-stock')}
    ${cell('Below reorder point', k.belowReorder, k.belowReorder ? 'Needs a requisition' : 'All healthy', '#/i-stock', k.belowReorder)}
    ${cell('Pending inspections', k.pendingInspections, 'GRNs awaiting disposition', '#/i-grns')}</div>
  <div class="kpis kpi-strip" style="grid-template-columns:repeat(4,minmax(0,1fr))!important;border-top:none;border-top-left-radius:0;border-top-right-radius:0">
    ${cell('Open PRs', k.openPRs, 'Pending approval', '#/i-prs')}
    ${cell('Open POs', k.openPOs, 'Not yet fully received', '#/i-pos')}
    ${cell('Pending adjustments', k.pendingAdjustments, 'Needs admin approval', '#/i-transfers')}
    ${cell('In quarantine', num(k.quarantineQty), 'Awaiting incoming inspection', '#/i-grns')}</div>
  <div class="grid g-2" style="align-items:start;margin-top:16px">
    <div class="card"><div class="card-head"><h3>Below reorder point</h3></div><div class="card-body flush">${d.belowReorder.length ? `<table class="t"><thead><tr><th>Material</th><th class="right">On hand</th><th class="right">Reorder min</th></tr></thead><tbody>${d.belowReorder.map((m) => `<tr class="click" data-mat="${m.id}"><td><div class="primary-text">${esc(m.name)}</div><div class="sub mono">${esc(m.code)}</div></td><td class="right num" style="color:var(--red)">${num(m.onHand)} ${esc(m.uom)}</td><td class="right num">${num(m.reorderMin)}</td></tr>`).join('')}</tbody></table>` : empty('Nothing below reorder point.', 'check')}</div></div>
    <div class="card"><div class="card-head"><h3>Open material requests</h3></div><div class="card-body flush">${d.openMRs.length ? `<table class="t"><tbody>${d.openMRs.map((m) => `<tr class="click" data-mr="${m.id}"><td><div class="primary-text">${esc(m.number)}</div><div class="sub">${esc(m.jobLabel || m.jobId || 'Ad-hoc')}</div></td><td>${sp(m.status)}</td></tr>`).join('')}</tbody></table>` : empty('No open material requests.', 'enq')}</div></div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Recent ledger activity</h3></div><div class="card-body flush">${ledgerTable(d.recentLedger)}</div></div>`;
  $$('[data-href]', view).forEach((c) => (c.onclick = () => (location.hash = c.dataset.href)));
  $$('[data-mat]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/i-materials/${tr.dataset.mat}`)));
  $$('[data-mr]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/i-mrs/${tr.dataset.mr}`)));
}

function ledgerTable(rows) {
  if (!rows.length) return empty('No ledger entries yet.', 'logs');
  return `<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>Type</th><th>Batch / Heat</th><th class="right">Qty</th><th class="right">Balance</th><th>Note</th></tr></thead><tbody>
  ${rows.map((l) => `<tr><td class="nowrap small">${ago ? ago(l.at) : dmy(l.at)}</td><td class="mono xs">${esc(l.type)}</td><td class="xs">${esc(l.batchNo || '—')}${l.heatNo ? ` / ${esc(l.heatNo)}` : ''}</td><td class="right num" style="${l.qty < 0 ? 'color:var(--red)' : l.qty > 0 ? 'color:var(--green)' : ''}">${l.qty > 0 ? '+' : ''}${num(l.qty)}</td><td class="right num">${num(l.balanceAfter)}</td><td class="small">${esc(l.note || '')}</td></tr>`).join('')}
  </tbody></table></div>`;
}

// ======================================================================
// Material Master
// ======================================================================
async function viewMaterials(view) {
  await meta();
  const rows = await api('inventory/materials');
  view.innerHTML = `<div class="page-head"><div><h2>Material Master</h2><p>Unique material codes with batch/heat tracking policy and reorder points.</p></div><span class="spacer"></span>${can('material.manage') ? `<button class="btn lg" id="imp-mat">${icon('ext')} Import from Excel</button> <button class="btn black lg" id="new-mat">${icon('plus')} New Material</button>` : ''}</div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Code</th><th>Name</th><th>Category</th><th>UoM</th><th>Batch/Heat</th><th class="right">Reorder min</th></tr></thead><tbody>${rows.map((m) => `<tr class="click" data-mat="${m.id}"><td class="mono">${esc(m.code)}</td><td>${esc(m.name)}</td><td class="small">${esc(m.category)}</td><td class="small">${esc(m.uom)}</td><td class="xs">${m.trackBatch ? 'Batch' : ''}${m.trackHeat ? ' + Heat' : ''}</td><td class="right num">${num(m.reorderMin)}</td></tr>`).join('')}</tbody></table>` : empty('No materials yet.', 'building')}</div></div>`;
  $$('[data-mat]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/i-materials/${tr.dataset.mat}`)));
  if ($('#new-mat')) $('#new-mat').onclick = () => materialModal();
  if ($('#imp-mat')) $('#imp-mat').onclick = importModal;
}

function importModal() {
  let data = null;
  const m = modal({
    title: 'Import materials from Excel', wide: true,
    body: `<div class="banner blue">${icon('info')}<div>Columns: Code, Name, Category, UoM, HSN, Track Batch, Track Heat, Reorder Min, Reorder Qty. Only Name is required; a blank Code gets the next free MAT- number. Nothing is saved until every row is valid. <a href="/api/inventory/materials/template">Download template</a></div></div>
    <input class="input" type="file" id="imp-file" accept=".xlsx,.xls" style="margin-top:10px">
    <div id="imp-result" style="margin-top:12px"></div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="imp-ok" disabled>Import</button>',
  });
  const render = (r) => {
    $('#imp-result', m.el).innerHTML = `<div class="small" style="margin-bottom:6px">${r.total} row(s) · ${r.errorCount ? `<span style="color:var(--red)">${r.errorCount} with errors – fix the file and choose it again</span>` : 'all valid'}</div>
    <div class="table-wrap" style="max-height:320px;overflow:auto"><table class="t"><thead><tr><th>Row</th><th>Code</th><th>Name</th><th>UoM</th><th>Batch/Heat</th><th>Problems</th></tr></thead><tbody>
    ${r.rows.map((x) => `<tr><td class="num">${x.row}</td><td class="mono xs">${esc(x.code || '(auto)')}</td><td>${esc(x.name)}</td><td class="small">${esc(x.uom)}</td><td class="xs">${x.trackBatch ? 'Batch' : ''}${x.trackHeat ? ' + Heat' : ''}</td><td class="small" style="color:var(--red)">${esc(x.errors.join('; '))}</td></tr>`).join('')}</tbody></table></div>`;
    $('#imp-ok', m.el).disabled = !!r.errorCount;
  };
  $('#imp-file', m.el).onchange = (e) => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = async () => { data = String(rd.result).split(',')[1]; const r = await tryAct(() => api('inventory/materials/import', { body: { data, commit: false } })); if (r) render(r); };
    rd.readAsDataURL(f);
  };
  $('#imp-ok', m.el).onclick = async () => {
    const r = await tryAct(() => api('inventory/materials/import', { body: { data, commit: true } }));
    if (!r) return;
    if (r.committed) { toast(`${r.total} material(s) imported`); m.close(); router(); } else render(r);
  };
}

function materialModal(existing) {
  const m = modal({
    title: existing ? `Edit ${existing.code}` : 'New Material', body: `<div class="form-grid">
    <div><label class="f">Code</label><input class="input" id="mm-code" value="${esc(existing?.code || '')}" ${existing ? 'disabled' : ''} placeholder="auto if left blank"></div>
    <div><label class="f">Name *</label><input class="input" id="mm-name" value="${esc(existing?.name || '')}"></div>
    <div><label class="f">Category</label><input class="input" id="mm-cat" value="${esc(existing?.category || 'Raw Material')}"></div>
    <div><label class="f">UoM</label><input class="input" id="mm-uom" value="${esc(existing?.uom || 'Kg')}"></div>
    <div><label class="f">Reorder min</label><input class="input" type="number" id="mm-min" value="${existing?.reorderMin || 0}"></div>
    <div><label class="f">Reorder qty</label><input class="input" type="number" id="mm-qty" value="${existing?.reorderQty || 0}"></div>
    <label class="row"><input type="checkbox" id="mm-batch" ${existing?.trackBatch !== false ? 'checked' : ''}> Track batch number</label>
    <label class="row"><input type="checkbox" id="mm-heat" ${existing?.trackHeat ? 'checked' : ''}> Track heat number</label>
    </div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="mm-ok">Save</button>',
  });
  $('#mm-ok', m.el).onclick = async () => {
    const b = { code: $('#mm-code', m.el).value.trim(), name: $('#mm-name', m.el).value.trim(), category: $('#mm-cat', m.el).value.trim(), uom: $('#mm-uom', m.el).value.trim(), reorderMin: $('#mm-min', m.el).value, reorderQty: $('#mm-qty', m.el).value, trackBatch: $('#mm-batch', m.el).checked, trackHeat: $('#mm-heat', m.el).checked };
    if (existing) await tryAct(() => api(`inventory/materials/${existing.id}`, { method: 'PUT', body: b }), 'Material updated');
    else await tryAct(() => api('inventory/materials', { body: b }), 'Material created');
    m.close(); router();
  };
}

async function viewMaterialDetail(view, id) {
  await meta();
  const m = await api(`inventory/materials/${encodeURIComponent(id)}`);
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/i-materials">← Material Master</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id mono">${esc(m.code)}</span><span class="spacer"></span>${can('material.manage') ? `<button class="btn" id="edit">${icon('edit')} Edit</button>` : ''}</div>
  <h2>${esc(m.name)}</h2><div class="muted">${esc(m.category)} · ${esc(m.uom)} · Weighted-average cost ${inr(m.avgCost)} · On hand ${num(m.onHand)} · Available ${num(m.available)}</div></div>
  <div class="grid g-2" style="align-items:start">
  <div class="card"><div class="card-head"><h3>Stock bins</h3></div><div class="card-body flush">${m.bins.length ? `<table class="t"><thead><tr><th>Batch</th><th>Heat</th><th>Status</th><th class="right">Qty</th><th class="right">Reserved</th><th class="right">Unit cost</th></tr></thead><tbody>${m.bins.map((b) => `<tr><td class="mono xs">${esc(b.batchNo || '—')}</td><td class="mono xs">${esc(b.heatNo || '—')}</td><td>${sp(b.status)}</td><td class="right num">${num(b.qtyOnHand)}</td><td class="right num">${num(b.qtyReserved)}</td><td class="right num">${inr(b.unitCost)}</td></tr>`).join('')}</tbody></table>` : empty('No stock bins yet.', 'building')}</div></div>
  <div class="card"><div class="card-head"><h3>Ledger (latest 200)</h3></div><div class="card-body flush">${ledgerTable(m.ledger)}</div></div>
  </div>`;
  if ($('#edit')) $('#edit').onclick = () => materialModal(m);
  const conv = m.conversions || [];
  $('#view').insertAdjacentHTML('beforeend', `<div class="card" style="margin-top:16px"><div class="card-head"><h3>Unit conversions</h3><span class="xs muted">stock unit: ${esc(m.uom)}</span></div><div class="card-body small">
    ${conv.length ? conv.map((c) => `1 ${esc(c.unit)} = ${num(c.factor)} ${esc(m.uom)}`).join(' · ') : '<span class="muted">None. Goods are received in the stock unit only.</span>'}
    ${can('material.manage') ? `<div style="margin-top:10px"><button class="btn sm" id="conv">${icon('edit')} Edit conversions</button></div>` : ''}</div></div>`);
  if ($('#conv')) $('#conv').onclick = () => {
    const row = (c = {}) => `<div class="form-grid" data-cv style="grid-template-columns:1fr 1fr auto;align-items:end;margin-bottom:6px"><div><label class="f">Delivery unit</label><input class="input" data-u value="${esc(c.unit || '')}" placeholder="e.g. Sheet"></div><div><label class="f">1 unit = ? ${esc(m.uom)}</label><input class="input" type="number" step="any" data-f value="${c.factor ?? ''}"></div><button class="btn" data-x>✕</button></div>`;
    const md = modal({ title: `Conversions – ${m.code}`, body: `<p class="small" style="margin-top:0">When goods arrive in another unit, the Goods Receipt converts them to ${esc(m.uom)} before they reach stock.</p><div id="cv">${(conv.length ? conv : [{}]).map(row).join('')}</div><button class="btn sm" id="cv-add">${icon('plus')} Add unit</button>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="cv-ok">Save</button>' });
    const bind = () => $$('[data-x]', md.el).forEach((b) => (b.onclick = () => b.closest('[data-cv]').remove()));
    bind(); $('#cv-add', md.el).onclick = () => { $('#cv', md.el).insertAdjacentHTML('beforeend', row()); bind(); };
    $('#cv-ok', md.el).onclick = async () => { try { await tryAct(() => api(`inventory/materials/${m.id}/conversions`, { method: 'PUT', body: { conversions: $$('[data-cv]', md.el).map((r) => ({ unit: $('[data-u]', r).value, factor: $('[data-f]', r).value })) } }), 'Saved'); md.close(); router(); } catch { /* shown */ } };
  };
}

// ======================================================================
// Stock overview
// ======================================================================
async function viewStock(view) {
  await meta();
  const rows = await api('inventory/stock/overview');
  view.innerHTML = `<div class="page-head"><div><h2>Stock Overview</h2><p>On-hand, reserved and quarantined quantity per material, valued at weighted-average cost.</p></div></div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Material</th><th class="right">On hand</th><th class="right">Available</th><th class="right">Reserved</th><th class="right">Quarantine</th><th class="right">Hold</th><th class="right">Value</th></tr></thead><tbody>${rows.map((m) => `<tr class="click" data-mat="${m.id}" ${m.belowReorder ? 'style="background:rgba(220,38,38,.04)"' : ''}><td><div class="primary-text">${esc(m.name)}</div><div class="sub mono">${esc(m.code)}</div></td><td class="right num">${num(m.onHand)} ${esc(m.uom)}</td><td class="right num" style="color:var(--green)">${num(m.available)}</td><td class="right num">${num(m.reserved)}</td><td class="right num" style="${m.quarantine ? 'color:var(--amber)' : ''}">${num(m.quarantine)}</td><td class="right num" style="${m.hold ? 'color:var(--amber)' : ''}">${num(m.hold)}</td><td class="right num">${inr(m.value)}</td></tr>`).join('')}</tbody></table>` : empty('No stock yet.', 'target')}</div></div>`;
  $$('[data-mat]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/i-materials/${tr.dataset.mat}`)));
}

// ======================================================================
// Material Requests
// ======================================================================
async function viewMRs(view) {
  await meta();
  const rows = await api('inventory/mrs');
  view.innerHTML = `<div class="page-head"><div><h2>Material Requests</h2><p>Demand from job cards or raised ad-hoc; availability is checked against stock, shortage flows to a Purchase Requisition.</p></div><span class="spacer"></span>${can('mr.create') ? `<button class="btn black lg" id="new-mr">${icon('plus')} New Material Request</button>` : ''}</div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Number</th><th>Job</th><th>Lines</th><th>Status</th><th class="nowrap">Requested</th></tr></thead><tbody>${rows.map((r) => `<tr class="click" data-mr="${r.id}"><td class="mono">${esc(r.number)}</td><td class="small">${esc(r.jobLabel || r.jobId || 'Ad-hoc')}</td><td class="small">${r.lines.length}</td><td>${sp(r.status)}</td><td class="nowrap small">${dmy(r.requestedAt)}</td></tr>`).join('')}</tbody></table>` : empty('No material requests yet.', 'enq')}</div></div>`;
  $$('[data-mr]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/i-mrs/${tr.dataset.mr}`)));
  if ($('#new-mr')) $('#new-mr').onclick = () => mrModal();
}

async function mrModal() {
  const mats = await api('inventory/materials');
  let lineCount = 1;
  const lineRow = (i) => `<div class="form-grid" data-line="${i}" style="grid-template-columns:2fr 1fr auto;align-items:end;margin-bottom:6px">
    <div><label class="f">Material</label><select class="input" data-l-mat>${mats.map((m) => `<option value="${m.id}">${esc(m.code)} – ${esc(m.name)}</option>`).join('')}</select></div>
    <div><label class="f">Qty</label><input class="input" type="number" data-l-qty value="1"></div>
    <button class="btn" data-rm-line>✕</button></div>`;
  const m = modal({
    title: 'New Material Request', wide: true, body: `<div class="form-grid">
    <div><label class="f">Job ID (optional)</label><input class="input" id="mr-job"></div>
    <div><label class="f">Job label (optional)</label><input class="input" id="mr-label"></div></div>
    <div id="mr-lines">${lineRow(0)}</div>
    <button class="btn sm" id="mr-add">${icon('plus')} Add line</button>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="mr-ok">Create</button>',
  });
  const bindRemove = () => $$('[data-rm-line]', m.el).forEach((b) => (b.onclick = () => { if ($$('[data-line]', m.el).length > 1) b.closest('[data-line]').remove(); }));
  bindRemove();
  $('#mr-add', m.el).onclick = () => { lineCount++; $('#mr-lines', m.el).insertAdjacentHTML('beforeend', lineRow(lineCount)); bindRemove(); };
  $('#mr-ok', m.el).onclick = async () => {
    const lines = $$('[data-line]', m.el).map((l) => ({ materialId: $('[data-l-mat]', l).value, qty: $('[data-l-qty]', l).value }));
    const b = { jobId: $('#mr-job', m.el).value.trim() || null, jobLabel: $('#mr-label', m.el).value.trim() || null, lines };
    const mr = await tryAct(() => api('inventory/mrs', { body: b }), 'Material Request created');
    m.close(); location.hash = `#/i-mrs/${mr.id}`;
  };
}

async function viewMRDetail(view, id) {
  await meta();
  const mr = await api(`inventory/mrs/${encodeURIComponent(id)}`);
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/i-mrs">← Material Requests</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id mono">${esc(mr.number)}</span>${sp(mr.status)}<span class="spacer"></span>${can('mr.cancel') && !['Fulfilled', 'Cancelled'].includes(mr.status) ? `<button class="btn" id="cancel">Cancel</button>` : ''}</div>
  <h2>${esc(mr.jobLabel || mr.jobId || 'Ad-hoc request')}</h2><div class="muted">Requested by ${esc(mr.requestedBy)} on ${dmy(mr.requestedAt)}</div></div>
  <div class="card"><div class="card-head"><h3>Lines</h3></div><div class="card-body flush"><table class="t"><thead><tr><th>Material</th><th class="right">Requested</th><th class="right">Available</th><th class="right">Shortage</th><th class="right">Reserved</th><th class="right">Issued</th><th></th></tr></thead><tbody>
  ${mr.lines.map((l) => `<tr><td>${esc(l.materialCode)} – ${esc(l.materialName)}</td><td class="right num">${num(l.qtyRequested)} ${esc(l.uom)}</td><td class="right num" style="color:var(--green)">${num(l.available)}</td><td class="right num" style="${l.shortage ? 'color:var(--red)' : ''}">${num(l.shortage)}</td><td class="right num">${num(l.qtyReserved)}</td><td class="right num">${num(l.qtyIssued)}</td><td class="nowrap">
  ${can('stock.reserve') && l.qtyReserved + l.qtyIssued < l.qtyRequested ? `<button class="btn sm" data-reserve="${l.id}">Reserve</button>` : ''}
  ${can('stock.issue') && l.qtyReserved > 0 ? `<button class="btn sm" data-issue="${l.id}">Issue</button>` : ''}
  ${l.shortage > 0 && can('pr.create') ? `<a class="btn sm" href="#/i-prs">Raise PR</a>` : ''}
  </td></tr>`).join('')}
  </tbody></table></div></div>`;
  if ($('#cancel')) $('#cancel').onclick = async () => { if (!(await confirmBox('Cancel material request?', 'Only possible while nothing has been issued against it.', 'Cancel request', true))) return; await tryAct(() => api(`inventory/mrs/${mr.id}/cancel`, { method: 'POST' }), 'Cancelled'); router(); };
  $$('[data-reserve]', view).forEach((b) => (b.onclick = () => {
    const line = mr.lines.find((l) => l.id === b.dataset.reserve);
    const remaining = line.qtyRequested - line.qtyReserved - line.qtyIssued;
    const mm = modal({ title: `Reserve ${line.materialCode}`, body: `<label class="f">Quantity to reserve (max ${num(remaining)})</label><input class="input" type="number" id="rq" value="${remaining}">`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="rok">Reserve</button>' });
    $('#rok', mm.el).onclick = async () => { await tryAct(() => api(`inventory/mrs/${mr.id}/reserve`, { body: { lineId: line.id, qty: $('#rq', mm.el).value } }), 'Reserved'); mm.close(); router(); };
  }));
  $$('[data-issue]', view).forEach((b) => (b.onclick = () => {
    const line = mr.lines.find((l) => l.id === b.dataset.issue);
    const mm = modal({ title: `Issue ${line.materialCode}`, body: `<label class="f">Quantity to issue (reserved ${num(line.qtyReserved)})</label><input class="input" type="number" id="iq" value="${line.qtyReserved}"><label class="f" style="margin-top:8px">Serial No. (optional)</label><input class="input" id="isn">`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="iok">Issue</button>' });
    $('#iok', mm.el).onclick = async () => { await tryAct(() => api(`inventory/mrs/${mr.id}/issue`, { body: { lineId: line.id, qty: $('#iq', mm.el).value, serialNo: $('#isn', mm.el).value || null } }), 'Issued'); mm.close(); router(); };
  }));
}

// ======================================================================
// Purchase Requisitions
// ======================================================================
async function viewPRs(view) {
  await meta();
  const rows = await api('inventory/prs');
  view.innerHTML = `<div class="page-head"><div><h2>Purchase Requisitions</h2><p>Shortages raised for purchase manager approval before a PO is created.</p></div><span class="spacer"></span>${can('pr.create') ? `<button class="btn black lg" id="new-pr">${icon('plus')} New PR</button>` : ''}</div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Number</th><th>Lines</th><th>Status</th><th class="nowrap">Requested</th></tr></thead><tbody>${rows.map((r) => `<tr class="click" data-pr="${r.id}"><td class="mono">${esc(r.number)}</td><td class="small">${r.lines.length}</td><td>${sp(r.status)}</td><td class="nowrap small">${dmy(r.requestedAt)}</td></tr>`).join('')}</tbody></table>` : empty('No purchase requisitions yet.', 'route')}</div></div>`;
  $$('[data-pr]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/i-prs/${tr.dataset.pr}`)));
  if ($('#new-pr')) $('#new-pr').onclick = () => prModal();
}

async function prModal() {
  const [mats, suppliers] = [await api('inventory/materials'), await api('inventory/suppliers')];
  let n = 1;
  const row = (i) => `<div class="form-grid" data-line="${i}" style="grid-template-columns:2fr 1fr 1fr 2fr auto;align-items:end;margin-bottom:6px">
    <div><label class="f">Material</label><select class="input" data-l-mat>${mats.map((m) => `<option value="${m.id}">${esc(m.code)}</option>`).join('')}</select></div>
    <div><label class="f">Qty</label><input class="input" type="number" data-l-qty value="1"></div>
    <div><label class="f">Target rate</label><input class="input" type="number" data-l-rate value="0"></div>
    <div><label class="f">Suggested supplier</label><select class="input" data-l-sup><option value="">—</option>${suppliers.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
    <button class="btn" data-rm-line>✕</button></div>`;
  const m = modal({ title: 'New Purchase Requisition', wide: true, body: `<div id="pr-lines">${row(0)}</div><button class="btn sm" id="pr-add">${icon('plus')} Add line</button>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="pr-ok">Create</button>' });
  const bindRemove = () => $$('[data-rm-line]', m.el).forEach((b) => (b.onclick = () => { if ($$('[data-line]', m.el).length > 1) b.closest('[data-line]').remove(); }));
  bindRemove();
  $('#pr-add', m.el).onclick = () => { n++; $('#pr-lines', m.el).insertAdjacentHTML('beforeend', row(n)); bindRemove(); };
  $('#pr-ok', m.el).onclick = async () => {
    const lines = $$('[data-line]', m.el).map((l) => ({ materialId: $('[data-l-mat]', l).value, qty: $('[data-l-qty]', l).value, targetRate: $('[data-l-rate]', l).value, suggestedSupplierId: $('[data-l-sup]', l).value || null }));
    const pr = await tryAct(() => api('inventory/prs', { body: { lines } }), 'PR created');
    m.close(); location.hash = `#/i-prs/${pr.id}`;
  };
}

async function viewPRDetail(view, id) {
  await meta();
  const pr = await api(`inventory/prs/${encodeURIComponent(id)}`);
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/i-prs">← Purchase Requisitions</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id mono">${esc(pr.number)}</span>${sp(pr.status)}<span class="spacer"></span>
  ${can('pr.create') && pr.status === 'Draft' ? `<button class="btn black" id="submit">Submit for approval</button>` : ''}
  ${can('pr.approve') && pr.status === 'Pending Approval' ? `<button class="btn" id="reject">Reject</button><button class="btn black" id="approve">Approve</button>` : ''}
  ${can('po.create') && pr.status === 'Approved' ? `<a class="btn black" href="#/i-pos">Create PO</a>` : ''}
  </div>
  <h2>Requested by ${esc(pr.requestedBy)}</h2><div class="muted">${dmy(pr.requestedAt)}</div></div>
  <div class="card"><div class="card-head"><h3>Lines</h3></div><div class="card-body flush"><table class="t"><thead><tr><th>Material</th><th class="right">Qty</th><th class="right">Target rate</th></tr></thead><tbody>${pr.lines.map((l) => `<tr><td>${esc(l.materialCode)} – ${esc(l.materialName)}</td><td class="right num">${num(l.qty)} ${esc(l.uom)}</td><td class="right num">${inr(l.targetRate)}</td></tr>`).join('')}</tbody></table></div></div>
  ${pr.approval ? `<div class="card" style="margin-top:14px"><div class="card-head"><h3>Approval</h3></div><div class="card-body small">${pr.approval.decisions.length ? pr.approval.decisions.map((d) => `<div>${esc(d.by)} – ${esc(d.decision)} ${d.note ? `(${esc(d.note)})` : ''} <span class="xs muted">${dmy(d.at)}</span></div>`).join('') : '<div class="muted">Awaiting a decision.</div>'}</div></div>` : ''}`;
  if ($('#submit')) $('#submit').onclick = () => tryAct(() => api(`inventory/prs/${pr.id}/submit`, { method: 'POST' }), 'Submitted').then(router);
  if ($('#approve')) $('#approve').onclick = () => decideModal('PR', pr.id, 'Approved');
  if ($('#reject')) $('#reject').onclick = () => decideModal('PR', pr.id, 'Rejected');
}

function decideModal(kind, id, decision) {
  const m = modal({ title: `${decision} ${kind}`, body: '<label class="f">Note (optional)</label><textarea class="input" id="dn" rows="2"></textarea>', foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="dok">${decision}</button>` });
  $('#dok', m.el).onclick = async () => {
    const ep = kind === 'PR' ? `inventory/prs/${id}/decide` : `inventory/pos/${id}/decide`;
    await tryAct(() => api(ep, { body: { decision, note: $('#dn', m.el).value } }), `${kind} ${decision.toLowerCase()}`);
    m.close(); router();
  };
}

// ======================================================================
// Purchase Orders
// ======================================================================
async function viewPOs(view) {
  await meta();
  const rows = await api('inventory/pos');
  view.innerHTML = `<div class="page-head"><div><h2>Purchase Orders</h2><p>POs never directly change stock – only an accepted Goods Receipt does.</p></div><span class="spacer"></span>${can('po.create') ? `<button class="btn black lg" id="new-po">${icon('plus')} New PO</button>` : ''}</div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Number</th><th>Supplier</th><th class="right">Value</th><th>Status</th><th class="nowrap">Created</th></tr></thead><tbody>${rows.map((r) => `<tr class="click" data-po="${r.id}"><td class="mono">${esc(r.number)}</td><td class="small">${esc(r.supplierName)}</td><td class="right num">${inr(r.totalValue)}</td><td>${sp(r.status)}</td><td class="nowrap small">${dmy(r.createdAt)}</td></tr>`).join('')}</tbody></table>` : empty('No purchase orders yet.', 'assign')}</div></div>`;
  $$('[data-po]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/i-pos/${tr.dataset.po}`)));
  if ($('#new-po')) $('#new-po').onclick = () => poModal();
}

async function poModal() {
  const [mats, suppliers, prs] = [await api('inventory/materials'), await api('inventory/suppliers'), (await api('inventory/prs')).filter((p) => p.status === 'Approved')];
  let n = 1;
  const row = (i) => `<div class="form-grid" data-line="${i}" style="grid-template-columns:2fr 1fr 1fr 1fr auto;align-items:end;margin-bottom:6px">
    <div><label class="f">Material</label><select class="input" data-l-mat>${mats.map((m) => `<option value="${m.id}">${esc(m.code)}</option>`).join('')}</select></div>
    <div><label class="f">Qty</label><input class="input" type="number" data-l-qty value="1"></div>
    <div><label class="f">Rate</label><input class="input" type="number" data-l-rate value="0"></div>
    <div><label class="f">Tax %</label><input class="input" type="number" data-l-tax value="18"></div>
    <button class="btn" data-rm-line>✕</button></div>`;
  const m = modal({ title: 'New Purchase Order', wide: true, body: `<div class="form-grid"><div><label class="f">Supplier *</label><select class="input" id="po-sup">${suppliers.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
  <div><label class="f">From approved PR (optional)</label><select class="input" id="po-pr"><option value="">—</option>${prs.map((p) => `<option value="${p.id}">${esc(p.number)}</option>`).join('')}</select></div></div>
  <div id="po-lines" style="margin-top:10px">${row(0)}</div><button class="btn sm" id="po-add">${icon('plus')} Add line</button>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="po-ok">Create</button>' });
  const bindRemove = () => $$('[data-rm-line]', m.el).forEach((b) => (b.onclick = () => { if ($$('[data-line]', m.el).length > 1) b.closest('[data-line]').remove(); }));
  bindRemove();
  $('#po-add', m.el).onclick = () => { n++; $('#po-lines', m.el).insertAdjacentHTML('beforeend', row(n)); bindRemove(); };
  $('#po-ok', m.el).onclick = async () => {
    const lines = $$('[data-line]', m.el).map((l) => ({ materialId: $('[data-l-mat]', l).value, qty: $('[data-l-qty]', l).value, rate: $('[data-l-rate]', l).value, taxPct: $('[data-l-tax]', l).value }));
    const b = { supplierId: $('#po-sup', m.el).value, prIds: $('#po-pr', m.el).value ? [$('#po-pr', m.el).value] : [], lines };
    const po = await tryAct(() => api('inventory/pos', { body: b }), 'PO created');
    m.close(); location.hash = `#/i-pos/${po.id}`;
  };
}

async function viewPODetail(view, id) {
  await meta();
  const po = await api(`inventory/pos/${encodeURIComponent(id)}`);
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/i-pos">← Purchase Orders</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id mono">${esc(po.number)}</span>${sp(po.status)}<span class="spacer"></span>
  ${can('po.create') && po.status === 'Draft' ? `<button class="btn black" id="submit">Submit for approval</button>` : ''}
  ${can('po.approve') && po.status === 'Pending Approval' ? `<button class="btn" id="reject">Reject</button><button class="btn black" id="approve">Approve</button>` : ''}
  ${can('po.send') && po.status === 'Approved' ? `<button class="btn black" id="send">Mark sent to supplier</button>` : ''}
  ${can('po.cancel') && ['Draft', 'Pending Approval', 'Approved'].includes(po.status) ? `<button class="btn" id="cancel">Cancel</button>` : ''}
  ${can('grn.create') && ['Sent to Supplier', 'Partially Received'].includes(po.status) ? `<a class="btn black" href="#/i-grns">Record GRN</a>` : ''}
  </div><h2>${esc(po.supplierName)}</h2><div class="muted">Total value ${inr(po.totalValue)} · Created by ${esc(po.createdBy)} on ${dmy(po.createdAt)}</div></div>
  <div class="card"><div class="card-head"><h3>Lines</h3></div><div class="card-body flush"><table class="t"><thead><tr><th>Material</th><th class="right">Qty</th><th class="right">Rate</th><th class="right">Tax</th><th class="right">Received</th></tr></thead><tbody>${po.lines.map((l) => `<tr><td>${esc(l.materialCode)} – ${esc(l.materialName)}</td><td class="right num">${num(l.qty)} ${esc(l.uom)}</td><td class="right num">${inr(l.rate)}</td><td class="right num">${l.taxPct}%</td><td class="right num">${num(l.receivedQty)}</td></tr>`).join('')}</tbody></table></div></div>
  ${po.approval ? `<div class="card" style="margin-top:14px"><div class="card-head"><h3>Approval</h3></div><div class="card-body small">${po.approval.decisions.length ? po.approval.decisions.map((d) => `<div>${esc(d.by)} – ${esc(d.decision)} ${d.note ? `(${esc(d.note)})` : ''} <span class="xs muted">${dmy(d.at)}</span></div>`).join('') : '<div class="muted">Awaiting a decision.</div>'}</div></div>` : ''}`;
  if ($('#submit')) $('#submit').onclick = () => tryAct(() => api(`inventory/pos/${po.id}/submit`, { method: 'POST' }), 'Submitted').then(router);
  if ($('#approve')) $('#approve').onclick = () => decideModal('PO', po.id, 'Approved');
  if ($('#reject')) $('#reject').onclick = () => decideModal('PO', po.id, 'Rejected');
  if ($('#send')) $('#send').onclick = () => tryAct(() => api(`inventory/pos/${po.id}/send`, { method: 'POST' }), 'Marked sent').then(router);
  if ($('#cancel')) $('#cancel').onclick = async () => { if (!(await confirmBox('Cancel purchase order?', 'Only possible while nothing has been received against it.', 'Cancel PO', true))) return; await tryAct(() => api(`inventory/pos/${po.id}/cancel`, { method: 'POST' }), 'Cancelled'); router(); };
}

// ======================================================================
// GRN + Inspection
// ======================================================================
async function viewGRNs(view) {
  await meta();
  const rows = await api('inventory/grns');
  view.innerHTML = `<div class="page-head"><div><h2>Goods Receipt &amp; Inspection</h2><p>Receipt creates quarantined stock by batch/heat; only inspection acceptance makes it issuable.</p></div><span class="spacer"></span>${can('grn.create') ? `<button class="btn black lg" id="new-grn">${icon('plus')} New GRN</button>` : ''}</div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Number</th><th>PO</th><th>Status</th><th class="nowrap">Received</th></tr></thead><tbody>${rows.map((r) => `<tr class="click" data-grn="${r.id}"><td class="mono">${esc(r.number)}</td><td class="small mono">${esc(r.poNumber)}</td><td>${sp(r.status)}</td><td class="nowrap small">${dmy(r.receivedAt)}</td></tr>`).join('')}</tbody></table>` : empty('No goods receipts yet.', 'check')}</div></div>`;
  $$('[data-grn]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/i-grns/${tr.dataset.grn}`)));
  if ($('#new-grn')) $('#new-grn').onclick = () => grnModal();
}

async function grnModal() {
  const pos = (await api('inventory/pos')).filter((p) => ['Sent to Supplier', 'Partially Received'].includes(p.status));
  if (!pos.length) return toast('No PO is sent to a supplier yet', true);
  const matConv = Object.fromEntries((await api('inventory/materials')).map((x) => [x.id, x.conversions || []]));
  const m = modal({ title: 'Record Goods Receipt', wide: true, body: `<div class="form-grid"><div><label class="f">Purchase Order *</label><select class="input" id="g-po">${pos.map((p) => `<option value="${p.id}">${esc(p.number)} – ${esc(p.supplierName)}</option>`).join('')}</select></div>
  <div><label class="f">Supplier challan no.</label><input class="input" id="g-challan"></div></div>
  <div id="g-lines" style="margin-top:10px"></div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="g-ok">Record GRN</button>' });
  const renderLines = () => {
    const po = pos.find((p) => p.id === $('#g-po', m.el).value);
    $('#g-lines', m.el).innerHTML = po.lines.filter((l) => l.receivedQty < l.qty).map((l) => `<div class="form-grid" data-poline="${l.id}" style="grid-template-columns:2fr 1fr 1fr 1fr;align-items:end;margin-bottom:6px">
      <div><label class="f">${esc(l.materialCode)} (remaining ${num(l.qty - l.receivedQty)} ${esc(l.uom)})</label><div style="display:flex;gap:6px"><input class="input" type="number" step="any" data-l-qty value="${l.qty - l.receivedQty}"><select class="input" data-l-unit style="width:auto">${[l.uom, ...((matConv[l.materialId] || []).map((c) => c.unit))].map((u) => `<option>${esc(u)}</option>`).join('')}</select></div></div>
      <div><label class="f">Batch No. *</label><input class="input" data-l-batch></div>
      <div><label class="f">Heat No.</label><input class="input" data-l-heat></div>
      <label class="row" style="align-self:center"><input type="checkbox" data-l-use checked> Receive this line</label></div>`).join('');
  };
  renderLines();
  $('#g-po', m.el).onchange = renderLines;
  $('#g-ok', m.el).onclick = async () => {
    const lines = $$('[data-poline]', m.el).filter((l) => $('[data-l-use]', l).checked).map((l) => ({ poLineId: l.dataset.poline, qty: $('[data-l-qty]', l).value, unit: $('[data-l-unit]', l).value, batchNo: $('[data-l-batch]', l).value.trim(), heatNo: $('[data-l-heat]', l).value.trim() || null }));
    if (!lines.length) return toast('Select at least one line', true);
    const grn = await tryAct(() => api('inventory/grns', { body: { poId: $('#g-po', m.el).value, supplierChallanNo: $('#g-challan', m.el).value, lines } }), 'GRN recorded, quarantined');
    m.close(); location.hash = `#/i-grns/${grn.id}`;
  };
}

async function viewGRNDetail(view, id) {
  await meta();
  const g = await api(`inventory/grns/${encodeURIComponent(id)}`);
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/i-grns">← Goods Receipt &amp; Inspection</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id mono">${esc(g.number)}</span>${sp(g.status)}<span class="spacer"></span>${can('inspect.perform') && g.status !== 'Accepted' && g.status !== 'Rejected' ? `<button class="btn black" id="inspect">${icon('check')} Record inspection</button>` : ''}</div>
  <h2>Against ${esc(g.poNumber)}</h2><div class="muted">Challan ${esc(g.supplierChallanNo || '—')} · Received by ${esc(g.receivedBy)} on ${dmy(g.receivedAt)}</div></div>
  <div class="card"><div class="card-head"><h3>Lines</h3></div><div class="card-body flush"><table class="t"><thead><tr><th>Material</th><th class="small">Batch / Heat</th><th class="right">Received</th><th class="right">Accepted</th><th class="right">Rejected</th><th class="right">Hold</th><th>Bin status</th></tr></thead><tbody>
  ${g.lines.map((l) => `<tr><td>${esc(l.materialCode)}</td><td class="xs mono">${esc(l.batchNo)}${l.heatNo ? ` / ${esc(l.heatNo)}` : ''}</td><td class="right num">${num(l.qtyReceived)}</td><td class="right num" style="color:var(--green)">${num(l.qtyAccepted)}</td><td class="right num" style="${l.qtyRejected ? 'color:var(--red)' : ''}">${num(l.qtyRejected)}</td><td class="right num" style="${l.qtyHold ? 'color:var(--amber)' : ''}">${num(l.qtyHold)}</td><td>${sp(l.binStatus)}</td></tr>`).join('')}
  </tbody></table></div></div>`;
  if ($('#inspect')) $('#inspect').onclick = () => inspectModal(g);
}

function inspectModal(grn) {
  const pending = grn.lines.filter((l) => l.qtyAccepted + l.qtyRejected + l.qtyHold < l.qtyReceived);
  const m = modal({ title: `Incoming inspection – ${grn.number}`, wide: true, body: pending.map((l) => {
    const remaining = l.qtyReceived - l.qtyAccepted - l.qtyRejected - l.qtyHold;
    return `<div class="card" style="margin-bottom:10px"><div class="card-body"><strong>${esc(l.materialCode)}</strong> – batch ${esc(l.batchNo)}${l.heatNo ? ` / heat ${esc(l.heatNo)}` : ''} (quarantined ${num(remaining)})
    <div class="form-grid" data-gl="${l.id}" style="margin-top:8px">
      <div><label class="f">Accept</label><input class="input" type="number" data-accept value="${remaining}"></div>
      <div><label class="f">Reject</label><input class="input" type="number" data-reject value="0"></div>
      <div><label class="f">Hold</label><input class="input" type="number" data-hold value="0"></div>
      <div class="full"><label class="f">Reason (if reject/hold)</label><input class="input" data-reason></div>
    </div></div></div>`;
  }).join(''), foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ins-ok">Save disposition</button>' });
  $('#ins-ok', m.el).onclick = async () => {
    const results = $$('[data-gl]', m.el).map((el) => ({ grnLineId: el.dataset.gl, qtyAccepted: $('[data-accept]', el).value, qtyRejected: $('[data-reject]', el).value, qtyHold: $('[data-hold]', el).value, reason: $('[data-reason]', el).value }));
    await tryAct(() => api(`inventory/grns/${grn.id}/inspect`, { body: { results } }), 'Inspection recorded');
    m.close(); router();
  };
}

// ======================================================================
// Returns & Scrap
// ======================================================================
async function viewReturns(view) {
  await meta();
  const rows = await api('inventory/returns');
  view.innerHTML = `<div class="page-head"><div><h2>Returns &amp; Scrap</h2><p>Material returned from production is quarantined until re-inspected; it is never issuable until accepted back.</p></div><span class="spacer"></span>${can('stock.return') ? `<button class="btn black lg" id="new-ret">${icon('plus')} New Return</button>` : ''}</div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Number</th><th>Job</th><th>Status</th><th class="nowrap">Returned</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr><td class="mono">${esc(r.number)}</td><td class="small">${esc(r.jobId || '—')}</td><td>${sp(r.status)}</td><td class="nowrap small">${dmy(r.returnedAt)}</td><td>${can('inspect.perform') && r.status === 'Awaiting Inspection' ? `<button class="btn sm" data-decide="${r.id}">Inspect</button>` : ''}</td></tr>`).join('')}</tbody></table>` : empty('No returns yet.', 'alert')}</div></div>`;
  if ($('#new-ret')) $('#new-ret').onclick = () => returnModal();
  $$('[data-decide]', view).forEach((b) => (b.onclick = () => returnDecideModal(rows.find((r) => r.id === b.dataset.decide))));
}

async function returnModal() {
  const mats = await api('inventory/materials');
  let binsByMat = {};
  for (const m of mats) binsByMat[m.id] = (await api(`inventory/materials/${m.id}`)).bins.filter((b) => b.status === 'Available' && b.qtyOnHand > 0);
  let n = 1;
  const row = (i) => `<div class="form-grid" data-line="${i}" style="grid-template-columns:2fr 2fr 1fr 2fr auto;align-items:end;margin-bottom:6px">
    <div><label class="f">Material</label><select class="input" data-l-mat>${mats.map((m) => `<option value="${m.id}">${esc(m.code)}</option>`).join('')}</select></div>
    <div><label class="f">Bin (batch)</label><select class="input" data-l-bin></select></div>
    <div><label class="f">Qty</label><input class="input" type="number" data-l-qty value="1"></div>
    <div><label class="f">Reason</label><input class="input" data-l-reason></div>
    <button class="btn" data-rm-line>✕</button></div>`;
  const m = modal({ title: 'Return material from production', wide: true, body: `<div class="form-grid"><div><label class="f">Job ID</label><input class="input" id="r-job"></div></div><div id="r-lines">${row(0)}</div><button class="btn sm" id="r-add">${icon('plus')} Add line</button>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="r-ok">Create return</button>' });
  const refreshBin = (el) => { const matId = $('[data-l-mat]', el).value; $('[data-l-bin]', el).innerHTML = (binsByMat[matId] || []).map((b) => `<option value="${b.id}">${esc(b.batchNo)} (avail ${num(b.qtyOnHand - b.qtyReserved)})</option>`).join(''); };
  const bindRow = (el) => { refreshBin(el); $('[data-l-mat]', el).onchange = () => refreshBin(el); };
  bindRow($('[data-line]', m.el));
  const bindRemove = () => $$('[data-rm-line]', m.el).forEach((b) => (b.onclick = () => { if ($$('[data-line]', m.el).length > 1) b.closest('[data-line]').remove(); }));
  bindRemove();
  $('#r-add', m.el).onclick = () => { n++; $('#r-lines', m.el).insertAdjacentHTML('beforeend', row(n)); bindRemove(); bindRow($$('[data-line]', m.el).at(-1)); };
  $('#r-ok', m.el).onclick = async () => {
    const lines = $$('[data-line]', m.el).map((l) => ({ binId: $('[data-l-bin]', l).value, qty: $('[data-l-qty]', l).value, reason: $('[data-l-reason]', l).value }));
    await tryAct(() => api('inventory/returns', { body: { jobId: $('#r-job', m.el).value.trim() || null, lines } }), 'Return created, awaiting inspection');
    m.close(); router();
  };
}

function returnDecideModal(ret) {
  const m = modal({ title: `Inspect return ${ret.number}`, wide: true, body: ret.lines.map((l) => `<div class="card" style="margin-bottom:10px"><div class="card-body"><strong>${esc(l.materialCode)}</strong> – qty ${num(l.qty)}
    <div class="form-grid" data-rl="${l.id}" style="margin-top:8px"><div><label class="f">Accept to stock</label><input class="input" type="number" data-accept value="${l.qty}"></div><div><label class="f">Scrap</label><input class="input" type="number" data-scrap value="0"></div><div class="full"><label class="f">Reason</label><input class="input" data-reason></div></div></div></div>`).join(''),
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="rd-ok">Save</button>' });
  $('#rd-ok', m.el).onclick = async () => {
    const results = $$('[data-rl]', m.el).map((el) => ({ lineId: el.dataset.rl, qtyAccepted: $('[data-accept]', el).value, qtyScrapped: $('[data-scrap]', el).value, reason: $('[data-reason]', el).value }));
    await tryAct(() => api(`inventory/returns/${ret.id}/decide`, { body: { results } }), 'Return dispositioned');
    m.close(); router();
  };
}

// ======================================================================
// Transfers / Adjustments
// ======================================================================
async function viewTransfers(view) {
  await meta();
  const adj = await api('inventory/stock/adjust');
  view.innerHTML = `<div class="page-head"><div><h2>Stock Transfers &amp; Adjustments</h2><p>Transfers move stock between locations; adjustments correct recorded quantity with a reason and, above a threshold, admin approval.</p></div><span class="spacer"></span>
  ${can('stock.transfer') ? `<button class="btn" id="new-xfer">${icon('plus')} New Transfer</button>` : ''} ${can('stock.adjust') ? `<button class="btn black" id="new-adj">${icon('plus')} New Adjustment</button>` : ''}</div>
  <div class="card"><div class="card-head"><h3>Adjustments</h3></div><div class="card-body flush">${adj.length ? `<table class="t"><thead><tr><th>Number</th><th class="right">Delta</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>${adj.map((a) => `<tr><td class="mono">${esc(a.number)}</td><td class="right num" style="${a.qtyDelta < 0 ? 'color:var(--red)' : 'color:var(--green)'}">${a.qtyDelta > 0 ? '+' : ''}${num(a.qtyDelta)}</td><td class="small">${esc(a.reason)}</td><td>${sp(a.status)}</td><td>${can('stock.adjust.approve') && a.status === 'Pending Approval' ? `<button class="btn sm" data-reject="${a.id}">Reject</button> <button class="btn sm black" data-approve="${a.id}">Approve</button>` : ''}</td></tr>`).join('')}</tbody></table>` : empty('No stock adjustments yet.', 'cal')}</div></div>`;
  if ($('#new-xfer')) $('#new-xfer').onclick = () => transferModal();
  if ($('#new-adj')) $('#new-adj').onclick = () => adjustModal();
  $$('[data-approve]', view).forEach((b) => (b.onclick = () => tryAct(() => api(`inventory/stock/adjust/${b.dataset.approve}/decide`, { body: { decision: 'Approved' } }), 'Approved').then(router)));
  $$('[data-reject]', view).forEach((b) => (b.onclick = () => tryAct(() => api(`inventory/stock/adjust/${b.dataset.reject}/decide`, { body: { decision: 'Rejected' } }), 'Rejected').then(router)));
}

async function transferModal() {
  const [mats, locs] = [await api('inventory/materials'), META.locations];
  let binsByMat = {};
  for (const m of mats) binsByMat[m.id] = (await api(`inventory/materials/${m.id}`)).bins.filter((b) => b.status === 'Available' && b.qtyOnHand - b.qtyReserved > 0);
  const m = modal({ title: 'Stock Transfer', body: `<div class="form-grid"><div class="full"><label class="f">Destination location</label><select class="input" id="x-to">${locs.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></div>
  <div><label class="f">Material</label><select class="input" id="x-mat">${mats.map((mm) => `<option value="${mm.id}">${esc(mm.code)}</option>`).join('')}</select></div>
  <div><label class="f">Bin (batch)</label><select class="input" id="x-bin"></select></div>
  <div><label class="f">Qty</label><input class="input" type="number" id="x-qty" value="1"></div></div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="x-ok">Transfer</button>' });
  const refresh = () => { $('#x-bin', m.el).innerHTML = (binsByMat[$('#x-mat', m.el).value] || []).map((b) => `<option value="${b.id}">${esc(b.batchNo)} (avail ${num(b.qtyOnHand - b.qtyReserved)})</option>`).join(''); };
  refresh(); $('#x-mat', m.el).onchange = refresh;
  $('#x-ok', m.el).onclick = async () => {
    await tryAct(() => api('inventory/stock/transfer', { body: { toLocationId: $('#x-to', m.el).value, lines: [{ binId: $('#x-bin', m.el).value, qty: $('#x-qty', m.el).value }] } }), 'Transferred');
    m.close(); router();
  };
}

async function adjustModal() {
  const mats = await api('inventory/materials');
  let binsByMat = {};
  for (const mm of mats) binsByMat[mm.id] = (await api(`inventory/materials/${mm.id}`)).bins;
  const m = modal({ title: 'Stock Adjustment', body: `<div class="form-grid"><div><label class="f">Material</label><select class="input" id="a-mat">${mats.map((mm) => `<option value="${mm.id}">${esc(mm.code)}</option>`).join('')}</select></div>
  <div><label class="f">Bin (batch)</label><select class="input" id="a-bin"></select></div>
  <div><label class="f">Quantity delta (+/-)</label><input class="input" type="number" id="a-delta" value="0"></div>
  <div class="full"><label class="f">Reason *</label><input class="input" id="a-reason"></div></div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="a-ok">Save</button>' });
  const refresh = () => { $('#a-bin', m.el).innerHTML = (binsByMat[$('#a-mat', m.el).value] || []).map((b) => `<option value="${b.id}">${esc(b.batchNo)} (on hand ${num(b.qtyOnHand)})</option>`).join(''); };
  refresh(); $('#a-mat', m.el).onchange = refresh;
  $('#a-ok', m.el).onclick = async () => {
    await tryAct(() => api('inventory/stock/adjust', { body: { binId: $('#a-bin', m.el).value, qtyDelta: $('#a-delta', m.el).value, reason: $('#a-reason', m.el).value } }), 'Adjustment recorded');
    m.close(); router();
  };
}

// ======================================================================
// Suppliers
// ======================================================================
async function viewSuppliers(view) {
  await meta();
  const rows = await api('inventory/suppliers');
  view.innerHTML = `<div class="page-head"><div><h2>Suppliers</h2></div><span class="spacer"></span>${can('supplier.manage') ? `<button class="btn black lg" id="new-sup">${icon('plus')} New Supplier</button>` : ''}</div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Code</th><th>Name</th><th>GSTIN</th><th>Payment terms</th></tr></thead><tbody>${rows.map((s) => `<tr><td class="mono">${esc(s.code)}</td><td>${esc(s.name)}</td><td class="small mono">${esc(s.gstin || '—')}</td><td class="small">${esc(s.paymentTerms || '—')}</td></tr>`).join('')}</tbody></table>` : empty('No suppliers yet.', 'people')}</div></div>`;
  if ($('#new-sup')) $('#new-sup').onclick = () => {
    const m = modal({ title: 'New Supplier', body: `<div class="form-grid"><div><label class="f">Name *</label><input class="input" id="s-name"></div><div><label class="f">GSTIN</label><input class="input" id="s-gst"></div><div><label class="f">Payment terms</label><input class="input" id="s-terms"></div><div class="full"><label class="f">Address</label><input class="input" id="s-addr"></div></div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="s-ok">Save</button>' });
    $('#s-ok', m.el).onclick = async () => { await tryAct(() => api('inventory/suppliers', { body: { name: $('#s-name', m.el).value, gstin: $('#s-gst', m.el).value, paymentTerms: $('#s-terms', m.el).value, address: $('#s-addr', m.el).value } }), 'Supplier created'); m.close(); router(); };
  };
}

// ======================================================================
// Reports & Audit
// ======================================================================
async function viewReports(view) {
  await meta();
  const rows = await api('inventory/reports/valuation');
  const total = rows.reduce((s, r) => s + r.value, 0);
  view.innerHTML = `<div class="page-head"><div><h2>Inventory Valuation</h2><p>Weighted-average cost × on-hand quantity. Updated on every accepted GRN.</p></div></div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Code</th><th>Name</th><th class="right">On hand</th><th class="right">Avg. cost</th><th class="right">Value</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="mono">${esc(r.code)}</td><td>${esc(r.name)}</td><td class="right num">${num(r.onHand)} ${esc(r.uom)}</td><td class="right num">${inr(r.avgCost)}</td><td class="right num">${inr(r.value)}</td></tr>`).join('')}<tr><td colspan="4" class="right"><strong>Total</strong></td><td class="right num"><strong>${inr(total)}</strong></td></tr></tbody></table>` : empty('No stock to value yet.', 'logs')}</div></div>`;
}

async function viewAudit(view) {
  await meta();
  const rows = await api('inventory/audit');
  view.innerHTML = `<div class="page-head"><div><h2>Audit Log</h2></div></div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><tbody>${rows.map((a) => `<tr><td class="nowrap small">${dmy(a.at)}</td><td class="mono xs">${esc(a.action)}</td><td class="small">${esc(a.detail)}</td><td class="small">${esc(a.by)}</td></tr>`).join('')}</tbody></table>` : empty('No activity yet.', 'logs')}</div></div>`;
}

// ======================================================================
// Approval limits (administrator)
// ======================================================================
async function viewSettings(view) {
  await meta(true);
  const st = META.settings, roles = META.approverRoles, ed = can('config.edit');
  const label = (r) => META.roles[r] || { admin: 'Admin', accounts_manager: 'Accounts Manager' }[r] || r;
  const boxes = (name, sel) => roles.map((r) => `<label class="row small"><input type="checkbox" data-grp="${name}" value="${r}" ${sel.includes(r) ? 'checked' : ''} ${ed && r !== 'admin' ? '' : 'disabled'}> ${esc(label(r))}</label>`).join('');
  const tiers = st.po.tiers;
  view.innerHTML = `<div class="page-head"><div><h2>Approval Limits</h2><p>Who may approve what. Admin always stays on the list so nothing can get stuck. The person who raised a document can never approve it, whatever the limits say.</p></div><span class="spacer"></span>${ed ? '<button class="btn black" id="save">Save</button>' : ''}</div>
  <div class="grid g-2" style="align-items:start"><div class="stack">
    <div class="card"><div class="card-head"><h3>Purchase requisitions</h3></div><div class="card-body">${boxes('pr', st.pr.approvers)}</div></div>
    <div class="card"><div class="card-head"><h3>Stock adjustments</h3></div><div class="card-body"><label class="f">Needs approval when the quantity change is above</label><input class="input" type="number" id="adj-q" value="${st.adj.requireAboveQty}" ${ed ? '' : 'disabled'}><div class="hint">0 = every adjustment needs approval.</div><div style="margin-top:8px">${boxes('adj', st.adj.approvers)}</div></div></div>
    <div class="card"><div class="card-head"><h3>Goods receipt</h3></div><div class="card-body"><label class="f">Landed cost uplift on received goods (%)</label><input class="input" type="number" step="0.1" id="lc" value="${st.landedCostPct}" ${ed ? '' : 'disabled'}><div class="hint">Freight / duty added to the unit cost of each accepted receipt.</div></div></div></div>
    <div class="card"><div class="card-head"><h3>Purchase orders – by value</h3></div><div class="card-body" id="tiers">${tiers.map((t, i) => `<div class="card" data-tier style="margin-bottom:10px"><div class="card-body"><label class="f">${i === tiers.length - 1 ? 'Above the previous limit (no upper limit)' : 'Orders up to (₹)'}</label>${i === tiers.length - 1 ? '' : `<input class="input" type="number" data-upto value="${t.upto}" ${ed ? '' : 'disabled'}>`}<div style="margin-top:6px">${roles.map((r) => `<label class="row small"><input type="checkbox" value="${r}" ${t.approvers.includes(r) ? 'checked' : ''} ${ed && r !== 'admin' ? '' : 'disabled'}> ${esc(label(r))}</label>`).join('')}</div></div></div>`).join('')}
      ${ed ? `<button class="btn sm" id="add-tier">${icon('plus')} Add a lower tier</button>` : ''}<div class="hint">Example: up to ₹50,000 → Purchase Manager; above → Admin only.</div></div></div></div>`;
  if (!ed) return;
  $('#add-tier').onclick = () => { const n = tiers.length; tiers.splice(n - 1, 0, { upto: (Number(tiers[n - 2]?.upto) || 0) + 100000, approvers: ['admin', 'purchase_manager'] }); view.querySelectorAll('[data-tier]'); readTiers(); viewSettingsRender(); };
  const readTiers = () => $$('[data-tier]', view).forEach((el, i) => { tiers[i] = { upto: i === tiers.length - 1 ? null : Number($('[data-upto]', el).value), approvers: $$('input[type=checkbox]:checked', el).map((c) => c.value).concat(['admin']).filter((v, j, a) => a.indexOf(v) === j) }; });
  const viewSettingsRender = () => { META.settings.po.tiers = tiers; router(); };
  const group = (g) => $$(`[data-grp="${g}"]:checked`, view).map((c) => c.value).concat(['admin']).filter((v, j, a) => a.indexOf(v) === j);
  $('#save').onclick = async () => { readTiers(); try { await tryAct(() => api('inventory/settings', { method: 'PUT', body: { pr: { approvers: group('pr') }, adj: { requireAboveQty: $('#adj-q').value, approvers: group('adj') }, po: { tiers }, landedCostPct: $('#lc').value } }), 'Approval limits saved'); } catch { /* shown */ } META = null; router(); };
}
