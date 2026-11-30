// Design & Costing module UI. Registered into the main SPA by app.js (shares its helpers, shell and router).
let $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router;
let META = null;

export function registerDesign(SC) {
  ({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router } = SC);
  return {
    nav: [
      ['d-dashboard', 'Dashboard', 'dash'],
      ['d-projects', 'Design Projects', 'enq'],
      ['d-pdf', 'PDF Import & Extraction', 'clip'],
      ['d-copy', 'Copy-Paste Data', 'copy'],
      ['d-entry', 'Engineering Data Entry', 'edit'],
      ['d-library', 'Component Library', 'building'],
      ['d-cost', 'Costing & Price Sheet', 'crm'],
      ['d-bom', 'Bill of Materials', 'logs'],
      ['d-docs', 'Drawings & QAP', 'tpl'],
      ['d-approvals', 'Approval Centre', 'check'],
      ['d-reports', 'Reports', 'dash'],
      ['d-settings', 'Settings', 'settings'],
    ],
    routes: {
      'd-dashboard': viewDashboard, 'd-projects': viewProjects, 'd-pdf': (v, q) => projectScoped(v, q, 'pdf', 'PDF Import & Extraction', 'Upload the legacy design software PDF; text layer first, OCR for scans, then field mapping with page references.'),
      'd-copy': (v, q) => projectScoped(v, q, 'copy', 'Copy-Paste Data', 'Digital Copy-Paste sheet: extracted values to verify plus fields the legacy software never produces.'),
      'd-entry': (v, q) => projectScoped(v, q, 'entry', 'Engineering Data Entry', 'Verified values flow in from Copy-Paste. Blue cells are inputs, yellow cells are calculated.'),
      'd-cost': (v, q) => projectScoped(v, q, 'costing', 'Costing & Price Sheet', 'Weights × material rates, then the configured cost components – reproduces the Price Sheet.'),
      'd-bom': (v, q) => projectScoped(v, q, 'bom', 'Bill of Materials', 'Generated from verified engineering data. Never released without approval.'),
      'd-docs': (v, q) => projectScoped(v, q, 'drawings', 'Drawings & QAP', 'Customer and internal drawings, QAP documents, revisions and approvals.'),
      'd-library': viewLibrary, 'd-approvals': viewApprovals, 'd-reports': viewReports, 'd-settings': viewSettings,
    },
    detail: { 'd-projects': viewProject },
  };
}

async function meta(force) { if (!META || force) META = await api('design/meta'); return META; }
const canDo = (perm) => META?.permissions?.includes(perm);

// ---------- formatting ----------
const inr = (n) => (n == null || isNaN(n) ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`);
const num = (v, d = 2) => (v == null || v === '' || isNaN(v) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d }));
function statusColor(s) {
  if (/Ready for|Approved|Completed/.test(s)) return 'green';
  if (/Rejected/.test(s)) return 'red';
  if (/On Hold|New Design/.test(s)) return 'grey';
  if (/Pending|Awaiting|Review|Required/.test(s)) return 'amber';
  return 'blue';
}
const sPill = (s) => pill(s, statusColor(s));
const wfPill = (w) => pill(w, w === 'B' ? 'violet' : w === 'A2' ? 'navy' : 'blue');
const apPill = (st) => pill(st || 'Draft', { Approved: 'green', Pending: 'amber', Rejected: 'red', 'Changes Requested': 'red', Draft: 'grey' }[st || 'Draft']);
const confPill = (c) => (c ? pill(c, { High: 'green', Medium: 'amber', Low: 'red' }[c]) : '');
const ITEM_LABEL = { extraction: 'PDF extraction verification', engineering: 'Engineering data & calculations', costing: 'Costing', bom: 'Bill of Materials', drawing: 'Drawing', qap: 'QAP', customer_drawing: 'Customer drawing', customer_spec: 'Customer specification' };

function fileToB64(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
}

// ======================================================================
// Dashboard
// ======================================================================
async function viewDashboard(view) {
  await meta();
  const d = await api('design/dashboard');
  const k = d.kpis;
  const cell = (l, v, s, href, red) => `<div class="kpi" ${href ? `data-href="${href}"` : ''}><div class="k-label">${l}</div><div class="k-val">${v}</div><div class="k-sub ${red ? 'red' : ''}">${s}</div></div>`;
  view.innerHTML = `
  <div class="page-head"><div><h2>Design &amp; Costing</h2><p>Legacy design PDF → verified engineering data → costing → BOM, with two separate handoffs: Sales quotation and Production.</p></div><span class="spacer"></span>
    ${canDo('project.create') ? `<button class="btn black lg" id="new-proj">${icon('plus')} New Design Project</button>` : ''}</div>
  <div class="kpis kpi-strip" style="grid-template-columns:repeat(5,minmax(0,1fr))!important;margin-bottom:0;border-bottom-left-radius:0;border-bottom-right-radius:0">
    ${cell('Total Design Projects', k.total, 'All workflows', '#/d-projects')}
    ${cell('New Designs Received', k.newDesigns, 'Last 7 days', '#/d-projects')}
    ${cell('Awaiting Engineering Review', k.awaitingReview, 'Review, extraction, missing info', '#/d-projects')}
    ${cell('Awaiting Costing', k.awaitingCosting, 'Data entry / costing in progress', '#/d-projects')}
    ${cell('Costing Completed', k.costingDone, 'Approved price sheets', '#/d-reports')}
  </div>
  <div class="kpis kpi-strip" style="grid-template-columns:repeat(4,minmax(0,1fr))!important;border-top:none;border-top-left-radius:0;border-top-right-radius:0">
    ${cell('Pending Engineering Approvals', k.pendingApprovals, k.pendingApprovals ? 'Waiting for Design Manager' : 'Nothing waiting', '#/d-approvals', k.pendingApprovals)}
    ${cell('Ready for Sales Quotation', k.readyForQuote, 'Handed to Sales', '#/d-projects?status=Ready%20for%20Sales%20Quotation')}
    ${cell('Awaiting Sales Order', k.awaitingSO, 'Quotation with customer', '#/d-projects?status=Awaiting%20Sales%20Order')}
    ${cell('BOMs Ready for Production', k.bomsReady, 'Procurement / production handoff', '#/d-projects?status=Ready%20for%20Procurement%20%2F%20Production%20Handoff')}
  </div>
  <div class="grid g-dash">
    <div class="card"><div class="card-head"><h3>Recent design activity</h3><span class="spacer"></span><a class="small" href="#/d-projects">All projects →</a></div><div class="card-body flush">${projectTable(d.recent)}</div></div>
    <div class="card" style="align-self:start"><div class="card-head"><h3>Audit trail</h3></div><ul class="feed" style="max-height:560px;overflow-y:auto">${d.activity.map((a) => `<li><span class="ic ${a.by.startsWith('Extraction') ? '' : 'user'}">${icon(a.action.startsWith('approval') ? 'check' : a.action.startsWith('pdf') ? 'clip' : a.action.startsWith('handoff') ? 'send' : 'edit')}</span><div><div class="msg">${esc(a.detail)}</div><div class="meta">${ago(a.at)} · ${esc(a.by)}${a.projectId ? ` · <a href="#/d-projects/${a.projectId}">${a.projectId}</a>` : ''}</div></div></li>`).join('')}</ul></div>
  </div>`;
  $$('[data-href]', view).forEach((c) => (c.onclick = () => (location.hash = c.dataset.href)));
  bindProjRows(view);
  if ($('#new-proj')) $('#new-proj').onclick = newProjectModal;
}

function projectTable(rows) {
  if (!rows.length) return empty('No design projects yet.', 'enq');
  return `<div class="table-wrap"><table class="t"><thead><tr><th>Project / Enquiry</th><th>Customer</th><th>Product</th><th>Workflow</th><th>Design Status</th><th>Engineer</th><th>Last Updated</th><th>Next Action</th></tr></thead><tbody>
  ${rows.map((r) => `<tr class="click" data-proj="${r.id}"><td class="nowrap"><div class="mono">${r.id}</div><div class="sub">${esc(r.enquiryNo || '—')}${r.salesOrderNo ? ` · ${esc(r.salesOrderNo)}` : ''}</div></td><td><div class="primary-text">${esc(r.customer)}</div></td><td><div>${esc(r.productType)}</div><div class="sub">${esc(r.size || '')}${r.quantity ? ` · ${r.quantity} Nos` : ''}</div></td><td>${wfPill(r.workflow)}</td><td>${sPill(r.status)}</td><td class="nowrap">${esc(r.engineer || '—')}</td><td class="nowrap small">${ago(r.updatedAt)}</td><td class="small">${esc(r.nextAction)}</td></tr>`).join('')}</tbody></table></div>`;
}
const bindProjRows = (el) => $$('[data-proj]', el).forEach((tr) => (tr.onclick = () => (location.hash = `#/d-projects/${tr.dataset.proj}`)));

// ======================================================================
// Projects list + create
// ======================================================================
async function viewProjects(view, q) {
  await meta();
  const rows = await api(`design/projects?${q}`);
  const opt = (v, l, sel) => `<option value="${esc(v)}" ${sel === v ? 'selected' : ''}>${esc(l)}</option>`;
  view.innerHTML = `
  <div class="page-head"><div><h2>Design Projects</h2><p>Every design activity belongs to a project – created manually or from a Sales enquiry.</p></div><span class="spacer"></span>${canDo('project.create') ? `<button class="btn black lg" id="new-proj">${icon('plus')} New Design Project</button>` : ''}</div>
  <div class="toolbar">
    <div class="search-box">${icon('search')}<input class="input" id="f-q" placeholder="Search project, enquiry, customer, SO…" value="${esc(q.get('q') || '')}" style="width:300px"></div>
    <select class="input" id="f-st"><option value="">All statuses</option>${META.statuses.map((s) => opt(s, s, q.get('status'))).join('')}</select>
    <select class="input" id="f-wf"><option value="">All workflows</option>${Object.entries(META.workflows).map(([k, w]) => opt(k, w.name, q.get('workflow'))).join('')}</select>
    <select class="input" id="f-en"><option value="">All engineers</option>${opt('me', 'Assigned to me', q.get('engineer'))}${META.engineers.map((e) => opt(e.id, e.name, q.get('engineer'))).join('')}</select>
  </div>
  <div class="card"><div class="card-body flush">${projectTable(rows)}</div></div>`;
  const apply = () => { const p = new URLSearchParams(); [['q', '#f-q'], ['status', '#f-st'], ['workflow', '#f-wf'], ['engineer', '#f-en']].forEach(([k, s]) => $(s).value && p.set(k, $(s).value)); location.hash = `#/d-projects${p.toString() ? '?' + p : ''}`; };
  ['#f-st', '#f-wf', '#f-en'].forEach((s) => ($(s).onchange = apply));
  $('#f-q').onkeydown = (e) => e.key === 'Enter' && apply();
  bindProjRows(view);
  if ($('#new-proj')) $('#new-proj').onclick = newProjectModal;
}

async function newProjectModal(prefill = {}) {
  await meta();
  const enqs = (await api('enquiries')).filter((e) => !['Irrelevant', 'Duplicate'].includes(e.status));
  const existing = new Set((await api('design/projects')).map((p) => p.enquiryNo));
  const m = modal({
    title: 'New Design Project', wide: true,
    body: `<div class="tabs"><button class="active" data-src="enq">From a Sales enquiry</button><button data-src="manual">Manual</button></div>
    <div data-pane="enq" class="stack">
      <div><label class="f">Enquiry</label><select class="input" id="np-enq"><option value="">Choose an enquiry…</option>${enqs.map((e) => `<option value="${e.id}" ${existing.has(e.id) ? 'disabled' : ''} ${prefill.enquiryId === e.id ? 'selected' : ''}>${e.id} · ${esc(e.company || e.customer || e.email)} · ${esc(e.product)}${existing.has(e.id) ? ' (project exists)' : ''}</option>`).join('')}</select><div class="hint">Customer, size, quantity, product, salesperson and enquiry no. are copied from the enquiry. Optional – the module works without Sales.</div></div>
    </div>
    <div data-pane="manual" class="hidden"><div class="form-grid">
      <div><label class="f">Customer *</label><input class="input" id="np-cust"></div><div><label class="f">Customer reference no.</label><input class="input" id="np-ref"></div>
      <div><label class="f">Enquiry number</label><input class="input" id="np-enqno"></div><div><label class="f">Existing sales order no. (optional)</label><input class="input" id="np-so"><div class="hint">Starts the post-order workflow (B) directly.</div></div>
      <div><label class="f">Product / expansion joint type</label><select class="input" id="np-type">${['Single Axial Bellows', 'Universal Expansion Joint', 'Hinged Expansion Joint', 'Gimbal Expansion Joint', 'Pressure Balanced Expansion Joint', 'Tied Universal', 'Rectangular Expansion Joint', 'Other'].map((t) => `<option>${t}</option>`).join('')}</select></div>
      <div><label class="f">Size / nominal diameter</label><input class="input" id="np-size" placeholder="e.g. 300 NB"></div>
      <div class="full"><label class="f">Product description</label><input class="input" id="np-desc"></div>
      <div><label class="f">Overall quantity</label><input class="input" type="number" min="1" id="np-qty" value="1"></div>
      <div class="row" style="gap:18px;align-self:end"><label class="row"><input type="checkbox" id="np-drg"> Customer drawing available</label><label class="row"><input type="checkbox" id="np-spec"> Technical spec available</label></div>
    </div></div>
    <div class="form-grid" style="margin-top:14px">
      <div><label class="f">Design workflow</label><select class="input" id="np-wf"><option value="">Auto (A1 if customer drawing, else A2)</option><option value="A1">${esc(META.workflows.A1.name)}</option><option value="A2">${esc(META.workflows.A2.name)}</option></select></div>
      <div><label class="f">Assigned design engineer</label><select class="input" id="np-eng"><option value="">Unassigned</option>${META.engineers.map((e) => `<option value="${e.id}">${esc(e.name)} (${esc(META.roles[e.role])})</option>`).join('')}</select></div>
      <div><label class="f">Target completion date</label><input class="input" type="date" id="np-date"></div>
      <div><label class="f">Assigned salesperson</label><select class="input" id="np-sp"><option value="">—</option>${META.salespersons.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
    </div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="np-ok">Create project</button>',
  });
  let src = 'enq';
  $$('[data-src]', m.el).forEach((b) => (b.onclick = () => { src = b.dataset.src; $$('[data-src]', m.el).forEach((x) => x.classList.toggle('active', x === b)); $$('[data-pane]', m.el).forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== src)); }));
  $('#np-ok', m.el).onclick = async () => {
    const common = { workflow: $('#np-wf', m.el).value || undefined, engineerId: $('#np-eng', m.el).value || undefined, targetDate: $('#np-date', m.el).value || undefined, salespersonId: $('#np-sp', m.el).value || undefined };
    let b;
    if (src === 'enq') { if (!$('#np-enq', m.el).value) return toast('Choose an enquiry', true); b = { enquiryId: $('#np-enq', m.el).value, ...common }; }
    else b = { customer: $('#np-cust', m.el).value.trim(), customerRef: $('#np-ref', m.el).value, enquiryNo: $('#np-enqno', m.el).value, salesOrderNo: $('#np-so', m.el).value.trim(), productType: $('#np-type', m.el).value, size: $('#np-size', m.el).value, description: $('#np-desc', m.el).value, quantity: $('#np-qty', m.el).value, customerDrawing: $('#np-drg', m.el).checked, customerSpec: $('#np-spec', m.el).checked, ...common };
    const p = await tryAct(() => api('design/projects', { body: b }), 'Design project created');
    m.close();
    location.hash = `#/d-projects/${p.id}`;
  };
}
export const openNewDesignProject = newProjectModal;

// ======================================================================
// Project-scoped global pages (pick a project, then the same editor as the project tab)
// ======================================================================
async function projectScoped(view, q, tab, title, sub) {
  await meta();
  const list = await api('design/projects');
  const sel = q.get('p') || state.lastDesignProject || list[0]?.id;
  view.innerHTML = `<div class="page-head"><div><h2>${title}</h2><p>${sub}</p></div><span class="spacer"></span>
    <div><label class="f">Design project</label><select class="input" id="ps" style="min-width:340px">${list.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${p.id} · ${esc(p.customer)} · ${esc(p.status)}</option>`).join('')}</select></div></div>
    <div id="ps-body"></div>`;
  $('#ps').onchange = () => (location.hash = `#/${location.hash.slice(2).split('?')[0]}?p=${$('#ps').value}`);
  if (!sel) { $('#ps-body').innerHTML = `<div class="card">${empty('Create a design project first.', 'enq')}</div>`; return; }
  state.lastDesignProject = sel;
  const p = await api(`design/projects/${sel}`);
  $('#ps-body').innerHTML = `<div class="row small" style="margin-bottom:12px">${wfPill(p.workflow)} ${sPill(p.status)} <span class="muted">Next: ${esc(p.nextAction)}</span><span class="spacer"></span><a href="#/d-projects/${p.id}?tab=${tab}">Open full project →</a></div><div id="tab-body"></div>`;
  await TABS[tab].render($('#tab-body'), p, () => projectScoped(view, new URLSearchParams(`p=${sel}`), tab, title, sub));
}

// ======================================================================
// Project detail
// ======================================================================
const TABS = {
  overview: { label: 'Overview', render: tabOverview },
  inputs: { label: 'Customer Inputs', render: tabInputs },
  pdf: { label: 'PDF Documents', render: tabPdf },
  copy: { label: 'Copy-Paste Data', render: tabCopy },
  entry: { label: 'Engineering Data Entry', render: tabEntry },
  calc: { label: 'Calculations', render: tabCalc },
  costing: { label: 'Costing', render: tabCosting },
  drawings: { label: 'Drawings', render: (el, p, re) => tabDocs(el, p, re, 'drawing') },
  qap: { label: 'QAP', render: (el, p, re) => tabDocs(el, p, re, 'qap') },
  bom: { label: 'BOM', render: tabBom },
  approvals: { label: 'Approvals', render: tabApprovals },
  activity: { label: 'Activity History', render: tabActivity },
};

async function viewProject(view, id, q) {
  await meta();
  const tab = q?.get('tab') || 'overview';
  const p = await api(`design/projects/${encodeURIComponent(id)}`);
  state.lastDesignProject = p.id;
  const ready = p.checklist;
  const pend = Object.entries(p.approvals).filter(([, a]) => a.status === 'Pending').length + p.documents.filter((d) => d.status === 'Pending').length;
  view.innerHTML = `
  <div class="row small" style="margin-bottom:10px"><a href="#/d-projects">← Design projects</a></div>
  <div class="enq-head">
    <div class="row wrap"><span class="id">${p.id}</span>${wfPill(p.workflow)}${sPill(p.status)}${pend ? pill(`${pend} awaiting approval`, 'amber') : ''}<span class="spacer"></span><span class="xs muted">Created ${fmtDate(p.createdAt)} · updated ${ago(p.updatedAt)}</span></div>
    <h2>${esc(p.customer)}</h2>
    <div class="muted">${esc(p.productType)}${p.size ? ` · ${esc(p.size)}` : ''} · ${p.quantity} Nos${p.enquiryNo ? ` · Enquiry ${p.enquiryId ? `<a href="#/enquiries/${esc(p.enquiryId)}">${esc(p.enquiryNo)}</a>` : esc(p.enquiryNo)}` : ''}${p.salesOrderNo ? ` · <strong>SO ${esc(p.salesOrderNo)}</strong>` : ''} · Engineer: ${esc(p.engineerName || 'Unassigned')}</div>
    <div class="wf-steps">${ready.map((s, i) => `<div class="wf-step ${s.done ? 'done' : ''} ${!s.done && ready.slice(0, i).every((x) => x.done || x.optional) && !s.optional ? 'cur' : ''} ${s.optional ? 'opt' : ''}" title="${esc(s.label)}${s.optional ? ' (optional)' : ''}"><span class="dot">${s.done ? '✓' : i + 1}</span><span class="lbl">${esc(s.label)}</span></div>`).join('')}</div>
    <div class="actions">${projectActions(p)}</div>
  </div>
  <div class="tabs proj-tabs">${Object.entries(TABS).map(([k, t]) => `<button class="${k === tab ? 'active' : ''}" data-tab="${k}">${t.label}</button>`).join('')}</div>
  <div id="tab-body"></div>`;
  $$('[data-tab]', view).forEach((b) => (b.onclick = () => (location.hash = `#/d-projects/${p.id}?tab=${b.dataset.tab}`)));
  bindProjectActions(view, p);
  await TABS[tab].render($('#tab-body'), p, () => router());
}

function projectActions(p) {
  const a = [];
  if (canDo('project.edit') && !p.inputsReviewedAt && p.workflow !== 'B') a.push(`<button class="btn" data-pa="inputs">${icon('check')} Mark customer inputs reviewed</button>`);
  const readyA = p.checklist.every((s) => s.done || s.optional || s.key === 'ready');
  const readyB = p.checklist.every((s) => s.done || s.key === 'handoff');
  if (p.workflow !== 'B' && canDo('handoff.sales') && !p.salesHandoff && readyA) a.push(`<button class="btn black" data-pa="handoff-sales">${icon('send')} Ready for Sales Quotation → hand off</button>`);
  if (p.status === 'Ready for Sales Quotation' && ['salesperson', 'admin', 'design_manager'].includes(state.user.role)) a.push(`<button class="btn" data-pa="ack">${icon('check')} Sales: acknowledge handoff</button>`);
  if (p.workflow !== 'B' && canDo('so.link')) a.push(`<button class="btn" data-pa="so">${icon('plus')} Link Sales Order</button>`);
  if (p.workflow === 'B' && canDo('project.edit')) a.push(`<button class="btn" data-pa="final">${icon('edit')} Record final design verification</button>`);
  if (p.workflow === 'B' && canDo('handoff.production') && p.status !== 'Ready for Procurement / Production Handoff' && readyB) a.push(`<button class="btn black" data-pa="handoff-prod">${icon('send')} Ready for Procurement / Production → hand off</button>`);
  if (canDo('project.edit')) a.push(`<select class="input sm" data-pa="status" style="width:auto;height:36px"><option value="">Set status…</option>${META.statuses.map((s) => `<option>${esc(s)}</option>`).join('')}</select>`);
  if (canDo('project.assign')) a.push(`<select class="input sm" data-pa="engineer" style="width:auto;height:36px"><option value="">Assign engineer…</option>${META.engineers.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select>`);
  return a.join('') || '<span class="muted small">Read-only for your role.</span>';
}

function bindProjectActions(view, p) {
  const go = async (fn, msg) => { await tryAct(fn, msg); router(); };
  $$('[data-pa]', view).forEach((b) => {
    const k = b.dataset.pa;
    if (b.tagName === 'SELECT') {
      b.onchange = async () => {
        if (!b.value) return;
        if (k === 'status') {
          const m = modal({ title: `Set status: ${b.value}`, body: '<label class="f">Note</label><input class="input" id="sn" placeholder="Why? (recorded in status history)">', foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Set status</button>' });
          $('#ok', m.el).onclick = async () => { m.close(); await go(() => api(`design/projects/${p.id}`, { method: 'PATCH', body: { status: b.value, note: $('#sn', m.el).value } }), 'Status updated'); };
        } else await go(() => api(`design/projects/${p.id}`, { method: 'PATCH', body: { engineerId: b.value } }), 'Engineer assigned');
      };
      return;
    }
    b.onclick = async () => {
      if (k === 'inputs') return go(() => api(`design/projects/${p.id}`, { method: 'PATCH', body: { inputsReviewed: true } }), 'Customer inputs reviewed');
      if (k === 'handoff-sales') { if (await confirmBox('Hand off to Sales', `Mark <strong>${p.id}</strong> Ready for Sales Quotation? The approved costing (rev ${p.revisions.costing}) and approved drawings/QAP go to Sales. No quotation or email is sent from Design.`, 'Hand off')) go(() => api(`design/projects/${p.id}/handoff/sales`, { method: 'POST' }), 'Handed off to Sales'); return; }
      if (k === 'ack') return go(() => api(`design/projects/${p.id}/handoff/ack`, { method: 'POST' }), 'Handoff acknowledged – awaiting sales order');
      if (k === 'handoff-prod') { if (await confirmBox('Release to procurement / production', `Mark <strong>${p.id}</strong> Ready for Procurement / Production Handoff with the approved BOM rev ${p.revisions.bom}? Nothing is ordered or issued automatically.`, 'Release')) go(() => api(`design/projects/${p.id}/handoff/production`, { method: 'POST' }), 'Released for procurement / production'); return; }
      if (k === 'so') {
        const m = modal({ title: 'Link sales order', body: `<p class="small muted" style="margin-top:0">Starts the post-order workflow (B): final design verification, final drawing & QAP, final BOM, production handoff. Enquiry-stage records are kept.</p><label class="f">Sales order number *</label><input class="input mono" id="so" placeholder="SO-2611-0xx">`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Link sales order</button>' });
        $('#ok', m.el).onclick = async () => { m.close(); await go(() => api(`design/projects/${p.id}/sales-order`, { body: { salesOrderNo: $('#so', m.el).value } }), 'Sales order linked'); };
        return;
      }
      if (k === 'final') {
        const m = modal({ title: 'Final design verification', body: `<p class="small muted" style="margin-top:0">Review the enquiry-stage design and costing against the purchase order. Record any changes (they're kept in the project history).</p><label class="f">Changes / corrections (leave empty if none)</label><textarea class="input" id="ch" rows="4"></textarea>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Record verification</button>' });
        $('#ok', m.el).onclick = async () => { m.close(); await go(() => api(`design/projects/${p.id}/final-review`, { body: { changes: $('#ch', m.el).value } }), 'Final verification recorded'); };
      }
    };
  });
}

// ---------- approval box (used on several tabs) ----------
function approvalBox(p, item) {
  const a = p.approvals[item] || { status: 'Draft', history: [] };
  const rev = p.revisions[item] ?? 0;
  const last = a.history?.at(-1);
  const btns = [];
  if (['Draft', 'Rejected', undefined].includes(a.status) && canDo('approval.request')) btns.push(`<button class="btn black sm" data-ap="request" data-item="${item}">Submit for approval</button>`);
  if (a.status === 'Pending' && canDo('approval.request')) btns.push(`<button class="btn sm" data-ap="withdraw" data-item="${item}">Withdraw</button>`);
  if (a.status === 'Pending' && canDo('approval.decide')) btns.push(`<button class="btn black sm" data-ap="Approved" data-item="${item}">${icon('check')} Approve</button><button class="btn sm" data-ap="Changes Requested" data-item="${item}">Request changes</button><button class="btn danger sm" data-ap="Rejected" data-item="${item}">Reject</button>`);
  if (a.status === 'Approved' && canDo('approval.request') && item !== 'extraction') btns.push(`<button class="btn sm" data-ap="revise" data-item="${item}">${icon('refresh')} New revision</button>`);
  return `<div class="ap-box ${a.status === 'Approved' ? 'ok' : a.status === 'Pending' ? 'wait' : ''}"><div><div class="row"><strong>${ITEM_LABEL[item]}</strong>${apPill(a.status)}<span class="xs muted">rev ${rev}</span></div>
    <div class="xs muted" style="margin-top:3px">${last ? `${esc(last.decision)} by ${esc(last.by)} · ${fmtShort(last.at)}${last.comment ? ` – “${esc(last.comment)}”` : ''}` : 'Not yet submitted'}${a.status === 'Approved' ? ' · locked against changes' : ''}</div></div><span class="spacer"></span><div class="row">${btns.join('')}</div></div>`;
}
function bindApproval(el, p, rerender) {
  $$('[data-ap]', el).forEach((b) => (b.onclick = async () => {
    const item = b.dataset.item, act = b.dataset.ap;
    if (act === 'request') { await tryAct(() => api(`design/projects/${p.id}/approvals/${item}/request`, { body: {} }), 'Submitted for approval'); return rerender(); }
    if (act === 'withdraw') { await tryAct(() => api(`design/projects/${p.id}/approvals/${item}/withdraw`, { body: {} }), 'Withdrawn'); return rerender(); }
    if (act === 'revise') {
      const m = modal({ title: `New revision – ${ITEM_LABEL[item]}`, body: `<p class="small muted" style="margin-top:0">The approved rev ${p.revisions[item]} is kept as a snapshot. A new draft revision opens for editing and needs approval again.</p><label class="f">Reason *</label><input class="input" id="rs">`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Start revision</button>' });
      $('#ok', m.el).onclick = async () => { m.close(); await tryAct(() => api(`design/projects/${p.id}/approvals/${item}/revise`, { body: { reason: $('#rs', m.el).value } }), 'New revision started'); rerender(); };
      return;
    }
    const m = modal({ title: `${act} – ${ITEM_LABEL[item]}`, body: `<label class="f">Comment ${act === 'Approved' ? '(optional)' : '*'}</label><textarea class="input" id="cm" rows="3"></textarea>`, foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn ${act === 'Rejected' ? 'danger' : 'black'}" id="ok">${esc(act)}</button>` });
    $('#ok', m.el).onclick = async () => { m.close(); await tryAct(() => api(`design/projects/${p.id}/approvals/${item}/decide`, { body: { decision: act, comment: $('#cm', m.el).value } }), act); rerender(); };
  }));
}

// ---------- tabs ----------
async function tabOverview(el, p) {
  el.innerHTML = `<div class="grid g-main" style="align-items:start"><div class="stack">
    <div class="card"><div class="card-head"><h3>Project</h3></div><div class="card-body"><dl class="kv">
      <dt>Design project</dt><dd class="mono">${p.id}</dd><dt>Workflow</dt><dd>${esc(META.workflows[p.workflow].name)}</dd><dt>Enquiry no.</dt><dd>${esc(p.enquiryNo || '—')}</dd><dt>Customer ref.</dt><dd>${esc(p.customerRef || '—')}</dd>
      <dt>Product</dt><dd>${esc(p.productType)}${p.description ? ` – ${esc(p.description)}` : ''}</dd><dt>Size / qty</dt><dd>${esc(p.size || '—')} · ${p.quantity} Nos</dd>
      <dt>Customer drawing</dt><dd>${p.customerDrawing ? 'Yes' : 'No'}</dd><dt>Technical spec</dt><dd>${p.customerSpec ? 'Yes' : 'No'}</dd><dt>Sales order</dt><dd>${esc(p.salesOrderNo || '—')}</dd>
      <dt>Engineer</dt><dd>${esc(p.engineerName || '—')}</dd><dt>Salesperson</dt><dd>${esc(p.salespersonName || '—')}</dd><dt>Target date</dt><dd>${p.targetDate ? fmtDate(p.targetDate).split(',')[0] : '—'}</dd></dl></div></div>
    ${p.salesHandoff ? `<div class="banner green">${icon('send')}<div><strong>Handed to Sales</strong> ${fmtDate(p.salesHandoff.at)} by ${esc(p.salesHandoff.by)} – ${inr(p.salesHandoff.unitPrice)} per unit × ${p.quantity} = <strong>${inr(p.salesHandoff.total)}</strong> (costing rev ${p.salesHandoff.costingRev}). ${esc(p.salesHandoff.documents.join(', '))}</div></div>` : ''}
    ${p.productionHandoff ? `<div class="banner green">${icon('send')}<div><strong>Released for procurement / production</strong> ${fmtDate(p.productionHandoff.at)} by ${esc(p.productionHandoff.by)} – BOM rev ${p.productionHandoff.bomRev}, SO ${esc(p.productionHandoff.salesOrderNo)}. Procurement and production run in their own modules.</div></div>` : ''}
    ${p.changes.length ? `<div class="card"><div class="card-head"><h3>Recorded design changes</h3></div><ul class="timeline">${p.changes.map((c) => `<li class="user"><div>${esc(c.text)}</div><div class="meta">${fmtShort(c.at)} · ${esc(c.by)}</div></li>`).join('')}</ul></div>` : ''}
    <div class="card"><div class="card-head"><h3>Key results</h3></div><div class="card-body"><div class="grid g-3">
      <div><label class="f">Overall length</label><div class="big">${p.calc?.oal != null ? `${num(p.calc.oal, 1)} mm` : '—'}</div></div>
      <div><label class="f">Assembly weight</label><div class="big">${p.calc ? `${num(p.calc.totalWeight)} kg` : '—'}</div></div>
      <div><label class="f">Final price / unit</label><div class="big">${inr(p.costing?.result?.finalPrice)}</div></div></div></div></div>
  </div><div class="stack">
    <div class="card"><div class="card-head"><h3>Workflow checklist</h3></div><ul class="timeline">${p.checklist.map((s) => `<li class="${s.done ? '' : 'todo'}"><div>${s.done ? '✓ ' : ''}${esc(s.label)}${s.optional ? ' <span class="xs muted">(optional for A1)</span>' : ''}</div></li>`).join('')}</ul></div>
    <div class="card"><div class="card-head"><h3>Status timeline</h3></div><ul class="timeline">${p.statusHistory.slice().reverse().map((h) => `<li><div><strong>${esc(h.to)}</strong></div><div class="meta">${fmtShort(h.at)} · ${esc(h.by)}${h.note ? ` · ${esc(h.note)}` : ''}</div></li>`).join('')}</ul></div>
  </div></div>`;
}

async function tabInputs(el, p, rerender) {
  const ed = canDo('project.edit');
  const custDocs = p.documents.filter((d) => d.type.startsWith('customer'));
  el.innerHTML = `<div class="grid g-main" style="align-items:start">
  <div class="card"><div class="card-head"><h3>Customer inputs</h3><span class="spacer"></span>${ed ? '<button class="btn black sm" id="save-in">Save</button>' : ''}</div><div class="card-body"><div class="form-grid">
    <div><label class="f">Customer</label><input class="input" id="i-customer" value="${esc(p.customer)}" ${ed ? '' : 'disabled'}></div>
    <div><label class="f">Customer reference no.</label><input class="input" id="i-customerRef" value="${esc(p.customerRef)}" ${ed ? '' : 'disabled'}></div>
    <div><label class="f">Enquiry number</label><input class="input" id="i-enquiryNo" value="${esc(p.enquiryNo)}" ${ed ? '' : 'disabled'}></div>
    <div><label class="f">Product / expansion joint type</label><input class="input" id="i-productType" value="${esc(p.productType)}" ${ed ? '' : 'disabled'}></div>
    <div class="full"><label class="f">Product description</label><input class="input" id="i-description" value="${esc(p.description)}" ${ed ? '' : 'disabled'}></div>
    <div><label class="f">Size / nominal diameter</label><input class="input" id="i-size" value="${esc(p.size)}" ${ed ? '' : 'disabled'}></div>
    <div><label class="f">Overall quantity</label><input class="input" type="number" id="i-quantity" value="${p.quantity}" ${ed ? '' : 'disabled'}></div>
    <div><label class="f">Target completion</label><input class="input" type="date" id="i-targetDate" value="${esc(p.targetDate || '')}" ${ed ? '' : 'disabled'}></div>
    <div><label class="f">Workflow</label><select class="input" id="i-workflow" ${ed && !p.salesOrderNo ? '' : 'disabled'}>${['A1', 'A2', 'B'].map((w) => `<option value="${w}" ${p.workflow === w ? 'selected' : ''} ${w === 'B' ? 'disabled' : ''}>${esc(META.workflows[w].name)}</option>`).join('')}</select></div>
    <div class="row" style="gap:18px"><label class="row"><input type="checkbox" id="i-customerDrawing" ${p.customerDrawing ? 'checked' : ''} ${ed ? '' : 'disabled'}> Customer drawing available</label><label class="row"><input type="checkbox" id="i-customerSpec" ${p.customerSpec ? 'checked' : ''} ${ed ? '' : 'disabled'}> Technical spec available</label></div>
  </div>${p.inputsReviewedAt ? `<div class="banner green" style="margin:14px 0 0">${icon('check')}<div>Inputs reviewed by ${esc(p.inputsReviewedBy)} · ${fmtShort(p.inputsReviewedAt)}</div></div>` : ''}</div></div>
  <div class="stack"><div class="card"><div class="card-head"><h3>Customer documents</h3></div><div class="card-body">${docList(p, custDocs)}
    ${canDo('docs.upload') ? `<div class="upload-inline"><select class="input sm" id="cd-type" style="width:auto"><option value="customer_drawing">Customer drawing</option><option value="customer_spec">Technical specification</option></select><input class="input sm" id="cd-no" placeholder="Drawing / doc no." style="width:150px"><input type="file" id="cd-file"><button class="btn sm black" id="cd-up">Upload</button></div>` : ''}</div></div>
    ${p.enquiry ? `<div class="card"><div class="card-body small">Linked Sales enquiry <a href="#/enquiries/${esc(p.enquiry.id)}">${esc(p.enquiry.id)}</a> · ${esc(p.enquiry.status)}</div></div>` : ''}</div></div>`;
  if ($('#save-in')) $('#save-in').onclick = async () => {
    const b = {};
    for (const k of ['customer', 'customerRef', 'enquiryNo', 'productType', 'description', 'size', 'quantity', 'targetDate', 'workflow']) b[k] = $('#i-' + k).value;
    b.customerDrawing = $('#i-customerDrawing').checked; b.customerSpec = $('#i-customerSpec').checked;
    if (b.workflow === p.workflow) delete b.workflow;
    await tryAct(() => api(`design/projects/${p.id}`, { method: 'PATCH', body: b }), 'Saved');
    rerender();
  };
  bindDocActions(el, p, rerender);
  if ($('#cd-up')) $('#cd-up').onclick = async () => {
    const f = $('#cd-file').files[0];
    if (!f) return toast('Choose a file', true);
    await tryAct(async () => api(`design/projects/${p.id}/documents`, { body: { type: $('#cd-type').value, number: $('#cd-no').value, filename: f.name, mime: f.type, data: await fileToB64(f) } }), 'Uploaded');
    rerender();
  };
}

// ---- PDF documents / extraction ----
async function tabPdf(el, p, rerender) {
  const selId = state.selPdf && p.pdfs.some((x) => x.id === state.selPdf) ? state.selPdf : p.pdfs.at(-1)?.id;
  const sel = p.pdfs.find((x) => x.id === selId);
  const defs = META.fieldDefs.filter((d) => d.group === 'legacy' && d.active);
  el.innerHTML = `
  ${canDo('pdf.upload') ? `<div class="dropzone" id="dz">${icon('clip')}<div><strong>Drop the legacy design PDF – or screenshots of it – here</strong> or <label class="link">browse<input type="file" id="dz-in" accept="application/pdf,image/png,image/jpeg,image/webp" multiple hidden></label></div><div class="xs muted">Screenshots dropped together are treated as the pages of one report, in file-name order.</div><div class="xs muted">Native text extraction first · OCR (${META.ocr ? 'tesseract available' : 'not installed'}) for scanned pages · ${META.ai.enabled ? `AI assist (${esc(META.ai.model)}) only for fields rules can't find` : 'AI assist off (no API key) – rules only'}</div>
    <div class="row" style="margin-top:8px">${META.samples.map((s) => `<button class="btn sm" data-sample="${esc(s)}">${s.endsWith('.pdf') ? 'Demo PDF' : 'Demo screenshots'}: ${esc(s)}</button>`).join('')}</div></div>` : ''}
  <div class="grid" style="grid-template-columns:260px 1fr;align-items:start;margin-top:14px">
    <div class="card"><div class="card-head"><h3>Uploaded PDFs</h3></div><div class="card-body flush">${p.pdfs.length ? p.pdfs.slice().reverse().map((x) => `<div class="list-item ${x.id === selId ? 'active' : ''}" data-pdf="${x.id}"><div style="font-weight:600;word-break:break-all">${esc(x.filename)}</div><div class="row" style="margin-top:4px">${pill(x.status, x.status === 'Extracted' ? 'green' : x.status === 'Failed' ? 'red' : 'amber')}${x.kind === 'images' ? pill('Screenshots', 'violet') : ''}${x.method ? pill(x.method.startsWith('ocr') ? (x.method === 'ocr+vision' ? 'OCR + AI vision' : 'OCR') : 'Text layer', 'grey') : ''}${x.quality?.some((q) => q.verdict !== 'Good') ? pill('Low quality', 'red') : ''}</div><div class="xs muted">${esc(x.uploadedBy)} · ${fmtShort(x.at)}</div></div>`).join('') : '<div class="empty">No PDFs yet.</div>'}</div></div>
    <div>${sel ? `<div class="card"><div class="card-head"><h3>${esc(sel.filename)}</h3>${pill(sel.status, sel.status === 'Extracted' ? 'green' : 'amber')}<span class="spacer"></span>${canDo('pdf.upload') ? `<button class="btn sm" id="reproc">${icon('refresh')} Re-run extraction</button>` : ''}<a class="btn sm" target="_blank" href="/api/design/files/${sel.fileId}">${icon('ext')} Open</a></div>
      ${sel.log ? `<div class="card-body small" style="padding-bottom:0">${sel.log.map((l) => `<div>• ${esc(l)}</div>`).join('')}${sel.summary?.keptVerified ? `<div style="color:var(--amber-600)">• ${sel.summary.keptVerified} verified value(s) were kept; the PDF value differs and is flagged in Copy-Paste.</div>` : ''}${sel.error ? `<div style="color:var(--red)">• ${esc(sel.error)}</div>` : ''}</div>` : ''}
      ${sel.checks?.length ? `<div class="card-body small" style="padding-bottom:0"><strong>Consistency checks on extracted values</strong> <span class="xs muted">(deterministic – no AI)</span>${sel.checks.map((c) => `<div>${c.ok ? '<span style="color:var(--green-600)">✓</span>' : '<span style="color:var(--red)">✗</span>'} ${esc(c.name)} <span class="xs muted">${esc(c.detail)}</span></div>`).join('')}</div>` : ''}
      ${sel.quality?.some((q) => q.verdict !== 'Good') ? `<div class="banner ${sel.quality.some((q) => q.verdict === 'Unreadable') ? 'red' : 'amber'}" style="margin:12px 16px 0">${icon('alert')}<div><strong>${sel.quality.some((q) => q.verdict === 'Unreadable') ? 'Screenshot too blurry to read reliably' : 'Screenshot quality is poor'}</strong> – OCR text confidence ${sel.quality.map((q) => `${q.meanConf}%`).join(' / ')} (needs ≥ 70%). ${sel.quality.some((q) => q.verdict === 'Unreadable') ? 'No values were taken from it, so nothing wrong gets into the design. ' : 'Every value read from it is marked Low confidence. '}For a usable capture:
        <ol style="margin:6px 0 0 18px;padding:0"><li>Open the report PDF and zoom to <strong>150–200%</strong>.</li><li>Take a <strong>direct screenshot</strong> (Windows <span class="mono">Win + Shift + S</span>, Mac <span class="mono">Cmd + Shift + 4</span>) of the top half, then the bottom half – not a phone photo and not a capture of a video call / screen share.</li><li>Drop both images here together. Or skip screenshots: <em>File → Print → Microsoft Print to PDF</em> gives a PDF this system reads perfectly.</li></ol>
        ${META.ai.enabled ? '' : '<div class="xs" style="margin-top:6px">Adding an Anthropic API key turns on AI vision, which can read low-quality screenshots that OCR cannot (values still need verification).</div>'}
        <div style="margin-top:6px">Meanwhile you can type the values in <a href="#/d-projects/${p.id}?tab=copy">Copy-Paste Data</a> with the screenshot open alongside.</div></div></div>` : ''}
      <div class="pdf-split">${sel.kind === 'images' ? `<div class="img-pages">${sel.fileIds.map((id, i) => `<a href="/api/design/files/${id}" target="_blank" title="Open full size"><img src="/api/design/files/${id}" alt="Page ${i + 1}"></a>`).join('')}</div>` : `<iframe src="/api/design/files/${sel.fileId}#toolbar=0&view=FitH" title="PDF"></iframe>`}
      <div class="pdf-fields"><table class="t spec-table"><thead><tr><th>Field</th><th>Extracted value</th><th>Confidence</th><th>Source</th></tr></thead><tbody>
      ${defs.map((d) => { const f = sel.fields?.[d.key]; return `<tr class="${!f || f.status === 'missing' ? 'missing' : ''}"><td class="lbl">${esc(d.label)}</td><td class="val">${f && f.value ? `${esc(f.value)} <span class="muted xs">${esc(d.unit)}</span>` : 'Missing'}${f?.note ? `<div class="xs" style="color:var(--red)">${esc(f.note)}</div>` : ''}</td><td>${confPill(f?.confidence)}</td><td class="src">${f?.source ? `p.${f.source.page} · ${esc(f.source.method)}<div class="mono xs" title="${esc(f.source.snippet)}" style="max-width:220px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">“${esc(f.source.snippet)}”</div>` : '—'}</td></tr>`; }).join('')}</tbody></table>
      ${sel.pages ? `<details style="padding:10px 12px"><summary class="small">Raw extracted text (${sel.pages.length} page${sel.pages.length > 1 ? 's' : ''}) – preserved</summary><pre class="mono xs raw">${esc(sel.pages.map((t, i) => `--- page ${i + 1} ---\n${t}`).join('\n'))}</pre></details>` : ''}</div></div>
      <div class="card-body"><a class="btn black" href="#/d-projects/${p.id}?tab=copy">Verify values in Copy-Paste Data →</a></div></div>` : `<div class="card">${empty('Upload a PDF to start extraction.', 'clip')}</div>`}</div>
  </div>`;
  $$('[data-pdf]', el).forEach((x) => (x.onclick = () => { state.selPdf = x.dataset.pdf; rerender(); }));
  const upload = async (files) => {
    const pdfs = files.filter((f) => /\.pdf$/i.test(f.name));
    const imgs = files.filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const other = files.filter((f) => !pdfs.includes(f) && !imgs.includes(f));
    if (other.length) toast(`${other.map((f) => f.name).join(', ')}: only PDF or PNG/JPG/WEBP screenshots`, true);
    for (const f of pdfs) {
      const r = await tryAct(async () => api(`design/projects/${p.id}/pdfs`, { body: { filename: f.name, data: await fileToB64(f) } }), `${f.name} uploaded – extracting…`);
      state.selPdf = r.id;
    }
    if (imgs.length) {
      const r = await tryAct(async () => api(`design/projects/${p.id}/pdfs`, { body: { files: await Promise.all(imgs.map(async (f) => ({ filename: f.name, data: await fileToB64(f) }))) } }), `${imgs.length} screenshot${imgs.length > 1 ? 's' : ''} uploaded – reading…`);
      state.selPdf = r.id;
    }
    setTimeout(rerender, imgs.length ? 5000 : 1500);
  };
  const dz = $('#dz', el);
  if (dz) {
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
    dz.ondragleave = () => dz.classList.remove('over');
    dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); upload([...e.dataTransfer.files]); };
    $('#dz-in', el).onchange = (e) => upload([...e.target.files]);
    $$('[data-sample]', el).forEach((b) => (b.onclick = async () => { const r = await tryAct(() => api(`design/projects/${p.id}/pdfs`, { body: { sample: b.dataset.sample } }), 'Demo PDF uploaded – extracting…'); state.selPdf = r.id; setTimeout(rerender, /scan|screenshot/.test(b.dataset.sample) ? 7000 : 1200); }));
  }
  if ($('#reproc', el)) $('#reproc', el).onclick = async () => { await tryAct(() => api(`design/projects/${p.id}/pdfs/${sel.id}/reprocess`, { body: {} }), 'Re-running extraction (verified values are never overwritten)…'); setTimeout(rerender, sel.method === 'ocr' ? 6000 : 1200); };
  if (sel && ['Queued', 'Processing'].includes(sel.status)) setTimeout(rerender, 2500);
}

// ---- Copy-Paste ----
async function tabCopy(el, p, rerender) {
  const locked = ['Approved', 'Pending'].includes(p.approvals.engineering?.status);
  const ed = canDo('data.edit') && !locked;
  const defs = META.fieldDefs.filter((d) => d.active);
  const cp = p.copyPaste;
  const cnt = { missing: 0, low: 0, unverified: 0 };
  for (const d of defs) { const f = cp[d.key]; if (!f || !f.value) cnt.missing++; else if (f.status === 'extracted') { cnt.unverified++; if (f.confidence === 'Low') cnt.low++; } }
  const row = (d) => {
    const f = cp[d.key] || { value: '', status: 'missing' };
    const cls = !f.value ? 'missing' : f.status === 'extracted' && f.confidence === 'Low' ? 'lowconf' : f.status === 'extracted' ? 'unverified' : '';
    const statusTxt = { extracted: 'Extracted – verify', accepted: 'Accepted', edited: 'Edited', manual: 'Manual entry', rejected: 'Rejected', missing: 'Missing' }[f.status] || f.status;
    return `<tr class="${cls}"><td class="lbl">${esc(d.label)}${d.mapsTo ? '<span class="map-dot" title="Maps into Engineering Data Entry">→</span>' : ''}</td>
      <td><input class="input sm cell ${d.group === 'manual' ? 'cell-in' : ''}" data-key="${d.key}" value="${esc(f.value)}" ${ed ? '' : 'disabled'} placeholder="${d.group === 'manual' ? 'Enter manually' : 'Missing'}"></td>
      <td class="xs muted">${esc(d.unit)}</td><td>${f.status === 'extracted' ? confPill(f.confidence) : ''}</td>
      <td class="src">${f.source ? `p.${f.source.page} · ${esc(f.source.method)}` : d.group === 'manual' ? 'Manual field' : '—'}${f.originalValue != null && String(f.originalValue) !== String(f.value) ? `<div class="xs">Extracted: <span class="mono">${esc(f.originalValue)}</span></div>` : ''}${f.pdfConflict ? `<div class="xs" style="color:var(--amber-600)">Newer PDF says ${esc(f.pdfConflict.value)} – kept verified value</div>` : ''}${f.note ? `<div class="xs" style="color:var(--red)">${esc(f.note)}</div>` : ''}</td>
      <td class="nowrap">${pill(statusTxt, { accepted: 'green', edited: 'green', manual: 'green', extracted: f.confidence === 'Low' ? 'red' : 'amber', rejected: 'red', missing: 'red' }[f.status] || 'grey')}${f.history?.length > 1 ? ` <button class="btn ghost sm" data-hist="${d.key}" title="Edit history">${f.history.length}↺</button>` : ''}</td>
      <td class="nowrap">${ed && f.status === 'extracted' ? `<button class="btn sm" data-acc="${d.key}">${icon('check')}</button><button class="btn sm danger" data-rej="${d.key}">${icon('x')}</button>` : ''}</td></tr>`;
  };
  el.innerHTML = `
  ${approvalBox(p, 'extraction')}
  ${locked ? `<div class="banner blue">${icon('info')}<div>Engineering data is ${p.approvals.engineering.status === 'Approved' ? 'approved and locked' : 'awaiting approval'}. Start a new engineering revision to change Copy-Paste values.</div></div>` : ''}
  <div class="row wrap" style="margin:14px 0">${pill(`${cnt.missing} missing`, cnt.missing ? 'red' : 'green')}${pill(`${cnt.unverified} awaiting verification`, cnt.unverified ? 'amber' : 'green')}${cnt.low ? pill(`${cnt.low} low confidence`, 'red') : ''}<span class="spacer"></span>
    ${ed ? `<button class="btn" id="acc-high">${icon('check')} Accept all high-confidence</button><button class="btn black" id="map">Map verified values → Data Entry</button>` : ''}</div>
  <div class="grid g-2" style="align-items:start">
    <div class="card"><div class="card-head"><h3>From legacy design PDF</h3><span class="spacer"></span><span class="xs muted">Values never invented – blank = not in PDF</span></div><div class="card-body flush"><table class="t spec-table cp"><thead><tr><th>Field</th><th>Value</th><th></th><th>Conf.</th><th>Source</th><th>Status</th><th></th></tr></thead><tbody>${defs.filter((d) => d.group === 'legacy').map(row).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-head"><h3>Manual fields (not in legacy software output)</h3></div><div class="card-body flush"><table class="t spec-table cp"><thead><tr><th>Field</th><th>Value</th><th></th><th></th><th>Source</th><th>Status</th><th></th></tr></thead><tbody>${defs.filter((d) => d.group === 'manual').map(row).join('')}</tbody></table>
    <div class="xs muted" style="padding:10px 12px">The field list is configurable (Component Library → Copy-Paste fields). “→” = value flows into Engineering Data Entry.</div></div></div>
  </div>`;
  bindApproval(el, p, rerender);
  $$('[data-key]', el).forEach((i) => (i.onchange = async () => { await tryAct(() => api(`design/projects/${p.id}/copy`, { body: { key: i.dataset.key, action: 'edit', value: i.value } })); rerender(); }));
  $$('[data-acc]', el).forEach((b) => (b.onclick = async () => { await tryAct(() => api(`design/projects/${p.id}/copy`, { body: { key: b.dataset.acc, action: 'accept' } })); rerender(); }));
  $$('[data-rej]', el).forEach((b) => (b.onclick = async () => { await tryAct(() => api(`design/projects/${p.id}/copy`, { body: { key: b.dataset.rej, action: 'reject' } })); rerender(); }));
  $$('[data-hist]', el).forEach((b) => (b.onclick = () => { const f = cp[b.dataset.hist]; modal({ title: 'Edit history', body: `<table class="t"><thead><tr><th>When</th><th>By</th><th>Value</th><th>Status</th></tr></thead><tbody>${f.history.slice().reverse().map((h) => `<tr><td class="small">${fmtShort(h.at)}</td><td class="small">${esc(h.by)}</td><td class="mono">${esc(h.value)}</td><td>${esc(h.status)}</td></tr>`).join('')}</tbody></table>` }); }));
  if ($('#acc-high', el)) $('#acc-high', el).onclick = async () => { const r = await tryAct(() => api(`design/projects/${p.id}/copy/accept-high`, { body: {} })); toast(`${r.accepted} value(s) accepted`); rerender(); };
  if ($('#map', el)) $('#map', el).onclick = async () => { const r = await tryAct(() => api(`design/projects/${p.id}/map`, { body: {} })); toast(`${r.mapped} verified value(s) mapped into Data Entry`); location.hash = `#/d-projects/${p.id}?tab=entry`; };
}

// ---- Engineering Data Entry (sheet-like) ----
async function tabEntry(el, p, rerender) {
  const locked = ['Approved', 'Pending'].includes(p.approvals.engineering?.status);
  const ed = canDo('data.edit') && !locked;
  if (!p.dataEntry) {
    el.innerHTML = `${approvalBox(p, 'engineering')}<div class="card" style="margin-top:14px"><div class="card-body">${empty('No engineering data yet. Verify Copy-Paste values and map them, or start entering directly.', 'edit')}<div style="text-align:center">${ed ? `<button class="btn black" id="start">Start Data Entry (map verified Copy-Paste values)</button>` : ''}</div></div></div>`;
    bindApproval(el, p, rerender);
    if ($('#start', el)) $('#start', el).onclick = async () => { await tryAct(() => api(`design/projects/${p.id}/map`, { body: {} })); rerender(); };
    return;
  }
  const de = p.dataEntry, c = p.calc || {};
  const src = (path) => { const s = de.src?.[path]; return s ? `<span class="srcdot ${s}" title="${{ copy: 'From Copy-Paste (verified)', manual: 'Entered in Data Entry', calc: 'Calculated', default: 'Library default' }[s] || s}"></span>` : ''; };
  const inp = (path, v, w = 76) => `<input class="input sm cell cell-in" data-path="${path}" value="${esc(v ?? '')}" style="width:${w}px" ${ed ? '' : 'disabled'}>${src(path)}`;
  const calcCell = (v, d = 2) => `<span class="cell-calc">${num(v, d)}</span>`;
  const B = c.bellows || {}, steps = B.steps || {};
  const bRows = [['I.D.', 'id'], ['Tangent O.D.', null, steps.tangentOD?.value], ['Depth', 'depth'], ['Pitch', 'pitch'], ['Thk. of one ply', 'thk'], ['No. of ply', 'ply'], ['No. of convolutions', 'conv'], ['Tangent (one side)', 'tangent'], ['Extra (one side)', 'extra'], ['Quantity (per assembly)', 'qty'], ['Material of bellows', 'material'], ['Development of one conv.', null, steps.devOneConv?.value], ['Weight (kg)', null, B.weight]];
  const groups = [['ring', 'Shells & rings', ['id', 'thk', 'width', 'qty']], ['disc', 'Flanges & plates', ['od', 'id', 'thk', 'qty']], ['flatring', 'Flat / angle flanges', ['size', 'thk', 'id', 'extra', 'qty']], ['plate', 'Plates & lugs', ['length', 'width', 'thk', 'qty']], ['angle', 'Angles', ['length', 'leg', 'thk', 'qty']], ['rod', 'Rods', ['dia', 'length', 'qty']], ['bolt', 'Bolts', ['dia', 'length', 'qty']], ['nut', 'Nuts', ['size', 'qty']]];
  const LBL = { id: 'I.D.', od: 'O.D.', thk: 'Thickness', width: 'Width', qty: 'Quantity', length: 'Length', leg: 'Leg size', dia: 'Rod dia', size: 'Size', extra: 'Extra' };
  const compCalc = (k) => (c.components || []).find((x) => x.key === k) || {};
  el.innerHTML = `
  ${approvalBox(p, 'engineering')}
  <div class="row wrap" style="margin:14px 0"><span class="legend"><span class="cell-in-sw"></span> Input</span><span class="legend"><span class="cell-calc-sw"></span> Calculated</span><span class="legend"><span class="srcdot copy"></span> from Copy-Paste</span><span class="legend"><span class="srcdot manual"></span> entered here</span><span class="legend"><span class="srcdot calc"></span> derived</span><span class="spacer"></span>
    ${c.issues?.length ? pill(`${c.issues.length} incomplete input(s)`, 'red') : c.complete ? pill('All inputs complete', 'green') : ''}${ed ? `<button class="btn" id="remap">${icon('refresh')} Re-map from Copy-Paste</button>` : ''}</div>
  ${c.issues?.length ? `<div class="banner amber">${icon('alert')}<div>${c.issues.map(esc).join('<br>')}</div></div>` : ''}
  <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);align-items:start">
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Movements</h3><span class="spacer"></span><span class="xs muted">OAL ${calcCell(c.oal, 1)} mm</span></div><div class="card-body"><table class="sheet"><tbody>
        ${[['Axial extension', 'axialExt'], ['Axial compression', 'axialComp'], ['Lateral movement', 'lateral'], ['Angular rotation', 'angular']].map(([l, k]) => `<tr><td>${l}</td><td>${inp(`movements.${k}`, de.movements?.[k])}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="card"><div class="card-head"><h3>Bellows</h3></div><div class="card-body"><table class="sheet"><thead><tr><th></th><th>Bellows</th><th>Balancing bellows</th></tr></thead><tbody>
        ${bRows.map(([l, k, cv]) => `<tr><td>${l}</td><td>${k ? inp(`bellows.${k}`, de.bellows[k], k === 'material' ? 130 : 76) : calcCell(cv, l.startsWith('Development') ? 4 : 2)}</td><td>${k ? inp(`balancing.${k}`, de.balancing?.[k], k === 'material' ? 130 : 76) : calcCell(l === 'Weight (kg)' ? c.balancing?.weight : l === 'Tangent O.D.' ? c.balancing?.steps?.tangentOD?.value : c.balancing?.steps?.devOneConv?.value)}</td></tr>`).join('')}</tbody></table></div></div>
    </div>
    <div class="stack">${groups.map(([shape, title, fields]) => {
      const comps = de.components.filter((x) => x.shape === shape);
      if (!comps.length) return '';
      return `<div class="card"><div class="card-head"><h3>${title}</h3></div><div class="card-body" style="overflow-x:auto"><table class="sheet"><thead><tr><th></th>${comps.map((x) => `<th>${esc(x.name)}</th>`).join('')}</tr></thead><tbody>
        ${fields.map((f) => `<tr><td>${LBL[f]}</td>${comps.map((x) => `<td>${x.key === 'collar' && f === 'id' && de.src?.['comp.collar.id'] === 'calc' ? `${inp(`comp.${x.key}.${f}`, x.inputs[f])}` : inp(`comp.${x.key}.${f}`, x.inputs[f])}</td>`).join('')}</tr>`).join('')}
        <tr><td>Material</td>${comps.map((x) => `<td>${inp(`comp.${x.key}.material`, x.material, 110)}</td>`).join('')}</tr>
        <tr><td>Weight (kg)</td>${comps.map((x) => { const r = compCalc(x.key); return `<td>${r.skipped ? '<span class="muted xs">qty 0</span>' : r.missing?.length ? `<span class="xs" style="color:var(--red)">needs ${esc(r.missing.join(', '))}</span>` : `${calcCell(r.weight)}${r.validated === false ? ' <span title="Formula awaiting validation" class="awaiting">!</span>' : ''}`}</td>`; }).join('')}</tr>
      </tbody></table></div></div>`;
    }).join('')}</div>
  </div>`;
  bindApproval(el, p, rerender);
  $$('[data-path]', el).forEach((i) => (i.onchange = async () => { await tryAct(() => api(`design/projects/${p.id}/data`, { method: 'PATCH', body: { changes: { [i.dataset.path]: i.value } } })); rerender(); }));
  if ($('#remap', el)) $('#remap', el).onclick = async () => { const r = await tryAct(() => api(`design/projects/${p.id}/map`, { body: {} })); toast(`${r.mapped} value(s) mapped – values entered here were kept`); rerender(); };
}

// ---- Calculations ----
async function tabCalc(el, p) {
  const c = p.calc;
  if (!c) { el.innerHTML = `<div class="card">${empty('No calculation yet – complete Engineering Data Entry.', 'cpu')}</div>`; return; }
  const stepRow = (s) => `<tr><td class="lbl">${esc(s.label)}</td><td class="num"><strong>${num(s.value, 4)}</strong> ${esc(s.unit)}</td><td class="mono xs">${esc(s.formula)}</td><td>${s.validated ? pill('Validated', 'green') : pill('Awaiting validation', 'amber')}</td></tr>`;
  el.innerHTML = `
  <div class="banner blue">${icon('info')}<div>Deterministic engine <span class="mono">${esc(c.engine)}</span> · calculated ${fmtShort(c.at)}. Formulas reproduce the COSTING MASTER workbook; “Awaiting validation” formulas are configurable placeholders not yet confirmed against Shivam Cast's master sheet. <a href="#/d-reports">Validation report →</a></div></div>
  <div class="card"><div class="card-head"><h3>Bellows</h3></div><div class="card-body flush"><table class="t spec-table"><thead><tr><th>Quantity</th><th>Value</th><th>How it was derived</th><th></th></tr></thead><tbody>${Object.values(c.bellows.steps || {}).map(stepRow).join('')}${stepRow(c.steps.oal)}</tbody></table>
  ${c.bellows.plies ? `<div class="small" style="padding:10px 12px">BOM ply lengths: ${c.bellows.plies.map((x) => `${x.ply}: ${x.length} mm`).join(' · ')} ${c.plyRuleValidated ? '' : pill('ply step awaiting validation', 'amber')}</div>` : ''}</div></div>
  <div class="card" style="margin-top:14px"><div class="card-head"><h3>Components</h3><span class="spacer"></span><span class="small">Assembly weight <strong>${num(c.totalWeight)} kg</strong></span></div><div class="card-body flush"><table class="t spec-table"><thead><tr><th>Component</th><th>Weight</th><th>How it was derived</th><th></th></tr></thead><tbody>
    ${c.components.filter((x) => !x.skipped).map((x) => x.missing?.length ? `<tr class="missing"><td class="lbl">${esc(x.name)}</td><td colspan="3" style="color:var(--red)">Missing: ${esc(x.missing.join(', '))}</td></tr>` : x.steps.map((s) => `<tr><td class="lbl">${esc(x.name)}${s.label !== 'Weight' ? ` · ${esc(s.label)}` : ''}</td><td class="num"><strong>${num(s.value, 3)}</strong> ${esc(s.unit)}</td><td class="mono xs">${esc(s.formula)}</td><td>${s.validated ? pill('Validated', 'green') : pill('Awaiting validation', 'amber')}</td></tr>`).join('')).join('')}</tbody></table></div></div>`;
}

// ---- Costing ----
async function tabCosting(el, p, rerender) {
  const cs = p.costing;
  const locked = ['Approved', 'Pending'].includes(p.approvals.costing?.status);
  const ed = canDo('costing.edit') && !locked;
  const ov = canDo('costing.override') && !locked;
  if (!cs) {
    el.innerHTML = `${approvalBox(p, 'costing')}<div class="card" style="margin-top:14px"><div class="card-body">${empty(p.approvals.engineering?.status === 'Approved' ? 'Build the price sheet from the approved engineering data.' : 'Costing uses calculated weights – complete and approve engineering data first (you can still build a draft).', 'crm')}<div style="text-align:center">${ed && p.calc ? '<button class="btn black" id="build">Build price sheet</button>' : ''}</div></div></div>`;
    bindApproval(el, p, rerender);
    if ($('#build', el)) $('#build', el).onclick = async () => { await tryAct(() => api(`design/projects/${p.id}/costing/build`, { body: {} }), 'Price sheet built'); rerender(); };
    return;
  }
  const r = cs.result;
  el.innerHTML = `
  ${approvalBox(p, 'costing')}
  ${p.approvals.engineering?.status !== 'Approved' ? `<div class="banner amber">${icon('alert')}<div>Engineering data is not approved yet – this costing is a draft and cannot be approved.</div></div>` : ''}
  ${r.missingRates?.length ? `<div class="banner red">${icon('alert')}<div>No material rate for: ${r.missingRates.map(esc).join(', ')}. Add it in Settings → Material rates or enter a rate here.</div></div>` : ''}
  <div class="row" style="margin:14px 0"><span class="spacer"></span>${ed ? `<button class="btn" id="rebuild">${icon('refresh')} Rebuild from engineering data</button>` : ''}<a class="btn" target="_blank" href="/api/design/projects/${p.id}/price/print">${icon('ext')} Print price sheet</a></div>
  <div class="grid g-main" style="align-items:start">
    <div class="stack">
      <div class="card"><div class="card-head"><h3>A. Raw material cost</h3><span class="spacer"></span><span class="xs muted">per assembly</span></div><div class="card-body flush"><table class="t"><thead><tr><th>Name of part</th><th>Material grade</th><th>Form</th><th class="right">Weight (kg)</th><th class="right">Rate ₹/kg</th><th class="right">Price ₹</th><th>Rate source</th></tr></thead><tbody>
        ${cs.lines.map((l) => `<tr><td class="primary-text">${esc(l.name)}</td><td>${esc(l.material || '—')}</td><td class="small">${esc(l.form)}</td><td class="right num">${num(l.weight, 3)}</td><td class="right">${ed ? `<input class="input sm cell cell-in" style="width:80px;text-align:right" data-rate="${l.key}" value="${l.rate ?? ''}">` : num(l.rate)}</td><td class="right num">${l.rate == null ? '—' : num(l.weight * l.rate, 0)}</td><td class="small">${l.rateSource === 'override' ? `${pill('Override', 'amber')}<div class="xs muted">master ₹${l.rateOverride.master} · ${esc(l.rateOverride.reason)} (${esc(l.rateOverride.by)})</div>` : l.rateSource === 'master' ? pill('Master rate', 'grey') : pill('Missing', 'red')}</td></tr>`).join('')}
        ${cs.extras.map((x, i) => `<tr><td>${ed ? `<input class="input sm" data-xname="${i}" value="${esc(x.name)}">` : esc(x.name)}</td><td colspan="4" class="xs muted">Additional cost (lump sum)</td><td class="right">${ed ? `<input class="input sm cell cell-in" style="width:80px;text-align:right" data-xamt="${i}" value="${x.amount}">` : num(x.amount, 0)}</td><td>${ed ? `<button class="btn ghost sm" data-xdel="${i}">${icon('trash')}</button>` : ''}</td></tr>`).join('')}
        <tr><td colspan="5"><strong>Total raw material cost</strong>${ed ? ` <button class="btn ghost sm" id="xadd">${icon('plus')} add cost line</button>` : ''}</td><td class="right num"><strong>${inr(r.rawMaterial)}</strong></td><td></td></tr></tbody></table></div></div>
    </div>
    <div class="card"><div class="card-head"><h3>B. Price build-up</h3><span class="spacer"></span><span class="xs muted">rules from Settings</span></div><div class="card-body flush"><table class="t price"><tbody>
      ${r.rows.map((x) => x.type === 'subtotal' ? `<tr class="sub ${x.final ? 'final' : ''}"><td>${esc(x.name)}</td><td></td><td class="right num">${inr(x.amount)}</td></tr>` : `<tr><td>${esc(x.name)}${x.overridden ? `<div class="xs" style="color:var(--amber-600)">override – ${esc(x.overrideReason)}</div>` : ''}</td><td class="right small">${x.type === 'pct' ? `${num(x.value, 2)}%${x.base === 'rm' ? ' of RM' : ''}` : 'fixed'}${ov ? ` <button class="btn ghost sm" data-ovr="${x.key}" title="Override">${icon('edit')}</button>` : ''}</td><td class="right num">${inr(x.amount)}</td></tr>`).join('')}
      <tr><td>USD rate</td><td class="right">${ed ? `<input class="input sm" style="width:64px;text-align:right" id="usd" value="${r.usdRate}">` : r.usdRate}</td><td class="right num">$ ${num(r.inUsd)}</td></tr>
      <tr class="sub final"><td>Total for ${p.quantity} Nos</td><td></td><td class="right num">${inr(r.finalPrice * p.quantity)}</td></tr></tbody></table></div></div>
  </div>`;
  bindApproval(el, p, rerender);
  const patch = async (b, msg) => { await tryAct(() => api(`design/projects/${p.id}/costing`, { method: 'PATCH', body: b }), msg); rerender(); };
  $$('[data-rate]', el).forEach((i) => (i.onchange = async () => {
    const l = cs.lines.find((x) => x.key === i.dataset.rate);
    const master = META.materialRates.find((m) => m.grade === l.material && m.form === l.form) || META.materialRates.find((m) => m.grade === l.material);
    if (master && Number(i.value) !== master.rate) {
      const m = modal({ title: 'Override master material rate', body: `<p class="small" style="margin-top:0">${esc(l.name)} · ${esc(l.material)} master rate ₹${master.rate}/kg → ₹${esc(i.value)}/kg</p><label class="f">Reason *</label><input class="input" id="rs">`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Apply override</button>' });
      $('#ok', m.el).onclick = async () => { m.close(); await patch({ lineRate: { key: l.key, rate: i.value, reason: $('#rs', m.el).value } }, 'Rate overridden'); };
      $$('[data-dismiss]', m.el).forEach((b) => b.addEventListener('click', rerender));
    } else patch({ lineRate: { key: l.key, rate: i.value } }, 'Rate updated');
  }));
  const extras = () => cs.extras.map((x, i) => ({ ...x, name: $(`[data-xname="${i}"]`, el)?.value ?? x.name, amount: $(`[data-xamt="${i}"]`, el)?.value ?? x.amount }));
  $$('[data-xname],[data-xamt]', el).forEach((i) => (i.onchange = () => patch({ extras: extras() }, 'Cost lines updated')));
  $$('[data-xdel]', el).forEach((b) => (b.onclick = () => patch({ extras: extras().filter((_, i) => i !== Number(b.dataset.xdel)) }, 'Removed')));
  if ($('#xadd', el)) $('#xadd', el).onclick = () => patch({ extras: [...extras(), { name: 'New cost line', amount: 0 }] });
  if ($('#usd', el)) $('#usd', el).onchange = (e) => patch({ usdRate: e.target.value }, 'USD rate updated');
  if ($('#rebuild', el)) $('#rebuild', el).onclick = async () => { await tryAct(() => api(`design/projects/${p.id}/costing/build`, { body: {} }), 'Rebuilt – overrides kept'); rerender(); };
  $$('[data-ovr]', el).forEach((b) => (b.onclick = () => {
    const rule = r.rows.find((x) => x.key === b.dataset.ovr);
    const m = modal({ title: `Override – ${rule.name}`, body: `<div class="form-grid"><div><label class="f">${rule.type === 'pct' ? 'Percentage' : 'Amount ₹'}</label><input class="input" id="v" value="${rule.overridden ? rule.value : ''}" placeholder="default ${rule.value}"><div class="hint">Leave empty to return to the default rule.</div></div><div class="full"><label class="f">Reason *</label><input class="input" id="rs" value="${esc(rule.overrideReason || '')}"></div></div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Apply</button>' });
    $('#ok', m.el).onclick = async () => { m.close(); await patch({ ruleOverride: { key: rule.key, value: $('#v', m.el).value, reason: $('#rs', m.el).value } }, 'Override applied'); };
  }));
}

// ---- Drawings / QAP ----
function docList(p, docs) {
  if (!docs.length) return '<div class="empty" style="padding:16px">None yet.</div>';
  return `<table class="t"><thead><tr><th>Type</th><th>Number</th><th>Rev</th><th>Description</th><th>Status</th><th></th></tr></thead><tbody>${docs.slice().reverse().map((d) => `<tr style="${d.superseded ? 'opacity:.55' : ''}"><td class="small nowrap">${esc(ITEM_LABEL[d.type])}${d.final ? ` ${pill('Final', 'violet')}` : ''}</td><td class="mono">${esc(d.number || '—')}</td><td>${esc(d.rev)}</td><td class="small">${esc(d.description)}${d.superseded ? ' <span class="xs muted">(superseded)</span>' : ''}<div class="xs muted">${d.history.map((h) => `${esc(h.action)} – ${esc(h.by)} ${fmtShort(h.at)}${h.comment ? ` “${esc(h.comment)}”` : ''}`).join(' · ')}</div></td><td>${apPill(d.status === 'Received' ? 'Approved' : d.status).replace('Approved', d.status === 'Received' ? 'Received' : 'Approved')}</td>
    <td class="nowrap">${d.fileId ? `<a class="btn sm" target="_blank" href="/api/design/files/${d.fileId}">${icon('eye')}</a>` : ''}${!d.superseded && ['Draft', 'Changes Requested'].includes(d.status) && canDo('approval.request') ? `<button class="btn sm" data-doc="${d.id}" data-act="submit">Submit</button>` : ''}${!d.superseded && d.status === 'Pending' && canDo('approval.decide') ? `<button class="btn black sm" data-doc="${d.id}" data-act="approve">Approve</button><button class="btn sm" data-doc="${d.id}" data-act="changes">Changes</button><button class="btn danger sm" data-doc="${d.id}" data-act="reject">Reject</button>` : ''}</td></tr>`).join('')}</tbody></table>`;
}
function bindDocActions(el, p, rerender) {
  $$('[data-doc]', el).forEach((b) => (b.onclick = async () => {
    const act = b.dataset.act;
    if (act === 'submit' || act === 'approve') { await tryAct(() => api(`design/projects/${p.id}/documents/${b.dataset.doc}/${act}`, { body: {} }), act === 'submit' ? 'Submitted for approval' : 'Approved'); return rerender(); }
    const m = modal({ title: act === 'reject' ? 'Reject document' : 'Request changes', body: '<label class="f">Comment *</label><textarea class="input" id="cm" rows="3"></textarea>', foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">${act === 'reject' ? 'Reject' : 'Request changes'}</button>` });
    $('#ok', m.el).onclick = async () => { m.close(); await tryAct(() => api(`design/projects/${p.id}/documents/${b.dataset.doc}/${act}`, { body: { comment: $('#cm', m.el).value } })); rerender(); };
  }));
}
async function tabDocs(el, p, rerender, type) {
  const docs = p.documents.filter((d) => d.type === type || (type === 'drawing' && d.type === 'customer_drawing'));
  const name = type === 'drawing' ? 'Drawings' : 'QAP';
  el.innerHTML = `
  ${p.workflow === 'A1' && type !== 'qap' ? `<div class="banner blue">${icon('info')}<div>Workflow A1: the customer's drawing is enough for costing – an internal drawing is optional.</div></div>` : ''}
  ${p.workflow === 'B' ? `<div class="banner blue">${icon('info')}<div>Post-order: upload the <strong>final</strong> manufacturing ${type === 'qap' ? 'QAP' : 'drawing'} (tick “Final”) and get it approved before the BOM can be released.</div></div>` : ''}
  <div class="card"><div class="card-head"><h3>${name}</h3><span class="spacer"></span><span class="xs muted">Uploading the same number again creates a new revision and supersedes the old one</span></div><div class="card-body flush">${docList(p, docs)}</div></div>
  ${canDo('docs.upload') ? `<div class="card" style="margin-top:14px"><div class="card-head"><h3>Upload ${type === 'qap' ? 'QAP' : 'drawing'}</h3></div><div class="card-body"><div class="form-grid">
    ${type === 'drawing' ? `<div><label class="f">Type</label><select class="input" id="d-type"><option value="drawing">Internal drawing (prepared by design team)</option><option value="customer_drawing">Customer drawing</option></select></div>` : '<input type="hidden" id="d-type" value="qap">'}
    <div><label class="f">${type === 'qap' ? 'QAP' : 'Drawing'} number *</label><input class="input mono" id="d-no" placeholder="${type === 'qap' ? 'SCP-QAP-…' : 'SCP-DRG-…'}"></div>
    <div><label class="f">Revision</label><input class="input" id="d-rev" placeholder="auto"></div>
    <div><label class="f">File</label><input type="file" id="d-file"></div>
    <div class="full"><label class="f">Description</label><input class="input" id="d-desc"></div>
    <label class="row"><input type="checkbox" id="d-final" ${p.workflow === 'B' ? 'checked' : ''}> Final (post-order manufacturing ${type === 'qap' ? 'QAP' : 'drawing'})</label>
  </div><div style="margin-top:12px"><button class="btn black" id="d-up">Upload</button></div><div class="hint">CAD drawings are stored as uploaded – the system does not generate drawings or QAP content.</div></div></div>` : ''}`;
  bindDocActions(el, p, rerender);
  if ($('#d-up', el)) $('#d-up', el).onclick = async () => {
    const f = $('#d-file', el).files[0];
    if (!$('#d-no', el).value) return toast('Enter the document number', true);
    await tryAct(async () => api(`design/projects/${p.id}/documents`, { body: { type: $('#d-type', el).value, number: $('#d-no', el).value.trim(), rev: $('#d-rev', el).value || undefined, description: $('#d-desc', el).value, final: $('#d-final', el).checked, ...(f ? { filename: f.name, mime: f.type, data: await fileToB64(f) } : {}) } }), 'Uploaded');
    rerender();
  };
}

// ---- BOM ----
async function tabBom(el, p, rerender) {
  const b = p.bom;
  const locked = ['Approved', 'Pending'].includes(p.approvals.bom?.status);
  const ed = canDo('bom.generate') && !locked;
  el.innerHTML = `
  ${approvalBox(p, 'bom')}
  <div class="row" style="margin:14px 0">${b ? `<span class="small muted">Rev ${b.rev} · generated ${fmtShort(b.generatedAt)} by ${esc(b.generatedBy)} · engine ${esc(b.engine)}</span>` : ''}<span class="spacer"></span>
    ${ed ? `<button class="btn ${b ? '' : 'black'}" id="gen">${icon('refresh')} ${b ? 'Regenerate from engineering data' : 'Generate BOM'}</button>` : ''}
    ${b ? `<a class="btn" href="/api/design/projects/${p.id}/bom/xlsx">${icon('dl')} Excel</a><a class="btn black" target="_blank" href="/api/design/projects/${p.id}/bom/print">${icon('ext')} Print / PDF</a>` : ''}</div>
  ${b ? `<div class="bom-sheet"><div class="bom-title">BILL OF MATERIAL</div>
    <table class="bom-head"><tr><td><b>S.O. No.:</b> ${esc(b.header.salesOrderNo || '—')}</td><td><b>Enquiry:</b> ${esc(b.header.enquiryNo || '—')}</td><td><b>Size:</b> ${esc(b.header.size || '—')}</td><td><b>Qty:</b> ${b.header.quantity} Nos.</td></tr>
    <tr><td><b>${esc(b.header.plies)} PLY</b></td><td><b>Depth:</b> ${esc(b.header.depth)}</td><td><b>Pitch:</b> ${esc(b.header.pitch)}</td><td><b>Dist:</b> ${num(b.header.dist)}</td></tr></table>
    <table class="t bom"><thead><tr><th>No.</th><th>Part Name</th><th class="right">Length</th><th></th><th class="right">Width</th><th></th><th class="right">Thk.</th><th></th><th class="right">Qty</th><th></th><th class="right">Weight</th><th>M.O.C.</th></tr></thead><tbody>
    ${b.lines.map((l) => {
      const cell = (f, v, d) => `<td class="right num ${ed ? 'editable' : ''} ${l.corrected && b.corrections.some((c) => c.row === l.row && c.field === f) ? 'corrected' : ''}" ${ed ? `data-row="${l.row}" data-field="${f}"` : ''}>${num(v, d)}</td>`;
      const main = `<tr><td>${l.row}</td><td class="primary-text">${esc(l.sub ? l.sub[0].name : l.name)}${l.note ? ` <span class="awaiting" title="${esc(l.note)}">!</span>` : ''}</td>${l.sub ? `<td class="right num">${num(l.sub[0].length, 0)}</td><td class="x">X</td><td class="right num">${num(l.sub[0].width, 0)}</td><td class="x">X</td><td class="right num">${num(l.sub[0].thk)}</td><td class="x">X</td><td class="right num">1</td><td>Nos.</td>` : `${cell('length', l.length, 0)}<td class="x">X</td>${cell('width', l.width, 1)}<td class="x">X</td>${cell('thk', l.thk)}<td class="x">X</td>${cell('qty', l.qty, 0)}<td>Nos.</td>`}${cell('weight', l.weight)}<td class="${ed ? 'editable' : ''}" ${ed ? `data-row="${l.row}" data-field="material"` : ''}>${esc(l.material)}</td></tr>`;
      const subs = (l.sub || []).slice(1).map((s) => `<tr class="subrow"><td></td><td>${esc(s.name)}</td><td class="right num">${num(s.length, 0)}</td><td class="x">X</td><td class="right num">${num(s.width, 0)}</td><td class="x">X</td><td class="right num">${num(s.thk)}</td><td class="x">X</td><td class="right num">1</td><td>Nos.</td><td></td><td>${esc(l.material)}</td></tr>`).join('');
      return main + subs;
    }).join('')}
    <tr class="sub"><td></td><td>Total weight</td><td colspan="8"></td><td class="right num">${num(b.totalWeight)}</td><td>kg</td></tr></tbody></table></div>
    ${b.corrections.length ? `<div class="card" style="margin-top:14px"><div class="card-head"><h3>Engineering corrections</h3></div><div class="card-body flush"><table class="t"><tbody>${b.corrections.map((c) => `<tr><td>Row ${c.row}</td><td>${esc(c.field)} → <strong>${esc(c.value)}</strong></td><td class="small">${esc(c.reason)}</td><td class="small">${esc(c.by)} · ${fmtShort(c.at)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${ed ? '<div class="hint" style="margin-top:8px">Click a dimension, weight or M.O.C. cell to record an authorised correction (reason required).</div>' : ''}`
    : `<div class="card">${empty(p.calc?.complete ? 'Generate the BOM from the verified engineering data.' : 'Complete the engineering data entry first.', 'logs')}</div>`}`;
  bindApproval(el, p, rerender);
  if ($('#gen', el)) $('#gen', el).onclick = async () => { await tryAct(() => api(`design/projects/${p.id}/bom/generate`, { body: {} }), 'BOM generated – corrections re-applied'); rerender(); };
  $$('[data-row]', el).forEach((td) => (td.onclick = () => {
    const m = modal({ title: `Correct BOM row ${td.dataset.row} – ${td.dataset.field}`, body: `<div class="form-grid"><div><label class="f">New value</label><input class="input" id="v" value="${esc(td.textContent.trim())}"></div><div class="full"><label class="f">Reason *</label><input class="input" id="rs"></div></div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Save correction</button>' });
    $('#ok', m.el).onclick = async () => { m.close(); await tryAct(() => api(`design/projects/${p.id}/bom`, { method: 'PATCH', body: { row: td.dataset.row, field: td.dataset.field, value: $('#v', m.el).value, reason: $('#rs', m.el).value } }), 'Correction recorded'); rerender(); };
  }));
}

// ---- Approvals & activity ----
async function tabApprovals(el, p, rerender) {
  el.innerHTML = `<div class="stack">${['extraction', 'engineering', 'costing', 'bom'].map((i) => approvalBox(p, i)).join('')}</div>
  <div class="grid g-2" style="margin-top:16px;align-items:start">
    <div class="card"><div class="card-head"><h3>Decision history</h3></div><div class="card-body flush"><table class="t"><thead><tr><th>Item</th><th>Rev</th><th>Decision</th><th>By</th><th>Comment</th><th>When</th></tr></thead><tbody>
      ${Object.entries(p.approvals).flatMap(([k, a]) => (a.history || []).map((h) => ({ k, ...h }))).concat(p.documents.flatMap((d) => d.history.filter((h) => h.action !== 'uploaded').map((h) => ({ k: `${d.type} ${d.number}`, rev: d.rev, decision: h.action, by: h.by, comment: h.comment, at: h.at })))).sort((a, b) => b.at.localeCompare(a.at)).map((h) => `<tr><td class="small">${esc(ITEM_LABEL[h.k] || h.k)}</td><td>${esc(h.rev ?? '')}</td><td>${apPill(h.decision === 'Submitted' || h.decision === 'submit' ? 'Pending' : h.decision === 'Approved' ? 'Approved' : ['Rejected', 'Changes Requested'].includes(h.decision) ? h.decision : 'Draft').replace(/>(Pending|Draft)</, `>${esc(h.decision)}<`)}</td><td class="small">${esc(h.by)}</td><td class="small">${esc(h.comment || '')}</td><td class="small nowrap">${fmtShort(h.at)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-head"><h3>Previous revisions</h3></div><div class="card-body flush">${p.snapshots.length ? `<table class="t"><tbody>${p.snapshots.slice().reverse().map((s) => `<tr><td>${esc(ITEM_LABEL[s.item])}</td><td>rev ${s.rev}</td><td class="small">approved by ${esc(s.approvedBy || '—')}</td><td class="small">${fmtShort(s.at)}</td><td><button class="btn sm" data-snap="${s.id}">View</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No superseded revisions yet.</div>'}</div></div>
  </div>`;
  bindApproval(el, p, rerender);
  $$('[data-snap]', el).forEach((b) => (b.onclick = () => {
    const s = p.snapshots.find((x) => x.id === b.dataset.snap);
    let body = '';
    if (s.item === 'costing') body = `<p>Final price: <strong>${inr(s.data.result?.finalPrice)}</strong> · RM ${inr(s.data.result?.rawMaterial)}</p><table class="t"><tbody>${s.data.lines.map((l) => `<tr><td>${esc(l.name)}</td><td>${num(l.weight, 3)} kg</td><td>₹${l.rate}</td></tr>`).join('')}</tbody></table>`;
    else if (s.item === 'bom') body = `<table class="t"><tbody>${s.data.lines.map((l) => `<tr><td>${l.row}</td><td>${esc(l.name)}</td><td>${num(l.length, 0)} × ${num(l.width, 1)} × ${num(l.thk)} × ${l.qty}</td><td>${num(l.weight)} kg</td><td>${esc(l.material)}</td></tr>`).join('')}</tbody></table>`;
    else body = `<pre class="mono xs raw">${esc(JSON.stringify(s.data.dataEntry, null, 2))}</pre>`;
    modal({ title: `${ITEM_LABEL[s.item]} – rev ${s.rev} (snapshot)`, wide: true, body });
  }));
}
async function tabActivity(el, p) {
  el.innerHTML = `<div class="card"><div class="card-body flush"><table class="t"><thead><tr><th>When</th><th>Action</th><th>Detail</th><th>By</th></tr></thead><tbody>${p.audit.map((a) => `<tr><td class="small nowrap">${fmtDate(a.at)}</td><td class="mono xs">${esc(a.action)}</td><td class="small">${esc(a.detail)}</td><td class="small nowrap">${esc(a.by)}</td></tr>`).join('')}</tbody></table></div></div>`;
}

// ======================================================================
// Approval Centre
// ======================================================================
async function viewApprovals(view) {
  await meta();
  const a = await api('design/approvals');
  view.innerHTML = `<div class="page-head"><div><h2>Approval Centre</h2><p>Extraction verification, engineering data, costing, drawings, QAP and BOM. Nothing is ever approved automatically; the approver must differ from the submitter.</p></div></div>
  <div class="card"><div class="card-head"><h3>Waiting for a decision</h3><span class="xs muted">${a.pending.length}</span><span class="spacer"></span>${a.canDecide ? '' : '<span class="xs muted">Only Design Managers / Admin can decide</span>'}</div><div class="card-body flush">${a.pending.length ? `<table class="t"><thead><tr><th>Project</th><th>Customer</th><th>Item</th><th>Rev</th><th>Submitted by</th><th>When</th><th>Project status</th><th></th></tr></thead><tbody>
    ${a.pending.map((x) => `<tr><td class="mono"><a href="#/d-projects/${x.projectId}?tab=${x.kind === 'doc' ? (x.item === 'qap' ? 'qap' : 'drawings') : { extraction: 'copy', engineering: 'entry', costing: 'costing', bom: 'bom' }[x.item]}">${x.projectId}</a></td><td>${esc(x.customer)}</td><td><strong>${esc(ITEM_LABEL[x.item] || x.item)}</strong>${x.number ? ` <span class="mono xs">${esc(x.number)}</span>` : ''}${x.final ? ` ${pill('Final', 'violet')}` : ''}</td><td>${esc(x.rev)}</td><td class="small">${esc(x.requestedBy || '')}</td><td class="small">${x.requestedAt ? ago(x.requestedAt) : ''}</td><td>${sPill(x.status)}</td>
    <td class="nowrap">${a.canDecide ? (x.kind === 'doc' ? `<button class="btn black sm" data-d="${x.projectId}|${x.docId}|approve">Approve</button><button class="btn sm" data-d="${x.projectId}|${x.docId}|changes">Changes</button>` : `<a class="btn black sm" href="#/d-projects/${x.projectId}?tab=${{ extraction: 'copy', engineering: 'entry', costing: 'costing', bom: 'bom' }[x.item]}">Review</a>`) : ''}</td></tr>`).join('')}</tbody></table>` : empty('Nothing waiting for approval.', 'check')}</div></div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Recent decisions</h3></div><div class="card-body flush"><table class="t"><thead><tr><th>When</th><th>Project</th><th>Item</th><th>Rev</th><th>Decision</th><th>Approver</th><th>Comment</th></tr></thead><tbody>${a.log.map((l) => `<tr><td class="small nowrap">${fmtShort(l.at)}</td><td class="mono"><a href="#/d-projects/${l.projectId}">${l.projectId}</a></td><td class="small">${esc(ITEM_LABEL[l.item] || l.item)}</td><td>${esc(l.rev)}</td><td>${apPill(l.decision === 'Changes Requested' ? 'Changes Requested' : l.decision)}</td><td class="small">${esc(l.by)}</td><td class="small">${esc(l.comment)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No decisions yet.</td></tr>'}</tbody></table></div></div>`;
  $$('[data-d]', view).forEach((b) => (b.onclick = async () => {
    const [pid, did, act] = b.dataset.d.split('|');
    if (act === 'approve') { await tryAct(() => api(`design/projects/${pid}/documents/${did}/approve`, { body: {} }), 'Approved'); return router(); }
    const m = modal({ title: 'Request changes', body: '<label class="f">Comment *</label><textarea class="input" id="cm" rows="3"></textarea>', foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Send back</button>' });
    $('#ok', m.el).onclick = async () => { m.close(); await tryAct(() => api(`design/projects/${pid}/documents/${did}/changes`, { body: { comment: $('#cm', m.el).value } })); router(); };
  }));
}

// ======================================================================
// Component library + configurable Copy-Paste fields
// ======================================================================
async function viewLibrary(view, q) {
  await meta(true);
  const tab = q.get('tab') || 'components';
  const admin = canDo('config.edit');
  view.innerHTML = `<div class="page-head"><div><h2>Component Library</h2><p>Configurable components (mirrors the Data Entry sheet blocks) and the configurable Copy-Paste field list.</p></div><span class="spacer"></span>${admin ? `<button class="btn black lg" id="add">${icon('plus')} ${tab === 'fields' ? 'Add field' : 'Add component'}</button>` : ''}</div>
  <div class="tabs"><button class="${tab === 'components' ? 'active' : ''}" data-t="components">Components<span class="n">${META.components.length}</span></button><button class="${tab === 'fields' ? 'active' : ''}" data-t="fields">Copy-Paste fields<span class="n">${META.fieldDefs.length}</span></button></div>
  <div class="card"><div class="card-body flush">${tab === 'components'
    ? `<table class="t"><thead><tr><th>Code</th><th>Component</th><th>Shape / weight basis</th><th>Default material</th><th>Form</th><th>UOM</th><th>Defaults</th><th>Active</th><th></th></tr></thead><tbody>${META.components.map((c) => `<tr><td class="mono">${esc(c.code)}</td><td><div class="primary-text">${esc(c.name)}</div><div class="sub">${esc(c.description)}</div></td><td class="small">${esc(META.shapes[c.shape]?.label)}</td><td>${esc(c.material)}</td><td>${esc(c.form)}</td><td>${esc(c.uom)}</td><td class="mono xs">${esc(Object.entries(c.defaults || {}).map(([k, v]) => `${k}=${v}`).join(' '))}</td><td>${c.active ? 'Yes' : 'No'}</td><td>${admin ? `<button class="btn sm" data-c="${c.id}">${icon('edit')}</button>` : ''}</td></tr>`).join('')}</tbody></table>`
    : `<table class="t"><thead><tr><th>Field</th><th>Group</th><th>Type</th><th>Unit</th><th>PDF labels searched</th><th>Maps to Data Entry</th><th>Active</th><th></th></tr></thead><tbody>${META.fieldDefs.map((f) => `<tr><td class="primary-text">${esc(f.label)}<div class="mono xs muted">${esc(f.key)}</div></td><td>${pill(f.group === 'legacy' ? 'Legacy PDF' : 'Manual', f.group === 'legacy' ? 'blue' : 'grey')}</td><td>${esc(f.type)}</td><td>${esc(f.unit)}</td><td class="small">${esc((f.pdfLabels || []).join(', '))}${f.section ? ` <span class="xs muted">in “${esc(f.section)}”</span>` : ''}</td><td class="mono xs">${esc(f.mapsTo || '—')}</td><td>${f.active ? 'Yes' : 'No'}</td><td>${admin ? `<button class="btn sm" data-f="${f.id}">${icon('edit')}</button>` : ''}</td></tr>`).join('')}</tbody></table>`}</div></div>`;
  $$('[data-t]', view).forEach((b) => (b.onclick = () => (location.hash = `#/d-library?tab=${b.dataset.t}`)));
  if (!admin) return;
  const compForm = (c = {}) => {
    const m = modal({ title: c.id ? `Edit ${c.name}` : 'Add component', wide: true, body: `<div class="form-grid">
      <div><label class="f">Code *</label><input class="input mono" id="c-code" value="${esc(c.code)}"></div><div><label class="f">Name *</label><input class="input" id="c-name" value="${esc(c.name)}"></div>
      <div class="full"><label class="f">Description</label><input class="input" id="c-desc" value="${esc(c.description)}"></div>
      <div><label class="f">Shape (weight formula)</label><select class="input" id="c-shape">${Object.entries(META.shapes).map(([k, s]) => `<option value="${k}" ${c.shape === k ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></div>
      <div><label class="f">Default material grade</label><input class="input" id="c-mat" value="${esc(c.material)}"></div>
      <div><label class="f">Form (for rate lookup)</label><input class="input" id="c-form" value="${esc(c.form || 'sheet')}"></div><div><label class="f">UOM</label><input class="input" id="c-uom" value="${esc(c.uom || 'Nos')}"></div>
      <div class="full"><label class="f">Default inputs (key=value, space separated)</label><input class="input mono" id="c-def" value="${esc(Object.entries(c.defaults || {}).map(([k, v]) => `${k}=${v}`).join(' '))}"></div>
      <label class="row"><input type="checkbox" id="c-act" ${c.active !== false ? 'checked' : ''}> Active (appears in new Data Entry sheets)</label></div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Save</button>' });
    $('#ok', m.el).onclick = async () => {
      const defaults = Object.fromEntries($('#c-def', m.el).value.split(/\s+/).filter(Boolean).map((kv) => kv.split('=')).map(([k, v]) => [k, isNaN(Number(v)) ? v : Number(v)]));
      const b = { code: $('#c-code', m.el).value, name: $('#c-name', m.el).value, description: $('#c-desc', m.el).value, shape: $('#c-shape', m.el).value, material: $('#c-mat', m.el).value, form: $('#c-form', m.el).value, uom: $('#c-uom', m.el).value, defaults, active: $('#c-act', m.el).checked };
      await tryAct(() => api(c.id ? `design/components/${c.id}` : 'design/components', { method: c.id ? 'PATCH' : 'POST', body: b }), 'Saved'); m.close(); router();
    };
  };
  const fieldForm = (f = {}) => {
    const m = modal({ title: f.id ? `Edit field – ${f.label}` : 'Add Copy-Paste field', wide: true, body: `<div class="form-grid">
      <div><label class="f">Key *</label><input class="input mono" id="f-key" value="${esc(f.key)}" ${f.id ? 'disabled' : ''}></div><div><label class="f">Label *</label><input class="input" id="f-label" value="${esc(f.label)}"></div>
      <div><label class="f">Group</label><select class="input" id="f-group"><option value="legacy" ${f.group === 'legacy' ? 'selected' : ''}>From legacy PDF</option><option value="manual" ${f.group === 'manual' ? 'selected' : ''}>Manual entry</option></select></div>
      <div><label class="f">Type</label><select class="input" id="f-type"><option ${f.type === 'number' ? 'selected' : ''}>number</option><option ${f.type === 'text' ? 'selected' : ''}>text</option></select></div>
      <div><label class="f">Unit</label><input class="input" id="f-unit" value="${esc(f.unit)}"></div><div><label class="f">Maps to (Data Entry path)</label><input class="input mono" id="f-map" value="${esc(f.mapsTo || '')}" placeholder="e.g. bellows.id or comp.liner.thk"></div>
      <div class="full"><label class="f">PDF labels to search (comma separated)</label><input class="input" id="f-lbl" value="${esc((f.pdfLabels || []).join(', '))}"></div>
      <div><label class="f">Only within section</label><input class="input" id="f-sec" value="${esc(f.section || '')}" placeholder="e.g. COLLAR PROPERTIES"></div>
      <label class="row"><input type="checkbox" id="f-act" ${f.active !== false ? 'checked' : ''}> Active</label></div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Save</button>' });
    $('#ok', m.el).onclick = async () => {
      const b = { key: $('#f-key', m.el).value, label: $('#f-label', m.el).value, group: $('#f-group', m.el).value, type: $('#f-type', m.el).value, unit: $('#f-unit', m.el).value, mapsTo: $('#f-map', m.el).value || null, pdfLabels: $('#f-lbl', m.el).value.split(',').map((x) => x.trim()).filter(Boolean), section: $('#f-sec', m.el).value || null, active: $('#f-act', m.el).checked };
      await tryAct(() => api(f.id ? `design/field-defs/${f.id}` : 'design/field-defs', { method: f.id ? 'PATCH' : 'POST', body: b }), 'Saved'); m.close(); router();
    };
  };
  $('#add').onclick = () => (tab === 'fields' ? fieldForm() : compForm());
  $$('[data-c]', view).forEach((b) => (b.onclick = () => compForm(META.components.find((c) => c.id === b.dataset.c))));
  $$('[data-f]', view).forEach((b) => (b.onclick = () => fieldForm(META.fieldDefs.find((f) => f.id === b.dataset.f))));
}

// ======================================================================
// Reports
// ======================================================================
async function viewReports(view) {
  const r = await api('design/reports');
  const passed = r.validation.filter((v) => v.pass).length;
  view.innerHTML = `<div class="page-head"><div><h2>Reports</h2><p>Pipeline by status and engineer, costed projects, turnaround and the calculation validation report.</p></div></div>
  <div class="grid g-2" style="align-items:start">
    <div class="card"><div class="card-head"><h3>Projects by status</h3></div><div class="hbars">${(() => { const rows = r.byStatus.filter((x) => x.count); const max = Math.max(1, ...rows.map((x) => x.count)); return rows.map((x) => `<div class="hbar"><span class="lbl">${esc(x.status)}</span><span class="track"><span class="fill" style="width:${(x.count / max) * 100}%"></span></span><span class="v">${x.count}</span></div>`).join('') || '<div class="empty">No projects.</div>'; })()}</div></div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>By workflow</h3></div><div class="card-body flush"><table class="t"><tbody>${r.byWorkflow.map((w) => `<tr><td>${wfPill(w.workflow)}</td><td class="small">${esc(w.name)}</td><td class="right num"><strong>${w.count}</strong></td></tr>`).join('')}</tbody></table></div></div>
      <div class="card"><div class="card-head"><h3>By engineer</h3></div><div class="card-body flush"><table class="t"><thead><tr><th>Engineer</th><th class="right">Open</th><th class="right">Handed off</th><th class="right">Total</th></tr></thead><tbody>${r.byEngineer.map((e) => `<tr><td>${esc(e.engineer)}</td><td class="right num">${e.open}</td><td class="right num">${e.ready}</td><td class="right num">${e.total}</td></tr>`).join('')}</tbody></table></div></div>
    </div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Costed projects</h3></div><div class="card-body flush"><table class="t"><thead><tr><th>Project</th><th>Customer</th><th>Product</th><th class="right">Qty</th><th class="right">Weight / unit</th><th class="right">Raw material</th><th class="right">Final price / unit</th><th>Costing</th></tr></thead><tbody>${r.costed.map((c) => `<tr class="click" data-proj="${c.id}"><td class="mono">${c.id}</td><td>${esc(c.customer)}</td><td class="small">${esc(c.product)}</td><td class="right num">${c.qty}</td><td class="right num">${num(c.weight)} kg</td><td class="right num">${inr(c.rm)}</td><td class="right num"><strong>${inr(c.final)}</strong></td><td>${apPill(c.approved ? 'Approved' : 'Draft')} <span class="xs muted">rev ${c.rev}</span></td></tr>`).join('')}</tbody></table></div></div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Calculation validation against the COSTING MASTER workbook</h3><span class="spacer"></span>${pill(`${passed}/${r.validation.length} reproduce the sample sheet`, passed === r.validation.length ? 'green' : 'amber')}</div><div class="card-body flush"><table class="t"><thead><tr><th>Check</th><th>Sheet value</th><th class="right">Expected</th><th class="right">Engine</th><th>Result</th></tr></thead><tbody>${r.validation.map((v) => `<tr><td>${esc(v.name)}</td><td class="small">${esc(v.sheet)}</td><td class="right num">${num(v.expected, 4)}</td><td class="right num">${num(v.actual, 4)}</td><td>${v.pass ? pill('Matches', 'green') : pill('Differs', 'red')}${v.note ? `<div class="xs muted">${esc(v.note)}</div>` : ''}</td></tr>`).join('')}</tbody></table>
  <div class="xs muted" style="padding:10px 12px">Sample values were read from the workbook screenshots (Data Entry, Price Sheet, Bill of Material tabs). Formulas not covered here are marked “Awaiting validation” throughout the app until checked against the original .xlsx.</div></div></div>`;
  bindProjRows(view);
}

// ======================================================================
// Settings: material rates, cost rules, constants, statuses, roles
// ======================================================================
async function viewSettings(view, q) {
  await meta(true);
  const tab = q.get('tab') || 'rates';
  const rEd = canDo('rates.edit'), cEd = canDo('config.edit');
  const tabs = [['rates', 'Material rates'], ['costing', 'Costing rules'], ['constants', 'Calculation constants'], ['workflow', 'Workflow & statuses'], ['roles', 'Roles & permissions']];
  view.innerHTML = `<div class="page-head"><div><h2>Design Settings</h2><p>Configurable rates, cost components, constants and workflow. Changes are audited.</p></div></div>
  <div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'active' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="set-body"></div>`;
  $$('[data-t]', view).forEach((b) => (b.onclick = () => (location.hash = `#/d-settings?tab=${b.dataset.t}`)));
  const body = $('#set-body');
  if (tab === 'rates') {
    body.innerHTML = `<div class="card"><div class="card-head"><h3>Raw material rates (₹/kg)</h3><span class="spacer"></span>${rEd ? `<button class="btn black sm" id="add-rate">${icon('plus')} Add rate</button>` : '<span class="xs muted">Design Manager / Admin can edit</span>'}</div><div class="card-body flush"><table class="t"><thead><tr><th>Material grade</th><th>Form</th><th class="right">Rate ₹/kg</th><th>Source</th><th>Updated</th><th></th></tr></thead><tbody>
      ${META.materialRates.map((r) => `<tr><td>${rEd ? `<input class="input sm" data-rg="${r.id}" value="${esc(r.grade)}">` : esc(r.grade)}</td><td>${rEd ? `<input class="input sm" data-rf="${r.id}" value="${esc(r.form)}" style="width:100px">` : esc(r.form)}</td><td class="right">${rEd ? `<input class="input sm cell-in" style="width:90px;text-align:right" data-rr="${r.id}" value="${r.rate}">` : r.rate}</td><td>${r.validated ? pill('From sample Price Sheet', 'green') : pill('Placeholder – confirm', 'amber')}</td><td class="small">${esc(r.updatedBy)} · ${fmtShort(r.updatedAt)}</td><td>${rEd ? `<button class="btn ghost sm" data-rdel="${r.id}">${icon('trash')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="hint" style="margin-top:8px">Rate changes apply to draft costings on their next refresh; approved costings keep the rates they were approved with.</div>`;
    const upd = (id, b) => tryAct(() => api(`design/rates/${id}`, { method: 'PATCH', body: b }), 'Rate saved');
    $$('[data-rr]', body).forEach((i) => (i.onchange = () => upd(i.dataset.rr, { rate: i.value })));
    $$('[data-rg]', body).forEach((i) => (i.onchange = () => upd(i.dataset.rg, { grade: i.value })));
    $$('[data-rf]', body).forEach((i) => (i.onchange = () => upd(i.dataset.rf, { form: i.value })));
    $$('[data-rdel]', body).forEach((b) => (b.onclick = async () => { if (await confirmBox('Remove rate', 'Remove this material rate?', 'Remove', true)) { await tryAct(() => api(`design/rates/${b.dataset.rdel}`, { method: 'DELETE' })); router(); } }));
    if ($('#add-rate')) $('#add-rate').onclick = async () => { await tryAct(() => api('design/rates', { body: { grade: 'New grade', form: 'sheet', rate: 0 } })); router(); };
  } else if (tab === 'costing') {
    const rules = META.costRules;
    body.innerHTML = `<div class="banner blue">${icon('info')}<div>Default rules reproduce the sample Price Sheet exactly (RM ₹10,326 → final ₹22,467, $288.04 @ 78). Percentages apply to raw material (“RM”) or to the running total at that point – order matters. Tax treatment is not assumed: Excise and Sales Tax are 0 as in the sample; add GST or others here once Shivam Cast confirms.</div></div>
    <div class="card"><div class="card-head"><h3>Price build-up rules</h3><span class="spacer"></span>${cEd ? `<button class="btn sm" id="add-rule">${icon('plus')} Add line</button><button class="btn black sm" id="save-rules">Save rules</button>` : ''}</div><div class="card-body flush"><table class="t"><thead><tr><th>#</th><th>Name</th><th>Type</th><th>Value</th><th>Applied to</th><th></th></tr></thead><tbody id="rules">
      ${rules.map((r, i) => `<tr data-i="${i}"><td class="muted">${i + 1}</td><td><input class="input sm" data-k="name" value="${esc(r.name)}" ${cEd ? '' : 'disabled'}><input type="hidden" data-k="key" value="${esc(r.key)}"></td><td><select class="input sm" data-k="type" ${cEd ? '' : 'disabled'}>${['pct', 'fixed', 'subtotal'].map((t) => `<option value="${t}" ${r.type === t ? 'selected' : ''}>${{ pct: 'Percentage', fixed: 'Fixed amount', subtotal: 'Sub-total line' }[t]}</option>`).join('')}</select></td><td><input class="input sm" data-k="value" value="${r.type === 'subtotal' ? '' : r.value}" style="width:90px" ${cEd && r.type !== 'subtotal' ? '' : 'disabled'}></td><td><select class="input sm" data-k="base" ${cEd && r.type === 'pct' ? '' : 'disabled'}><option value="running" ${r.base !== 'rm' ? 'selected' : ''}>Running total</option><option value="rm" ${r.base === 'rm' ? 'selected' : ''}>Raw material</option></select></td><td>${cEd ? `<button class="btn ghost sm" data-del="${i}">${icon('trash')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="row" style="margin-top:12px"><label class="f" style="margin:0">Default USD rate</label><input class="input sm" id="usd" style="width:80px" value="${META.settings.usdRate}" ${cEd ? '' : 'disabled'}></div>`;
    const collect = () => $$('#rules tr', body).map((tr) => Object.fromEntries($$('[data-k]', tr).map((i) => [i.dataset.k, i.value])));
    if (cEd) {
      $('#save-rules').onclick = async () => { await tryAct(() => api('design/cost-rules', { method: 'PUT', body: { rules: collect(), usdRate: $('#usd').value } }), 'Costing rules saved'); router(); };
      $('#add-rule').onclick = async () => { await tryAct(() => api('design/cost-rules', { method: 'PUT', body: { rules: [...collect(), { name: 'New cost component', type: 'pct', value: 0, base: 'running' }] } })); router(); };
      $$('[data-del]', body).forEach((b) => (b.onclick = async () => { await tryAct(() => api('design/cost-rules', { method: 'PUT', body: { rules: collect().filter((_, i) => i !== Number(b.dataset.del)) } })); router(); }));
    }
  } else if (tab === 'constants') {
    body.innerHTML = `<div class="card"><div class="card-head"><h3>Calculation constants</h3><span class="spacer"></span><span class="xs muted">engine ${esc(META.engine)}</span></div><div class="card-body flush"><table class="t"><thead><tr><th>Constant</th><th>Value</th><th>Unit</th><th>Status</th><th>Basis</th></tr></thead><tbody>
      ${Object.entries(META.constants).map(([k, c]) => `<tr><td class="mono">${esc(k)}</td><td>${typeof c.value === 'object' ? `<span class="mono xs">${esc(Object.entries(c.value).map(([a, b]) => `M${a}: ${b}`).join(', '))}</span>` : cEd ? `<input class="input sm cell-in" style="width:90px" data-const="${k}" value="${c.value}">` : c.value}</td><td class="small">${esc(c.unit)}</td><td>${c.validated ? pill('Validated', 'green') : pill('Awaiting validation', 'amber')}</td><td class="small">${esc(c.note)}</td></tr>`).join('')}</tbody></table></div></div>`;
    $$('[data-const]', body).forEach((i) => (i.onchange = () => tryAct(() => api('design/constants', { method: 'PUT', body: { [i.dataset.const]: i.value } }), 'Constant saved')));
  } else if (tab === 'workflow') {
    body.innerHTML = `<div class="grid g-2" style="align-items:start"><div class="card"><div class="card-head"><h3>Workflows</h3></div><div class="card-body flush"><table class="t"><tbody>${Object.entries(META.workflows).map(([k, w]) => `<tr><td>${wfPill(k)}</td><td>${esc(w.name)}</td><td class="small muted">${w.stage === 'order' ? 'ends at Ready for Procurement / Production Handoff' : 'ends at Ready for Sales Quotation'}</td></tr>`).join('')}</tbody></table>
      <div class="small" style="padding:12px">Steps are skipped when a workflow doesn't need them (A1 needs no internal drawing; PDF extraction is optional in A1). The quotation handoff and the production handoff are separate actions with separate approvals.</div></div></div>
      <div class="card"><div class="card-head"><h3>Statuses</h3></div><div class="card-body" style="display:flex;flex-wrap:wrap;gap:6px">${META.statuses.map((s) => sPill(s)).join('')}</div></div></div>`;
  } else {
    const perms = ['project.create', 'project.edit', 'project.assign', 'pdf.upload', 'data.edit', 'costing.edit', 'costing.override', 'rates.edit', 'docs.upload', 'bom.generate', 'approval.request', 'approval.decide', 'handoff.sales', 'handoff.production', 'so.link', 'config.edit'];
    const MATRIX = { admin: perms, design_engineer: ['project.create', 'project.edit', 'pdf.upload', 'data.edit', 'costing.edit', 'docs.upload', 'bom.generate', 'approval.request'], design_manager: perms.filter((x) => x !== 'config.edit'), salesperson: ['project.create', 'so.link'] };
    body.innerHTML = `<div class="card"><div class="card-head"><h3>Role permissions (enforced on the server)</h3></div><div class="card-body flush"><table class="t"><thead><tr><th>Permission</th>${Object.values(META.roles).map((r) => `<th>${esc(r)}</th>`).join('')}</tr></thead><tbody>${perms.map((p) => `<tr><td class="mono xs">${p}</td>${Object.keys(META.roles).map((r) => `<td>${MATRIX[r].includes(p) ? '✓' : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
    <div class="card" style="margin-top:14px"><div class="card-head"><h3>Design team</h3></div><div class="card-body flush"><table class="t"><tbody>${META.engineers.map((e) => `<tr><td>${esc(e.name)}</td><td>${esc(META.roles[e.role])}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
}
