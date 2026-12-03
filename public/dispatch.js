// Dispatch Management module UI (sixth module in the sidebar switch).
let $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router;
let META = null;

export function registerDispatch(SC) {
  ({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router } = SC);
  return {
    nav: [
      ['x-dashboard', 'Dispatch Dashboard', 'dash'],
      ['x-readiness', 'Dispatch Readiness', 'check'],
      ['x-requests', 'Dispatch Requests', 'enq'],
      ['x-packing', 'Packing Management', 'building'],
      ['x-orders', 'Dispatch Orders', 'assign'],
      ['x-transporters', 'Transporters', 'people'],
      ['x-tracking', 'Shipment Tracking', 'target'],
      ['x-history', 'Dispatch History', 'logs'],
      ['x-reports', 'Reports', 'logs'],
      ['x-audit', 'Audit Log', 'logs'],
    ],
    routes: {
      'x-dashboard': viewDashboard, 'x-readiness': viewReadiness, 'x-requests': viewRequests, 'x-packing': viewPacking,
      'x-orders': viewOrders, 'x-transporters': viewTransporters, 'x-tracking': viewTracking, 'x-history': viewHistory,
      'x-reports': viewReports, 'x-audit': viewAudit,
    },
    detail: { 'x-requests': viewRequestDetail, 'x-orders': viewOrderDetail, 'x-transporters': viewTransporterDetail },
  };
}

async function meta(force) { if (!META || force) META = await api('dispatch/meta'); return META; }
const can = (p) => META?.permissions?.includes(p);
const dmy = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('.') : '—');
const num = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const SCOLOR = {
  Draft: 'grey', Submitted: 'blue', 'Pending Approval': 'amber', Approved: 'green', Rejected: 'red', Cancelled: 'grey',
  'Packing in Progress': 'amber', 'Ready for Dispatch': 'green', Dispatched: 'blue', 'In Transit': 'blue', Delivered: 'green',
  'Delivery Exception': 'red', Packing: 'amber', 'Awaiting Pickup': 'grey', 'Picked Up': 'blue', 'Reached Destination': 'blue',
  'Out for Delivery': 'blue', Delayed: 'red', 'Not Required': 'grey', Pending: 'amber', Available: 'green', Submitted2: 'green',
};
const sp = (s) => pill(s, SCOLOR[s] || 'grey');

// ======================================================================
// Dashboard
// ======================================================================
async function viewDashboard(view) {
  await meta();
  const d = await api('dispatch/dashboard');
  const k = d.kpis;
  const cell = (l, v, s, href, red) => `<div class="kpi" ${href ? `data-href="${href}"` : ''}><div class="k-label">${l}</div><div class="k-val">${v}</div><div class="k-sub ${red ? 'red' : ''}">${s}</div></div>`;
  view.innerHTML = `
  <div class="page-head"><div><h2>Dispatch Management</h2><p>Finished-goods dispatch: readiness, packing, dispatch documentation, transport and delivery confirmation.</p></div></div>
  <div class="kpis kpi-strip" style="grid-template-columns:repeat(4,minmax(0,1fr))!important;margin-bottom:0;border-bottom-left-radius:0;border-bottom-right-radius:0">
    ${cell('Orders ready for dispatch', k.readyOrders, 'Production + quality cleared', '#/x-readiness')}
    ${cell('Pending dispatch requests', k.pendingRequests, 'Awaiting approval', '#/x-requests')}
    ${cell('Awaiting packing', k.awaitingPacking, 'Approved, not yet packed', '#/x-packing')}
    ${cell('Scheduled dispatches', k.scheduled, 'Planned / approved', '#/x-orders')}</div>
  <div class="kpis kpi-strip" style="grid-template-columns:repeat(4,minmax(0,1fr))!important;border-top:none;border-top-left-radius:0;border-top-right-radius:0">
    ${cell('Shipments in transit', k.inTransit, 'Dispatched, not delivered', '#/x-tracking')}
    ${cell('Delivered orders', k.delivered, 'Confirmed delivery', '#/x-history')}
    ${cell('Delayed shipments', k.delayed, k.delayed ? 'Past expected delivery date' : 'All on schedule', '#/x-tracking', k.delayed)}
    ${cell('Pending delivery confirmation', k.pendingConfirmation, 'Dispatched, awaiting POD', '#/x-tracking')}</div>
  <div class="grid g-2" style="align-items:start;margin-top:16px">
    <div class="card"><div class="card-head"><h3>Dispatch readiness</h3></div><div class="card-body flush">${d.readiness.length ? `<table class="t"><thead><tr><th>SO</th><th>Customer</th><th class="right">Pending qty</th></tr></thead><tbody>${d.readiness.map((r) => `<tr><td class="mono">${esc(r.soNo)}</td><td class="small">${esc(r.customer)}</td><td class="right num" style="color:var(--green)">${num(r.pendingQty)}</td></tr>`).join('')}</tbody></table>` : empty('Nothing ready for dispatch yet.', 'check')}</div></div>
    <div class="card"><div class="card-head"><h3>Upcoming dispatches</h3></div><div class="card-body flush">${d.upcoming.length ? `<table class="t"><tbody>${d.upcoming.map((o) => `<tr class="click" data-ord="${o.id}"><td><div class="primary-text">${esc(o.number)}</div><div class="sub">${esc(o.customer)}</div></td><td>${sp(o.status)}</td></tr>`).join('')}</tbody></table>` : empty('No dispatches scheduled.', 'cal')}</div></div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Shipments in transit</h3></div><div class="card-body flush">${d.tracking.length ? shipmentTable(d.tracking) : empty('No active shipments.', 'target')}</div></div>`;
  $$('[data-href]', view).forEach((c) => (c.onclick = () => (location.hash = c.dataset.href)));
  $$('[data-ord]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/x-orders/${tr.dataset.ord}`)));
}

function shipmentTable(rows) {
  return `<div class="table-wrap"><table class="t"><thead><tr><th>Dispatch</th><th>Transporter</th><th>LR No.</th><th>Dispatch date</th><th>Expected delivery</th><th>Status</th></tr></thead><tbody>
  ${rows.map((o) => `<tr class="click" data-ord="${o.id}"><td class="mono">${esc(o.number)}</td><td class="small">${esc(o.transporterName || '—')}</td><td class="mono xs">${esc(o.lrNumber || '—')}</td><td class="nowrap small">${dmy(o.dispatchDate)}</td><td class="nowrap small">${dmy(o.expectedDeliveryDate)}</td><td>${sp(o.shipmentStatus || o.status)}${o.delayed ? ` ${pill('Delayed', 'red')}` : ''}</td></tr>`).join('')}
  </tbody></table></div>`;
}

// ======================================================================
// Dispatch Readiness
// ======================================================================
async function viewReadiness(view) {
  await meta();
  const rows = await api('dispatch/readiness');
  view.innerHTML = `<div class="page-head"><div><h2>Dispatch Readiness</h2><p>Production completion and quality clearance, read live from those modules. Only the pending quantity (after earlier dispatches) is shown.</p></div></div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Sales Order</th><th>Customer</th><th>Product</th><th>Job Card</th><th class="right">Ordered</th><th class="right">Manufactured</th><th>Quality</th><th class="right">Dispatched</th><th class="right">Pending</th><th></th></tr></thead><tbody>
  ${rows.map((r) => `<tr><td class="mono">${esc(r.soNo)}</td><td class="small">${esc(r.customer)}</td><td class="small" style="max-width:260px">${esc(r.product)}</td><td class="mono xs">${esc(r.jobId)}</td><td class="right num">${num(r.orderedQty)}</td><td class="right num">${num(r.manufacturedQty)}</td><td>${sp(r.qualityStatus === 'Cleared' ? 'Approved' : r.qualityStatus)}</td><td class="right num">${num(r.dispatchedQty)}</td><td class="right num" style="${r.pendingQty ? 'color:var(--green);font-weight:600' : ''}">${num(r.pendingQty)}</td><td>${r.ready && can('request.create') ? `<button class="btn sm black" data-req="${r.jobId}">Create Request</button>` : ''}</td></tr>`).join('')}
  </tbody></table>` : empty('No manufactured jobs yet.', 'check')}</div></div>`;
  $$('[data-req]', view).forEach((b) => (b.onclick = () => requestModal(rows.find((r) => r.jobId === b.dataset.req))));
}

function requestModal(r) {
  const m = modal({ title: `Dispatch Request – ${r.soNo}`, wide: true, body: `<div class="form-grid">
    <div><label class="f">Customer</label><input class="input" value="${esc(r.customer)}" disabled></div>
    <div><label class="f">Available quantity</label><input class="input" value="${num(r.pendingQty)}" disabled></div>
    <div><label class="f">Requested quantity *</label><input class="input" type="number" id="rq-qty" value="${r.pendingQty}" max="${r.pendingQty}"></div>
    <div><label class="f">Required dispatch date</label><input class="input" type="date" id="rq-req"></div>
    <div><label class="f">Expected delivery date</label><input class="input" type="date" id="rq-exp"></div>
    <div><label class="f">Destination</label><input class="input" id="rq-dest"></div>
    <div class="full"><label class="f">Delivery address</label><textarea class="input" id="rq-addr" rows="2"></textarea></div>
    <div><label class="f">Customer contact</label><input class="input" id="rq-contact"></div>
    <div class="full"><label class="f">Special instructions</label><input class="input" id="rq-si"></div>
    <div class="full"><label class="f">Remarks</label><input class="input" id="rq-rem"></div>
  </div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="rq-ok">Create Request</button>' });
  $('#rq-ok', m.el).onclick = async () => {
    const b = { jobId: r.jobId, qty: $('#rq-qty', m.el).value, requiredDate: $('#rq-req', m.el).value || null, expectedDeliveryDate: $('#rq-exp', m.el).value || null, destination: $('#rq-dest', m.el).value, deliveryAddress: $('#rq-addr', m.el).value, customerContact: $('#rq-contact', m.el).value, specialInstructions: $('#rq-si', m.el).value, remarks: $('#rq-rem', m.el).value };
    const req = await tryAct(() => api('dispatch/requests', { body: b }), 'Dispatch request created');
    m.close(); location.hash = `#/x-requests/${req.id}`;
  };
}

// ======================================================================
// Dispatch Requests
// ======================================================================
async function viewRequests(view) {
  await meta();
  const rows = await api('dispatch/requests');
  view.innerHTML = `<div class="page-head"><div><h2>Dispatch Requests</h2><p>Initiated against an eligible sales order; approval moves a request to packing.</p></div></div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Number</th><th>SO</th><th>Customer</th><th class="right">Qty</th><th>Status</th><th class="nowrap">Requested</th></tr></thead><tbody>${rows.map((r) => `<tr class="click" data-req="${r.id}"><td class="mono">${esc(r.number)}</td><td class="small mono">${esc(r.soNo)}</td><td class="small">${esc(r.customer)}</td><td class="right num">${num(r.qty)}</td><td>${sp(r.status)}</td><td class="nowrap small">${dmy(r.requestedAt)}</td></tr>`).join('')}</tbody></table>` : empty('No dispatch requests yet.', 'enq')}</div></div>`;
  $$('[data-req]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/x-requests/${tr.dataset.req}`)));
}

async function viewRequestDetail(view, id) {
  await meta();
  const r = await api(`dispatch/requests/${encodeURIComponent(id)}`);
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/x-requests">← Dispatch Requests</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id mono">${esc(r.number)}</span>${sp(r.status)}<span class="spacer"></span>
  ${can('request.create') && r.status === 'Submitted' ? `<button class="btn black" id="submit">Submit for approval</button>` : ''}
  ${can('request.approve') && r.status === 'Pending Approval' ? `<button class="btn" id="reject">Reject</button><button class="btn black" id="approve">Approve</button>` : ''}
  ${can('request.cancel') && !['Dispatched', 'Cancelled', 'Rejected'].includes(r.status) ? `<button class="btn" id="cancel">Cancel</button>` : ''}
  ${can('packing.manage') && r.status === 'Approved' ? `<a class="btn black" href="#/x-packing">Record Packing</a>` : ''}
  </div><h2>${esc(r.customer)} – SO ${esc(r.soNo)}</h2><div class="muted">${esc(r.product)} · Requested qty ${num(r.qty)} · by ${esc(r.requestedBy)} on ${dmy(r.requestedAt)}</div></div>
  <div class="grid g-2" style="align-items:start">
  <div class="card"><div class="card-head"><h3>Delivery details</h3></div><div class="card-body small">
  <div><strong>Destination:</strong> ${esc(r.destination || '—')}</div><div><strong>Address:</strong> ${esc(r.deliveryAddress || '—')}</div>
  <div><strong>Required date:</strong> ${dmy(r.requiredDate)}</div><div><strong>Expected delivery:</strong> ${dmy(r.expectedDeliveryDate)}</div>
  <div><strong>Customer contact:</strong> ${esc(r.customerContact || '—')}</div><div><strong>Special instructions:</strong> ${esc(r.specialInstructions || '—')}</div>
  <div><strong>Remarks:</strong> ${esc(r.remarks || '—')}</div></div></div>
  <div class="card"><div class="card-head"><h3>History</h3></div><div class="card-body small">${r.history.map((h) => `<div>${dmy(h.at)} – ${esc(h.action)} ${h.note ? `(${esc(h.note)})` : ''} <span class="xs muted">${esc(h.by)}</span></div>`).join('')}</div></div>
  </div>`;
  if ($('#submit')) $('#submit').onclick = () => tryAct(() => api(`dispatch/requests/${r.id}/submit`, { method: 'POST' }), 'Submitted').then(router);
  if ($('#approve')) $('#approve').onclick = () => decideModal('request', r.id, 'Approved');
  if ($('#reject')) $('#reject').onclick = () => decideModal('request', r.id, 'Rejected');
  if ($('#cancel')) $('#cancel').onclick = async () => { if (!(await confirmBox('Cancel dispatch request?', 'Its reserved finished-goods quantity is released back to stock.', 'Cancel request', true))) return; await tryAct(() => api(`dispatch/requests/${r.id}/cancel`, { method: 'POST' }), 'Cancelled'); router(); };
}

function decideModal(kind, id, decision) {
  const ep = { request: `dispatch/requests/${id}/decide`, order: `dispatch/orders/${id}/decide` }[kind];
  const verb = { Approved: 'Approve', Rejected: 'Reject' }[decision] || decision;
  const m = modal({ title: `${verb} ${kind}`, body: '<label class="f">Note (optional)</label><textarea class="input" id="dn" rows="2"></textarea>', foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="dok">${verb}</button>` });
  $('#dok', m.el).onclick = async () => { await tryAct(() => api(ep, { body: { decision, note: $('#dn', m.el).value } }), `${decision}`); m.close(); router(); };
}

// ======================================================================
// Packing
// ======================================================================
async function viewPacking(view) {
  await meta();
  const rows = await api('dispatch/packing');
  const approvedReqs = (await api('dispatch/requests')).filter((r) => r.status === 'Approved');
  view.innerHTML = `<div class="page-head"><div><h2>Packing Management</h2><p>Record packages, weight and dimensions against an approved dispatch request.</p></div><span class="spacer"></span>${can('packing.manage') && approvedReqs.length ? `<button class="btn black lg" id="new-pack">${icon('plus')} New Packing Record</button>` : ''}</div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Number</th><th>Request</th><th>Customer</th><th class="right">Packed Qty</th><th class="right">Packages</th><th>Verified</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr><td class="mono">${esc(r.number)}</td><td class="small mono">${esc(r.requestId)}</td><td class="small">${esc(r.customer)}</td><td class="right num">${num(r.packedQty)}</td><td class="right num">${r.packages.length}</td><td>${r.verifiedBy ? sp('Approved') : sp('Pending')}</td><td class="nowrap"><a class="btn sm" target="_blank" href="/api/dispatch/packing/${r.id}/print">${icon('ext')} Print</a> ${can('packing.manage') && !r.verifiedBy ? `<button class="btn sm black" data-verify="${r.id}">Verify</button>` : ''}</td></tr>`).join('')}</tbody></table>` : empty('No packing records yet.', 'building')}</div></div>`;
  if ($('#new-pack')) $('#new-pack').onclick = () => packingModal(approvedReqs);
  $$('[data-verify]', view).forEach((b) => (b.onclick = () => tryAct(() => api(`dispatch/packing/${b.dataset.verify}/verify`, { method: 'POST' }), 'Packing verified').then(router)));
}

function packingModal(reqs) {
  let n = 1;
  const pkgRow = (i) => `<div class="form-grid" data-pline="${i}" style="grid-template-columns:1fr 1fr 1fr 1fr 1fr 2fr auto;align-items:end;margin-bottom:6px">
    <div><label class="f">Type</label><select class="input" data-p-type>${META.packageTypes.map((t) => `<option>${esc(t)}</option>`).join('')}</select></div>
    <div><label class="f">Count</label><input class="input" type="number" data-p-count value="1"></div>
    <div><label class="f">Gross Wt (kg)</label><input class="input" type="number" data-p-gw value="0"></div>
    <div><label class="f">Net Wt (kg)</label><input class="input" type="number" data-p-nw value="0"></div>
    <div><label class="f">Dimensions</label><input class="input" data-p-dim placeholder="LxWxH mm"></div>
    <div><label class="f">Serial Nos.</label><input class="input" data-p-sn></div>
    <button class="btn" data-rm-p>✕</button></div>`;
  const m = modal({ title: 'New Packing Record', wide: true, body: `<div class="form-grid">
    <div class="full"><label class="f">Dispatch Request *</label><select class="input" id="pk-req">${reqs.map((r) => `<option value="${r.id}">${esc(r.number)} – ${esc(r.customer)} (${num(r.qty)} units)</option>`).join('')}</select></div>
    <div><label class="f">Packing date</label><input class="input" type="date" id="pk-date" value="${new Date().toISOString().slice(0, 10)}"></div>
    <div><label class="f">Packed quantity</label><input class="input" type="number" id="pk-qty" value="${reqs[0]?.qty || 1}"></div>
    <div class="full"><label class="f">Remarks</label><input class="input" id="pk-rem"></div></div>
    <div id="pk-lines">${pkgRow(0)}</div><button class="btn sm" id="pk-add">${icon('plus')} Add package</button>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="pk-ok">Save</button>' });
  const bindRemove = () => $$('[data-rm-p]', m.el).forEach((b) => (b.onclick = () => { if ($$('[data-pline]', m.el).length > 1) b.closest('[data-pline]').remove(); }));
  bindRemove();
  $('#pk-add', m.el).onclick = () => { n++; $('#pk-lines', m.el).insertAdjacentHTML('beforeend', pkgRow(n)); bindRemove(); };
  $('#pk-ok', m.el).onclick = async () => {
    const packages = $$('[data-pline]', m.el).map((l) => ({ type: $('[data-p-type]', l).value, count: $('[data-p-count]', l).value, grossWeight: $('[data-p-gw]', l).value, netWeight: $('[data-p-nw]', l).value, dimensions: $('[data-p-dim]', l).value, serialNos: $('[data-p-sn]', l).value }));
    const b = { requestId: $('#pk-req', m.el).value, packingDate: $('#pk-date', m.el).value, packedQty: $('#pk-qty', m.el).value, remarks: $('#pk-rem', m.el).value, packages };
    await tryAct(() => api('dispatch/packing', { body: b }), 'Packing recorded');
    m.close(); router();
  };
}

// ======================================================================
// Dispatch Orders
// ======================================================================
async function viewOrders(view) {
  await meta();
  const rows = await api('dispatch/orders');
  const readyReqs = (await api('dispatch/requests')).filter((r) => r.status === 'Ready for Dispatch');
  view.innerHTML = `<div class="page-head"><div><h2>Dispatch Orders</h2><p>Planning, transporter assignment, delivery challan, e-way bill, shipment and delivery confirmation all live on the order.</p></div><span class="spacer"></span>${can('order.create') && readyReqs.length ? `<button class="btn black lg" id="new-ord">${icon('plus')} New Dispatch Order</button>` : ''}</div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Number</th><th>Customer</th><th>SO</th><th class="right">Qty</th><th>Transporter</th><th>Status</th></tr></thead><tbody>${rows.map((o) => `<tr class="click" data-ord="${o.id}"><td class="mono">${esc(o.number)}</td><td class="small">${esc(o.customer)}</td><td class="small mono">${esc(o.soNo)}</td><td class="right num">${num(o.quantity)}</td><td class="small">${esc(o.transporterName || '—')}</td><td>${sp(o.status)}${o.delayed ? ` ${pill('Delayed', 'red')}` : ''}</td></tr>`).join('')}</tbody></table>` : empty('No dispatch orders yet.', 'assign')}</div></div>`;
  $$('[data-ord]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/x-orders/${tr.dataset.ord}`)));
  if ($('#new-ord')) $('#new-ord').onclick = () => {
    const m = modal({ title: 'New Dispatch Order', body: `<label class="f">Dispatch Request (packing verified) *</label><select class="input" id="o-req">${readyReqs.map((r) => `<option value="${r.id}">${esc(r.number)} – ${esc(r.customer)}</option>`).join('')}</select>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="o-ok">Create</button>' });
    $('#o-ok', m.el).onclick = async () => { const o = await tryAct(() => api('dispatch/orders', { body: { requestId: $('#o-req', m.el).value } }), 'Dispatch order created'); m.close(); location.hash = `#/x-orders/${o.id}`; };
  };
}

const TABS_O = { plan: 'Planning', challan: 'Delivery Challan', eway: 'E-Way Bill', shipment: 'Shipment Tracking', delivery: 'Delivery Confirmation', docpkg: 'Customer Documents' };

async function viewOrderDetail(view, id, q) {
  await meta();
  const o = await api(`dispatch/orders/${encodeURIComponent(id)}`);
  const transporters = await api('dispatch/transporters');
  const tab = q?.get('tab') || 'plan';
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/x-orders">← Dispatch Orders</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id mono">${esc(o.number)}</span>${sp(o.status)}${o.delayed ? ` ${pill('Delayed', 'red')}` : ''}<span class="spacer"></span>
  ${can('order.approve') && o.status === 'Pending Approval' ? `<button class="btn" id="reject">Reject</button><button class="btn black" id="approve">Approve</button>` : ''}
  ${can('order.cancel') && !['Dispatched', 'In Transit', 'Delivered', 'Cancelled'].includes(o.status) ? `<button class="btn" id="cancel">Cancel</button>` : ''}
  </div><h2>${esc(o.customer)} – SO ${esc(o.soNo)}</h2><div class="muted">${esc(o.product)} · Qty ${num(o.quantity)} · Destination ${esc(o.destination || '—')}</div></div>
  <div class="tabs proj-tabs">${Object.entries(TABS_O).map(([k, l]) => `<button class="${k === tab ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
  <div id="tab-body"></div>`;
  $$('[data-tab]', view).forEach((b) => (b.onclick = () => (location.hash = `#/x-orders/${o.id}?tab=${b.dataset.tab}`)));
  if ($('#approve')) $('#approve').onclick = () => decideModal('order', o.id, 'Approved');
  if ($('#reject')) $('#reject').onclick = () => decideModal('order', o.id, 'Rejected');
  if ($('#cancel')) $('#cancel').onclick = async () => { if (!(await confirmBox('Cancel dispatch order?', 'The order is cancelled and its finished-goods reservation is released.', 'Cancel order', true))) return; await tryAct(() => api(`dispatch/orders/${o.id}/cancel`, { method: 'POST' }), 'Cancelled'); router(); };
  const body = $('#tab-body');
  if (tab === 'plan') renderPlan(body, o, transporters);
  else if (tab === 'challan') renderChallan(body, o);
  else if (tab === 'eway') renderEway(body, o, transporters);
  else if (tab === 'shipment') renderShipment(body, o);
  else if (tab === 'delivery') renderDelivery(body, o);
  else if (tab === 'docpkg') await renderDocPkg(body, o);
}

function renderPlan(el, o, transporters) {
  const editable = can('order.plan') && !['Dispatched', 'In Transit', 'Delivered', 'Cancelled'].includes(o.status);
  el.innerHTML = `<div class="card"><div class="card-head"><h3>Dispatch Planning</h3></div><div class="card-body"><div class="form-grid">
  <div><label class="f">Dispatch date</label><input class="input" type="date" id="p-date" value="${o.dispatchDate || ''}" ${editable ? '' : 'disabled'}></div>
  <div><label class="f">Transporter</label><select class="input" id="p-trn" ${editable ? '' : 'disabled'}><option value="">—</option>${transporters.map((t) => `<option value="${t.id}" ${o.transporterId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
  <div><label class="f">Vehicle type</label><input class="input" id="p-vt" value="${esc(o.vehicleType || '')}" ${editable ? '' : 'disabled'}></div>
  <div><label class="f">Vehicle number</label><input class="input" id="p-vn" value="${esc(o.vehicleNumber || '')}" ${editable ? '' : 'disabled'}></div>
  <div><label class="f">Expected pickup time</label><input class="input" type="datetime-local" id="p-pt" value="${o.expectedPickupTime || ''}" ${editable ? '' : 'disabled'}></div>
  <div><label class="f">Expected delivery date</label><input class="input" type="date" id="p-ed" value="${o.expectedDeliveryDate || ''}" ${editable ? '' : 'disabled'}></div>
  <div><label class="f">Dispatch manager</label><input class="input" id="p-dm" value="${esc(o.dispatchManager || '')}" ${editable ? '' : 'disabled'}></div>
  <div><label class="f">Priority</label><select class="input" id="p-pr" ${editable ? '' : 'disabled'}><option ${o.priority === 'Normal' ? 'selected' : ''}>Normal</option><option ${o.priority === 'Urgent' ? 'selected' : ''}>Urgent</option></select></div>
  <div class="full"><label class="f">Special handling instructions</label><input class="input" id="p-sh" value="${esc(o.specialHandling || '')}" ${editable ? '' : 'disabled'}></div>
  </div>${editable ? '<button class="btn black" id="p-save" style="margin-top:10px">Save planning</button>' : ''}</div></div>`;
  if ($('#p-save', el)) $('#p-save', el).onclick = () => tryAct(() => api(`dispatch/orders/${o.id}/plan`, { body: { dispatchDate: $('#p-date', el).value, transporterId: $('#p-trn', el).value || null, vehicleType: $('#p-vt', el).value, vehicleNumber: $('#p-vn', el).value, expectedPickupTime: $('#p-pt', el).value, expectedDeliveryDate: $('#p-ed', el).value, dispatchManager: $('#p-dm', el).value, priority: $('#p-pr', el).value, specialHandling: $('#p-sh', el).value } }), 'Planning saved').then(router);
}

function renderChallan(el, o) {
  const c = o.challan;
  el.innerHTML = `<div class="card"><div class="card-head"><h3>Delivery Challan</h3></div><div class="card-body">
  ${c && !c.cancelled ? `<div><strong>${esc(c.number)}</strong> dated ${dmy(c.date)} – rev ${c.rev} <span class="xs muted">by ${esc(c.preparedBy)}</span></div>
    <div class="actions" style="margin-top:10px"><a class="btn" target="_blank" href="/api/dispatch/orders/${o.id}/challan/print">${icon('ext')} Print / Preview</a>${can('challan.generate') ? `<button class="btn" id="cx-cancel">Cancel challan</button>` : ''}</div>`
    : `${c?.cancelled ? `<div class="banner red">${icon('alert')}<div>Challan ${esc(c.number)} was cancelled.</div></div>` : ''}
    ${can('challan.generate') && ['Approved', 'Packing', 'Ready for Dispatch'].includes(o.status) ? `<div class="form-grid"><div><label class="f">Date</label><input class="input" type="date" id="c-date" value="${new Date().toISOString().slice(0, 10)}"></div><div class="full"><label class="f">Reason for transportation</label><input class="input" id="c-reason" value="Supply of goods against sales order ${esc(o.soNo)}"></div></div><button class="btn black" id="c-gen" style="margin-top:10px">Generate challan</button>` : `<div class="muted">The order must be approved before a challan can be generated.</div>`}`}
  </div></div>`;
  if ($('#c-gen', el)) $('#c-gen', el).onclick = () => tryAct(() => api(`dispatch/orders/${o.id}/challan`, { body: { date: $('#c-date', el).value, reasonForTransportation: $('#c-reason', el).value } }), 'Challan generated').then(router);
  if ($('#cx-cancel', el)) $('#cx-cancel', el).onclick = async () => { if (!(await confirmBox('Cancel delivery challan?', 'The challan stays on record as cancelled; a new one can then be generated.', 'Cancel challan', true))) return; await tryAct(() => api(`dispatch/orders/${o.id}/challan/cancel`, { method: 'POST' }), 'Challan cancelled'); router(); };
}

function renderEway(el, o, transporters) {
  const e = o.eway;
  el.innerHTML = `<div class="card"><div class="card-head"><h3>E-Way Bill</h3></div><div class="card-body">
  <div class="banner blue">${icon('info')}<div>Manual record only. This system does not generate or claim an official E-Way Bill – enter details from the government portal once generated there.</div></div>
  ${e ? `<div class="form-grid" style="margin-top:10px"><div><label class="f">Status</label><div>${sp(e.status)}</div></div><div><label class="f">Number</label><div class="mono">${esc(e.ewbNumber || '—')}</div></div><div><label class="f">Valid until</label><div>${dmy(e.validUntil)}</div></div></div>` : ''}
  ${can('eway.manage') ? `<div class="form-grid" style="margin-top:14px">
  <div><label class="f">Status</label><select class="input" id="e-status">${META.ewayStatus.map((s) => `<option ${e?.status === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
  <div><label class="f">E-Way Bill number</label><input class="input" id="e-num" value="${esc(e?.ewbNumber || '')}"></div>
  <div><label class="f">Date</label><input class="input" type="date" id="e-date" value="${e?.ewbDate || ''}"></div>
  <div><label class="f">Valid until</label><input class="input" type="date" id="e-valid" value="${e?.validUntil || ''}"></div>
  <div><label class="f">Approx. distance (km)</label><input class="input" id="e-dist" value="${esc(e?.approxDistance || '')}"></div>
  <div><label class="f">Vehicle number</label><input class="input" id="e-veh" value="${esc(e?.vehicleNumber || o.vehicleNumber || '')}"></div>
  <div class="full"><label class="f">Remarks</label><input class="input" id="e-rem" value="${esc(e?.remarks || '')}"></div>
  </div><button class="btn black" id="e-save" style="margin-top:10px">Save</button>` : ''}
  </div></div>`;
  if ($('#e-save', el)) $('#e-save', el).onclick = () => tryAct(() => api(`dispatch/orders/${o.id}/eway`, { body: { status: $('#e-status', el).value, ewbNumber: $('#e-num', el).value, ewbDate: $('#e-date', el).value || null, validUntil: $('#e-valid', el).value || null, approxDistance: $('#e-dist', el).value, vehicleNumber: $('#e-veh', el).value, remarks: $('#e-rem', el).value } }), 'E-Way Bill recorded').then(router);
}

function renderShipment(el, o) {
  el.innerHTML = `<div class="card"><div class="card-head"><h3>Shipment Tracking</h3></div><div class="card-body">
  <div><strong>Current status:</strong> ${sp(o.shipmentStatus || 'Not yet dispatched')}${o.delayed ? ` ${pill('Delayed', 'red')}` : ''}</div>
  <div><strong>LR / Consignment No.:</strong> ${esc(o.lrNumber || '—')}</div>
  ${can('shipment.update') ? `<div class="form-grid" style="margin-top:12px"><div><label class="f">New status</label><select class="input" id="s-status">${META.shipmentStatus.map((s) => `<option>${esc(s)}</option>`).join('')}</select></div><div><label class="f">LR / Consignment No.</label><input class="input" id="s-lr" value="${esc(o.lrNumber || '')}"></div><div><label class="f">Vehicle number</label><input class="input" id="s-veh" value="${esc(o.vehicleNumber || '')}"></div><div class="full"><label class="f">Remarks</label><input class="input" id="s-rem"></div></div><button class="btn black" id="s-save" style="margin-top:10px">Update status</button>` : ''}
  <h4 style="margin-top:18px">Timeline</h4>
  ${o.events.length ? `<table class="t"><tbody>${o.events.map((e) => `<tr><td class="nowrap small">${dmy(e.at)}</td><td>${sp(e.status)}</td><td class="small">${esc(e.remarks || '')}</td><td class="xs muted">${esc(e.by)}</td></tr>`).join('')}</tbody></table>` : empty('No shipment events yet.', 'target')}
  </div></div>`;
  if ($('#s-save', el)) $('#s-save', el).onclick = () => tryAct(() => api(`dispatch/orders/${o.id}/shipment`, { body: { status: $('#s-status', el).value, lrNumber: $('#s-lr', el).value, vehicleNumber: $('#s-veh', el).value, remarks: $('#s-rem', el).value } }), 'Shipment updated').then(router);
}

function renderDelivery(el, o) {
  const dl = o.delivery;
  el.innerHTML = `<div class="card"><div class="card-head"><h3>Delivery Confirmation</h3></div><div class="card-body">
  ${dl ? `<div class="form-grid">
    <div><label class="f">Delivery date</label><div>${dmy(dl.deliveryDate)}</div></div>
    <div><label class="f">Delivered</label><div style="color:var(--green)">${num(dl.deliveredQty)}</div></div>
    <div><label class="f">Damaged</label><div style="${dl.damagedQty ? 'color:var(--red)' : ''}">${num(dl.damagedQty)}</div></div>
    <div><label class="f">Shortage</label><div style="${dl.shortageQty ? 'color:var(--amber)' : ''}">${num(dl.shortageQty)}</div></div>
    <div><label class="f">Pending</label><div>${num(dl.pendingQty)}</div></div>
    <div><label class="f">Received by</label><div>${esc(dl.receivedBy || '—')}</div></div>
    <div class="full"><label class="f">Remarks</label><div>${esc(dl.remarks || '—')}</div></div>
  </div>
  <div style="margin-top:8px">${dl.approved ? pill('Approved', 'green') : pill('Awaiting manager approval', 'amber')}</div>
  ${can('delivery.approve') && !dl.approved ? `<button class="btn black" id="d-approve" style="margin-top:10px">Approve confirmation</button>` : ''}
  ${(dl.damagedQty > 0 || dl.shortageQty > 0) ? `<div class="banner amber" style="margin-top:10px">${icon('alert')}<div>Unresolved discrepancy (${num(dl.damagedQty)} damaged, ${num(dl.shortageQty)} short) – the order stays in Delivery Exception until a manager records how it was settled.${can('delivery.approve') && dl.approved ? ' <button class="btn sm black" id="d-resolve" style="margin-left:8px">Record resolution</button>' : !dl.approved ? ' Approve the confirmation first.' : ''}</div></div>` : ''}
  ${dl.resolution ? `<div class="banner green" style="margin-top:10px">${icon('check')}<div>Exception resolved by ${esc(dl.resolution.by)} (${dmy(dl.resolution.at)}): <strong>${esc(dl.resolution.type)}</strong> – ${esc(dl.resolution.note)}</div></div>` : ''}`
  : can('delivery.record') && ['Dispatched', 'In Transit', 'Delivery Exception'].includes(o.status) ? `<div class="form-grid">
    <div><label class="f">Delivery date</label><input class="input" type="date" id="dl-date" value="${new Date().toISOString().slice(0, 10)}"></div>
    <div><label class="f">Delivered qty</label><input class="input" type="number" id="dl-del" value="${o.quantity}"></div>
    <div><label class="f">Damaged qty</label><input class="input" type="number" id="dl-dam" value="0"></div>
    <div><label class="f">Shortage qty</label><input class="input" type="number" id="dl-sh" value="0"></div>
    <div><label class="f">Received by</label><input class="input" id="dl-rb"></div>
    <div><label class="f">Customer contact</label><input class="input" id="dl-cc"></div>
    <div class="full"><label class="f">Acknowledgement</label><input class="input" id="dl-ack"></div>
    <div class="full"><label class="f">Exception reason (if any)</label><input class="input" id="dl-ex"></div>
    <div class="full"><label class="f">Remarks</label><input class="input" id="dl-rem"></div>
  </div><button class="btn black" id="dl-save" style="margin-top:10px">Record delivery</button>`
  : empty('This order is not yet in a deliverable state.', 'target')}
  </div></div>`;
  if ($('#dl-save', el)) $('#dl-save', el).onclick = () => tryAct(() => api(`dispatch/orders/${o.id}/delivery`, { body: { deliveryDate: $('#dl-date', el).value, deliveredQty: $('#dl-del', el).value, damagedQty: $('#dl-dam', el).value, shortageQty: $('#dl-sh', el).value, receivedBy: $('#dl-rb', el).value, customerContact: $('#dl-cc', el).value, acknowledgement: $('#dl-ack', el).value, exceptionReason: $('#dl-ex', el).value, remarks: $('#dl-rem', el).value } }), 'Delivery recorded').then(router);
  if ($('#d-resolve', el)) $('#d-resolve', el).onclick = () => {
    const open = (dl.damagedQty || 0) + (dl.shortageQty || 0);
    const m = modal({ title: `Resolve exception – ${o.number}`, body: `<p class="small" style="margin-top:0">${num(open)} unit(s) are damaged or short. Record how the customer and Shivam Cast settled it.</p><div class="form-grid"><div><label class="f">Resolution</label><select class="input" id="rs-t">${META.exceptionResolutions.map((x) => `<option>${esc(x)}</option>`).join('')}</select></div><div><label class="f">Units settled</label><input class="input" type="number" id="rs-q" value="${open}" max="${open}"></div><div class="full"><label class="f">Details *</label><textarea class="input" id="rs-n" rows="2" placeholder="e.g. Credit note CN/26-27/014, or replacement DO-5"></textarea></div></div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="rs-ok">Record resolution</button>' });
    $('#rs-ok', m.el).onclick = async () => { try { await tryAct(() => api(`dispatch/orders/${o.id}/delivery/resolve`, { body: { resolution: $('#rs-t', m.el).value, acceptedQty: $('#rs-q', m.el).value, note: $('#rs-n', m.el).value } }), 'Exception resolved'); m.close(); router(); } catch { /* shown */ } };
  };
  if ($('#d-approve', el)) $('#d-approve', el).onclick = () => tryAct(() => api(`dispatch/orders/${o.id}/delivery/approve`, { method: 'POST' }), 'Delivery confirmation approved').then(router);
}

async function renderDocPkg(el, o) {
  const pkg = await api(`dispatch/orders/${o.id}/docpackage`);
  el.innerHTML = `<div class="card"><div class="card-head"><h3>Customer Document Package – ${esc(pkg.number)}</h3><span class="spacer"></span>${sp(pkg.status)}</div><div class="card-body">
  <table class="t"><thead><tr><th></th><th>Document</th><th>Status</th></tr></thead><tbody>
  ${pkg.docs.map((d) => `<tr><td><input type="checkbox" data-doc="${d.type}" ${pkg.selected.includes(d.type) ? 'checked' : ''} ${d.status === 'Pending' || d.status === 'Not Required' ? 'disabled' : ''}></td><td>${esc(d.type.replace(/_/g, ' '))}</td><td>${sp(d.status)}</td></tr>`).join('')}
  </tbody></table>
  ${can('docpackage.manage') && !['Approved', 'Submitted'].includes(pkg.status) ? `<button class="btn" id="dp-save">Save selection</button> ${pkg.selected.length ? `<button class="btn black" id="dp-approve">Approve package</button>` : ''}` : ''}
  ${pkg.selected.length ? `<a class="btn" style="margin-left:6px" target="_blank" href="/api/dispatch/orders/${o.id}/docpackage/zip">${icon('ext')} Download ZIP</a>` : ''}
  ${can('docpackage.manage') && pkg.status === 'Approved' ? `<div class="form-grid" style="margin-top:12px"><div><label class="f">Submission date</label><input class="input" type="date" id="dp-date" value="${new Date().toISOString().slice(0, 10)}"></div><div><label class="f">Recipient</label><input class="input" id="dp-recip" placeholder="customer email / contact"></div></div><button class="btn black" id="dp-submit" style="margin-top:8px">Record submission</button>` : ''}
  ${pkg.submission ? `<div class="muted" style="margin-top:10px">Submitted to ${esc(pkg.submission.recipient)} on ${dmy(pkg.submission.date)}</div>` : ''}
  </div></div>`;
  if ($('#dp-save', el)) $('#dp-save', el).onclick = () => tryAct(() => api(`dispatch/orders/${o.id}/docpackage`, { method: 'PUT', body: { selected: $$('[data-doc]', el).filter((c) => c.checked).map((c) => c.dataset.doc) } }), 'Selection saved').then(router);
  if ($('#dp-approve', el)) $('#dp-approve', el).onclick = () => tryAct(() => api(`dispatch/orders/${o.id}/docpackage`, { method: 'PUT', body: { selected: $$('[data-doc]', el).filter((c) => c.checked).map((c) => c.dataset.doc) } }).then(() => api(`dispatch/orders/${o.id}/docpackage/approve`, { method: 'POST' })), 'Document package approved').then(router);
  if ($('#dp-submit', el)) $('#dp-submit', el).onclick = () => tryAct(() => api(`dispatch/orders/${o.id}/docpackage/submit`, { body: { date: $('#dp-date', el).value, recipient: $('#dp-recip', el).value } }), 'Submission recorded').then(router);
}

// ======================================================================
// Transporters
// ======================================================================
async function viewTransporters(view) {
  await meta();
  const rows = await api('dispatch/transporters');
  view.innerHTML = `<div class="page-head"><div><h2>Transporters</h2></div><span class="spacer"></span>${can('transporter.manage') ? `<button class="btn black lg" id="new-trn">${icon('plus')} New Transporter</button>` : ''}</div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Code</th><th>Name</th><th>Contact</th><th>Phone</th></tr></thead><tbody>${rows.map((t) => `<tr class="click" data-trn="${t.id}"><td class="mono">${esc(t.code)}</td><td>${esc(t.name)}</td><td class="small">${esc(t.contactPerson || '—')}</td><td class="small">${esc(t.phone || '—')}</td></tr>`).join('')}</tbody></table>` : empty('No transporters yet.', 'people')}</div></div>`;
  $$('[data-trn]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/x-transporters/${tr.dataset.trn}`)));
  if ($('#new-trn')) $('#new-trn').onclick = () => {
    const m = modal({ title: 'New Transporter', body: `<div class="form-grid"><div><label class="f">Name *</label><input class="input" id="t-name"></div><div><label class="f">Contact person</label><input class="input" id="t-cp"></div><div><label class="f">Phone</label><input class="input" id="t-phone"></div><div><label class="f">Email</label><input class="input" id="t-email"></div><div><label class="f">GSTIN</label><input class="input" id="t-gst"></div><div><label class="f">Vehicle types</label><input class="input" id="t-vt"></div><div class="full"><label class="f">Address</label><input class="input" id="t-addr"></div><div class="full"><label class="f">Service areas</label><input class="input" id="t-sa"></div></div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="t-ok">Save</button>' });
    $('#t-ok', m.el).onclick = async () => { await tryAct(() => api('dispatch/transporters', { body: { name: $('#t-name', m.el).value, contactPerson: $('#t-cp', m.el).value, phone: $('#t-phone', m.el).value, email: $('#t-email', m.el).value, gstin: $('#t-gst', m.el).value, vehicleTypes: $('#t-vt', m.el).value, address: $('#t-addr', m.el).value, serviceAreas: $('#t-sa', m.el).value } }), 'Transporter added'); m.close(); router(); };
  };
}

async function viewTransporterDetail(view, id) {
  await meta();
  const t = await api(`dispatch/transporters/${encodeURIComponent(id)}`);
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/x-transporters">← Transporters</a></div>
  <div class="enq-head"><span class="id mono">${esc(t.code)}</span><h2>${esc(t.name)}</h2><div class="muted">${esc(t.contactPerson || '')} ${t.phone ? `· ${esc(t.phone)}` : ''} ${t.gstin ? `· GSTIN ${esc(t.gstin)}` : ''}</div></div>
  <div class="grid g-2" style="align-items:start">
  <div class="card"><div class="card-head"><h3>Dispatch history</h3></div><div class="card-body flush">${t.dispatchHistory.length ? `<table class="t"><tbody>${t.dispatchHistory.map((o) => `<tr><td class="mono">${esc(o.number)}</td><td class="small">${esc(o.customer)}</td><td>${sp(o.status)}</td></tr>`).join('')}</tbody></table>` : empty('No dispatches yet.', 'logs')}</div></div>
  <div class="card"><div class="card-head"><h3>Performance</h3></div><div class="card-body small">
  <div>Active shipments: ${t.activeShipments.length}</div><div>Completed deliveries: ${t.completedDeliveries}</div><div>Delayed shipments: ${t.delayedShipments}</div></div></div>
  </div>`;
}

// ======================================================================
// Shipment Tracking (global)
// ======================================================================
async function viewTracking(view) {
  await meta();
  const rows = (await api('dispatch/orders')).filter((o) => ['Dispatched', 'In Transit', 'Delivery Exception'].includes(o.status));
  view.innerHTML = `<div class="page-head"><div><h2>Shipment Tracking</h2><p>Manual status updates – no live GPS tracking unless a transporter API is integrated.</p></div></div>
  <div class="card"><div class="card-body flush">${rows.length ? shipmentTable(rows) : empty('No active shipments.', 'target')}</div></div>`;
  $$('[data-ord]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/x-orders/${tr.dataset.ord}?tab=shipment`)));
}

// ======================================================================
// History
// ======================================================================
async function viewHistory(view, q) {
  await meta();
  const params = new URLSearchParams(q || '');
  const rows = await api(`dispatch/history?${params}`);
  view.innerHTML = `<div class="page-head"><div><h2>Dispatch History</h2></div></div>
  <div class="toolbar"><input class="input" id="f-cust" placeholder="Customer" value="${esc(params.get('customer') || '')}" style="width:200px">
  <input class="input" id="f-so" placeholder="Sales Order" value="${esc(params.get('soNo') || '')}" style="width:160px">
  <select class="input" id="f-status"><option value="">All statuses</option>${META.orderStatus.map((s) => `<option ${params.get('status') === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Dispatch</th><th>Customer</th><th>SO</th><th>Job Card</th><th class="right">Qty</th><th>Transporter</th><th>Vehicle</th><th>Status</th><th class="nowrap">Delivery date</th></tr></thead><tbody>
  ${rows.map((o) => `<tr class="click" data-ord="${o.id}"><td class="mono">${esc(o.number)}</td><td class="small">${esc(o.customer)}</td><td class="small mono">${esc(o.soNo)}</td><td class="mono xs">${esc(o.jobId)}</td><td class="right num">${num(o.quantity)}</td><td class="small">${esc(o.transporterName || '—')}</td><td class="xs mono">${esc(o.vehicleNumber || '—')}</td><td>${sp(o.status)}</td><td class="nowrap small">${dmy(o.expectedDeliveryDate)}</td></tr>`).join('')}
  </tbody></table>` : empty('No dispatch records yet.', 'logs')}</div></div>`;
  $$('[data-ord]', view).forEach((tr) => (tr.onclick = () => (location.hash = `#/x-orders/${tr.dataset.ord}`)));
  const apply = () => { const p = new URLSearchParams(); if ($('#f-cust').value) p.set('customer', $('#f-cust').value); if ($('#f-so').value) p.set('soNo', $('#f-so').value); if ($('#f-status').value) p.set('status', $('#f-status').value); location.hash = `#/x-history${p.toString() ? '?' + p : ''}`; };
  $('#f-cust').onkeydown = (e) => e.key === 'Enter' && apply();
  $('#f-so').onkeydown = (e) => e.key === 'Enter' && apply();
  $('#f-status').onchange = apply;
}

// ======================================================================
// Reports
// ======================================================================
async function viewReports(view) {
  await meta();
  const r = await api('dispatch/reports');
  const breakdown = (title, rows) => `<div class="card"><div class="card-head"><h3>${title}</h3></div><div class="card-body flush">${rows.length ? `<table class="t"><tbody>${rows.map((x) => `<tr><td>${esc(x.key)}</td><td class="right num">${x.count}</td></tr>`).join('')}</tbody></table>` : empty('No data.', 'logs')}</div></div>`;
  view.innerHTML = `<div class="page-head"><div><h2>Dispatch Reports</h2></div></div>
  <div class="grid g-3" style="align-items:start">
  ${breakdown('By Customer', r.byCustomer)}${breakdown('By Sales Order', r.bySalesOrder)}${breakdown('By Product', r.byProduct)}
  ${breakdown('By Transporter', r.byTransporter)}${breakdown('By Status', r.byStatus)}
  </div>
  <div class="grid g-2" style="align-items:start;margin-top:16px">
  <div class="card"><div class="card-head"><h3>Delayed shipments</h3></div><div class="card-body flush">${r.delayed.length ? shipmentTable(r.delayed) : empty('None delayed.', 'check')}</div></div>
  <div class="card"><div class="card-head"><h3>Delivery exceptions</h3></div><div class="card-body flush">${r.exceptions.length ? shipmentTable(r.exceptions) : empty('No exceptions.', 'check')}</div></div>
  </div>
  <div class="grid g-2" style="align-items:start;margin-top:16px">
  <div class="card"><div class="card-head"><h3>Delivery Challan Register</h3></div><div class="card-body flush">${r.challanRegister.length ? `<table class="t"><thead><tr><th>Number</th><th>Date</th><th>Order</th><th>Status</th></tr></thead><tbody>${r.challanRegister.map((c) => `<tr><td class="mono">${esc(c.number)}</td><td class="small">${dmy(c.date)}</td><td class="mono xs">${esc(c.order)}</td><td>${c.cancelled ? pill('Cancelled', 'red') : pill('Active', 'green')}</td></tr>`).join('')}</tbody></table>` : empty('No challans yet.', 'logs')}</div></div>
  <div class="card"><div class="card-head"><h3>E-Way Bill Register</h3></div><div class="card-body flush">${r.ewayRegister.length ? `<table class="t"><thead><tr><th>Number</th><th>Status</th><th>Valid until</th><th>Order</th></tr></thead><tbody>${r.ewayRegister.map((e) => `<tr><td class="mono">${esc(e.number || '—')}</td><td>${sp(e.status)}</td><td class="small">${dmy(e.validUntil)}</td><td class="mono xs">${esc(e.order)}</td></tr>`).join('')}</tbody></table>` : empty('No e-way bill records yet.', 'logs')}</div></div>
  </div>`;
}

async function viewAudit(view) {
  await meta();
  const rows = await api('dispatch/audit');
  view.innerHTML = `<div class="page-head"><div><h2>Audit Log</h2></div></div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><tbody>${rows.map((a) => `<tr><td class="nowrap small">${dmy(a.at)}</td><td class="mono xs">${esc(a.action)}</td><td class="small">${esc(a.detail)}</td><td class="small">${esc(a.by)}</td></tr>`).join('')}</tbody></table>` : empty('No activity yet.', 'logs')}</div></div>`;
}
