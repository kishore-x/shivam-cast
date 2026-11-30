// Quality & Inspection module UI (fourth module in the sidebar switch).
let $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router;
let META = null;

export function registerQuality(SC) {
  ({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router } = SC);
  const reg = (type) => (v, q) => viewRegister(v, q, type);
  return {
    nav: [
      ['q-dashboard', 'Dashboard', 'dash'], ['q-workspace', 'Inspection Workspace', 'target'], ['q-dimensional', 'Dimensional Reports', 'edit'], ['q-pmi', 'PMI Reports', 'cpu'],
      ['q-overlay', 'Overlay Reports', 'building'], ['q-inprocess', 'In-Process Inspection', 'route'], ['q-final', 'Final Testing', 'shield'], ['q-mtc', 'MTC Register', 'clip'],
      ['q-customer', 'Customer Inspection Reports', 'send'], ['q-packages', 'Customer Document Packages', 'mail'], ['q-reports', 'Quality Reports', 'logs'], ['q-settings', 'Settings', 'settings'],
    ],
    routes: { 'q-dashboard': viewDashboard, 'q-workspace': viewWorkspace, 'q-dimensional': reg('dimensional'), 'q-pmi': reg('pmi'), 'q-overlay': reg('overlay'), 'q-inprocess': reg('inprocess'), 'q-final': reg('final'), 'q-mtc': viewMtc, 'q-customer': viewCustomer, 'q-packages': viewPackages, 'q-reports': viewReports, 'q-settings': viewSettings },
    detail: { 'q-dimensional': viewReport, 'q-pmi': viewReport, 'q-overlay': viewReport, 'q-inprocess': viewReport, 'q-final': viewReport, 'q-packages': viewPackage, 'q-workspace': viewWorkspaceJob },
  };
}

async function meta(force) { if (!META || force) META = await api('quality/meta'); return META; }
const can = (p) => META?.permissions?.includes(p);
const ROUTE = { dimensional: 'q-dimensional', pmi: 'q-pmi', overlay: 'q-overlay', inprocess: 'q-inprocess', final: 'q-final' };
const dmy = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('.') : '—');
const SC = { Approved: 'green', 'Ready for Submission': 'violet', Submitted: 'green', Draft: 'grey', 'Awaiting Review': 'amber', Rejected: 'red', 'Rework Required': 'red', Completed: 'green', 'In Progress': 'blue', Pending: 'grey', 'N/A': 'grey', Failed: 'red', 'Not Started': 'grey', 'Awaiting approval': 'amber', Passed: 'green', Verified: 'green', 'Linked to Job': 'green', 'Submitted to Customer': 'green', Uploaded: 'blue', 'Under Verification': 'amber', 'Awaiting MTC': 'red', 'Documents Incomplete': 'red', 'Ready for Review': 'amber', 'Approved for Submission': 'violet', 'Preparation Pending': 'grey' };
const sp = (s) => pill(s, SC[s] || 'grey');
const today = () => new Date().toISOString().slice(0, 10);
const b64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
const rowOf = (r) => `<tr class="click" data-rep="${r.id}" data-t="${r.type}"><td class="mono nowrap">${esc(r.number)}${r.rev ? `<div class="sub">rev ${r.rev}</div>` : ''}</td><td class="nowrap">${esc(r.label)}</td><td class="mono small">${esc(r.jobId)}<div class="sub">SO ${esc(r.soNo)}</div></td><td>${esc(r.customer)}</td><td class="small">${esc(r.component || '—')}${r.serials.length ? `<div class="sub">${r.serials.length} unit${r.serials.length > 1 ? 's' : ''}</div>` : ''}</td><td class="small nowrap">${esc(r.inspector || '')}<div class="sub">${dmy(r.date)}</div></td><td>${sp(r.status)}${r.fails ? ` ${pill(`${r.fails} failed`, 'red')}` : ''}${r.customerStatus ? `<div class="sub">${esc(r.customerStatus)}</div>` : ''}</td></tr>`;
const repTable = (rows) => rows.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Report no.</th><th>Type</th><th>Job / SO</th><th>Customer</th><th>Component</th><th>Inspector / date</th><th>Status</th></tr></thead><tbody>${rows.map(rowOf).join('')}</tbody></table></div>` : empty('No reports.', 'logs');
const bindReps = (el) => $$('[data-rep]', el).forEach((tr) => (tr.onclick = () => (location.hash = `#/${ROUTE[tr.dataset.t]}/${tr.dataset.rep}`)));

// ======================================================================
async function viewDashboard(view, q) {
  await meta();
  const d = await api('quality/dashboard');
  const k = d.kpis;
  const cell = (l, v, s, href, red) => `<div class="kpi" ${href ? `data-href="${href}"` : ''}><div class="k-label">${l}</div><div class="k-val">${v}</div><div class="k-sub ${red ? 'red' : ''}">${s}</div></div>`;
  const filt = d.recent.filter((r) => (!q.get('customer') || r.customer === q.get('customer')) && (!q.get('type') || r.type === q.get('type')) && (!q.get('inspector') || r.inspector === q.get('inspector')) && (!q.get('status') || r.status === q.get('status')) && (!q.get('job') || r.jobId === q.get('job')) && (!q.get('from') || r.date >= q.get('from')) && (!q.get('to') || r.date <= q.get('to')));
  const customers = [...new Set(d.jobs.map((j) => j.customer))];
  const opt = (v, l, s) => `<option value="${esc(v)}" ${s === v ? 'selected' : ''}>${esc(l)}</option>`;
  view.innerHTML = `<div class="page-head"><div><h2>Quality &amp; Inspection</h2><p>Dimensional, PMI, overlay, in-process and final testing reports, serial-number-wise, with supplier MTCs and customer document packages.</p></div></div>
  <div class="toolbar"><label class="small">From <input class="input sm" type="date" id="f-from" value="${esc(q.get('from') || '')}" style="width:auto"></label><label class="small">to <input class="input sm" type="date" id="f-to" value="${esc(q.get('to') || '')}" style="width:auto"></label>
    <select class="input" id="f-c"><option value="">All customers</option>${customers.map((c) => opt(c, c, q.get('customer'))).join('')}</select><select class="input" id="f-j"><option value="">All job cards / SO</option>${d.jobs.map((j) => opt(j.id, `${j.id} · SO ${j.soNo}`, q.get('job'))).join('')}</select>
    <select class="input" id="f-t"><option value="">All inspection types</option>${META.reportTypes.map((t) => opt(t, META.formats[t].short, q.get('type'))).join('')}</select><select class="input" id="f-i"><option value="">All inspectors</option>${META.inspectors.map((i) => opt(i.name, i.name, q.get('inspector'))).join('')}</select>
    <select class="input" id="f-s"><option value="">All statuses</option>${META.reportStatus.map((s) => opt(s, s, q.get('status'))).join('')}</select></div>
  <div class="kpis kpi-strip" style="grid-template-columns:repeat(6,minmax(0,1fr))!important;margin-bottom:0;border-bottom-left-radius:0;border-bottom-right-radius:0">
    ${cell('Total Active Jobs', k.activeJobs, 'In production or quality', '#/q-workspace')}${cell('Awaiting Inspection', k.awaitingInspection, 'Handed over, no dimensional report', '#/q-workspace')}${cell('Inspections In Progress', k.inProgress, 'Drafts and rework', '#/q-dimensional')}${cell('Pending Approval', k.pendingApproval, 'Awaiting Quality Manager', '#/q-dimensional?status=Awaiting%20Review')}${cell('Completed Inspections', k.completed, 'Approved reports', '#/q-reports')}${cell('Passed Inspections', k.passed, 'Approved, nothing failed', '')}</div>
  <div class="kpis kpi-strip" style="grid-template-columns:repeat(6,minmax(0,1fr))!important;border-top:none;border-top-left-radius:0;border-top-right-radius:0">
    ${cell('Failed Inspections', k.failed, k.failed ? 'Items failed – stay visible' : 'None', '#/q-reports?r=failed', k.failed)}${cell('Reports Generated', k.generated, 'Approved, printable', '')}${cell('Pending Submission', k.pendingSubmission, 'Approved, not yet sent', '#/q-customer')}${cell('Missing Supplier MTCs', k.missingMtc, 'Jobs or MTCs without a document', '#/q-mtc', k.missingMtc)}${cell('Packages Ready', k.packagesReady, 'Approved for submission', '#/q-packages')}${cell('Packages Submitted', k.packagesSubmitted, 'Sent to customer', '#/q-packages')}</div>
  <div class="grid g-dash"><div class="card"><div class="card-head"><h3>Recent inspection activity</h3></div><div class="card-body flush">${repTable(filt)}</div></div>
    <div class="stack"><div class="card"><div class="card-head"><h3>Pending actions</h3><span class="xs muted">${d.pending.length}</span></div><div class="card-body flush">${d.pending.length ? `<table class="t"><tbody>${d.pending.map((p) => `<tr class="click" data-go="${p.reportId ? `report|${p.reportId}` : p.jobId ? `job|${p.jobId}` : 'mtc'}"><td>${pill(p.kind, p.kind === 'Failed inspection' || p.kind === 'Missing MTC' ? 'red' : 'amber')}</td><td class="small">${esc(p.text)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nothing pending.</div>'}</div></div>
      <div class="card"><div class="card-head"><h3>Audit trail</h3></div><ul class="feed" style="max-height:300px;overflow:auto">${d.activity.map((a) => `<li><span class="ic user">${icon('edit')}</span><div><div class="msg">${esc(a.detail)}</div><div class="meta">${ago(a.at)} · ${esc(a.by)}</div></div></li>`).join('')}</ul></div></div></div>`;
  $$('[data-href]', view).forEach((c) => c.dataset.href && (c.onclick = () => (location.hash = c.dataset.href)));
  bindReps(view);
  $$('[data-go]', view).forEach((tr) => (tr.onclick = async () => { const [k, id] = tr.dataset.go.split('|'); if (k === 'mtc') location.hash = '#/q-mtc'; else if (k === 'job') location.hash = `#/q-workspace/${id}`; else { const r = await api(`quality/reports/${id}`); location.hash = `#/${ROUTE[r.type]}/${id}`; } }));
  const apply = () => { const p = new URLSearchParams(); [['from', '#f-from'], ['to', '#f-to'], ['customer', '#f-c'], ['job', '#f-j'], ['type', '#f-t'], ['inspector', '#f-i'], ['status', '#f-s']].forEach(([k, s]) => $(s).value && p.set(k, $(s).value)); location.hash = `#/q-dashboard${p.toString() ? '?' + p : ''}`; };
  ['#f-from', '#f-to', '#f-c', '#f-j', '#f-t', '#f-i', '#f-s'].forEach((s) => ($(s).onchange = apply));
}

// ======================================================================
async function viewRegister(view, q, type) {
  await meta();
  const f = META.formats[type];
  const params = new URLSearchParams(q); params.set('type', type);
  const rows = await api(`quality/reports?${params}`);
  const opt = (v, l, s) => `<option value="${esc(v)}" ${s === v ? 'selected' : ''}>${esc(l)}</option>`;
  view.innerHTML = `<div class="page-head"><div><h2>${esc(f.label === 'Dimensional Inspection Report' ? 'Dimensional Reports' : f.short + (type === 'final' ? '' : 's'))}</h2><p>${esc(f.source)}. Placeholder layout until Shivam Cast’s own format is supplied. Reports are created from a job handed over by Production and pre-filled from Sales, Design and Production records.</p></div><span class="spacer"></span>${can('report.create') ? `<button class="btn black lg" id="new">${icon('plus')} New ${esc(f.short)}</button>` : ''}</div>
  <div class="toolbar"><div class="search-box">${icon('search')}<input class="input" id="f-q" placeholder="Report no., job, SO, customer…" value="${esc(q.get('q') || '')}" style="width:280px"></div><select class="input" id="f-s"><option value="">All statuses</option>${META.reportStatus.map((s) => opt(s, s, q.get('status'))).join('')}</select></div>
  <div class="card"><div class="card-body flush">${repTable(rows)}</div></div>`;
  const apply = () => { const p = new URLSearchParams(); if ($('#f-q').value) p.set('q', $('#f-q').value); if ($('#f-s').value) p.set('status', $('#f-s').value); location.hash = `#/${ROUTE[type]}${p.toString() ? '?' + p : ''}`; };
  $('#f-s').onchange = apply; $('#f-q').onkeydown = (e) => e.key === 'Enter' && apply();
  bindReps(view);
  if ($('#new')) $('#new').onclick = () => newReportModal(type);
}

async function newReportModal(type, jobId) {
  await meta(true);
  const f = META.formats[type];
  const eligible = META.jobs.filter((j) => ['inprocess'].includes(type) ? true : /Handed to Quality|Production Completed/.test(j.status));
  const m = modal({ title: `New ${f.label}`, wide: true, body: `${eligible.length ? '' : `<div class="banner amber">${icon('alert')}<div>No job has been handed over by Production yet.</div></div>`}<div class="form-grid">
    <div class="full"><label class="f">Job card / sales order *</label><select class="input" id="nr-job">${eligible.map((j) => `<option value="${j.id}" ${j.id === jobId ? 'selected' : ''}>${j.id} · SO ${esc(j.soNo)} · ${esc(j.customer)} · ${j.quantity} Nos</option>`).join('')}</select><div class="hint">Customer, drawing, QAP, quantity and description are fetched automatically.</div></div>
    ${['dimensional', 'pmi', 'overlay', 'inprocess'].includes(type) ? `<div><label class="f">Component</label><select class="input" id="nr-comp"><option value="">All / assembly</option>${['Bellow', 'Collar', 'Weld end', 'Flanges', 'Lug', 'Liner'].map((c) => `<option>${c}</option>`).join('')}</select></div>` : ''}
    <div><label class="f">Serial numbers</label><select class="input" id="nr-sn"><option value="all">All units of the job</option><option value="pick">Select specific units…</option></select></div>
    <div class="full hidden" id="nr-snbox"></div></div>
    ${type === 'dimensional' ? '<p class="hint">One report covers all selected serial numbers; measurements are recorded per unit and per component, and the PDF paginates automatically.</p>' : ''}`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Create report</button>' });
  const loadSn = async () => { const ws = await api(`quality/workspace/${$('#nr-job', m.el).value}`); $('#nr-snbox', m.el).innerHTML = ws.units.map((u) => `<label class="row" style="display:inline-flex;margin-right:12px"><input type="checkbox" class="sn" value="${esc(u.sn)}" checked> ${esc(u.sn)}</label>`).join(''); };
  $('#nr-sn', m.el).onchange = async () => { const pick = $('#nr-sn', m.el).value === 'pick'; $('#nr-snbox', m.el).classList.toggle('hidden', !pick); if (pick) await loadSn(); };
  $('#ok', m.el).onclick = async () => {
    const body = { type, jobId: $('#nr-job', m.el).value, component: $('#nr-comp', m.el)?.value || '' };
    if ($('#nr-sn', m.el).value === 'pick') body.serials = $$('.sn:checked', m.el).map((c) => c.value);
    if (type === 'inprocess') body.allowEarly = true;
    const r = await tryAct(() => api('quality/reports', { body }), 'Report created');
    m.close(); location.hash = `#/${ROUTE[type]}/${r.id}`;
  };
}

// ======================================================================
// Inspection workspace
// ======================================================================
async function viewWorkspace(view) {
  await meta();
  const jobs = META.jobs;
  view.innerHTML = `<div class="page-head"><div><h2>Inspection Workspace</h2><p>One quality workspace per job: units, reports, MTCs and packages.</p></div></div>
  <div class="card"><div class="card-body flush"><table class="t"><thead><tr><th>Job card</th><th>Sales order</th><th>Customer</th><th class="right">Units</th><th>Production status</th></tr></thead><tbody>${jobs.map((j) => `<tr class="click" data-j="${j.id}"><td class="mono">${j.id}</td><td>SO ${esc(j.soNo)}</td><td>${esc(j.customer)}</td><td class="right num">${j.quantity}</td><td>${pill(j.status, /Handed|Completed/.test(j.status) ? 'green' : 'grey')}</td></tr>`).join('')}</tbody></table></div></div>`;
  $$('[data-j]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/q-workspace/${tr.dataset.j}`)));
}

async function viewWorkspaceJob(view, id) {
  await meta();
  const w = await api(`quality/workspace/${encodeURIComponent(id)}`);
  const v = w.values, A = w.applicability;
  const cols = ['dimensional', 'pmi', 'overlay', 'final'];
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/q-workspace">← Workspaces</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id">${esc(w.job.id)}</span>${pill(w.job.status, /Handed|Completed/.test(w.job.status) ? 'green' : 'grey')}<a class="small" href="#/p-jobs/${esc(w.job.id)}">Job card →</a>${w.design ? `<a class="small" href="#/d-projects/${esc(w.design.id)}">${esc(w.design.id)} →</a>` : ''}<a class="small" href="#/q-reports?r=trace&so=${encodeURIComponent(w.job.soNo)}">Traceability →</a></div>
  <h2>SO ${esc(v.soNo)} · ${esc(v.customer)}</h2><div class="muted">${esc(v.description)} · ${v.quantity} Nos · Drawing ${esc(v.drawingNo)} rev ${esc(v.drawingRev)} · QAP ${esc(v.qapNo)}</div>
  <div class="actions">${can('report.create') ? cols.concat(['inprocess']).map((t) => `<button class="btn" data-new="${t}">${icon('plus')} ${esc(META.formats[t].short)}</button>`).join('') : ''}${can('mtc.upload') ? `<button class="btn" id="up-mtc">${icon('clip')} Upload MTC</button>` : ''}${can('package.prepare') ? `<button class="btn black" id="new-pkg">${icon('send')} Customer document package</button>` : ''}</div></div>
  <div class="grid g-main" style="align-items:start"><div class="stack">
    <div class="card"><div class="card-head"><h3>Serial-number-wise status</h3><span class="spacer"></span><span class="xs muted">Applicable reports</span>${cols.map((c) => `<label class="row xs" style="margin-left:8px"><input type="checkbox" data-app="${c}" ${A[c] ? 'checked' : ''} ${can('report.create') ? '' : 'disabled'}> ${c === 'dimensional' ? 'Dimension' : c.toUpperCase().slice(0, 3) === 'FIN' ? 'Final' : c.toUpperCase()}</label>`).join('')}</div>
      <div class="card-body flush"><table class="t"><thead><tr><th>Serial Number</th><th>Dimensional Inspection</th><th>PMI</th><th>Overlay</th><th>Final testing</th><th>Overall Status</th></tr></thead><tbody>${w.units.map((u) => `<tr><td class="mono">${esc(u.sn)}</td><td>${sp(u.dimensional)}</td><td>${sp(u.pmi)}</td><td>${sp(u.overlay)}</td><td>${sp(u.final)}</td><td>${sp(u.overall)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-head"><h3>Inspection reports</h3></div><div class="card-body flush">${repTable(w.reports)}</div></div></div>
  <div class="stack"><div class="card"><div class="card-head"><h3>Supplier MTCs</h3></div><div class="card-body flush">${w.mtcs.length ? `<table class="t"><tbody>${w.mtcs.map((m) => `<tr><td><div class="primary-text">${esc(m.certNo || '(no cert no.)')}</div><div class="sub">${esc(m.supplier)} · ${esc(m.grade)} · heat ${esc(m.heat || '—')}</div></td><td>${sp(m.status)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No MTC linked yet.</div>'}</div></div>
    <div class="card"><div class="card-head"><h3>Document packages</h3></div><div class="card-body flush">${w.packages.length ? `<table class="t"><tbody>${w.packages.map((p) => `<tr class="click" data-pkg="${p.id}"><td class="mono">${esc(p.number)}</td><td>${sp(p.status)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No package yet.</div>'}</div></div>
    <div class="card"><div class="card-head"><h3>Production handover</h3></div><div class="card-body small">${w.jobFull.handover ? `Handed over ${fmtDate(w.jobFull.handover.at)} by ${esc(w.jobFull.handover.by)} · ${w.jobFull.handover.receivedBy ? `received by ${esc(w.jobFull.handover.receivedBy)}` : 'not yet acknowledged'}` : 'Not handed over yet.'}</div></div></div></div>`;
  $$('[data-new]', view).forEach((b) => (b.onclick = () => newReportModal(b.dataset.new, id)));
  $$('[data-app]', view).forEach((c) => (c.onchange = async () => { await tryAct(() => api(`quality/workspace/${id}`, { method: 'PATCH', body: { [c.dataset.app]: c.checked } }), 'Saved'); router(); }));
  $$('[data-pkg]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/q-packages/${tr.dataset.pkg}`)));
  bindReps(view);
  if ($('#up-mtc')) $('#up-mtc').onclick = () => mtcModal(id);
  if ($('#new-pkg')) $('#new-pkg').onclick = async () => { const p = await tryAct(() => api('quality/packages', { body: { jobId: id } }), 'Package started'); location.hash = `#/q-packages/${p.id}`; };
}

// ======================================================================
// Report editor
// ======================================================================
function apBox(r) {
  const st = r.status;
  const btns = [];
  if (['Draft', 'Rejected', 'Rework Required'].includes(st) && can('report.submit')) btns.push('<button class="btn black sm" data-a="submit">Submit for review</button>');
  if (st === 'Awaiting Review' && can('report.submit')) btns.push('<button class="btn sm" data-a="withdraw">Withdraw</button>');
  if (st === 'Awaiting Review' && can('report.approve')) btns.push('<button class="btn black sm" data-a="review|Approved">Approve</button><button class="btn sm" data-a="review|Rework Required">Rework required</button><button class="btn danger sm" data-a="review|Rejected">Reject</button>');
  if (['Approved', 'Ready for Submission', 'Submitted'].includes(st) && can('report.edit')) btns.push('<button class="btn sm" data-a="revise">New revision</button>');
  return `<div class="ap-box ${['Approved', 'Ready for Submission', 'Submitted'].includes(st) ? 'ok' : st === 'Awaiting Review' ? 'wait' : ''}"><div><div class="row"><strong>${esc(r.number)}</strong>${sp(st)}<span class="xs muted">rev ${r.rev}</span>${r.customerStatus ? pill(r.customerStatus, 'green') : ''}</div><div class="xs muted" style="margin-top:3px">${r.approvedBy ? `Approved by ${esc(r.approvedBy)} · ${fmtShort(r.approvedAt)}` : r.reviewedBy ? `${esc(st)} – ${esc(r.reviewedBy)}${r.reviewComment ? ` “${esc(r.reviewComment)}”` : ''}` : r.submittedBy ? `Submitted by ${esc(r.submittedBy)}` : `Created by ${esc(r.createdBy)}`}${['Approved', 'Ready for Submission', 'Submitted'].includes(st) ? ' · locked – changes need a new revision' : ''}</div></div><span class="spacer"></span><div class="row">${btns.join('')}</div></div>`;
}

async function viewReport(view, id) {
  await meta();
  const r = await api(`quality/reports/${encodeURIComponent(id)}`);
  const fmt = r.format;
  const locked = ['Awaiting Review', 'Approved', 'Ready for Submission', 'Submitted'].includes(r.status) || !r.canEdit;
  const route = ROUTE[r.type];
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/${route}">← ${esc(fmt.short)}s</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id">${esc(r.number)}</span>${sp(r.status)}${pill(`Job ${r.jobId}`, 'grey')}<a class="small" href="#/q-workspace/${esc(r.jobId)}">Workspace →</a><span class="spacer"></span><span class="xs muted">${esc(fmt.source)}</span></div>
    <h2>${esc(fmt.label)}</h2><div class="muted">${esc(r.customer)} · SO ${esc(r.soNo)}${r.component ? ` · ${esc(r.component)}` : ''}${r.serials.length ? ` · ${r.serials.length} unit${r.serials.length > 1 ? 's' : ''}` : ''}</div>
    <div class="actions"><a class="btn" target="_blank" href="/api/quality/reports/${r.id}/print?preview=1">${icon('eye')} Preview / PDF</a>${r.type === 'dimensional' ? `<button class="btn" id="sel-print">${icon('ext')} Selected serial numbers…</button>` : ''}
      ${['Approved', 'Ready for Submission'].includes(r.status) && can('report.customer') ? `<button class="btn black" id="cust">${icon('send')} Record customer submission</button>` : ''}${r.status === 'Submitted' && can('report.customer') && r.customerStatus === 'Submitted' ? '<button class="btn" id="cust-ok">Customer accepted</button><button class="btn danger" id="cust-no">Customer rejected</button>' : ''}</div></div>
  <div id="ap">${apBox(r)}</div><div id="rbody" style="margin-top:14px"></div>
  ${r.revisions.length ? `<div class="card" style="margin-top:14px"><div class="card-head"><h3>Revision history</h3><span class="xs muted">previous revisions are preserved</span></div><div class="card-body flush"><table class="t"><tbody>${r.revisions.map((x) => `<tr><td>Rev ${x.rev}</td><td class="small">${esc(x.status)} · approved by ${esc(x.approvedBy || '—')}</td><td class="small">${esc(x.reason)} (${esc(x.by)}, ${fmtShort(x.supersededAt)})</td></tr>`).join('')}</tbody></table></div></div>` : ''}
  <div class="card" style="margin-top:14px"><div class="card-head"><h3>History</h3></div><div class="card-body flush"><table class="t"><tbody>${r.history.slice().reverse().slice(0, 40).map((h) => `<tr><td class="small nowrap">${fmtShort(h.at)}</td><td class="mono xs">${esc(h.action)}</td><td class="small">${esc(h.detail)}</td><td class="small">${esc(h.by)}</td></tr>`).join('')}</tbody></table></div></div>`;
  const rerender = () => router();
  // approval actions
  $$('[data-a]', view).forEach((b) => (b.onclick = async () => {
    const [a, dec] = b.dataset.a.split('|');
    if (a === 'submit' || a === 'withdraw') { await tryAct(() => api(`quality/reports/${r.id}/${a}`, { body: {} }), a === 'submit' ? 'Submitted for review' : 'Withdrawn'); return rerender(); }
    if (a === 'revise') return askText('Start a new revision', 'Reason for revision *', async (reason) => { await tryAct(() => api(`quality/reports/${r.id}/revise`, { body: { reason } }), 'New revision started – previous revision preserved'); rerender(); });
    askText(`${dec} – ${r.number}`, dec === 'Approved' ? 'Comment (required if items failed)' : 'Comment *', async (comment) => { try { await tryAct(() => api(`quality/reports/${r.id}/review`, { body: { decision: dec, comment } }), dec); rerender(); } catch { /* shown */ } }, true);
  }));
  if ($('#cust')) $('#cust').onclick = () => askText('Record customer submission', 'Reference (email / letter no.)', async (reference) => { await tryAct(() => api(`quality/reports/${r.id}/customer/submitted`, { body: { reference } }), 'Recorded'); rerender(); }, true);
  if ($('#cust-ok')) $('#cust-ok').onclick = async () => { await tryAct(() => api(`quality/reports/${r.id}/customer/accepted`, { body: {} }), 'Recorded'); rerender(); };
  if ($('#cust-no')) $('#cust-no').onclick = () => askText('Customer rejected', 'Customer comment *', async (reference) => { await tryAct(() => api(`quality/reports/${r.id}/customer/rejected`, { body: { reference } })); rerender(); });
  if ($('#sel-print')) $('#sel-print').onclick = () => { const m = modal({ title: 'Print selected serial numbers', body: `<div class="stack">${r.serials.map((sn) => `<label class="row"><input type="checkbox" class="sn" value="${esc(sn)}" checked> ${esc(sn)}</label>`).join('')}</div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Open report</button>' }); $('#ok', m.el).onclick = () => { window.open(`/api/quality/reports/${r.id}/print?preview=1&serials=${$$('.sn:checked', m.el).map((c) => encodeURIComponent(c.value)).join(',')}`, '_blank'); m.close(); }; };
  await renderBody($('#rbody'), r, fmt, locked, rerender);
}

function askText(title, label, fn, optional) {
  const m = modal({ title, body: `<label class="f">${label}</label><input class="input" id="tx">`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Save</button>' });
  $('#tx', m.el).focus();
  $('#ok', m.el).onclick = () => { const v = $('#tx', m.el).value.trim(); if (!v && !optional) return toast('Required', true); m.close(); fn(v); };
}

async function renderBody(el, r, fmt, locked, rerender) {
  const dis = locked ? 'disabled' : '';
  const html = [];
  const sections = fmt.sections;
  const kv = (sec) => `<div class="card"><div class="card-head"><h3>${esc(sec.title)}</h3></div><div class="card-body"><div class="${sec.layout === 'kv2' ? 'form-grid' : ''}" style="${sec.layout === 'kv2' ? '' : 'display:grid;gap:10px'}">${sec.fields.map((f) => `<div class="${sec.layout === 'kv2' ? '' : 'kvrow'}"><label class="f">${esc(f.label)}${f.auto ? ' <span class="xs muted">auto</span>' : ''}</label><input class="input sm" data-f="${f.key}" value="${esc(r.fields[f.key] ?? '')}" ${dis}></div>`).join('')}</div></div></div>`;
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    if (s.half && sections[i + 1]?.half) { html.push(`<div class="two">${kv(s)}${kv(sections[i + 1])}</div>`); i++; continue; }
    if (s.layout === 'kv' || s.layout === 'kv2') html.push(kv(s));
    else if (s.layout === 'table') html.push(tableSection(r, s, locked));
    else if (s.layout === 'file') html.push(`<div class="card"><div class="card-head"><h3>${esc(s.title)}</h3></div><div class="card-body">${r.files.drawing ? `<a class="btn sm" target="_blank" href="/api/quality/files/${r.files.drawing}">${icon('eye')} View annotated drawing</a>` : '<div class="muted small">No document uploaded yet.</div>'}${locked ? '' : '<div style="margin-top:8px"><input type="file" id="drawf" accept="application/pdf,image/png,image/jpeg"></div>'}</div></div>`);
    if (r.type === 'dimensional' && s.key === 'inspection') html.push(`<!--DIM-->`);
  }
  el.innerHTML = html.join('').replace('<!--DIM-->', '<div id="dim"></div>');
  if (r.type === 'dimensional') { if (!$('#dim', el)) el.insertAdjacentHTML('beforeend', '<div id="dim"></div>'); renderDim($('#dim', el), r, locked, rerender); }
  if (r.type === 'inprocess') el.insertAdjacentHTML('beforeend', `<div class="card" style="margin-top:14px"><div class="card-head"><h3>Inspection Result</h3></div><div class="card-body"><select class="input" id="ip-res" style="width:auto" ${dis}>${['Pending', 'Passed', 'Failed', 'Rework Required'].map((x) => `<option ${r.result === x ? 'selected' : ''}>${x}</option>`).join('')}</select> <span class="xs muted">Failed / rework results stay visible to the Production Manager.</span></div></div>`);
  if (!locked) {
    $$('[data-f]', el).forEach((i) => (i.onchange = () => tryAct(() => api(`quality/reports/${r.id}`, { method: 'PATCH', body: { fields: { [i.dataset.f]: i.value } } }))));
    if ($('#ip-res', el)) $('#ip-res', el).onchange = () => tryAct(() => api(`quality/reports/${r.id}`, { method: 'PATCH', body: { result: $('#ip-res', el).value } }), 'Saved');
    if ($('#drawf', el)) $('#drawf', el).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; await tryAct(async () => api(`quality/reports/${r.id}/file/drawing`, { body: { filename: f.name, mime: f.type, data: await b64(f) } }), 'Uploaded'); rerender(); };
    bindTables(el, r, rerender);
  } else $$('[data-tbl]', el).forEach(() => {});
}

function tableSection(r, sec, locked) {
  const rows = r.rows[sec.key] || [];
  const cell = (row, c, i) => {
    const v = row[c.key] ?? '';
    const nr = row.applicability === 'Not Required';
    if (c.options) return `<select class="input sm" data-c="${sec.key}|${i}|${c.key}" ${locked ? 'disabled' : ''}>${c.options.map((o) => `<option ${v === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    return `<input class="input sm ${nr && c.key === 'test' ? 'strike' : ''}" data-c="${sec.key}|${i}|${c.key}" value="${esc(v)}" ${locked ? 'disabled' : ''}>`;
  };
  return `<div class="card" style="margin-top:14px"><div class="card-head"><h3>${esc(sec.title)}</h3><span class="spacer"></span>${locked || r.type === 'final' ? '' : `<button class="btn sm" data-add="${sec.key}">${icon('plus')} Add row</button>`}</div><div class="card-body flush" style="overflow-x:auto"><table class="t" data-tbl="${sec.key}"><thead><tr>${sec.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}<th></th></tr></thead><tbody>${rows.map((row, i) => `<tr class="${row.applicability === 'Not Required' ? 'na' : ''}">${sec.columns.map((c) => `<td>${cell(row, c, i)}</td>`).join('')}<td>${locked || r.type === 'final' ? (row.applicability === 'Not Required' ? `<span class="xs muted">${esc(row.naReason || '')}</span>` : '') : `<button class="btn ghost sm" data-del="${sec.key}|${i}">${icon('trash')}</button>`}</td></tr>`).join('') || `<tr><td colspan="${sec.columns.length + 1}" class="muted">No entries yet.</td></tr>`}</tbody></table>${sec.note ? `<div class="xs muted" style="padding:8px 12px">${esc(sec.note)}</div>` : ''}</div></div>`;
}

function bindTables(el, r, rerender) {
  const collect = (key) => { const sec = r.format.sections.find((s) => s.key === key); const rows = JSON.parse(JSON.stringify(r.rows[key] || [])); $$(`[data-c^="${key}|"]`, el).forEach((i) => { const [, ri, ck] = i.dataset.c.split('|'); (rows[ri] ||= {})[ck] = i.value; }); return rows; };
  const save = async (key, rows, rr) => { try { await api(`quality/reports/${r.id}`, { method: 'PATCH', body: { rows: { [key]: rows } } }); if (rr) rerender(); } catch (e) { toast(e.message, true); rerender(); } };
  $$('[data-c]', el).forEach((i) => (i.onchange = async () => {
    const [key, ri, ck] = i.dataset.c.split('|');
    const rows = collect(key);
    if (r.type === 'final' && ck === 'applicability' && i.value === 'Not Required') return askText(`Mark “${rows[ri].test}” Not Required`, 'Reason (e.g. not required as per QAP) *', async (reason) => { rows[ri].naReason = reason; await save(key, rows, true); });
    await save(key, rows, r.type === 'final' && ck === 'applicability');
  }));
  $$('[data-add]', el).forEach((b) => (b.onclick = async () => { const key = b.dataset.add; const rows = collect(key); rows.push(key === 'readings' ? { reading: String((rows.length || 0) + 1) } : {}); await save(key, rows, true); }));
  $$('[data-del]', el).forEach((b) => (b.onclick = async () => { const [key, i] = b.dataset.del.split('|'); const rows = collect(key); rows.splice(Number(i), 1); await save(key, rows, true); }));
}

// ---- dimensional editor: component tabs × serial numbers, same columns as the supplied format ----
function renderDim(el, r, locked, rerender) {
  const comps = r.plan;
  const compSel = state.qComp && comps.some((c) => c.component === state.qComp) ? state.qComp : comps[0]?.component;
  const snSel = state.qSn && r.serials.includes(state.qSn) ? state.qSn : r.serials[0];
  const plan = comps.find((c) => c.component === compSel);
  const dis = locked ? 'disabled' : '';
  const pr = r.progress || {};
  el.innerHTML = `<div class="card" style="margin-top:14px"><div class="card-head"><h3>Dimension Inspection Table</h3><span class="spacer"></span>${locked ? '' : `<button class="btn sm" id="plan-d">${icon('refresh')} Nominal values from approved design</button><button class="btn sm" id="plan-c">${icon('plus')} Component</button>`}</div>
    <div class="card-body">
      <div class="serial-strip">${r.serials.map((sn) => { const p = pr[sn] || {}; return `<button class="sn-chip ${sn === snSel ? 'on' : ''} ${p.status === 'Completed' ? 'done' : p.status === 'Failed' ? 'bad' : p.status === 'In Progress' ? 'prog' : ''}" data-sn="${esc(sn)}" title="${esc(p.status || '')} ${p.done || 0}/${p.total || 0}">${esc(sn)}<span>${p.done || 0}/${p.total || 0}</span></button>`; }).join('')}</div>
      <div class="tabs" style="margin-top:10px">${comps.map((c) => `<button class="${c.component === compSel ? 'active' : ''}" data-comp="${esc(c.component)}">${esc(c.component)}<span class="n">${c.characteristics.length}</span></button>`).join('') || '<span class="muted small">No components yet.</span>'}</div>
      ${plan ? `<div class="row" style="margin-bottom:8px"><strong>Serial No. ${esc(snSel)}</strong><span class="xs muted">· ${esc(compSel)} · measurements are stored per unit</span></div>
      <div style="overflow-x:auto"><table class="t dimt"><thead><tr><th>#</th><th>Characteristic</th><th>Nominal Dimension</th><th>Tolerance</th><th>Actual Meas. 1</th><th>Actual Meas. 2</th><th>Actual Meas. 3</th><th>Pass/Fail Status</th><th>Inspection Remarks</th><th></th></tr></thead><tbody>
      ${plan.characteristics.map((c, i) => { const m = r.measurements[snSel]?.[compSel]?.[i] || {}; return `<tr data-ci="${i}"><td class="muted">${i + 1}</td><td>${locked ? esc(c.characteristic) : `<input class="input sm" data-pc="${i}|characteristic" value="${esc(c.characteristic)}">`}</td><td>${locked ? esc(c.nominal) : `<input class="input sm" style="width:80px" data-pc="${i}|nominal" value="${esc(c.nominal)}">`}</td><td>${locked ? esc(c.tolerance) : `<input class="input sm" style="width:80px" data-pc="${i}|tolerance" value="${esc(c.tolerance)}" placeholder="±0.5">`}</td>
        ${['m1', 'm2', 'm3'].map((k) => `<td><input class="input sm cell-in" style="width:84px" data-m="${i}|${k}" value="${esc(m[k] ?? '')}" ${dis}></td>`).join('')}
        <td class="st">${locked ? '' : `<select class="input sm" data-ms="${i}" style="width:84px"><option value="">auto</option><option ${m.statusSource === 'inspector' && m.status === 'Pass' ? 'selected' : ''}>Pass</option><option ${m.statusSource === 'inspector' && m.status === 'Fail' ? 'selected' : ''}>Fail</option></select> `}<strong class="${m.status === 'Pass' ? 'pass' : m.status === 'Fail' ? 'fail' : ''}" data-stat="${i}">${esc(m.status || '')}</strong></td>
        <td><input class="input sm" data-m="${i}|remarks" value="${esc(m.remarks || '')}" ${dis}></td><td>${locked ? '' : `<button class="btn ghost sm" data-pdel="${i}">${icon('trash')}</button>`}</td></tr>`; }).join('')}
      </tbody></table></div>
      <div class="row" style="margin-top:8px">${locked ? '' : `<button class="btn sm" id="add-ch">${icon('plus')} Characteristic</button>`}<span class="xs muted">Nominal and tolerance come from the approved drawing / QAP – none are built in. Status is calculated when a tolerance like ±0.5 or +1/−0.5 is entered, otherwise set by the inspector.</span></div>` : '<div class="muted small" style="padding:8px">Add a component, then its characteristics from the drawing.</div>'}
    </div></div>`;
  $$('[data-sn]', el).forEach((b) => (b.onclick = () => { state.qSn = b.dataset.sn; renderDim(el, r, locked, rerender); }));
  $$('[data-comp]', el).forEach((b) => (b.onclick = () => { state.qComp = b.dataset.comp; renderDim(el, r, locked, rerender); }));
  if (locked) return;
  const savePlan = async (reload) => { try { await api(`quality/reports/${r.id}`, { method: 'PATCH', body: { plan: comps } }); if (reload) rerender(); } catch (e) { toast(e.message, true); } };
  $$('[data-pc]', el).forEach((i) => (i.onchange = async () => { const [ci, k] = i.dataset.pc.split('|'); plan.characteristics[ci][k] = i.value; await savePlan(false); }));
  $$('[data-pdel]', el).forEach((b) => (b.onclick = async () => { plan.characteristics.splice(Number(b.dataset.pdel), 1); await savePlan(true); }));
  if ($('#add-ch', el)) $('#add-ch', el).onclick = async () => { plan.characteristics.push({ characteristic: 'New characteristic', nominal: '', tolerance: '', source: '' }); await savePlan(true); };
  if ($('#plan-c', el)) $('#plan-c', el).onclick = () => askText('Add component', 'Component name (e.g. Flanges) *', async (name) => { comps.push({ component: name, characteristics: [] }); state.qComp = name; await savePlan(true); });
  if ($('#plan-d', el)) $('#plan-d', el).onclick = async () => { const n = await tryAct(() => api(`quality/reports/${r.id}/plan-from-design`, { body: {} })); toast(`${n.added} nominal value(s) loaded – enter tolerances from the drawing`); rerender(); };
  const send = async (ci, patch) => {
    try {
      const prog = await api(`quality/reports/${r.id}/measure`, { body: { serial: snSel, component: compSel, index: Number(ci), ...patch } });
      const full = await api(`quality/reports/${r.id}`);
      Object.assign(r, { measurements: full.measurements, progress: full.progress });
      const st = full.measurements[snSel]?.[compSel]?.[ci]?.status || '';
      const cell = $(`[data-stat="${ci}"]`, el); cell.textContent = st; cell.className = st === 'Pass' ? 'pass' : st === 'Fail' ? 'fail' : '';
      const chip = $(`[data-sn="${CSS.escape(snSel)}"] span`, el); if (chip) chip.textContent = `${prog.done}/${prog.total}`;
    } catch (e) { toast(e.message, true); }
  };
  $$('[data-m]', el).forEach((i) => (i.onchange = () => { const [ci, k] = i.dataset.m.split('|'); send(ci, { [k]: i.value }); }));
  $$('[data-ms]', el).forEach((s) => (s.onchange = () => send(s.dataset.ms, s.value ? { status: s.value } : { status: '' })));
}

// ======================================================================
// MTC register
// ======================================================================
async function viewMtc(view, q) {
  await meta();
  const rows = await api(`quality/mtcs?${q}`);
  const opt = (v, l, s) => `<option value="${esc(v)}" ${s === v ? 'selected' : ''}>${esc(l)}</option>`;
  view.innerHTML = `<div class="page-head"><div><h2>MTC Register</h2><p>Supplier Material Test Certificates – original documents kept unaltered, verified by a person, linked to the jobs that use the material.</p></div><span class="spacer"></span>${can('mtc.upload') ? `<button class="btn black lg" id="up">${icon('plus')} Upload MTC</button>` : ''}</div>
  <div class="toolbar"><div class="search-box">${icon('search')}<input class="input" id="f-q" placeholder="Certificate, supplier, grade, heat, PO…" value="${esc(q.get('q') || '')}" style="width:300px"></div><select class="input" id="f-s"><option value="">All statuses</option>${META.mtcStatus.map((s) => opt(s.toLowerCase(), s, q.get('status'))).join('')}</select></div>
  <div class="card"><div class="card-body flush">${rows.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Certificate No.</th><th>Supplier</th><th>Material</th><th>Grade</th><th>Heat No.</th><th>Purchase ref.</th><th>Linked job cards</th><th>Uploaded</th><th>Status</th></tr></thead><tbody>${rows.map((m) => `<tr class="click" data-m="${m.id}"><td class="mono">${esc(m.certNo || '—')}</td><td>${esc(m.supplier)}</td><td class="small">${esc(m.material)}</td><td>${esc(m.grade)}</td><td class="mono">${esc(m.heat || '—')}</td><td>${esc(m.purchaseRef)}</td><td class="mono small">${esc(m.jobs.join(', ') || '—')}</td><td class="small nowrap">${dmy(m.uploadedAt)}<div class="sub">${esc(m.uploadedBy)}</div></td><td>${sp(m.status)}</td></tr>`).join('')}</tbody></table></div>` : empty('No MTCs.', 'clip')}</div></div>`;
  const apply = () => { const p = new URLSearchParams(); if ($('#f-q').value) p.set('q', $('#f-q').value); if ($('#f-s').value) p.set('status', $('#f-s').value); location.hash = `#/q-mtc${p.toString() ? '?' + p : ''}`; };
  $('#f-s').onchange = apply; $('#f-q').onkeydown = (e) => e.key === 'Enter' && apply();
  $$('[data-m]', view).forEach((tr) => (tr.onclick = () => openMtc(rows.find((m) => m.id === tr.dataset.m))));
  if ($('#up')) $('#up').onclick = () => mtcModal();
}

function mtcModal(jobId) {
  const m = modal({ title: 'Upload supplier MTC', wide: true, body: `<div class="banner blue">${icon('info')}<div>Upload the supplier's original certificate (PDF / scan / photo). Details can be typed in; for text PDFs the system suggests values that you must confirm. A certificate is never created or altered by this system.</div></div><div class="form-grid" style="margin-top:12px">
    <div class="full"><label class="f">Certificate file</label><input type="file" id="m-file" accept="application/pdf,image/png,image/jpeg"><div class="hint">Leave empty to register an MTC you are still waiting for (status “Awaiting MTC”).</div></div>
    <div><label class="f">Certificate No.</label><input class="input" id="m-no"></div><div><label class="f">Supplier</label><input class="input" id="m-sup"></div>
    <div><label class="f">Material description</label><input class="input" id="m-mat"></div><div><label class="f">Material grade</label><input class="input" id="m-gr"></div>
    <div><label class="f">Heat No. / Batch No.</label><input class="input" id="m-ht"></div><div><label class="f">Certificate date</label><input class="input" type="date" id="m-dt"></div>
    <div><label class="f">Purchase reference</label><input class="input" id="m-po"></div><div><label class="f">Material quantity</label><input class="input" id="m-q"></div>
    <div class="full"><label class="f">Link to job card(s)</label><select class="input" id="m-job" multiple size="4">${META.jobs.map((j) => `<option value="${j.id}" ${j.id === jobId ? 'selected' : ''}>${j.id} · SO ${esc(j.soNo)} · ${esc(j.customer)}</option>`).join('')}</select></div></div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Upload</button>' });
  $('#ok', m.el).onclick = async () => {
    const f = $('#m-file', m.el).files[0];
    const body = { certNo: $('#m-no', m.el).value, supplier: $('#m-sup', m.el).value, material: $('#m-mat', m.el).value, grade: $('#m-gr', m.el).value, heat: $('#m-ht', m.el).value, certDate: $('#m-dt', m.el).value, purchaseRef: $('#m-po', m.el).value, quantity: $('#m-q', m.el).value, jobs: [...$('#m-job', m.el).selectedOptions].map((o) => o.value) };
    if (f) { body.filename = f.name; body.mime = f.type; body.data = await b64(f); }
    const mtc = await tryAct(() => api('quality/mtcs', { body }), 'MTC saved');
    m.close();
    if (mtc.suggestions && Object.values(mtc.suggestions).some(Boolean)) { toast('Suggestions read from the PDF – confirm them in the MTC details'); }
    router();
  };
}

function openMtc(mt) {
  const ed = can('mtc.upload');
  const m = modal({ title: `MTC ${mt.certNo || '(no certificate no.)'}`, wide: true, body: `<div class="row" style="margin-bottom:10px">${sp(mt.status)}${mt.fileId ? `<a class="btn sm" target="_blank" href="/api/quality/files/${mt.fileId}">${icon('eye')} Open original</a><a class="btn sm" href="/api/quality/files/${mt.fileId}?download=1">${icon('dl')}</a>` : pill('No document uploaded', 'red')}<span class="xs muted">uploaded ${fmtShort(mt.uploadedAt)} by ${esc(mt.uploadedBy)}</span>${mt.verifiedBy ? `<span class="xs muted">· verified by ${esc(mt.verifiedBy)}</span>` : ''}</div>
    ${mt.suggestions && Object.values(mt.suggestions).some(Boolean) && !mt.verifiedBy ? `<div class="banner amber">${icon('alert')}<div>Read from the PDF text – <strong>please check</strong>: ${Object.entries(mt.suggestions).filter(([, v]) => v).map(([k, v]) => `${k}: ${esc(v)}`).join(' · ')} <button class="btn sm" id="apply-sug">Use suggestions</button></div></div>` : ''}
    <div class="form-grid">${[['certNo', 'Certificate No.'], ['supplier', 'Supplier'], ['material', 'Material description'], ['grade', 'Material grade'], ['heat', 'Heat / Batch No.'], ['certDate', 'Certificate date'], ['purchaseRef', 'Purchase reference'], ['quantity', 'Quantity']].map(([k, l]) => `<div><label class="f">${l}</label><input class="input" ${k === 'certDate' ? 'type="date"' : ''} data-k="${k}" value="${esc(mt[k] || '')}" ${ed ? '' : 'disabled'}></div>`).join('')}
    <div class="full"><label class="f">Linked job cards</label><select class="input" id="mj" multiple size="4" ${ed ? '' : 'disabled'}>${META.jobs.map((j) => `<option value="${j.id}" ${mt.jobs.includes(j.id) ? 'selected' : ''}>${j.id} · SO ${esc(j.soNo)} · ${esc(j.customer)}</option>`).join('')}</select><div class="hint">One MTC can serve several jobs when the same material batch is used.</div></div></div>
    ${!mt.fileId && ed ? '<div style="margin-top:10px"><label class="f">Upload the certificate</label><input type="file" id="mfile" accept="application/pdf,image/png,image/jpeg"></div>' : ''}
    <h4 style="margin:14px 0 6px">History</h4><table class="t"><tbody>${mt.history.slice().reverse().map((h) => `<tr><td class="small nowrap">${fmtShort(h.at)}</td><td class="small">${esc(h.detail)}</td><td class="small">${esc(h.by)}</td></tr>`).join('')}</tbody></table>`,
    foot: `${can('mtc.verify') && mt.fileId && !['Verified', 'Linked to Job', 'Submitted to Customer'].includes(mt.status) ? '<button class="btn danger" id="rej" style="margin-right:auto">Reject</button><button class="btn" id="verify">Verify</button>' : ''}${mt.fileId && ['Uploaded'].includes(mt.status) && ed ? '<button class="btn" id="uv">Send for verification</button>' : ''}<button class="btn" data-dismiss>Close</button><button class="btn black" id="save">Save details</button>` });
  const collect = () => ({ ...Object.fromEntries($$('[data-k]', m.el).map((i) => [i.dataset.k, i.value])), jobs: [...$('#mj', m.el).selectedOptions].map((o) => o.value) });
  if ($('#apply-sug', m.el)) $('#apply-sug', m.el).onclick = () => { for (const [k, v] of Object.entries(mt.suggestions)) if (v) { const i = $(`[data-k="${k}"]`, m.el); if (i) i.value = v; } };
  $('#save', m.el).onclick = async () => { await tryAct(() => api(`quality/mtcs/${mt.id}`, { method: 'PATCH', body: collect() }), 'Saved'); if ($('#mfile', m.el)?.files[0]) { const f = $('#mfile', m.el).files[0]; await tryAct(async () => api(`quality/mtcs/${mt.id}/file`, { body: { filename: f.name, mime: f.type, data: await b64(f) } }), 'Document uploaded'); } m.close(); router(); };
  if ($('#uv', m.el)) $('#uv', m.el).onclick = async () => { await tryAct(() => api(`quality/mtcs/${mt.id}/status`, { body: { status: 'Under Verification' } }), 'Sent for verification'); m.close(); router(); };
  if ($('#verify', m.el)) $('#verify', m.el).onclick = async () => { try { await api(`quality/mtcs/${mt.id}`, { method: 'PATCH', body: collect() }); await api(`quality/mtcs/${mt.id}/status`, { body: { status: 'Verified' } }); toast('MTC verified'); m.close(); router(); } catch (e) { toast(e.message, true); } };
  if ($('#rej', m.el)) $('#rej', m.el).onclick = () => askText('Reject MTC', 'Reason *', async (comment) => { await tryAct(() => api(`quality/mtcs/${mt.id}/status`, { body: { status: 'Rejected', comment } })); m.close(); router(); });
}

// ======================================================================
// Customer inspection reports & packages
// ======================================================================
async function viewCustomer(view) {
  await meta();
  const rows = (await api('quality/reports?type=dimensional')).filter((r) => ['Approved', 'Ready for Submission', 'Submitted'].includes(r.status));
  const draft = (await api('quality/reports?type=dimensional')).filter((r) => !['Approved', 'Ready for Submission', 'Submitted'].includes(r.status));
  view.innerHTML = `<div class="page-head"><div><h2>Customer Inspection Reports</h2><p>Customer-ready dimensional inspection reports in the supplied format. Only approved records are used – drafts never appear in an approved report.</p></div></div>
  <div class="card"><div class="card-head"><h3>Approved reports</h3><span class="xs muted">${rows.length}</span></div><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Report</th><th>Job / SO</th><th>Customer</th><th>Units</th><th>Status</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr><td class="mono">${esc(r.number)}<div class="sub">rev ${r.rev}</div></td><td class="mono small">${esc(r.jobId)}<div class="sub">SO ${esc(r.soNo)}</div></td><td>${esc(r.customer)}</td><td>${r.serials.length}</td><td>${sp(r.status)}${r.customerStatus ? `<div class="sub">${esc(r.customerStatus)}</div>` : ''}</td><td class="nowrap"><a class="btn sm" target="_blank" href="/api/quality/reports/${r.id}/print">${icon('ext')} Customer PDF</a> <a class="btn sm" href="#/q-dimensional/${r.id}">Open</a></td></tr>`).join('')}</tbody></table>` : empty('No approved dimensional reports yet.', 'send')}</div></div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Not yet approved</h3><span class="xs muted">${draft.length}</span></div><div class="card-body flush">${repTable(draft)}</div></div>`;
  bindReps(view);
}

async function viewPackages(view) {
  await meta();
  const rows = await api('quality/packages');
  view.innerHTML = `<div class="page-head"><div><h2>Customer Document Packages</h2><p>Compile approved reports and verified supplier MTCs for one order, approve internally, then record the submission. Nothing is e-mailed automatically.</p></div><span class="spacer"></span>${can('package.prepare') ? `<button class="btn black lg" id="np">${icon('plus')} New package</button>` : ''}</div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Package</th><th>Job / SO</th><th>Customer</th><th>Documents</th><th>Missing</th><th>Status</th><th>Submission</th></tr></thead><tbody>${rows.map((p) => `<tr class="click" data-p="${p.id}"><td class="mono">${esc(p.number)}</td><td class="mono small">${esc(p.jobId)}<div class="sub">SO ${esc(p.soNo)}</div></td><td>${esc(p.customer)}</td><td>${p.docs}</td><td class="small" style="color:var(--red)">${esc(p.missing.join(', '))}</td><td>${sp(p.status)}</td><td class="small">${p.submission ? `${dmy(p.submission.date)} · ${esc(p.submission.recipient)}` : '—'}</td></tr>`).join('')}</tbody></table>` : empty('No packages yet.', 'mail')}</div></div>`;
  $$('[data-p]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/q-packages/${tr.dataset.p}`)));
  if ($('#np')) $('#np').onclick = () => { const m = modal({ title: 'New document package', body: `<label class="f">Job card / sales order</label><select class="input" id="pj">${META.jobs.map((j) => `<option value="${j.id}">${j.id} · SO ${esc(j.soNo)} · ${esc(j.customer)}</option>`).join('')}</select><div class="hint">Approved reports and verified MTCs of the job are pre-selected.</div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Start package</button>' }); $('#ok', m.el).onclick = async () => { const p = await tryAct(() => api('quality/packages', { body: { jobId: $('#pj', m.el).value } })); m.close(); location.hash = `#/q-packages/${p.id}`; }; };
}

async function viewPackage(view, id) {
  await meta();
  const p = await api(`quality/packages/${encodeURIComponent(id)}`);
  const locked = ['Approved for Submission', 'Submitted to Customer'].includes(p.status);
  const sel = (kind, refId) => p.docs.some((d) => d.kind === kind && d.refId === refId);
  const act = [];
  if (!locked && p.status !== 'Ready for Review' && can('package.prepare')) act.push('<button class="btn black" data-pa="review">Mark ready for review</button>');
  if (p.status === 'Ready for Review' && can('package.approve')) act.push('<button class="btn black" data-pa="approve">Approve for submission</button><button class="btn danger" data-pa="reject">Send back</button>');
  if (p.status === 'Approved for Submission' && can('package.approve')) act.push('<button class="btn black" data-pa="submitted">Record customer submission</button>');
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/q-packages">← Packages</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id">${esc(p.number)}</span>${sp(p.status)}<a class="small" href="#/q-workspace/${esc(p.jobId)}">${esc(p.jobId)} →</a></div><h2>SO ${esc(p.soNo)} · ${esc(p.customer)}</h2><div class="muted">Prepared by ${esc(p.preparedBy)}${p.approvedBy ? ` · approved by ${esc(p.approvedBy)}` : ''}</div>
  <div class="actions"><a class="btn" target="_blank" href="/api/quality/packages/${p.id}/print">${icon('eye')} Preview cover sheet / PDF</a>${act.join('')}</div></div>
  ${p.missing.length || p.notApproved.length || p.unverified.length ? `<div class="banner red">${icon('alert')}<div><strong>Documents incomplete.</strong> ${[...p.missing.map((m) => `Missing: ${esc(m)}`), ...p.notApproved.map((m) => `Not approved: ${esc(m)}`), ...p.unverified.map((m) => `MTC not verified: ${esc(m)}`)].join(' · ')}</div></div>` : `<div class="banner green">${icon('check')}<div>All required documents are present, approved and verified.</div></div>`}
  ${p.submission ? `<div class="banner green">${icon('send')}<div>Submitted ${dmy(p.submission.date)} to <strong>${esc(p.submission.recipient)}</strong>${p.submission.emailRef ? ` · ${esc(p.submission.emailRef)}` : ''}${p.submission.remarks ? ` · ${esc(p.submission.remarks)}` : ''}</div></div>` : ''}
  <div class="grid g-2" style="align-items:start"><div class="card"><div class="card-head"><h3>Reports</h3></div><div class="card-body flush"><table class="t"><tbody>${p.available.reports.map((r) => `<tr><td><input type="checkbox" data-d="report|${r.id}" ${sel('report', r.id) ? 'checked' : ''} ${locked || !can('package.prepare') ? 'disabled' : ''}></td><td><div class="primary-text">${esc(r.label)}</div><div class="sub mono">${esc(r.number)} rev ${r.rev}</div></td><td>${sp(r.status)}</td></tr>`).join('') || '<tr><td class="empty">No reports for this job.</td></tr>'}</tbody></table></div></div>
    <div class="card"><div class="card-head"><h3>Supplier MTCs</h3></div><div class="card-body flush"><table class="t"><tbody>${p.available.mtcs.map((m) => `<tr><td><input type="checkbox" data-d="mtc|${m.id}" ${sel('mtc', m.id) ? 'checked' : ''} ${locked || !can('package.prepare') ? 'disabled' : ''}></td><td><div class="primary-text">${esc(m.certNo || '—')}</div><div class="sub">${esc(m.supplier)} · heat ${esc(m.heat || '—')}</div></td><td>${sp(m.status)}</td></tr>`).join('') || '<tr><td class="empty">No MTC linked to this job.</td></tr>'}</tbody></table></div></div></div>
  <div class="card" style="margin-top:14px"><div class="card-head"><h3>Required documents</h3></div><div class="card-body row wrap">${['dimensional', 'pmi', 'overlay', 'inprocess', 'final', 'mtc'].map((t) => `<label class="row"><input type="checkbox" data-req="${t}" ${p.required.includes(t) ? 'checked' : ''} ${locked ? 'disabled' : ''}> ${t === 'mtc' ? 'Supplier MTC' : esc(META.formats[t].short)}</label>`).join('')}</div></div>
  <div class="card" style="margin-top:14px"><div class="card-head"><h3>History</h3></div><div class="card-body flush"><table class="t"><tbody>${p.history.slice().reverse().map((h) => `<tr><td class="small nowrap">${fmtShort(h.at)}</td><td class="small">${esc(h.detail)}</td><td class="small">${esc(h.by)}</td></tr>`).join('')}</tbody></table></div></div>`;
  const patch = async (b) => { await tryAct(() => api(`quality/packages/${p.id}`, { method: 'PATCH', body: b })); router(); };
  const docs = () => $$('[data-d]', view).filter((c) => c.checked).map((c) => { const [kind, refId] = c.dataset.d.split('|'); return { kind, refId }; });
  $$('[data-d]', view).forEach((c) => (c.onchange = () => patch({ docs: docs() })));
  $$('[data-req]', view).forEach((c) => (c.onchange = () => patch({ required: $$('[data-req]', view).filter((x) => x.checked).map((x) => x.dataset.req) })));
  $$('[data-pa]', view).forEach((b) => (b.onclick = async () => {
    const a = b.dataset.pa;
    if (a === 'review' || a === 'approve') { await tryAct(() => api(`quality/packages/${p.id}/${a}`, { body: {} }), a === 'review' ? 'Ready for review' : 'Approved for submission'); return router(); }
    if (a === 'reject') return askText('Send back', 'Comment *', async (comment) => { await tryAct(() => api(`quality/packages/${p.id}/reject`, { body: { comment } })); router(); });
    const m = modal({ title: 'Record customer submission', body: `<div class="banner blue">${icon('info')}<div>This records that the package was sent – it does not send any e-mail.</div></div><div class="form-grid" style="margin-top:10px"><div><label class="f">Submission date *</label><input class="input" type="date" id="sd" value="${today()}"></div><div><label class="f">Recipient / contact *</label><input class="input" id="sr"></div><div><label class="f">Email reference</label><input class="input" id="se"></div><div class="full"><label class="f">Remarks</label><input class="input" id="sm"></div></div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Record</button>' });
    $('#ok', m.el).onclick = async () => { try { await api(`quality/packages/${p.id}/submitted`, { body: { date: $('#sd', m.el).value, recipient: $('#sr', m.el).value, emailRef: $('#se', m.el).value, remarks: $('#sm', m.el).value } }); toast('Submission recorded'); m.close(); router(); } catch (e) { toast(e.message, true); } };
  }));
}

// ======================================================================
// Reports & settings
// ======================================================================
async function viewReports(view, q) {
  await meta();
  const tab = q.get('r') || 'job';
  const [reps, mtcs, pkgs] = await Promise.all([api('quality/reports'), api('quality/mtcs'), api('quality/packages')]);
  const jobs = META.jobs;
  const T = {
    job: ['Job-wise Quality Summary', jobs.map((j) => { const rs = reps.filter((r) => r.jobId === j.id); return { job: j.id, so: j.soNo, customer: j.customer, reports: rs.length, approved: rs.filter((r) => /Approved|Ready|Submitted/.test(r.status)).length, failed: rs.reduce((n, r) => n + r.fails, 0), mtc: mtcs.filter((m) => m.jobs.includes(j.id)).length }; }), ['job', 'so', 'customer', 'reports', 'approved', 'failed', 'mtc']],
    component: ['Component-wise Inspection Summary', Object.values(reps.reduce((a, r) => { const k = `${r.jobId}|${r.component || 'Assembly'}`; (a[k] ||= { job: r.jobId, component: r.component || 'Assembly', reports: 0, failed: 0 }); a[k].reports++; a[k].failed += r.fails; return a; }, {})), ['job', 'component', 'reports', 'failed']],
    dimensional: ['Dimensional Inspection Report Register', reps.filter((r) => r.type === 'dimensional'), ['number', 'rev', 'jobId', 'soNo', 'customer', 'status', 'approvedBy']],
    pmi: ['PMI Report Register', reps.filter((r) => r.type === 'pmi'), ['number', 'rev', 'jobId', 'soNo', 'customer', 'status', 'approvedBy']],
    overlay: ['Overlay Report Register', reps.filter((r) => r.type === 'overlay'), ['number', 'rev', 'jobId', 'soNo', 'customer', 'status', 'approvedBy']],
    inprocess: ['In-Process Inspection Summary', reps.filter((r) => r.type === 'inprocess'), ['number', 'jobId', 'component', 'result', 'status', 'fails']],
    final: ['Final Testing Summary', reps.filter((r) => r.type === 'final'), ['number', 'jobId', 'soNo', 'customer', 'status', 'fails']],
    failed: ['Failed Inspection Register', reps.filter((r) => r.fails > 0), ['number', 'label', 'jobId', 'soNo', 'fails', 'status']],
    rework: ['Rework Pending Register', reps.filter((r) => r.status === 'Rework Required' || r.result === 'Rework Required'), ['number', 'label', 'jobId', 'component', 'status']],
    mtc: ['MTC Availability Report', jobs.map((j) => { const ms = mtcs.filter((m) => m.jobs.includes(j.id)); return { job: j.id, so: j.soNo, customer: j.customer, linked: ms.length, verified: ms.filter((m) => /Verified|Linked|Submitted/.test(m.status)).length, awaiting: ms.filter((m) => m.status === 'Awaiting MTC').length, availability: ms.some((m) => /Verified|Linked|Submitted/.test(m.status)) ? 'Available' : 'MISSING' }; }), ['job', 'so', 'customer', 'linked', 'verified', 'awaiting', 'availability']],
    submissions: ['Customer Document Submission Register', pkgs, ['number', 'jobId', 'soNo', 'customer', 'status', 'docs']],
    serial: ['Serial-number-wise Inspection History', null, []],
    trace: ['Traceability', null, []],
  };
  const [title, rows, cols] = T[tab];
  view.innerHTML = `<div class="page-head"><div><h2>Quality Reports</h2><p>Filter in the toolbar; export any register to CSV.</p></div></div><div class="tabs proj-tabs">${Object.entries(T).map(([k, v]) => `<button class="${k === tab ? 'active' : ''}" data-r="${k}">${v[0].replace(' Register', '').replace(' Report', '').replace('Customer Document ', '')}</button>`).join('')}</div><div id="rb"></div>`;
  $$('[data-r]', view).forEach((b) => (b.onclick = () => (location.hash = `#/q-reports?r=${b.dataset.r}`)));
  const rb = $('#rb');
  if (tab === 'trace' || tab === 'serial') {
    const sos = [...new Set(jobs.map((j) => j.soNo))];
    const so = q.get('so') || sos[0];
    rb.innerHTML = `<div class="toolbar"><select class="input" id="so" style="min-width:260px">${sos.map((s) => `<option ${s === so ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div><div id="tr"></div>`;
    $('#so').onchange = () => (location.hash = `#/q-reports?r=${tab}&so=${encodeURIComponent($('#so').value)}`);
    if (!so) return;
    const t = await api(`quality/trace/${encodeURIComponent(so)}`);
    $('#tr').innerHTML = `<div class="banner blue">${icon('info')}<div>Customer <strong>${esc(t.customer)}</strong> → Sales Order <strong>${esc(t.soNo)}</strong>${t.designProjects.length ? ` → Design ${t.designProjects.map(esc).join(', ')}` : ''} → Job Card → Components → Serial Numbers → Inspection Records → Reports</div></div>` + t.jobs.map((j) => `<div class="card" style="margin-bottom:14px"><div class="card-head"><h3>${esc(j.id)}</h3>${sp(j.status === 'Handed to Quality' ? 'Completed' : 'In Progress')}<span class="xs muted">drawing ${esc(j.drawing)} · QAP ${esc(j.qap)}</span><span class="spacer"></span><a class="small" href="#/q-workspace/${j.id}">Workspace →</a></div><div class="card-body">
      <div class="small"><strong>Components:</strong> ${j.components.map(esc).join(', ') || '—'}</div>
      <table class="t" style="margin-top:8px"><thead><tr><th>Serial No.</th><th>Inspection records / reports</th></tr></thead><tbody>${j.units.map((u) => `<tr><td class="mono">${esc(u.sn)}</td><td>${u.reports.map((r) => `<a href="#/${ROUTE[r.type]}/${r.id}">${esc(r.number)}</a> <span class="xs muted">(${esc(r.type)} rev ${r.rev}, ${esc(r.status)}${r.unit ? `, unit ${esc(r.unit)}` : ''})</span>`).join(' · ') || '<span class="muted">none</span>'}</td></tr>`).join('')}</tbody></table>
      <div class="small" style="margin-top:8px"><strong>MTCs:</strong> ${j.mtcs.map((m) => `${esc(m.certNo)} (${esc(m.supplier)}, heat ${esc(m.heat)}, ${esc(m.status)})`).join('; ') || 'none'} &nbsp; <strong>Packages:</strong> ${j.packages.map((p) => `${esc(p.number)} (${esc(p.status)})`).join('; ') || 'none'}</div>
      ${j.revisions.length ? `<div class="small"><strong>Revisions kept:</strong> ${j.revisions.map((r) => `${esc(r.number)}: ${r.revs.map((x) => `rev ${x.rev} – ${esc(x.reason)}`).join(', ')}`).join('; ')}</div>` : ''}</div></div>`).join('');
    return;
  }
  const label = (c) => ({ jobId: 'Job', soNo: 'SO', approvedBy: 'Approved by', fails: 'Failed items' }[c] || c.replace(/^./, (x) => x.toUpperCase()));
  const csv = URL.createObjectURL(new Blob([[cols.map(label).join(','), ...rows.map((r) => cols.map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n')], { type: 'text/csv' }));
  rb.innerHTML = `<div class="card"><div class="card-head"><h3>${esc(title)}</h3><span class="xs muted">${rows.length} rows</span><span class="spacer"></span><a class="btn sm" download="${tab}.csv" href="${csv}">${icon('dl')} CSV</a></div><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr>${cols.map((c) => `<th>${esc(label(c))}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td class="small ${r[c] === 'MISSING' ? 'fail' : ''}">${esc(r[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>` : empty('No rows.', 'logs')}</div></div>`;
}

async function viewSettings(view) {
  await meta(true);
  const ed = can('config.edit');
  const perms = Object.keys(META.matrix);
  const roles = ['admin', 'quality_manager', 'quality', 'production_manager', 'design_engineer', 'management'];
  view.innerHTML = `<div class="page-head"><div><h2>Quality Settings</h2></div><span class="spacer"></span>${ed ? '<button class="btn black" id="save">Save</button>' : ''}</div>
  <div class="grid g-2" style="align-items:start"><div class="stack"><div class="card"><div class="card-head"><h3>General</h3></div><div class="card-body"><div class="form-grid"><div class="full"><label class="f">Company name on reports</label><input class="input" id="co" value="${esc(META.settings.company)}" ${ed ? '' : 'disabled'}></div>
    <div class="full"><label class="f">Reports applicable to new jobs by default</label><div class="row wrap">${['dimensional', 'pmi', 'overlay', 'inprocess', 'final'].map((t) => `<label class="row"><input type="checkbox" data-da="${t}" ${META.settings.defaultApplicability[t] ? 'checked' : ''} ${ed ? '' : 'disabled'}> ${esc(META.formats[t].short)}</label>`).join('')}</div></div></div></div></div>
    <div class="card"><div class="card-head"><h3>Report formats</h3></div><div class="card-body flush"><table class="t"><tbody>${META.reportTypes.map((t) => `<tr><td><div class="primary-text">${esc(META.formats[t].label)}</div><div class="sub">${esc(META.formats[t].source)}</div></td><td class="small">${META.formats[t].sections.length} sections</td></tr>`).join('')}</tbody></table><div class="xs muted" style="padding:10px 12px">PMI, Dimension and Overlay layouts follow sample reports from another company and are placeholders until Shivam Cast's own formats are supplied. In-Process and Final Testing are new, configurable formats.</div></div></div></div>
    <div class="card"><div class="card-head"><h3>Permissions (enforced by the server)</h3></div><div class="card-body flush" style="overflow-x:auto"><table class="t"><thead><tr><th>Permission</th>${roles.map((r) => `<th class="xs">${esc(META.roles[r])}</th>`).join('')}</tr></thead><tbody>${perms.map((p) => `<tr><td class="mono xs">${p}</td>${roles.map((r) => `<td>${META.matrix[p].includes(r) ? '✓' : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div></div>`;
  if ($('#save')) $('#save').onclick = () => tryAct(() => api('quality/settings', { method: 'PUT', body: { company: $('#co').value, defaultApplicability: Object.fromEntries($$('[data-da]').map((c) => [c.dataset.da, c.checked])) } }), 'Saved');
}
