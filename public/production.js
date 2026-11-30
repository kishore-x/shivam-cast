// Production & Job Card module UI (third module in the sidebar switch).
let $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router;
let META = null;

export function registerProduction(SC) {
  ({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router } = SC);
  return {
    nav: [
      ['p-dashboard', 'Dashboard', 'dash'],
      ['p-jobs', 'Job Cards', 'enq'],
      ['p-tracking', 'Production Tracking', 'target'],
      ['p-materials', 'Raw Material Planning', 'building'],
      ['p-assembly', 'Assembly', 'assign'],
      ['p-calendar', 'Production Calendar', 'cal'],
      ['p-reports', 'Production Reports', 'logs'],
      ['p-config', 'Process Configuration', 'route'],
      ['p-users', 'Users & Permissions', 'people'],
      ['p-settings', 'Settings', 'settings'],
    ],
    routes: { 'p-dashboard': viewDashboard, 'p-jobs': viewJobs, 'p-tracking': (v, q) => jobScoped(v, q, 'tracking', 'Production Tracking', 'Every component with its own process route – open a component to update its steps.'), 'p-materials': viewMaterials, 'p-assembly': viewAssembly, 'p-calendar': viewCalendar, 'p-reports': viewReports, 'p-config': viewConfig, 'p-users': viewUsers, 'p-settings': viewSettings },
    detail: { 'p-jobs': viewJob },
  };
}

async function meta(force) { if (!META || force) META = await api('production/meta'); return META; }
const can = (p) => META?.permissions?.includes(p);
const dmy = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('.') : '—');
const pct = (x) => `${Math.round((x || 0) * 100)}%`;
const SCOLOR = { 'Completed': 'green', 'Accepted': 'green', 'Handed to Quality': 'green', 'Production Completed – Awaiting Quality Handover': 'violet', 'In Progress': 'blue', 'Not Started': 'grey', 'Pending': 'grey', 'Not Required': 'grey', 'On Hold': 'amber', 'Delayed': 'red', 'Rework': 'red', 'Rejected': 'red', 'Rejected / Rework Required': 'red', 'Awaiting conclusion': 'amber', 'Cancelled': 'grey', 'Available': 'green', 'Issued to production': 'green', 'Ordered': 'blue', 'To be procured': 'amber' };
const sp = (s) => pill(s, SCOLOR[s] || 'grey');
const bar = (x, late) => `<span class="pbar ${late ? 'late' : ''}"><i style="width:${Math.round((x || 0) * 100)}%"></i></span>`;
const today = () => new Date().toISOString().slice(0, 10);

// ======================================================================
// Dashboard
// ======================================================================
async function viewDashboard(view) {
  await meta();
  const d = await api('production/dashboard');
  const k = d.kpis;
  const cell = (l, v, s, href, red) => `<div class="kpi" ${href ? `data-href="${href}"` : ''}><div class="k-label">${l}</div><div class="k-val">${v}</div><div class="k-sub ${red ? 'red' : ''}">${s}</div></div>`;
  const mini = (rows, cols) => rows.length ? `<table class="t"><tbody>${rows.slice(0, 8).map(cols).join('')}</tbody></table>` : '<div class="empty" style="padding:14px">Nothing here.</div>';
  view.innerHTML = `
  <div class="page-head"><div><h2>Production</h2><p>Job cards in the Shivam Cast format – part-wise manufacturing, assembly, testing, finishing and the handover to Quality.</p></div><span class="spacer"></span>${can('job.create') ? `<button class="btn black lg" id="new-job">${icon('plus')} New Job Card</button>` : ''}</div>
  <div class="kpis kpi-strip" style="grid-template-columns:repeat(4,minmax(0,1fr))!important;margin-bottom:0;border-bottom-left-radius:0;border-bottom-right-radius:0">
    ${cell('Total Active Job Cards', k.active, 'Not yet completed', '#/p-jobs')}${cell('Jobs Not Started', k.notStarted, 'Issued, no activity yet', '#/p-jobs?status=Not%20Started')}${cell('Jobs In Progress', k.inProgress, 'On the shop floor', '#/p-jobs?status=In%20Progress')}${cell('Jobs On Hold', k.onHold, 'Paused with a reason', '#/p-jobs?status=On%20Hold')}</div>
  <div class="kpis kpi-strip" style="grid-template-columns:repeat(4,minmax(0,1fr))!important;border-top:none;border-top-left-radius:0;border-top-right-radius:0">
    ${cell('Delayed Jobs', k.delayed, k.delayed ? 'Late steps or past committed date' : 'All on plan', '#/p-jobs?status=Delayed', k.delayed)}${cell('Jobs Completed', k.completed, 'Production completed', '#/p-reports')}${cell('Jobs Awaiting Assembly', k.awaitingAssembly, 'Components ready', '#/p-assembly')}${cell('Awaiting Quality Handover', k.awaitingHandover, 'Completed, not yet handed over', '#/p-jobs?status=Production%20Completed%20%E2%80%93%20Awaiting%20Quality%20Handover')}</div>
  <div class="card" style="margin-bottom:16px"><div class="card-head"><h3>Active production jobs</h3><span class="spacer"></span><a class="small" href="#/p-jobs">All job cards →</a></div><div class="card-body flush">${jobTable(d.jobs.filter((j) => j.status !== 'Handed to Quality'))}</div></div>
  <div class="grid g-3" style="align-items:start">
    <div class="card"><div class="card-head"><h3>Delayed processes</h3><span class="xs muted">${d.delayedSteps.length}</span></div><div class="card-body flush">${mini(d.delayedSteps, (s) => `<tr class="click" data-job="${s.job}"><td><div class="primary-text">${esc(s.step)}</div><div class="sub">${s.job} · ${esc(s.section)}</div></td><td class="nowrap small" style="color:var(--red)">plan ${dmy(s.plan)}</td></tr>`)}</div></div>
    <div class="card"><div class="card-head"><h3>Upcoming (7 days)</h3><span class="xs muted">${d.upcoming.length}</span></div><div class="card-body flush">${mini(d.upcoming, (s) => `<tr class="click" data-job="${s.job}"><td><div class="primary-text">${esc(s.step)}</div><div class="sub">${s.job} · ${esc(s.section)}</div></td><td class="nowrap small">${dmy(s.plan)}</td></tr>`)}</div></div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Approaching committed date</h3></div><div class="card-body flush">${mini(d.nearCommit, (j) => `<tr class="click" data-job="${j.id}"><td><div class="primary-text">${j.id} · SO ${esc(j.soNo)}</div><div class="sub">${esc(j.customer)}</div></td><td class="nowrap small" style="${j.daysToCommit < 0 ? 'color:var(--red)' : ''}">${j.daysToCommit < 0 ? `${-j.daysToCommit} d overdue` : `${j.daysToCommit} d left`}</td></tr>`)}</div></div>
      <div class="card"><div class="card-head"><h3>Awaiting material</h3></div><div class="card-body flush">${mini(d.awaitingMaterial, (j) => `<tr class="click" data-job="${j.id}"><td>${j.id} · ${esc(j.customer)}</td><td class="small nowrap">${j.materialsPending} pending</td></tr>`)}</div></div>
      <div class="card"><div class="card-head"><h3>Awaiting final testing</h3></div><div class="card-body flush">${mini(d.awaitingTesting, (j) => `<tr class="click" data-job="${j.id}"><td>${j.id} · ${esc(j.customer)}</td><td>${sp(j.status)}</td></tr>`)}</div></div>
    </div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Component-wise manufacturing status</h3></div><div class="card-body flush">${d.componentStatus.length ? `<table class="t"><thead><tr><th>Job card</th><th>Component</th><th>Progress</th><th>Status</th></tr></thead><tbody>${d.componentStatus.map((c) => `<tr class="click" data-job="${c.job}"><td class="mono">${c.job}</td><td>${esc(c.component)}</td><td>${bar(c.progress, c.status === 'Delayed')} <span class="xs muted">${pct(c.progress)}</span></td><td>${sp(c.status)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No active components.</div>'}</div></div>`;
  $$('[data-href]', view).forEach((c) => (c.onclick = () => (location.hash = c.dataset.href)));
  bindJobs(view);
  if ($('#new-job')) $('#new-job').onclick = newJobModal;
}

function jobTable(rows) {
  if (!rows.length) return empty('No job cards.', 'enq');
  return `<div class="table-wrap"><table class="t"><thead><tr><th>Job Card</th><th>Sales Order</th><th>Product</th><th class="right">Quantity</th><th>Committed Date</th><th>Progress</th><th>Status</th></tr></thead><tbody>
  ${rows.map((j) => `<tr class="click" data-job="${j.id}"><td class="nowrap"><div class="mono">${j.id}</div>${j.imported ? '<div class="sub">imported</div>' : `<div class="sub">${esc(j.designProjectId || '')}</div>`}</td><td class="nowrap"><strong>${esc(j.soNo)}</strong><div class="sub">${esc(j.customer)}</div></td><td class="small" style="max-width:320px">${esc(j.partDescription)}</td><td class="right num">${j.quantity}</td><td class="nowrap">${dmy(j.committedDate)}${j.daysToCommit != null && !/Completed|Handed/.test(j.status) ? `<div class="sub" style="${j.daysToCommit < 0 ? 'color:var(--red)' : ''}">${j.daysToCommit < 0 ? `${-j.daysToCommit} d overdue` : `${j.daysToCommit} d left`}</div>` : ''}</td>
  <td style="min-width:170px">${bar(j.progress, j.delayed)} <span class="xs muted">${pct(j.progress)}</span><div class="sub">${esc(j.stageLabel)}</div></td><td>${sp(j.status)}${j.delayed && !/Completed|Handed/.test(j.status) ? ` ${pill('Delayed', 'red')}` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}
const bindJobs = (el) => $$('[data-job]', el).forEach((tr) => (tr.onclick = () => (location.hash = `#/p-jobs/${tr.dataset.job}`)));

// ======================================================================
// Job card list + create
// ======================================================================
async function viewJobs(view, q) {
  await meta();
  const rows = await api(`production/jobs?${q}`);
  const opt = (v, l, s) => `<option value="${esc(v)}" ${s === v ? 'selected' : ''}>${esc(l)}</option>`;
  view.innerHTML = `<div class="page-head"><div><h2>Job Cards</h2><p>One job card per sales order, issued from the approved design, drawing, QAP and BOM.</p></div><span class="spacer"></span>${can('job.create') ? `<button class="btn black lg" id="new-job">${icon('plus')} New Job Card</button>` : ''}</div>
  <div class="toolbar"><div class="search-box">${icon('search')}<input class="input" id="f-q" placeholder="Job card, SO, customer, product…" value="${esc(q.get('q') || '')}" style="width:280px"></div>
    <select class="input" id="f-st"><option value="">All statuses</option>${opt('Delayed', 'Delayed', q.get('status'))}${META.jobStatus.map((s) => opt(s, s, q.get('status'))).join('')}</select>
    <select class="input" id="f-stage"><option value="">All stages</option>${META.stages.map((s) => opt(s, META.stageLabels[s], q.get('stage'))).join('')}</select>
    <select class="input" id="f-p"><option value="">Anyone responsible</option>${META.users.map((u) => opt(u.id, u.name, q.get('person'))).join('')}</select>
    <label class="small">From <input class="input sm" type="date" id="f-from" value="${esc(q.get('from') || '')}" style="width:auto"></label><label class="small">to <input class="input sm" type="date" id="f-to" value="${esc(q.get('to') || '')}" style="width:auto"></label></div>
  <div class="card"><div class="card-body flush">${jobTable(rows)}</div></div>`;
  const apply = () => { const p = new URLSearchParams(); [['q', '#f-q'], ['status', '#f-st'], ['stage', '#f-stage'], ['person', '#f-p'], ['from', '#f-from'], ['to', '#f-to']].forEach(([k, s]) => $(s).value && p.set(k, $(s).value)); location.hash = `#/p-jobs${p.toString() ? '?' + p : ''}`; };
  ['#f-st', '#f-stage', '#f-p', '#f-from', '#f-to'].forEach((s) => ($(s).onchange = apply));
  $('#f-q').onkeydown = (e) => e.key === 'Enter' && apply();
  bindJobs(view);
  if ($('#new-job')) $('#new-job').onclick = newJobModal;
}

async function newJobModal() {
  await meta(true);
  const m = modal({
    title: 'Issue a new Job Card', wide: true,
    body: `<div class="tabs"><button class="active" data-src="design">From approved design (sales order)</button><button data-src="import">Import existing order</button></div>
    <div data-pane="design" class="stack">${META.readyProjects.length ? `<div><label class="f">Sales order / design project *</label><select class="input" id="nj-dp">${META.readyProjects.map((p) => `<option value="${p.id}">SO ${esc(p.soNo)} · ${p.id} · ${esc(p.customer)} · ${esc(p.productType)} ${esc(p.size)} · ${p.quantity} Nos</option>`).join('')}</select><div class="hint">Only projects with an approved final BOM, drawing and QAP that were released for production appear here. Part description, quantity, drawing, QAP and BOM materials are filled in automatically.</div></div>` : `<div class="banner amber">${icon('alert')}<div>No design project is released for production. In Design &amp; Costing a project needs a sales order, approved final drawing, QAP and BOM, then “Ready for Procurement / Production → hand off”.</div></div>`}</div>
    <div data-pane="import" class="hidden"><div class="banner blue">${icon('info')}<div>For orders that started before this system. You confirm the drawing and QAP references are approved; the card is marked <em>imported</em>.</div></div><div class="form-grid">
      <div><label class="f">SO No. *</label><input class="input" id="ni-so"></div><div><label class="f">Customer *</label><input class="input" id="ni-cust"></div>
      <div class="full"><label class="f">Part Description *</label><input class="input" id="ni-pd" placeholder="METALLIC EXPANSION BELLOW, SIZE- …"></div>
      <div><label class="f">Quantity</label><input class="input" type="number" min="1" id="ni-qty" value="1"></div><div><label class="f">Delivery Date as per PO</label><input class="input" type="date" id="ni-po"></div>
      <div><label class="f">Drawing No. *</label><input class="input" id="ni-dno"></div><div><label class="f">Drawing Revision</label><input class="input" id="ni-drev"></div>
      <div><label class="f">QAP No. with Revision *</label><input class="input" id="ni-qap"></div><div><label class="f">Drawing Approval Date</label><input class="input" type="date" id="ni-dad"></div>
      <label class="row full"><input type="checkbox" id="ni-ok"> I confirm this drawing and QAP revision are approved for production</label></div></div>
    <div class="form-grid" style="margin-top:14px">
      <div><label class="f">Issue Date</label><input class="input" type="date" id="nj-issue" value="${today()}"></div>
      <div><label class="f">Our Committed Date to Client</label><input class="input" type="date" id="nj-commit"></div>
      <div><label class="f">Delivery Date as per PO</label><input class="input" type="date" id="nj-po"></div>
      <div><label class="f">Process route</label><select class="input" id="nj-route">${META.routes.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select></div>
      <div class="full"><label class="f">Special Instructions (one per line)</label><textarea class="input" id="nj-si" rows="3">Please refer address mentioned in PO to forward Invoice.</textarea></div>
    </div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="nj-ok">Issue job card</button>',
  });
  let src = 'design';
  $$('[data-src]', m.el).forEach((b) => (b.onclick = () => { src = b.dataset.src; $$('[data-src]', m.el).forEach((x) => x.classList.toggle('active', x === b)); $$('[data-pane]', m.el).forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== src)); }));
  $('#nj-ok', m.el).onclick = async () => {
    const common = { issueDate: $('#nj-issue', m.el).value, committedDate: $('#nj-commit', m.el).value || null, deliveryDatePO: $('#nj-po', m.el).value || null, routeId: $('#nj-route', m.el).value, specialInstructions: $('#nj-si', m.el).value.split('\n').map((x) => x.trim()).filter(Boolean) };
    let b;
    if (src === 'design') { if (!$('#nj-dp', m.el)) return toast('No released design project', true); b = { designProjectId: $('#nj-dp', m.el).value, ...common }; }
    else b = { ...common, soNo: $('#ni-so', m.el).value.trim(), customer: $('#ni-cust', m.el).value.trim(), partDescription: $('#ni-pd', m.el).value.trim(), quantity: $('#ni-qty', m.el).value, deliveryDatePO: $('#ni-po', m.el).value || common.deliveryDatePO, drawingNo: $('#ni-dno', m.el).value.trim(), drawingRev: $('#ni-drev', m.el).value.trim(), qapNo: $('#ni-qap', m.el).value.trim(), drawingApprovalDate: $('#ni-dad', m.el).value || null, drawingApproved: $('#ni-ok', m.el).checked };
    const j = await tryAct(() => api('production/jobs', { body: b }), 'Job card issued');
    m.close();
    location.hash = `#/p-jobs/${j.id}`;
  };
}

// ======================================================================
// Job card detail
// ======================================================================
const TABS = { card: 'Job Card', tracking: 'Production Tracking', materials: 'Raw Materials', assembly: 'Assembly & Testing', units: 'Units / Serial Nos.', handover: 'Quality Handover', history: 'History' };

async function viewJob(view, id, q) {
  await meta();
  const tab = q?.get('tab') || 'card';
  const j = await api(`production/jobs/${encodeURIComponent(id)}`);
  state.lastJob = j.id;
  const stages = ['material', 'component', 'assembly', 'testing', 'finishing'];
  const stageStatus = (st) => { const ss = j.sections.filter((s) => !s.na && s.stage === st); return !ss.length ? 'n/a' : ss.every((s) => s.status === 'Completed') ? 'done' : ss.some((s) => ['In Progress', 'Completed', 'Awaiting conclusion'].includes(s.status)) ? 'cur' : ''; };
  view.innerHTML = `
  <div class="row small" style="margin-bottom:10px"><a href="#/p-jobs">← Job cards</a></div>
  <div class="enq-head">
    <div class="row wrap"><span class="id">${j.id}</span>${sp(j.status)}${j.delayed && !/Completed|Handed/.test(j.status) ? pill('Delayed', 'red') : ''}${j.imported ? pill('Imported order', 'grey') : `<a class="small" href="#/d-projects/${j.designProjectId}?tab=bom">${j.designProjectId} · BOM rev ${j.bomRev}</a>`}<span class="spacer"></span><span class="xs muted">Issued ${dmy(j.issueDate)} · Production Manager ${esc(j.managerName || '—')}</span></div>
    <h2>SO ${esc(j.soNo)} · ${esc(j.customer)}</h2>
    <div class="muted">${esc(j.partDescription)} · ${j.quantity} Nos · Drawing ${esc(j.drawingNo)} rev ${esc(j.drawingRev)} · QAP ${esc(j.qapNo)} · Committed ${dmy(j.committedDate)}</div>
    <div class="wf-steps">${stages.map((s, i) => `<div class="wf-step ${stageStatus(s) === 'done' ? 'done' : stageStatus(s) === 'cur' ? 'cur' : ''}"><span class="dot">${stageStatus(s) === 'done' ? '✓' : i + 1}</span><span class="lbl">${esc(META.stageLabels[s])}</span></div>`).join('')}<div class="wf-step ${/Completed|Handed/.test(j.status) ? 'done' : ''}"><span class="dot">${/Completed|Handed/.test(j.status) ? '✓' : 6}</span><span class="lbl">Production completed</span></div><div class="wf-step ${j.status === 'Handed to Quality' ? 'done' : ''}"><span class="dot">${j.status === 'Handed to Quality' ? '✓' : 7}</span><span class="lbl">Quality handover</span></div></div>
    <div class="actions">
      <a class="btn" target="_blank" href="/api/production/jobs/${j.id}/print">${icon('ext')} Print job card</a><a class="btn" target="_blank" href="/api/production/jobs/${j.id}/print?blank=1">${icon('ext')} Print blank (shop floor)</a>
      ${can('job.edit') ? `<button class="btn" data-ja="edit">${icon('edit')} Edit header</button><select class="input sm" data-ja="status" style="width:auto;height:36px"><option value="">Set status…</option>${['In Progress', 'On Hold', 'Not Started', 'Cancelled'].map((s) => `<option>${s}</option>`).join('')}</select>` : ''}
      ${can('complete') && !/Completed|Handed|Cancelled/.test(j.status) ? `<button class="btn ${j.readyToComplete ? 'black' : ''}" data-ja="complete" ${j.readyToComplete ? '' : 'title="All applicable activities must be completed"'}>${icon('check')} Mark production completed</button>` : ''}
      ${can('complete') && j.status === 'Production Completed – Awaiting Quality Handover' ? `<button class="btn black" data-ja="handover">${icon('send')} Hand over to Quality</button><button class="btn" data-ja="reopen">Reopen</button>` : ''}
    </div>
  </div>
  <div class="tabs proj-tabs">${Object.entries(TABS).map(([k, l]) => `<button class="${k === tab ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
  <div id="tab-body"></div>`;
  $$('[data-tab]', view).forEach((b) => (b.onclick = () => (location.hash = `#/p-jobs/${j.id}?tab=${b.dataset.tab}`)));
  bindJobActions(view, j);
  await TAB_RENDER[tab]($('#tab-body'), j, () => router());
}

function bindJobActions(view, j) {
  const go = async (fn, msg) => { await tryAct(fn, msg); router(); };
  $$('[data-ja]', view).forEach((b) => {
    const a = b.dataset.ja;
    if (b.tagName === 'SELECT') return (b.onchange = () => { if (!b.value) return; reasonModal(`Set status: ${b.value}`, (reason) => go(() => api(`production/jobs/${j.id}/status`, { body: { status: b.value, reason } }), 'Status updated')); });
    b.onclick = async () => {
      if (a === 'edit') return editHeaderModal(j);
      if (a === 'complete') { if (await confirmBox('Mark production completed', `All applicable activities of <strong>${j.id}</strong> are completed. Mark it <em>Production Completed – Awaiting Quality Handover</em>?`, 'Mark completed')) go(() => api(`production/jobs/${j.id}/complete`, { method: 'POST' }), 'Production completed'); return; }
      if (a === 'handover') { if (await confirmBox('Hand over to Quality', `Send ${j.id} (${j.quantity} unit${j.quantity > 1 ? 's' : ''}) with its process history, test records, drawing and QAP to Quality & Inspection?`, 'Hand over')) go(() => api(`production/jobs/${j.id}/handover`, { method: 'POST', body: {} }), 'Handed over to Quality'); return; }
      if (a === 'reopen') return reasonModal('Reopen job card', (reason) => go(() => api(`production/jobs/${j.id}/reopen`, { body: { reason } }), 'Reopened'));
    };
  });
}

function reasonModal(title, fn, label = 'Reason *') {
  const m = modal({ title, body: `<label class="f">${label}</label><input class="input" id="rs">`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Save</button>' });
  $('#rs', m.el).focus();
  $('#ok', m.el).onclick = () => { const v = $('#rs', m.el).value.trim(); m.close(); fn(v); };
}

function editHeaderModal(j) {
  const m = modal({ title: `Edit job card header – ${j.id}`, wide: true, body: `<div class="form-grid">
    <div class="full"><label class="f">Part Description</label><input class="input" id="h-pd" value="${esc(j.partDescription)}"></div>
    <div><label class="f">Quantity</label><input class="input" type="number" min="1" id="h-qty" value="${j.quantity}"></div><div><label class="f">Issue Date</label><input class="input" type="date" id="h-issue" value="${esc(j.issueDate || '')}"></div>
    <div><label class="f">Delivery Date as per PO</label><input class="input" type="date" id="h-po" value="${esc(j.deliveryDatePO || '')}"></div><div><label class="f">Our Committed Date to Client</label><input class="input" type="date" id="h-commit" value="${esc(j.committedDate || '')}"></div>
    <div><label class="f">Drawing expected / approval due</label><input class="input" type="date" id="h-dexp" value="${esc(j.drawingExpectedDate || '')}"></div>
    <div><label class="f">Production Manager</label><select class="input" id="h-mgr">${META.users.filter((u) => ['production_manager', 'admin'].includes(u.role)).map((u) => `<option value="${u.id}" ${u.id === j.managerId ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div>
    <div class="full"><label class="f">Special Instructions (one per line)</label><textarea class="input" id="h-si" rows="4">${esc(j.specialInstructions.join('\n'))}</textarea></div>
    <div class="full"><label class="f">Reason for revision *</label><input class="input" id="h-rs"></div>
    <div class="full hint">Drawing No./Revision and QAP come from the approved design and cannot be edited here – a new drawing/QAP revision must be approved in Design &amp; Costing.</div></div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Save revision</button>' });
  $('#ok', m.el).onclick = async () => {
    if (!$('#h-rs', m.el).value.trim()) return toast('Give a reason for the revision', true);
    await tryAct(() => api(`production/jobs/${j.id}`, { method: 'PATCH', body: { partDescription: $('#h-pd', m.el).value, quantity: Number($('#h-qty', m.el).value), issueDate: $('#h-issue', m.el).value, deliveryDatePO: $('#h-po', m.el).value || null, committedDate: $('#h-commit', m.el).value || null, drawingExpectedDate: $('#h-dexp', m.el).value || null, managerId: $('#h-mgr', m.el).value, specialInstructions: $('#h-si', m.el).value.split('\n').map((x) => x.trim()).filter(Boolean), reason: $('#h-rs', m.el).value } }), 'Job card revised');
    m.close(); router();
  };
}

// ---------- step & section API helpers ----------
const stepUrl = (j, s, x) => `production/jobs/${j.id}/sections/${s.key}/steps/${x.key}`;
async function patchStep(j, s, x, b, msg) { await tryAct(() => api(stepUrl(j, s, x), { method: 'PATCH', body: b }), msg); }

function bindStepInputs(el, j, rerender) {
  $$('[data-st]', el).forEach((inp) => (inp.onchange = async () => {
    const [sk, xk, field] = inp.dataset.st.split('|');
    const s = j.sections.find((z) => z.key === sk), x = s.steps.find((z) => z.key === xk);
    let b = { [field]: inp.value };
    if (field === 'actual') b = inp.value ? { actual: inp.value, status: 'Completed' } : null;
    if (field === 'status' && x.status === 'Completed' && inp.value !== 'Completed') return reasonModal(`Reopen “${x.name}”`, async (reason) => { await patchStep(j, s, x, { status: inp.value, reason }); rerender(); });
    if (field === 'actual' && !inp.value) return reasonModal(`Clear completion of “${x.name}”`, async (reason) => { await patchStep(j, s, x, { status: 'In Progress', reason }); rerender(); });
    if (field === 'plan' && x.plan) return reasonModal(`Change planned date of “${x.name}”`, async (reason) => { await patchStep(j, s, x, { plan: inp.value, reason }); rerender(); }, 'Reason for re-planning');
    try { await patchStep(j, s, x, b); } catch { /* toast shown */ }
    rerender();
  }));
  $$('[data-na]', el).forEach((btn) => (btn.onclick = () => {
    const [sk, xk] = btn.dataset.na.split('|');
    const s = j.sections.find((z) => z.key === sk), x = xk ? s.steps.find((z) => z.key === xk) : null;
    const isNa = x ? x.na : s.na;
    const url = x ? `${stepUrl(j, s, x)}?action=applicability` : `production/jobs/${j.id}/sections/${s.key}/applicability`;
    if (isNa) return tryAct(() => api(url, { method: 'PATCH', body: { na: false } }), 'Marked required').then(rerender);
    reasonModal(`Mark “${x ? x.name : s.name}” Not Required`, async (reason) => { await tryAct(() => api(url, { method: 'PATCH', body: { na: true, reason: reason || 'Not required for this job' } }), 'Marked Not Required'); rerender(); }, 'Reason (e.g. not required as per QAP / PO)');
  }));
  $$('[data-req]', el).forEach((btn) => (btn.onclick = async () => {
    const [sk, xk, v] = btn.dataset.req.split('|');
    const s = j.sections.find((z) => z.key === sk), x = s.steps.find((z) => z.key === xk);
    await tryAct(() => api(`${stepUrl(j, s, x)}?action=applicability`, { method: 'PATCH', body: v === 'yes' ? { na: false } : { na: true, reason: 'Not required as per QAP' } }), v === 'yes' ? 'Test required' : 'Marked Not Required');
    rerender();
  }));
  $$('[data-appr]', el).forEach((btn) => (btn.onclick = async () => { const [sk, xk] = btn.dataset.appr.split('|'); const s = j.sections.find((z) => z.key === sk), x = s.steps.find((z) => z.key === xk); await tryAct(() => api(`${stepUrl(j, s, x)}?action=approve`, { method: 'PATCH', body: {} }), 'Approved'); rerender(); }));
  $$('[data-person]', el).forEach((inp) => (inp.onchange = async () => { await tryAct(() => api(`production/jobs/${j.id}/sections/${inp.dataset.person}`, { method: 'PATCH', body: { person: inp.value } }), 'Saved'); rerender(); }));
  $$('[data-assign]', el).forEach((inp) => (inp.onchange = async () => { await tryAct(() => api(`production/jobs/${j.id}/sections/${inp.dataset.assign}`, { method: 'PATCH', body: { assigneeId: inp.value || null } }), 'Assigned'); rerender(); }));
  $$('[data-concl]', el).forEach((btn) => (btn.onclick = async () => {
    const [sk, v] = btn.dataset.concl.split('|');
    const s = j.sections.find((z) => z.key === sk);
    if (v === 'Accepted' || v === '') { await tryAct(() => api(`production/jobs/${j.id}/sections/${sk}`, { method: 'PATCH', body: { conclusion: v || null } }), v ? 'Accepted' : 'Cleared'); return rerender(); }
    const m = modal({ title: `${v} – ${s.name}`, body: `<label class="f">Reason *</label><input class="input" id="rs">${v === 'Rework' ? `<label class="f" style="margin-top:12px">Steps to redo</label>${s.steps.filter((x) => !x.na).map((x) => `<label class="row"><input type="checkbox" value="${x.key}" class="rw"> ${esc(x.name)}</label>`).join('')}` : ''}`, foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn danger" id="ok">${v}</button>` });
    $('#ok', m.el).onclick = async () => { const body = { conclusion: v, reason: $('#rs', m.el).value, reworkSteps: $$('.rw:checked', m.el).map((c) => c.value) }; m.close(); await tryAct(() => api(`production/jobs/${j.id}/sections/${sk}`, { method: 'PATCH', body }), v); rerender(); };
  }));
}

// The job card exactly as on paper, with editable Plan completion / Actual date / Remarks cells.
function cardTable(j, sections, opts = {}) {
  const edPlan = can('plan.edit') && !opts.readonly, edStep = can('step.update') && !opts.readonly, edApp = can('applicability.edit') && !opts.readonly, edConcl = can('conclusion.set') && !opts.readonly;
  const rows = [];
  for (const s of sections) {
    const rs = s.steps.length;
    s.steps.forEach((x, i) => {
      const strike = s.na || x.na;
      const undecided = x.applicability === 'pending';
      const lockStep = strike || undecided;
      rows.push(`<tr class="${strike ? 'na' : ''} ${x.delayed ? 'late' : ''}">
        ${i === 0 ? `<td class="sr" rowspan="${rs}">${esc(s.no)}</td><td class="pd" rowspan="${rs}"><div class="${s.na ? 'strike' : ''}"><strong>${esc(s.name)}</strong>${s.personLabel ? `<div class="pl">(${esc(s.personLabel)})</div>` : ''}</div>
          ${s.personLabel && s.stage !== 'material' && !s.na ? `<input class="input sm" data-person="${s.key}" value="${esc(s.person)}" placeholder="${s.personLabel.includes('Testing') ? 'Testing person' : 'Welder name'}" ${edPlan ? '' : 'disabled'}>` : ''}
          ${!s.na && s.stage !== 'material' ? `<select class="input sm" data-assign="${s.key}" ${can('job.assign') && !opts.readonly ? '' : 'disabled'} title="Assigned operator / supervisor"><option value="">Assign…</option>${META.users.filter((u) => /production/.test(u.role)).map((u) => `<option value="${u.id}" ${u.id === s.assigneeId ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>` : ''}
          <div class="sec-meta">${sp(s.status)}${edApp ? ` <button class="btn ghost sm" data-na="${s.key}|" title="${s.na ? 'Mark required' : 'Mark whole section Not Required'}">${s.na ? 'Restore' : 'N/A'}</button>` : ''}</div>${s.na && s.naReason ? `<div class="xs muted">${esc(s.naReason)}</div>` : ''}</td>` : ''}
        <td class="ps"><div class="${strike ? 'strike' : ''} ${s.descriptive ? 'desc' : ''}">${esc(x.name)}${x.requiresQC ? ' <span class="qc" title="Quality checkpoint">QC</span>' : ''}${x.requiresApproval ? ' <span class="qc" title="Needs approval">APR</span>' : ''}</div>
          ${s.stage === 'material' && x.requiredQty && !strike ? `<div class="rq">${esc(x.requiredQty).replace(/\n/g, '<br>')}</div>` : ''}
          ${undecided && !s.na ? `<div class="row" style="margin-top:4px"><span class="xs" style="color:var(--amber-600)">Required as per QAP?</span>${edApp ? `<button class="btn sm" data-req="${s.key}|${x.key}|yes">Required</button><button class="btn sm" data-req="${s.key}|${x.key}|no">Not Required</button>` : ''}</div>` : ''}
          ${x.na && x.naReason ? `<div class="xs muted">N/A – ${esc(x.naReason)}${x.naBy ? ` (${esc(x.naBy)})` : ''}</div>` : ''}
          ${edApp && !s.na && !undecided && x.status !== 'Completed' ? `<button class="btn ghost sm na-btn" data-na="${s.key}|${x.key}">${x.na ? 'Restore' : 'N/A'}</button>` : ''}</td>
        <td class="d">${lockStep ? '' : `<input type="date" class="input sm" data-st="${s.key}|${x.key}|plan" value="${esc(x.plan || '')}" ${edPlan ? '' : 'disabled'}>`}</td>
        <td class="d">${lockStep ? '' : `<input type="date" class="input sm ${x.actual ? 'done' : ''}" data-st="${s.key}|${x.key}|actual" value="${esc(x.actual || '')}" max="${today()}" ${edStep ? '' : 'disabled'}>${x.by ? `<div class="xs muted">${esc(x.by)}</div>` : ''}`}</td>
        <td class="rm">${lockStep ? '' : `<div class="row" style="gap:4px">${s.stage === 'material' ? `<select class="input sm" data-st="${s.key}|${x.key}|materialStatus" ${can('material.update') && !opts.readonly ? '' : 'disabled'}>${META.materialStatus.map((m) => `<option ${x.materialStatus === m ? 'selected' : ''}>${m}</option>`).join('')}</select>` : `<select class="input sm" data-st="${s.key}|${x.key}|status" ${edStep ? '' : 'disabled'}>${META.stepStatus.map((m) => `<option ${x.status === m ? 'selected' : ''}>${m}</option>`).join('')}</select>`}${x.delayed ? pill('Delayed', 'red') : ''}${x.pendingApproval ? `${pill('Awaiting approval', 'amber')}${can('step.approve') ? `<button class="btn sm black" data-appr="${s.key}|${x.key}">Approve</button>` : ''}` : ''}</div>
          <input class="input sm" data-st="${s.key}|${x.key}|remarks" value="${esc(x.remarks)}" placeholder="${s.remarksHint || 'Reason for delay or deviation'}" ${edStep ? '' : 'disabled'} style="margin-top:4px">`}</td></tr>`);
    });
    if (s.conclusion) {
      const c = s.conclusionValue;
      rows.push(`<tr class="concl"><td colspan="2" class="c">Conclusion</td><td>Accepted: <button class="cbx ${c === 'Accepted' ? 'on' : ''}" ${edConcl && !s.na ? `data-concl="${s.key}|${c === 'Accepted' ? '' : 'Accepted'}"` : 'disabled'}>${c === 'Accepted' ? '✓' : ''}</button></td><td colspan="2">Rework: <button class="cbx ${c === 'Rework' ? 'on bad' : ''}" ${edConcl && !s.na ? `data-concl="${s.key}|Rework"` : 'disabled'}>${c === 'Rework' ? '✓' : ''}</button> &nbsp; Rejected: <button class="cbx ${c === 'Rejected' ? 'on bad' : ''}" ${edConcl && !s.na ? `data-concl="${s.key}|Rejected"` : 'disabled'}>${c === 'Rejected' ? '✓' : ''}</button></td><td class="xs muted">${s.conclusionBy ? `${esc(s.conclusionBy)} · ${dmy(s.conclusionAt)}${s.conclusionReason ? ` – ${esc(s.conclusionReason)}` : ''}` : ''}</td></tr>`);
    }
  }
  return `<table class="jc-main"><thead><tr><th>SR.</th><th>Part details</th><th>Process steps</th><th>Plan completion</th><th>Actual date</th><th>Remarks ( Reasons for Delay or Deviation )</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function cardHeader(j) {
  const si = [...j.specialInstructions]; while (si.length < 3) si.push('');
  return `<table class="jc-hdr">
    <tr><td colspan="2" class="title">${esc(j.title || 'JOB CARD - EXPANSION BELLOW')}</td><td class="l">Issue Date</td><td class="v">${dmy(j.issueDate)}</td><td rowspan="2" class="so">SO NO. <span class="arrow"></span></td><td rowspan="2" class="sono">${esc(j.soNo)}</td></tr>
    <tr><td class="l">Part Description</td><td class="pdv">${esc(j.partDescription)}</td><td class="l">Quantity</td><td class="v">${j.quantity}</td></tr>
    <tr><td class="l">Delivery Date as per PO</td><td>${dmy(j.deliveryDatePO)}</td><td class="l">Actual Completion Date</td><td class="v">${j.actualCompletionDate ? dmy(j.actualCompletionDate) : ''}</td><td class="l c">Our Commited Date to Client</td><td class="v">${dmy(j.committedDate)}</td></tr>
    <tr><td class="l">Drawing No.</td><td>${esc(j.drawingNo)}</td><td class="l">Drawing Revision</td><td class="v">${esc(j.drawingRev)}</td><td class="l c">QAP No. with Revision</td><td class="v">${esc(j.qapNo)}</td></tr>
    <tr><td colspan="4" class="l big">Special Instructions:</td><td class="l c">Drawing Approval Date</td><td class="v">${j.drawingApprovalDate ? dmy(j.drawingApprovalDate) : j.drawingExpectedDate ? `exp. ${dmy(j.drawingExpectedDate)}` : ''}</td></tr>
    ${si.map((t) => `<tr class="si"><td colspan="6">• &nbsp; ${esc(t)}</td></tr>`).join('')}
  </table>`;
}

const TAB_RENDER = {
  async card(el, j, rerender) {
    el.innerHTML = `<div class="banner blue">${icon('info')}<div>This is the <strong>JOB CARD - EXPANSION BELLOW</strong> format as on paper. Struck-through rows are <em>Not Required</em> for this job. Entering an <strong>Actual date</strong> completes a step; plan dates that pass without one are flagged <span style="color:var(--red)">Delayed</span>, never completed automatically.${j.imported ? '' : ' Raw materials and applicable components were taken from the approved BOM.'}</div></div>
    <div class="jc">${cardHeader(j)}${cardTable(j, j.sections)}<div class="jc-foot">Signature: <span class="xs muted">${esc(j.managerName || '')}</span></div></div>`;
    bindStepInputs(el, j, rerender);
  },
  async tracking(el, j, rerender) {
    const comps = j.sections.filter((s) => s.stage !== 'material');
    const open = state.openSec || comps.find((s) => !s.na && s.status !== 'Completed')?.key;
    el.innerHTML = `<div class="stack">${comps.map((s) => `<div class="card comp ${s.na ? 'off' : ''}"><div class="card-head comp-h" data-open="${s.key}"><span class="sec">${esc(s.no)}</span><h3>${esc(s.name)}</h3><span class="xs muted">${esc(META.stageLabels[s.stage])}</span><span class="spacer"></span>${s.na ? pill('Not Required', 'grey') : `${bar(s.progress, s.delayedSteps)} <span class="xs muted">${s.done}/${s.applicable}</span> ${sp(s.status)}`}${s.person ? `<span class="xs muted">${esc(s.person)}</span>` : ''}</div>
      ${s.key === open && !s.na ? `<div class="card-body flush">${cardTable(j, [s])}</div>` : ''}</div>`).join('')}</div>`;
    $$('[data-open]', el).forEach((h) => (h.onclick = (e) => { if (e.target.closest('button,select,input')) return; state.openSec = state.openSec === h.dataset.open ? '__none' : h.dataset.open; rerender(); }));
    bindStepInputs(el, j, rerender);
  },
  async materials(el, j, rerender) {
    const s = j.sections.find((x) => x.stage === 'material');
    const rows = s.steps;
    const short = rows.filter((x) => !x.na && x.status !== 'Completed' && x.plan && x.plan < today());
    el.innerHTML = `${short.length ? `<div class="banner red">${icon('alert')}<div><strong>${short.length} material(s) late:</strong> ${short.map((x) => esc(x.name)).join(', ')}</div></div>` : ''}
    <div class="card"><div class="card-head"><h3>A · Raw materials</h3><span class="xs muted">(Mention Supplier name / PO no. if available or if to be procured)</span><span class="spacer"></span>${j.imported ? '' : `<a class="small" href="#/d-projects/${j.designProjectId}?tab=bom">Approved BOM rev ${j.bomRev} →</a>`}</div><div class="card-body flush">
    <table class="t"><thead><tr><th>Material / Component</th><th>Required (from BOM)</th><th>Planned</th><th>Actual</th><th>Status</th><th>Supplier / PO / remarks</th><th></th></tr></thead><tbody>
    ${rows.map((x) => `<tr class="${x.na ? 'na' : ''} ${x.delayed ? 'late' : ''}"><td class="primary-text"><span class="${x.na ? 'strike' : ''}">${esc(x.name)}</span>${x.na ? `<div class="xs muted">${esc(x.naReason || 'Not required')}</div>` : ''}</td>
      <td class="xs" style="max-width:300px">${x.na ? '' : `<textarea class="input sm" data-st="${s.key}|${x.key}|requiredQty" rows="2" ${can('material.update') ? '' : 'disabled'}>${esc(x.requiredQty || '')}</textarea>`}</td>
      <td>${x.na ? '' : `<input type="date" class="input sm" data-st="${s.key}|${x.key}|plan" value="${esc(x.plan || '')}" ${can('plan.edit') ? '' : 'disabled'}>`}</td>
      <td>${x.na ? '' : `<input type="date" class="input sm" data-st="${s.key}|${x.key}|actual" value="${esc(x.actual || '')}" max="${today()}" ${can('material.update') ? '' : 'disabled'}>`}</td>
      <td>${x.na ? '' : `<select class="input sm" data-st="${s.key}|${x.key}|materialStatus" ${can('material.update') ? '' : 'disabled'}>${META.materialStatus.map((m) => `<option ${x.materialStatus === m ? 'selected' : ''}>${m}</option>`).join('')}</select>${x.delayed ? pill('Delayed', 'red') : ''}`}</td>
      <td>${x.na ? '' : `<input class="input sm" data-st="${s.key}|${x.key}|remarks" value="${esc(x.remarks)}" placeholder="Supplier name / PO no." ${can('material.update') ? '' : 'disabled'}>`}</td>
      <td>${can('applicability.edit') ? `<button class="btn ghost sm" data-na="${s.key}|${x.key}">${x.na ? 'Restore' : 'N/A'}</button>` : ''}</td></tr>`).join('')}</tbody></table>
    <div class="xs muted" style="padding:10px 12px">Production-facing view only – purchase orders and stock are handled by the future Inventory &amp; Procurement module (rows keep a supplier/PO reference for that link).</div></div></div>`;
    bindStepInputs(el, j, rerender);
  },
  async assembly(el, j, rerender) {
    const parts = j.sections.filter((s) => ['material', 'component'].includes(s.stage));
    const ready = parts.every((s) => s.na || s.status === 'Completed');
    const asm = j.sections.filter((s) => s.stage === 'assembly'), test = j.sections.filter((s) => s.stage === 'testing'), fin = j.sections.filter((s) => s.stage === 'finishing');
    const ov = (st) => j.overrides.filter((o) => o.stage === st);
    el.innerHTML = `<div class="grid" style="grid-template-columns:320px minmax(0,1fr);align-items:start">
      <div class="stack"><div class="card"><div class="card-head"><h3>Component readiness</h3></div><ul class="timeline">${parts.map((s) => `<li class="${s.na || s.status === 'Completed' ? '' : 'todo'}"><div>${s.na || s.status === 'Completed' ? '✓ ' : ''}${esc(s.no)} ${esc(s.name)}</div><div class="meta">${s.na ? 'Not required' : `${s.status} · ${s.done}/${s.applicable}`}${s.conclusionValue ? ` · ${esc(s.conclusionValue)}` : ''}</div></li>`).join('')}</ul>
        <div class="card-body" style="padding-top:0">${ready ? `<div class="banner green" style="margin:0">${icon('check')}<div>All components ready – assembly can start.</div></div>` : `<div class="banner amber" style="margin:0">${icon('alert')}<div>Assembly is blocked until all components are completed${ov('assembly').length ? ' – <strong>override recorded</strong>' : ''}.</div></div>`}
        ${!ready && can('override') && !ov('assembly').length ? '<button class="btn" id="ov-asm" style="margin-top:10px">Record authorised override</button>' : ''}
        ${[...ov('assembly'), ...ov('testing'), ...ov('finishing')].map((o) => `<div class="xs" style="margin-top:8px"><strong>Override (${esc(META.stageLabels[o.stage])})</strong> by ${esc(o.by)} ${fmtShort(o.at)} – ${esc(o.reason)}</div>`).join('')}</div></div></div>
      <div class="stack">
        <div class="card"><div class="card-head"><h3>Assembly</h3><span class="spacer"></span>${asm.map((s) => sp(s.status)).join('')}</div><div class="card-body flush">${cardTable(j, asm)}</div></div>
        <div class="card"><div class="card-head"><h3>Final testing</h3><span class="xs muted">Only tests required by the QAP are done – the rest are marked Not Required</span><span class="spacer"></span>${can('override') && !ov('testing').length ? '<button class="btn sm" id="ov-test">Override</button>' : ''}</div><div class="card-body flush">${cardTable(j, test)}</div></div>
        <div class="card"><div class="card-head"><h3>Finishing – liner, insulation, painting, packing</h3><span class="spacer"></span>${can('override') && !ov('finishing').length ? '<button class="btn sm" id="ov-fin">Override</button>' : ''}</div><div class="card-body flush">${cardTable(j, fin)}</div></div>
      </div></div>`;
    bindStepInputs(el, j, rerender);
    const ovr = (stage) => reasonModal(`Override – start ${META.stageLabels[stage]} early`, async (reason) => { await tryAct(() => api(`production/jobs/${j.id}/override`, { body: { stage, reason } }), 'Override recorded'); rerender(); });
    if ($('#ov-asm', el)) $('#ov-asm', el).onclick = () => ovr('assembly');
    if ($('#ov-test', el)) $('#ov-test', el).onclick = () => ovr('testing');
    if ($('#ov-fin', el)) $('#ov-fin', el).onclick = () => ovr('finishing');
  },
  async units(el, j, rerender) {
    el.innerHTML = `<div class="banner blue">${icon('info')}<div>${j.quantity} unit${j.quantity > 1 ? 's' : ''} registered under this job card. The job card itself is tracked per job (as on paper); unit-level notes are optional and every serial number is passed to Quality for serial-wise inspection.</div></div>
    <div class="card"><div class="card-body flush"><table class="t"><thead><tr><th>Serial No.</th><th>Status</th><th>Unit notes</th></tr></thead><tbody>${j.serials.map((u) => `<tr><td class="mono">${esc(u.sn)}</td><td>${can('plan.edit') ? `<select class="input sm" data-sn="${esc(u.sn)}" style="width:auto">${['In production', 'Completed', 'On hold', 'Rework', 'Scrapped'].map((s) => `<option ${u.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>` : esc(u.status)}</td><td>${can('plan.edit') ? `<input class="input sm" data-snn="${esc(u.sn)}" value="${esc(u.notes)}">` : esc(u.notes)}</td></tr>`).join('')}</tbody></table></div></div>`;
    $$('[data-sn]', el).forEach((s) => (s.onchange = () => tryAct(() => api(`production/jobs/${j.id}/serials/${encodeURIComponent(s.dataset.sn)}`, { method: 'PATCH', body: { status: s.value } }), 'Saved')));
    $$('[data-snn]', el).forEach((s) => (s.onchange = () => tryAct(() => api(`production/jobs/${j.id}/serials/${encodeURIComponent(s.dataset.snn)}`, { method: 'PATCH', body: { notes: s.value } }), 'Saved')));
  },
  async handover(el, j, rerender) {
    const h = j.handover;
    el.innerHTML = `<div class="banner amber">${icon('alert')}<div><strong>Inspection Report format not received yet.</strong> The handover prepares a serial-number-wise, component-wise record for each unit with <em>empty</em> measurement lists. The dimensions to record (per Bellow, Collar, Weld end, Flanges…) will be set from Shivam Cast's original Inspection Report once shared – none are invented.</div></div>
    ${h ? `<div class="card"><div class="card-head"><h3>Handover package</h3>${pill(h.receivedBy ? `Received by ${h.receivedBy}` : 'Awaiting Quality acknowledgement', h.receivedBy ? 'green' : 'amber')}<span class="spacer"></span>${!h.receivedBy && META.permissions.includes('handover.receive') ? '<button class="btn black sm" id="recv">Acknowledge receipt</button>' : ''}</div><div class="card-body">
      <dl class="kv"><dt>Handed over</dt><dd>${fmtDate(h.at)} by ${esc(h.by)}</dd><dt>Job card / SO</dt><dd>${esc(h.package.jobCard)} · SO ${esc(h.package.soNo)}</dd><dt>Product</dt><dd>${esc(h.package.product)} · ${h.package.quantity} Nos</dd><dt>Drawing</dt><dd>${esc(h.package.drawing)}</dd><dt>QAP</dt><dd>${esc(h.package.qap)}</dd><dt>Tests</dt><dd>${h.package.testsRequired.map((t) => `${t.required ? '✓' : '–'} ${esc(t.name)}${t.actual ? ` (${dmy(t.actual)}, ${esc(t.by)})` : ''}`).join(' · ')}</dd></dl>
      <h4 style="margin:16px 0 6px">Units for serial-wise inspection</h4><table class="t"><thead><tr><th>Serial No.</th><th>Components to inspect</th><th>Measurements</th></tr></thead><tbody>${h.package.units.map((u) => `<tr><td class="mono">${esc(u.sn)}</td><td>${u.components.map((c) => esc(c.component)).join(', ')}</td><td class="xs muted">Awaiting inspection format</td></tr>`).join('')}</tbody></table></div></div>`
    : `<div class="card"><div class="card-body">${empty(j.status === 'Production Completed – Awaiting Quality Handover' ? 'Production is completed – use “Hand over to Quality” above.' : 'Available once production is completed.', 'send')}</div></div>`}`;
    if ($('#recv', el)) $('#recv', el).onclick = async () => { await tryAct(() => api(`production/jobs/${j.id}/handover/receive`, { body: {} }), 'Receipt acknowledged'); rerender(); };
  },
  async history(el, j) {
    el.innerHTML = `${j.revisions.length ? `<div class="card" style="margin-bottom:14px"><div class="card-head"><h3>Job card revisions</h3></div><div class="card-body flush"><table class="t"><tbody>${j.revisions.map((r) => `<tr><td>Rev ${r.rev}</td><td class="small">${fmtShort(r.at)} · ${esc(r.by)}</td><td class="small">${esc(r.reason)}</td><td class="mono xs">${esc(Object.keys(r.before).join(', '))}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="card-head"><h3>Activity history</h3><span class="xs muted">${j.history.length} entries – nothing is overwritten</span></div><div class="card-body flush"><table class="t"><thead><tr><th>When</th><th>Action</th><th>Detail</th><th>By</th></tr></thead><tbody>${j.history.slice().reverse().map((h) => `<tr><td class="small nowrap">${fmtDate(h.at)}</td><td class="mono xs">${esc(h.action)}</td><td class="small">${esc(h.detail)}</td><td class="small nowrap">${esc(h.by)}</td></tr>`).join('')}</tbody></table></div></div>`;
  },
};

// Global pages that work on one selected job
async function jobScoped(view, q, tab, title, sub) {
  await meta();
  const jobs = (await api('production/jobs')).filter((j) => j.status !== 'Cancelled');
  const sel = q.get('j') || state.lastJob || jobs[0]?.id;
  view.innerHTML = `<div class="page-head"><div><h2>${title}</h2><p>${sub}</p></div><span class="spacer"></span><div><label class="f">Job card</label><select class="input" id="js" style="min-width:340px">${jobs.map((j) => `<option value="${j.id}" ${j.id === sel ? 'selected' : ''}>${j.id} · SO ${esc(j.soNo)} · ${esc(j.customer)} · ${esc(j.status)}</option>`).join('')}</select></div></div><div id="tab-body"></div>`;
  $('#js').onchange = () => (location.hash = `#/${location.hash.slice(2).split('?')[0]}?j=${$('#js').value}`);
  if (!sel) { $('#tab-body').innerHTML = `<div class="card">${empty('No job cards yet.', 'enq')}</div>`; return; }
  state.lastJob = sel;
  const j = await api(`production/jobs/${sel}`);
  await TAB_RENDER[tab]($('#tab-body'), j, () => jobScoped(view, new URLSearchParams(`j=${sel}`), tab, title, sub));
}

// ======================================================================
// Raw material planning (all jobs) & Assembly overview
// ======================================================================
async function viewMaterials(view, q) {
  if (q.get('j')) return jobScoped(view, q, 'materials', 'Raw Material Planning', 'Materials for one job card.');
  await meta();
  const jobs = await api('production/jobs');
  const full = await Promise.all(jobs.filter((j) => !/Handed|Cancelled/.test(j.status)).map((j) => api(`production/jobs/${j.id}`)));
  const rows = full.flatMap((j) => { const s = j.sections.find((x) => x.stage === 'material'); return s.steps.filter((x) => !x.na).map((x) => ({ j, x })); });
  const pending = rows.filter((r) => r.x.status !== 'Completed');
  view.innerHTML = `<div class="page-head"><div><h2>Raw Material Planning</h2><p>Material requirements of all open job cards, from the approved BOMs. Late or missing materials first.</p></div></div>
  <div class="kpis kpi-strip" style="grid-template-columns:repeat(3,minmax(0,1fr))!important"><div class="kpi"><div class="k-label">Material lines</div><div class="k-val">${rows.length}</div><div class="k-sub">${full.length} open job cards</div></div><div class="kpi"><div class="k-label">Pending / ordered</div><div class="k-val">${pending.length}</div><div class="k-sub">Not yet available</div></div><div class="kpi"><div class="k-label">Delayed</div><div class="k-val">${pending.filter((r) => r.x.delayed).length}</div><div class="k-sub ${pending.some((r) => r.x.delayed) ? 'red' : ''}">Planned date passed</div></div></div>
  <div class="card"><div class="card-body flush"><table class="t"><thead><tr><th>Job card</th><th>Material</th><th>Required</th><th>Planned</th><th>Actual</th><th>Status</th><th>Supplier / PO</th></tr></thead><tbody>
  ${rows.sort((a, b) => Number(b.x.delayed) - Number(a.x.delayed) || (a.x.status === 'Completed') - (b.x.status === 'Completed')).map(({ j, x }) => `<tr class="click ${x.delayed ? 'late' : ''}" data-mj="${j.id}"><td class="mono nowrap">${j.id}<div class="sub">SO ${esc(j.soNo)}</div></td><td class="primary-text">${esc(x.name)}</td><td class="xs" style="max-width:320px;white-space:pre-line">${esc(x.requiredQty || '—')}</td><td class="nowrap">${dmy(x.plan)}</td><td class="nowrap">${dmy(x.actual)}</td><td>${sp(x.materialStatus || x.status)}${x.delayed ? ` ${pill('Delayed', 'red')}` : ''}</td><td class="small">${esc(x.remarks || '')}</td></tr>`).join('')}</tbody></table></div></div>`;
  $$('[data-mj]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/p-jobs/${tr.dataset.mj}?tab=materials`)));
}

async function viewAssembly(view, q) {
  if (q.get('j')) return jobScoped(view, q, 'assembly', 'Assembly', 'Component readiness, assembly, testing and finishing.');
  await meta();
  const jobs = (await api('production/jobs')).filter((j) => !/Handed|Cancelled/.test(j.status));
  view.innerHTML = `<div class="page-head"><div><h2>Assembly</h2><p>Parts are manufactured first and brought together for assembly. A job enters assembly once every required component is completed (or an authorised override is recorded).</p></div></div>
  <div class="card"><div class="card-body flush"><table class="t"><thead><tr><th>Job card</th><th>Customer</th><th>Components</th><th>Assembly</th><th>Testing</th><th>Current stage</th></tr></thead><tbody>
  ${jobs.map((j) => { const by = (st) => j.sections.filter((s) => s.stage === st); const comp = by('component'); return `<tr class="click" data-aj="${j.id}"><td class="mono">${j.id}<div class="sub">SO ${esc(j.soNo)}</div></td><td>${esc(j.customer)}</td><td>${comp.map((s) => `<span class="chipc ${s.status === 'Completed' ? 'ok' : s.status === 'Delayed' ? 'bad' : ''}" title="${esc(s.status)}">${esc(s.no)} ${esc(s.name)}</span>`).join(' ')}</td><td>${by('assembly').map((s) => sp(s.status)).join('')}</td><td>${by('testing').map((s) => sp(s.status)).join('')}</td><td class="small">${esc(j.stageLabel)}</td></tr>`; }).join('') || '<tr><td colspan="6" class="empty">No open jobs.</td></tr>'}</tbody></table></div></div>`;
  $$('[data-aj]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/p-jobs/${tr.dataset.aj}?tab=assembly`)));
}

// ======================================================================
// Calendar
// ======================================================================
async function viewCalendar(view, q) {
  const mode = q.get('mode') || 'week';
  const anchor = new Date(q.get('d') || today());
  const start = new Date(anchor);
  if (mode === 'week') start.setDate(anchor.getDate() - ((anchor.getDay() + 6) % 7));
  const days = mode === 'week' ? 7 : 1;
  const iso = (dt) => dt.toISOString().slice(0, 10);
  const end = new Date(start); end.setDate(start.getDate() + days - 1);
  const items = await api(`production/calendar?from=${iso(start)}&to=${iso(end)}`);
  const shift = (n) => { const d = new Date(anchor); d.setDate(d.getDate() + n * days); return `#/p-calendar?mode=${mode}&d=${iso(d)}`; };
  const cols = Array.from({ length: days }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return iso(d); });
  view.innerHTML = `<div class="page-head"><div><h2>Production Calendar</h2><p>Planned activities on their planned date; completed ones on their actual date. Red = delayed, green = completed, amber = completed later than planned.</p></div></div>
  <div class="toolbar"><div class="seg"><button class="${mode === 'week' ? 'on' : ''}" data-mode="week">Week</button><button class="${mode === 'day' ? 'on' : ''}" data-mode="day">Day</button></div>
    <a class="btn sm" href="${shift(-1)}">←</a><a class="btn sm" href="#/p-calendar?mode=${mode}">Today</a><a class="btn sm" href="${shift(1)}">→</a><strong>${dmy(iso(start))}${days > 1 ? ` – ${dmy(iso(end))}` : ''}</strong></div>
  <div class="cal" style="grid-template-columns:repeat(${days},minmax(0,1fr))">${cols.map((c) => `<div class="cal-col ${c === today() ? 'today' : ''}"><div class="cal-h">${new Date(c).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })}</div>
    ${items.filter((i) => (i.actual || i.plan) === c).map((i) => `<a class="cal-i ${i.status === 'Delayed' ? 'late' : i.status === 'Completed' ? (i.late ? 'lateDone' : 'done') : ''}" href="#/p-jobs/${i.job}?tab=tracking"><div class="t1">${esc(i.step)}</div><div class="t2">${i.job} · ${esc(i.section)}</div>${i.person ? `<div class="t2">${esc(i.person)}</div>` : ''}</a>`).join('') || '<div class="xs muted" style="padding:6px">—</div>'}</div>`).join('')}</div>`;
  $$('[data-mode]', view).forEach((b) => (b.onclick = () => (location.hash = `#/p-calendar?mode=${b.dataset.mode}&d=${iso(anchor)}`)));
}

// ======================================================================
// Reports
// ======================================================================
async function viewReports(view, q) {
  const r = await api('production/reports');
  const tab = q.get('r') || 'register';
  const csv = (rows, cols) => { const s = [cols.map((c) => c[0]).join(','), ...rows.map((x) => cols.map((c) => `"${String(c[1](x) ?? '').replace(/"/g, '""')}"`).join(','))].join('\n'); return URL.createObjectURL(new Blob([s], { type: 'text/csv' })); };
  const REPORTS = {
    register: ['Job Card Register', r.register, [['Job card', (x) => x.id], ['SO', (x) => x.soNo], ['Customer', (x) => x.customer], ['Product', (x) => x.partDescription], ['Qty', (x) => x.quantity], ['Issued', (x) => x.issueDate], ['Committed', (x) => x.committedDate], ['Drawing', (x) => x.drawing], ['QAP', (x) => x.qap], ['Status', (x) => x.status], ['Progress %', (x) => Math.round(x.progress * 100)]]],
    active: ['Active Production Jobs', r.register.filter((x) => !/Completed|Handed|Cancelled/.test(x.status)), [['Job card', (x) => x.id], ['SO', (x) => x.soNo], ['Customer', (x) => x.customer], ['Stage', (x) => x.stageLabel], ['Progress %', (x) => Math.round(x.progress * 100)], ['Committed', (x) => x.committedDate], ['Delayed', (x) => (x.delayed ? 'Yes' : '')]]],
    completed: ['Completed Production Jobs', r.register.filter((x) => /Completed|Handed/.test(x.status)), [['Job card', (x) => x.id], ['SO', (x) => x.soNo], ['Customer', (x) => x.customer], ['Issued', (x) => x.issueDate], ['Completed', (x) => x.actualCompletionDate], ['Lead time (days)', (x) => x.leadDays], ['Status', (x) => x.status]]],
    delayed: ['Delayed Production Activities', r.delayed, [['Job card', (x) => x.job], ['Section', (x) => x.section], ['Step', (x) => x.step], ['Planned', (x) => x.plan], ['Actual', (x) => x.actual], ['Variance (days)', (x) => x.varianceDays ?? 'open'], ['Remarks', (x) => x.remarks]]],
    component: ['Component-wise Production Status', r.componentStatus, [['Job card', (x) => x.job], ['SO', (x) => x.so], ['No.', (x) => x.no], ['Component', (x) => x.component], ['Done', (x) => `${x.done}/${x.applicable}`], ['Status', (x) => x.status], ['Conclusion', (x) => x.conclusion], ['Responsible', (x) => x.person]]],
    pva: ['Planned vs Actual Dates', r.planVsActual, [['Job card', (x) => x.job], ['Section', (x) => x.section], ['Step', (x) => x.step], ['Planned', (x) => x.plan], ['Actual', (x) => x.actual], ['Variance (days)', (x) => x.varianceDays], ['Status', (x) => x.status]]],
    lead: ['Production Lead Time', r.register.filter((x) => x.leadDays != null), [['Job card', (x) => x.id], ['SO', (x) => x.soNo], ['Issued', (x) => x.issueDate], ['Completed', (x) => x.actualCompletionDate], ['Lead time (days)', (x) => x.leadDays]]],
    assembly: ['Assembly Status', r.componentStatus.filter((x) => x.stage === 'assembly'), [['Job card', (x) => x.job], ['SO', (x) => x.so], ['Assembly', (x) => x.component], ['Done', (x) => `${x.done}/${x.applicable}`], ['Status', (x) => x.status], ['Welder', (x) => x.person]]],
    completion: ['Production Completion Report', r.register.filter((x) => /Completed|Handed/.test(x.status)), [['Job card', (x) => x.id], ['SO', (x) => x.soNo], ['Customer', (x) => x.customer], ['Product', (x) => x.partDescription], ['Qty', (x) => x.quantity], ['Completed', (x) => x.actualCompletionDate], ['Committed', (x) => x.committedDate], ['On time', (x) => (x.actualCompletionDate && x.committedDate ? (x.actualCompletionDate <= x.committedDate ? 'Yes' : 'No') : '')], ['Status', (x) => x.status]]],
  };
  const [title, rows, cols] = REPORTS[tab];
  view.innerHTML = `<div class="page-head"><div><h2>Production Reports</h2><p>All reports export to CSV (opens in Excel).</p></div></div>
  <div class="tabs proj-tabs">${Object.entries(REPORTS).map(([k, v]) => `<button class="${k === tab ? 'active' : ''}" data-r="${k}">${v[0]}</button>`).join('')}</div>
  <div class="card"><div class="card-head"><h3>${title}</h3><span class="xs muted">${rows.length} rows</span><span class="spacer"></span><a class="btn sm" download="${tab}.csv" href="${csv(rows, cols)}">${icon('dl')} CSV</a></div><div class="card-body flush">${rows.length ? `<div class="table-wrap"><table class="t"><thead><tr>${cols.map((c) => `<th>${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${rows.map((x) => `<tr>${cols.map((c) => `<td class="small">${esc(c[1](x) ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : empty('No rows.', 'logs')}</div></div>`;
  $$('[data-r]', view).forEach((b) => (b.onclick = () => (location.hash = `#/p-reports?r=${b.dataset.r}`)));
}

// ======================================================================
// Process configuration
// ======================================================================
async function viewConfig(view, q) {
  await meta(true);
  const r = META.routes.find((x) => x.id === q.get('route')) || META.routes[0];
  const ed = can('config.edit');
  const draft = JSON.parse(JSON.stringify(r));
  const render = () => {
    $('#route-body').innerHTML = draft.sections.map((s, si) => `<div class="card cfg-sec ${s.active === false ? 'off' : ''}"><div class="card-head">
      <input class="input sm" style="width:52px" data-s="${si}|no" value="${esc(s.no)}" ${ed ? '' : 'disabled'}><input class="input sm" style="width:200px" data-s="${si}|name" value="${esc(s.name)}" ${ed ? '' : 'disabled'}>
      <select class="input sm" style="width:auto" data-s="${si}|stage" ${ed ? '' : 'disabled'}>${META.stages.map((st) => `<option value="${st}" ${s.stage === st ? 'selected' : ''}>${esc(META.stageLabels[st])}</option>`).join('')}</select>
      <input class="input sm" style="width:230px" data-s="${si}|personLabel" value="${esc(s.personLabel || '')}" placeholder="e.g. Mention Welder name" ${ed ? '' : 'disabled'}>
      <label class="row xs"><input type="checkbox" data-s="${si}|conclusion" ${s.conclusion ? 'checked' : ''} ${ed ? '' : 'disabled'}> Conclusion row</label>
      <label class="row xs"><input type="checkbox" data-s="${si}|active" ${s.active !== false ? 'checked' : ''} ${ed ? '' : 'disabled'}> Enabled</label><span class="spacer"></span>
      ${ed ? `<button class="btn ghost sm" data-mv="${si}|-1">↑</button><button class="btn ghost sm" data-mv="${si}|1">↓</button><button class="btn ghost sm" data-del="${si}">${icon('trash')}</button>` : ''}</div>
      <div class="card-body flush"><table class="t"><thead><tr><th>#</th><th>Process step</th><th>QC checkpoint</th><th>Needs approval</th><th>Selectable test</th><th>Enabled</th><th></th></tr></thead><tbody>
      ${s.steps.map((x, xi) => `<tr><td class="muted">${xi + 1}</td><td><input class="input sm" data-x="${si}|${xi}|name" value="${esc(x.name)}" ${ed ? '' : 'disabled'}></td>${['requiresQC', 'requiresApproval', 'selectable', 'active'].map((f) => `<td><input type="checkbox" data-x="${si}|${xi}|${f}" ${(f === 'active' ? x.active !== false : x[f]) ? 'checked' : ''} ${ed ? '' : 'disabled'}></td>`).join('')}<td class="nowrap">${ed ? `<button class="btn ghost sm" data-xmv="${si}|${xi}|-1">↑</button><button class="btn ghost sm" data-xmv="${si}|${xi}|1">↓</button><button class="btn ghost sm" data-xdel="${si}|${xi}">${icon('trash')}</button>` : ''}</td></tr>`).join('')}
      ${ed ? `<tr><td></td><td colspan="6"><button class="btn sm" data-xadd="${si}">${icon('plus')} Add step</button></td></tr>` : ''}</tbody></table></div></div>`).join('') + (ed ? `<button class="btn" id="sadd">${icon('plus')} Add component / section</button>` : '');
    $$('[data-s]', view).forEach((i) => (i.onchange = () => { const [si, f] = i.dataset.s.split('|'); draft.sections[si][f] = i.type === 'checkbox' ? i.checked : i.value; }));
    $$('[data-x]', view).forEach((i) => (i.onchange = () => { const [si, xi, f] = i.dataset.x.split('|'); draft.sections[si].steps[xi][f] = i.type === 'checkbox' ? i.checked : i.value; }));
    const mv = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; render(); };
    $$('[data-mv]', view).forEach((b) => (b.onclick = () => { const [si, d] = b.dataset.mv.split('|').map(Number); mv(draft.sections, si, d); }));
    $$('[data-xmv]', view).forEach((b) => (b.onclick = () => { const [si, xi, d] = b.dataset.xmv.split('|').map(Number); mv(draft.sections[si].steps, xi, d); }));
    $$('[data-del]', view).forEach((b) => (b.onclick = () => { draft.sections.splice(Number(b.dataset.del), 1); render(); }));
    $$('[data-xdel]', view).forEach((b) => (b.onclick = () => { const [si, xi] = b.dataset.xdel.split('|').map(Number); draft.sections[si].steps.splice(xi, 1); render(); }));
    $$('[data-xadd]', view).forEach((b) => (b.onclick = () => { draft.sections[Number(b.dataset.xadd)].steps.push({ name: 'New step', active: true }); render(); }));
    if ($('#sadd')) $('#sadd').onclick = () => { draft.sections.push({ no: String(draft.sections.length), name: 'New component', stage: 'component', personLabel: '', conclusion: true, active: true, steps: [{ name: 'New step', active: true }] }); render(); };
  };
  view.innerHTML = `<div class="page-head"><div><h2>Process Configuration</h2><p>Components and process routes as on the job card. Changes apply to job cards issued afterwards; existing cards keep their own copy.</p></div><span class="spacer"></span>${ed ? `<button class="btn" id="clone">${icon('copy')} Clone route</button><button class="btn black" id="save">Save route</button>` : '<span class="xs muted">Admin only</span>'}</div>
  <div class="toolbar"><select class="input" id="rsel" style="min-width:360px">${META.routes.map((x) => `<option value="${x.id}" ${x.id === r.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
    <input class="input" id="rname" value="${esc(r.name)}" style="min-width:300px" ${ed ? '' : 'disabled'}><input class="input" id="rmatch" value="${esc(r.productMatch || '')}" placeholder="Product match (regex)" title="Used to pick the route for a product type" ${ed ? '' : 'disabled'}></div>
  ${r.source ? `<div class="banner blue">${icon('info')}<div>${esc(r.source)}</div></div>` : ''}
  <div id="route-body" class="stack"></div>`;
  render();
  $('#rsel').onchange = () => (location.hash = `#/p-config?route=${$('#rsel').value}`);
  if ($('#save')) $('#save').onclick = async () => { await tryAct(() => api(`production/routes/${r.id}`, { method: 'PUT', body: { name: $('#rname').value, productMatch: $('#rmatch').value, sections: draft.sections } }), 'Route saved'); router(); };
  if ($('#clone')) $('#clone').onclick = () => reasonModal('Clone route', async (name) => { const n = await tryAct(() => api('production/routes', { body: { cloneOf: r.id, name } })); location.hash = `#/p-config?route=${n.id}`; }, 'Name of the new route (e.g. Rectangular expansion joint)');
}

// ======================================================================
// Users & permissions, Settings
// ======================================================================
async function viewUsers(view) {
  await meta(true);
  const roles = Object.keys(META.roles);
  const perms = Object.keys(META.matrix);
  const manage = can('users.manage');
  view.innerHTML = `<div class="page-head"><div><h2>Users &amp; Permissions</h2><p>Production roles. Permissions are enforced by the server on every request.</p></div><span class="spacer"></span>${manage ? `<button class="btn black lg" id="add">${icon('plus')} Add user</button>` : ''}</div>
  <div class="grid g-2" style="align-items:start">
    <div class="card"><div class="card-head"><h3>Production &amp; quality users</h3></div><div class="card-body flush"><table class="t"><tbody>${META.users.map((u) => `<tr><td><div class="primary-text">${esc(u.name)}</div><div class="sub">${esc(u.email)}</div></td><td>${manage ? `<select class="input sm" data-role="${u.id}" style="width:auto">${roles.filter((r) => !['design_engineer', 'design_manager', 'salesperson'].includes(r)).map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${esc(META.roles[r])}</option>`).join('')}</select>` : esc(META.roles[u.role])}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-head"><h3>Permission matrix</h3></div><div class="card-body flush" style="overflow-x:auto"><table class="t"><thead><tr><th>Permission</th>${['admin', 'production_manager', 'production_supervisor', 'production_operator', 'quality', 'design_engineer'].map((r) => `<th class="xs">${esc(META.roles[r])}</th>`).join('')}</tr></thead><tbody>${perms.map((p) => `<tr><td class="mono xs">${p}</td>${['admin', 'production_manager', 'production_supervisor', 'production_operator', 'quality', 'design_engineer'].map((r) => `<td>${META.matrix[p].includes(r) ? '✓' : ''}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <div class="xs muted" style="padding:10px 12px">Operators can update only the sections assigned to them. Design users have read-only access to production.</div></div></div></div>`;
  $$('[data-role]', view).forEach((s) => (s.onchange = () => tryAct(() => api(`production/users/${s.dataset.role}`, { method: 'PATCH', body: { role: s.value } }), 'Role updated')));
  if ($('#add')) $('#add').onclick = () => {
    const m = modal({ title: 'Add user', body: `<div class="form-grid"><div><label class="f">Name</label><input class="input" id="u-n"></div><div><label class="f">Email</label><input class="input" id="u-e"></div><div><label class="f">Role</label><select class="input" id="u-r">${['production_manager', 'production_supervisor', 'production_operator', 'quality'].map((r) => `<option value="${r}">${esc(META.roles[r])}</option>`).join('')}</select></div><div><label class="f">Password (8+ characters)</label><input class="input" type="password" id="u-p"></div></div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Add</button>' });
    $('#ok', m.el).onclick = async () => { await tryAct(() => api('production/users', { body: { name: $('#u-n', m.el).value, email: $('#u-e', m.el).value, role: $('#u-r', m.el).value, password: $('#u-p', m.el).value } }), 'User added'); m.close(); router(); };
  };
}

async function viewSettings(view) {
  await meta(true);
  const ed = can('config.edit');
  view.innerHTML = `<div class="page-head"><div><h2>Production Settings</h2></div><span class="spacer"></span>${ed ? '<button class="btn black" id="save">Save</button>' : ''}</div>
  <div class="grid g-2" style="align-items:start"><div class="card"><div class="card-head"><h3>General</h3></div><div class="card-body"><div class="form-grid">
    <div class="full"><label class="f">Serial number pattern</label><input class="input mono" id="s-sn" value="${esc(META.settings.serialPattern)}" ${ed ? '' : 'disabled'}><div class="hint">{SO} = sales order no., {N} = unit number. Example: SO-2611-021-01.</div></div>
    <div><label class="f">Warn when committed date is within (days)</label><input class="input" type="number" id="s-w" value="${META.settings.warnDays}" ${ed ? '' : 'disabled'}></div></div></div></div>
  <div class="card"><div class="card-head"><h3>Format notes – awaiting confirmation</h3></div><div class="card-body small"><ul style="margin:0;padding-left:18px;line-height:1.7">
    <li>Job card sections <strong>4, 5 and 6</strong> were not visible in the shared screenshots – add them in Process Configuration once confirmed.</li>
    <li>The <strong>Inspection Report</strong> format was not received – the Quality handover lists units and components without dimensions until it is.</li>
    <li>Statuses Not Started / Pending / In Progress / On Hold / Completed / Rejected-Rework are fixed; <em>Delayed</em> is computed from planned vs actual dates.</li></ul></div></div></div>`;
  if ($('#save')) $('#save').onclick = () => tryAct(() => api('production/settings', { method: 'PUT', body: { serialPattern: $('#s-sn').value, warnDays: $('#s-w').value } }), 'Saved');
}
