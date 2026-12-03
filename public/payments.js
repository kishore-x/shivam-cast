// Payment Tracking & Order Closure UI (seventh module in the sidebar switch).
let $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router;
let META = null;

export function registerPayments(SC) {
  ({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router } = SC);
  return {
    nav: [
      ['f-dashboard', 'Payment Dashboard', 'dash'],
      ['f-invoices', 'Customer Invoices', 'enq'],
      ['f-payments', 'Payment Records', 'check'],
      ['f-receivables', 'Receivables', 'target'],
      ['f-followups', 'Payment Follow-ups', 'phone'],
      ['f-customers', 'Customer Accounts', 'people'],
      ['f-adjustments', 'Credit Notes & Adjustments', 'edit'],
      ['f-closure', 'Order Closure', 'shield'],
      ['f-closed', 'Closed Orders', 'arch'],
      ['f-reports', 'Reports', 'logs'],
      ['f-settings', 'Settings', 'settings'],
    ],
    routes: { 'f-dashboard': viewDashboard, 'f-invoices': viewInvoices, 'f-payments': viewPayments, 'f-receivables': viewReceivables, 'f-followups': viewFollowUps, 'f-customers': viewCustomers, 'f-adjustments': viewAdjustments, 'f-closure': viewClosure, 'f-closed': viewClosed, 'f-reports': viewReports, 'f-settings': viewSettings },
    detail: { 'f-invoices': viewInvoice, 'f-payments': viewPayment, 'f-customers': viewCustomer, 'f-closure': viewOrder },
  };
}

async function meta(force) { if (!META || force) META = await api('payments/meta'); return META; }
const can = (p) => META?.permissions?.includes(p);
const dmy = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('.') : '—');
const today = () => new Date().toISOString().slice(0, 10);
const inr = (n) => (n == null || n === '' ? '—' : `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const inr0 = (n) => (n == null ? '—' : `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`);
// Compact Indian notation for summary cards and chart labels (lakh / crore); tables keep exact amounts.
const lakh = (n) => { const v = Number(n) || 0, a = Math.abs(v); return a >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : inr0(v); };
const SC = { Draft: 'grey', Issued: 'blue', 'Partially Paid': 'amber', 'Fully Paid': 'green', Overdue: 'red', Cancelled: 'grey', Disputed: 'violet', 'Pending Verification': 'amber', Submitted: 'blue', Verified: 'green', Rejected: 'red', Reversed: 'red', 'Pending Approval': 'amber', Approved: 'green', Pending: 'grey', Contacted: 'blue', 'Awaiting Customer Response': 'amber', 'Payment Promised': 'blue', 'Payment Received': 'green', Escalated: 'red', Closed: 'green', 'Closed with Approved Exception': 'violet', 'Ready for Closure': 'green', 'Pending Review': 'amber', Reopened: 'amber', Open: 'grey', Active: 'green', Void: 'grey' };
const sp = (s) => pill(s, SC[s] || (/^Awaiting/.test(s) ? 'amber' : 'grey'));
const kpi = (l, v, s, href, red) => `<div class="kpi" ${href ? `data-href="${href}"` : ''}><div class="k-label">${l}</div><div class="k-val">${v}</div><div class="k-sub ${red ? 'red' : ''}">${s}</div></div>`;
const strip = (cells, top) => `<div class="kpis kpi-strip" style="grid-template-columns:repeat(4,minmax(0,1fr))!important;${top ? 'margin-bottom:0;border-bottom-left-radius:0;border-bottom-right-radius:0' : 'border-top:none;border-top-left-radius:0;border-top-right-radius:0'}">${cells}</div>`;
const bindHref = (el) => $$('[data-href]', el).forEach((c) => (c.onclick = () => (location.hash = c.dataset.href)));
const go = (el, attr, base) => $$(`[data-${attr}]`, el).forEach((r) => (r.onclick = () => (location.hash = `#/${base}/${encodeURIComponent(r.dataset[attr])}`)));
const opt = (v, l, sel) => `<option value="${esc(v)}" ${String(sel ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`;
const readFile = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
async function upload(input) { const f = input.files[0]; if (!f) return null; return tryAct(async () => api('payments/files', { body: { filename: f.name, mime: f.type, data: await readFile(f) } })); }
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();

// ======================================================================
// Dashboard
// ======================================================================
async function viewDashboard(view, q) {
  await meta();
  const period = q.get('period') || 'month';
  const d = await api(`payments/dashboard?${qs({ from: q.get('from'), to: q.get('to'), period })}`);
  if (d.scoped) {
    view.innerHTML = `<div class="page-head"><div><h2>Payments</h2><p>Your customers' payment reminders. Full receivables figures are visible to Accounts and Management.</p></div></div>
    <div class="card"><div class="card-head"><h3>Reminders</h3></div><div class="card-body flush">${reminderList(d.reminders)}</div></div>`;
    return;
  }
  const k = d.kpis;
  const max = Math.max(1, ...d.trend.map((t) => t.amount));
  view.innerHTML = `
  <div class="page-head"><div><h2>Payment Tracking &amp; Order Closure</h2><p>Customer invoices, collections, receivables and sales-order closure. Every figure is worked out from invoice and payment records; only verified payments count.</p></div><span class="spacer"></span>
    <label class="small">Invoices from <input class="input sm" type="date" id="d-from" value="${esc(q.get('from') || '')}" style="width:auto"></label><label class="small">to <input class="input sm" type="date" id="d-to" value="${esc(q.get('to') || '')}" style="width:auto"></label></div>
  ${strip(kpi('Total invoiced', lakh(k.invoiced), 'Issued, net of approved adjustments', '#/f-invoices') + kpi('Total received', lakh(k.received), 'Verified payments applied to invoices', '#/f-payments') + kpi('Total outstanding', lakh(k.outstanding), `${k.pendingVerification} payment(s) awaiting verification`, '#/f-receivables') + kpi('Overdue', lakh(k.overdue), k.overdue ? 'Past due date' : 'Nothing overdue', '#/f-receivables?bucket=overdue', k.overdue > 0), true)}
  ${strip(kpi('Due this week', lakh(k.dueThisWeek), `${inr0(k.due30)} due within 30 days`, '#/f-receivables') + kpi('Partially paid invoices', k.partiallyPaid, 'Some payment applied', '#/f-invoices?status=Partially%20Paid') + kpi('Unpaid invoices', k.unpaid, 'No payment applied yet', '#/f-receivables') + kpi('Orders awaiting closure', k.awaitingClosure, `${inr0(k.advances)} in unallocated advances`, '#/f-closure'))}
  <div class="grid g-2" style="align-items:start;margin-top:16px">
    <div class="card"><div class="card-head"><h3>Collections</h3><span class="spacer"></span><div class="tabs" style="margin:0">${['day', 'week', 'month', 'year'].map((p) => `<button class="${p === period ? 'active' : ''}" data-period="${p}">${{ day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }[p]}</button>`).join('')}</div></div>
      <div class="card-body">${d.trend.length ? `<div style="display:flex;align-items:flex-end;gap:8px;height:170px;border-bottom:1px solid var(--grey-200);padding-top:18px">${d.trend.map((t) => `<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%" title="${esc(t.label)}: ${inr(t.amount)}"><div class="xs" style="color:var(--grey-600);white-space:nowrap">${lakh(t.amount)}</div><div style="width:100%;max-width:44px;background:var(--navy-800);border-radius:3px 3px 0 0;height:${Math.max(2, (t.amount / max) * 130)}px"></div></div>`).join('')}</div>
      <div style="display:flex;gap:8px">${d.trend.map((t) => `<div class="xs muted" style="flex:1;min-width:0;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.label)}</div>`).join('')}</div>` : empty('No verified payments yet.', 'check')}</div></div>
    <div class="card"><div class="card-head"><h3>Invoice status</h3></div><div class="card-body flush"><table class="t"><thead><tr><th>Status</th><th class="right">Count</th><th class="right">Invoice value</th></tr></thead><tbody>
      ${['Draft', 'Issued', 'Partially Paid', 'Fully Paid', 'Overdue', 'Disputed', 'Cancelled'].map((s) => `<tr class="click" data-href="#/f-invoices?status=${encodeURIComponent(s)}"><td>${sp(s)}</td><td class="right num">${d.byStatus[s].count}</td><td class="right num">${inr(d.byStatus[s].value)}</td></tr>`).join('')}</tbody></table></div></div>
  </div>
  <div class="grid g-2" style="align-items:start;margin-top:16px">
    <div class="card"><div class="card-head"><h3>Top outstanding customers</h3></div><div class="card-body flush">${d.topCustomers.length ? `<table class="t"><thead><tr><th>Customer</th><th class="right">Open</th><th class="right">Outstanding</th><th>Oldest overdue</th><th>Last follow-up</th></tr></thead><tbody>${d.topCustomers.map((c) => `<tr class="click" data-cust="${esc(c.customerKey)}"><td>${esc(c.customer)}</td><td class="right num">${c.invoices}</td><td class="right num">${inr(c.outstanding)}</td><td class="small">${c.oldestOverdue ? `${esc(c.oldestOverdue.number)} · ${c.oldestOverdue.days} d` : '—'}</td><td class="small">${dmy(c.lastFollowUp)}</td></tr>`).join('')}</tbody></table>` : empty('Nothing outstanding.', 'check')}</div></div>
    <div class="card"><div class="card-head"><h3>Reminders</h3><span class="xs muted">in-app only – nothing is sent to customers</span></div><div class="card-body flush">${reminderList(d.reminders)}</div></div>
  </div>
  <div class="grid g-2" style="align-items:start;margin-top:16px">
    <div class="card"><div class="card-head"><h3>Upcoming due dates</h3></div><div class="card-body flush">${d.upcoming.length ? `<table class="t"><thead><tr><th>Customer</th><th>Invoice</th><th>Invoice date</th><th>Due</th><th class="right">Outstanding</th><th>Status</th></tr></thead><tbody>${d.upcoming.map((i) => `<tr class="click" data-inv="${i.id}"><td class="small">${esc(i.customer)}</td><td class="mono xs">${esc(i.number)}</td><td class="small">${dmy(i.invoiceDate)}</td><td class="small">${dmy(i.dueDate)}</td><td class="right num">${inr(i.outstanding)}</td><td>${sp(i.status)}</td></tr>`).join('')}</tbody></table>` : empty('No upcoming due dates.', 'cal')}</div></div>
    <div class="card"><div class="card-head"><h3>Recent payment activity</h3></div><div class="card-body flush">${d.recentPayments.length ? `<table class="t"><thead><tr><th>Receipt</th><th>Customer</th><th>Invoice</th><th>Date</th><th class="right">Amount</th><th>Mode</th><th>Status</th></tr></thead><tbody>${d.recentPayments.map((p) => `<tr class="click" data-pmt="${p.id}"><td class="mono xs">${esc(p.ref)}</td><td class="small">${esc(p.customer)}</td><td class="mono xs">${esc(p.invoices || 'advance')}</td><td class="small">${dmy(p.paymentDate)}</td><td class="right num">${inr(p.amount)}</td><td class="small">${esc(p.mode)}</td><td>${sp(p.status)}</td></tr>`).join('')}</tbody></table>` : empty('No payments yet.', 'check')}</div></div>
  </div>`;
  bindHref(view); go(view, 'inv', 'f-invoices'); go(view, 'pmt', 'f-payments'); go(view, 'cust', 'f-customers');
  $$('[data-period]', view).forEach((b) => (b.onclick = () => (location.hash = `#/f-dashboard?${qs({ period: b.dataset.period, from: q.get('from'), to: q.get('to') })}`)));
  ['#d-from', '#d-to'].forEach((s) => ($(s).onchange = () => (location.hash = `#/f-dashboard?${qs({ period, from: $('#d-from').value, to: $('#d-to').value })}`)));
}
function reminderList(rs) {
  if (!rs.length) return empty('No reminders right now.', 'bell');
  const col = { 'Due soon': 'blue', Overdue: 'red', 'Promise due': 'amber', 'Follow-up today': 'blue', 'Follow-up overdue': 'red' };
  return `<table class="t"><tbody>${rs.slice(0, 12).map((r) => `<tr class="click" ${r.invoiceId ? `data-inv="${r.invoiceId}"` : ''} ${r.followUpId ? `data-href="#/f-followups"` : ''}><td style="width:1%">${pill(r.kind, col[r.kind] || 'grey')}</td><td class="small">${esc(r.text)}</td></tr>`).join('')}</tbody></table>`;
}

// ======================================================================
// Invoices
// ======================================================================
async function viewInvoices(view, q) {
  await meta();
  const [rows, custs] = await Promise.all([api(`payments/invoices?${q}`), api('payments/customers')]);
  view.innerHTML = `<div class="page-head"><div><h2>Customer Invoices</h2><p>Records of invoices issued in your billing system, linked to sales orders and dispatches. A record is “Issued” only once it carries the real invoice number and date.</p></div><span class="spacer"></span>${can('invoice.create') ? `<button class="btn black lg" id="new-inv">${icon('plus')} Record invoice</button>` : ''}</div>
  <div class="toolbar"><div class="search-box">${icon('search')}<input class="input" id="f-q" placeholder="Invoice no., sales order, customer…" value="${esc(q.get('q') || '')}" style="width:260px"></div>
    <select class="input" id="f-c"><option value="">All customers</option>${custs.map((c) => opt(c.key, c.name, q.get('customer'))).join('')}</select>
    <select class="input" id="f-s"><option value="">All statuses</option>${META.invoiceStatus.map((s) => opt(s, s, q.get('status'))).join('')}</select>
    <label class="small">Invoice date <input class="input sm" type="date" id="f-from" value="${esc(q.get('from') || '')}" style="width:auto"></label><label class="small">to <input class="input sm" type="date" id="f-to" value="${esc(q.get('to') || '')}" style="width:auto"></label>
    <label class="small">Due by <input class="input sm" type="date" id="f-due" value="${esc(q.get('dueTo') || '')}" style="width:auto"></label></div>
  <div class="card"><div class="card-body flush">${invoiceTable(rows)}</div></div>`;
  const apply = () => { location.hash = `#/f-invoices?${qs({ q: $('#f-q').value, customer: $('#f-c').value, status: $('#f-s').value, from: $('#f-from').value, to: $('#f-to').value, dueTo: $('#f-due').value })}`; };
  ['#f-c', '#f-s', '#f-from', '#f-to', '#f-due'].forEach((s) => ($(s).onchange = apply));
  $('#f-q').onkeydown = (e) => e.key === 'Enter' && apply();
  go(view, 'inv', 'f-invoices');
  if ($('#new-inv')) $('#new-inv').onclick = () => invoiceModal();
}
function invoiceTable(rows) {
  if (!rows.length) return empty('No invoice records.', 'enq');
  return `<div class="table-wrap"><table class="t"><thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Sales order</th><th>Due</th><th class="right">Amount</th><th class="right">Received</th><th class="right">Outstanding</th><th>Status</th></tr></thead><tbody>
  ${rows.map((i) => `<tr class="click" data-inv="${i.id}"><td><div class="mono">${esc(i.number || '(no number yet)')}</div><div class="sub">${esc(i.ref)} · ${esc(i.type)}</div></td><td class="nowrap small">${dmy(i.invoiceDate)}</td><td class="small">${esc(i.customer)}</td><td class="mono xs">${esc(i.soNo)}</td><td class="nowrap small">${dmy(i.dueDate)}${i.daysOverdue ? `<div class="sub" style="color:var(--red-600)">${i.daysOverdue} d overdue</div>` : ''}</td><td class="right num">${inr(i.total)}</td><td class="right num">${inr(i.allocated)}</td><td class="right num"><strong>${inr(i.outstanding)}</strong></td><td>${sp(i.status)}</td></tr>`).join('')}</tbody></table></div>`;
}

async function invoiceModal(prefill = {}) {
  const orders = (await api('payments/orders'));
  const m = modal({
    title: 'Record a customer invoice', wide: true,
    body: `<div class="banner blue">${icon('info')}<div>Enter the invoice exactly as issued in your billing / accounting system. It is saved as a <strong>draft record</strong>; mark it issued once the invoice number and date are confirmed. This system does not number or issue invoices.</div></div>
    <div class="form-grid" style="margin-top:12px">
      <div><label class="f">Sales order *</label><select class="input" id="i-so">${orders.map((o) => opt(o.soNo, `${o.soNo} · ${o.customer}${o.orderValue ? ` · ${inr0(o.orderValue)}` : ''}`, prefill.soNo)).join('')}</select></div>
      <div><label class="f">Invoice type</label><select class="input" id="i-type">${META.invoiceTypes.map((t) => opt(t, t)).join('')}</select></div>
      <div><label class="f">Invoice PDF (optional)</label><input class="input" type="file" id="i-file" accept=".pdf,.png,.jpg,.jpeg"><div class="hint" id="i-sugg"></div></div>
      <div><label class="f">Invoice number (as issued)</label><input class="input mono" id="i-no"></div>
      <div><label class="f">Invoice date</label><input class="input" type="date" id="i-date" value="${today()}"></div>
      <div><label class="f">Customer GSTIN</label><input class="input mono" id="i-gstin"></div>
      <div><label class="f">Customer PO reference</label><input class="input" id="i-po"></div>
      <div><label class="f">Credit period (days)</label><input class="input" type="number" id="i-days"></div>
      <div><label class="f">Payment terms</label><input class="input" id="i-terms"></div>
      <div class="full" id="i-dsp"></div>
      <div><label class="f">Subtotal *</label><input class="input" type="number" step="0.01" id="i-sub" value="0"></div>
      <div><label class="f">Discount</label><input class="input" type="number" step="0.01" id="i-disc" value="0"></div>
      <div><label class="f">Other charges</label><input class="input" type="number" step="0.01" id="i-oth" value="0"></div>
      <div><label class="f">CGST amount</label><input class="input" type="number" step="0.01" id="i-cgst" value="0"></div>
      <div><label class="f">SGST amount</label><input class="input" type="number" step="0.01" id="i-sgst" value="0"></div>
      <div><label class="f">IGST amount</label><input class="input" type="number" step="0.01" id="i-igst" value="0"></div>
      <div class="full"><div class="small" id="i-tot"></div><div class="hint">Tax amounts are entered as printed on the invoice – no tax treatment is assumed.</div></div>
      <div class="full"><label class="f">Remarks</label><input class="input" id="i-rem"></div>
    </div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="i-ok">Save draft record</button>',
  });
  let fileId = null;
  const num = (s) => Number($(s, m.el).value) || 0;
  const recalc = () => { const tax = num('#i-sub') - num('#i-disc'); const g = num('#i-cgst') + num('#i-sgst') + num('#i-igst'); $('#i-tot', m.el).innerHTML = `Taxable ${inr(tax)} · GST ${inr(g)} · <strong>Invoice total ${inr(tax + g + num('#i-oth'))}</strong>`; };
  $$('input[type=number]', m.el).forEach((x) => (x.oninput = recalc)); recalc();
  const loadSo = async () => {
    const so = orders.find((o) => o.soNo === $('#i-so', m.el).value);
    if (!so) return;
    $('#i-po', m.el).value = so.customerPoRef || ''; $('#i-days', m.el).value = so.creditDays ?? ''; $('#i-terms', m.el).value = so.paymentTerms || '';
    const l = await api(`payments/orders/${encodeURIComponent(so.soNo)}`);
    const dsp = l.production.jobs.flatMap((j) => j.dispatches.filter((d) => ['Dispatched', 'In Transit', 'Delivered', 'Delivery Exception'].includes(d.status)));
    $('#i-dsp', m.el).innerHTML = `<label class="f">Link to dispatches</label>${dsp.length ? dsp.map((d) => `<label class="row small"><input type="checkbox" data-dsp="${d.id}"> ${esc(d.number)} · ${d.quantity} unit(s) · ${dmy(d.dispatchDate)}${d.challan ? ` · challan ${esc(d.challan)}` : ''}</label>`).join('') : '<div class="hint">No shipped dispatch for this order yet.</div>'}${so.orderValue ? '' : '<div class="hint" style="color:var(--amber-600)">Confirmed order value not recorded for this SO – record it on the Order Closure page so invoicing completeness can be checked.</div>'}`;
  };
  $('#i-so', m.el).onchange = loadSo; loadSo();
  $('#i-file', m.el).onchange = async (e) => {
    const f = await upload(e.target); if (!f) return; fileId = f.id;
    const s = f.suggestions;
    $('#i-sugg', m.el).innerHTML = s && (s.number || s.total) ? `Read from the PDF – check before using: ${s.number ? `no. <strong>${esc(s.number)}</strong> ` : ''}${s.total ? `total <strong>${inr(s.total)}</strong> ` : ''}${s.gstin ? `GSTIN ${esc(s.gstin)} ` : ''}<button class="btn sm" id="i-use" type="button">Use these</button>` : 'Uploaded. No text layer to read – enter the details manually.';
    if ($('#i-use', m.el)) $('#i-use', m.el).onclick = () => { if (s.number) $('#i-no', m.el).value = s.number; if (s.gstin) $('#i-gstin', m.el).value = s.gstin; toast('Filled – the amounts still need entering from the invoice'); };
  };
  $('#i-ok', m.el).onclick = async () => {
    const b = { soNo: $('#i-so', m.el).value, type: $('#i-type', m.el).value, number: $('#i-no', m.el).value.trim(), invoiceDate: $('#i-date', m.el).value, customerGstin: $('#i-gstin', m.el).value.trim(), customerPoRef: $('#i-po', m.el).value, creditDays: $('#i-days', m.el).value === '' ? undefined : Number($('#i-days', m.el).value), paymentTerms: $('#i-terms', m.el).value, subtotal: num('#i-sub'), discount: num('#i-disc'), otherCharges: num('#i-oth'), cgst: num('#i-cgst'), sgst: num('#i-sgst'), igst: num('#i-igst'), remarks: $('#i-rem', m.el).value, dispatchIds: $$('[data-dsp]', m.el).filter((c) => c.checked).map((c) => c.dataset.dsp), fileId };
    const inv = await tryAct(() => api('payments/invoices', { body: b }), 'Draft invoice record saved');
    m.close(); location.hash = `#/f-invoices/${inv.id}`;
  };
}

async function viewInvoice(view, id) {
  await meta();
  const i = await api(`payments/invoices/${encodeURIComponent(id)}`);
  const row = (l, v) => `<tr><td class="muted small" style="width:42%">${l}</td><td class="right num">${v}</td></tr>`;
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/f-invoices">← Customer Invoices</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id mono">${esc(i.number || i.ref)}</span>${sp(i.status)}${i.disputed ? pill('Disputed', 'violet') : ''}<span class="spacer"></span>
    ${can('invoice.issue') && i.state === 'Draft' ? `<button class="btn" id="edit">${icon('edit')} Edit draft</button><button class="btn black" id="issue">Mark issued</button>` : ''}
    ${can('payment.record') && i.state === 'Issued' && i.outstanding > 0 ? `<a class="btn black" href="#/f-payments?new=${encodeURIComponent(i.customerKey)}">Record payment</a>` : ''}
    ${can('followup.manage') && i.state === 'Issued' && i.outstanding > 0 ? `<button class="btn" id="fu">${icon('phone')} New follow-up</button>` : ''}
    ${can('adjustment.create') && i.state === 'Issued' ? `<button class="btn" id="adj">Credit note / adjustment</button>` : ''}
    ${can('invoice.dispute') && i.state === 'Issued' ? `<button class="btn" id="disp">${i.disputed ? 'Resolve dispute' : 'Mark disputed'}</button>` : ''}
    ${can('invoice.cancel') && i.state !== 'Cancelled' ? `<button class="btn danger" id="cancel">Cancel invoice</button>` : ''}</div>
  <h2>${esc(i.customer)} · <a href="#/f-closure/${encodeURIComponent(i.soNo)}">SO ${esc(i.soNo)}</a></h2>
  <div class="muted">${esc(i.type)} · invoice date ${dmy(i.invoiceDate)} · due ${dmy(i.dueDate)}${i.creditDays != null ? ` (${i.creditDays} days)` : ''}${i.customerGstin ? ` · GSTIN ${esc(i.customerGstin)}` : ''}${i.customerPoRef ? ` · PO ${esc(i.customerPoRef)}` : ''}</div>
  ${i.state === 'Draft' ? `<div class="banner amber" style="margin-top:10px">${icon('alert')}<div>Draft record – not counted in receivables until it is marked issued with the invoice number and date from your billing system.</div></div>` : ''}
  ${i.state === 'Cancelled' ? `<div class="banner red" style="margin-top:10px">${icon('alert')}<div>Cancelled by ${esc(i.cancelledBy)} on ${dmy(i.cancelledAt)} – ${esc(i.cancelReason)}. Not counted in receivables.</div></div>` : ''}
  ${i.disputed ? `<div class="banner amber" style="margin-top:10px">${icon('alert')}<div>Disputed: ${esc(i.disputeReason)}</div></div>` : ''}</div>
  <div class="grid g-2" style="align-items:start">
    <div class="card"><div class="card-head"><h3>Amounts</h3></div><div class="card-body flush"><table class="t"><tbody>
      ${row('Subtotal', inr(i.subtotal))}${row('Discount', inr(i.discount))}${row('Taxable amount', inr(i.taxable))}${row('CGST', inr(i.cgst))}${row('SGST', inr(i.sgst))}${row('IGST', inr(i.igst))}${row('Other charges', inr(i.otherCharges))}
      <tr><td><strong>Invoice total</strong></td><td class="right num"><strong>${inr(i.total)}</strong></td></tr>
      ${row('+ Approved debit adjustments', inr(i.debits))}${row('− Approved credits / discounts', inr(i.credits))}${row('− Verified payments applied', inr(i.allocated))}
      <tr><td><strong>Outstanding</strong></td><td class="right num"><strong>${inr(i.outstanding)}</strong></td></tr></tbody></table></div></div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Links &amp; documents</h3></div><div class="card-body small">
        <div>Dispatches: ${i.dispatches.length ? i.dispatches.map((d) => `${esc(d.number)}${d.challan ? ` (challan ${esc(d.challan)})` : ''}`).join(', ') : '—'}</div><div>Job cards: ${esc(i.jobIds.join(', ') || '—')}</div>
        <div style="margin-top:8px">${i.files.length ? i.files.map((f) => `<div>${icon('clip')} <a target="_blank" href="/api/payments/files/${f.id}">${esc(f.name)}</a> · <a href="/api/payments/files/${f.id}?download=1">download</a> <span class="xs muted">${esc(f.by)}</span></div>`).join('') : '<span class="muted">No documents attached.</span>'}</div>
        ${can('invoice.create') ? `<div style="margin-top:8px"><label class="f">Attach document</label><input class="input" type="file" id="att" accept=".pdf,.png,.jpg,.jpeg"></div>` : ''}</div></div>
      <div class="card"><div class="card-head"><h3>Payments applied</h3></div><div class="card-body flush">${i.allocations.length ? `<table class="t"><tbody>${i.allocations.map((a) => `<tr class="click" data-pmt="${a.paymentId}"><td class="mono xs">${esc(a.paymentRef)}</td><td class="small">${dmy(a.at)}</td><td class="right num">${inr(a.amount)}</td><td>${sp(a.status === 'Pending' ? 'Pending Verification' : a.status)}</td></tr>`).join('')}</tbody></table>` : empty('No payments yet.', 'check')}</div></div>
      <div class="card"><div class="card-head"><h3>Adjustments</h3></div><div class="card-body flush">${i.adjustments.length ? `<table class="t"><tbody>${i.adjustments.map((a) => `<tr><td class="mono xs">${esc(a.number)}</td><td class="small">${esc(a.type)}</td><td class="right num">${inr(a.amount)}</td><td>${sp(a.status)}</td></tr>`).join('')}</tbody></table>` : empty('None.', 'edit')}</div></div>
    </div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>History</h3></div><div class="card-body flush"><table class="t"><tbody>${i.audit.map((a) => `<tr><td class="nowrap small">${dmy(a.at)} ${a.at.slice(11, 16)}</td><td class="mono xs">${esc(a.action)}</td><td class="small">${esc(a.detail)}</td><td class="small">${esc(a.by)}</td></tr>`).join('')}</tbody></table></div></div>`;
  go(view, 'pmt', 'f-payments');
  if ($('#issue')) $('#issue').onclick = async () => { if (await confirmBox('Mark invoice issued?', `Confirm invoice <strong>${esc(i.number || '(number missing)')}</strong> dated ${dmy(i.invoiceDate)} for ${inr(i.total)} was issued in your billing system. After this it can't be edited – only cancelled or adjusted.`, 'Mark issued')) { await tryAct(() => api(`payments/invoices/${i.id}/issue`, { method: 'POST' }), 'Marked issued'); router(); } };
  if ($('#edit')) $('#edit').onclick = () => editDraftModal(i);
  if ($('#cancel')) $('#cancel').onclick = () => reasonModal('Cancel invoice', 'The invoice stays on record as cancelled and stops counting in receivables. Any applied payments must be released first.', 'Cancel invoice', (reason) => api(`payments/invoices/${i.id}/cancel`, { body: { reason } }));
  if ($('#disp')) $('#disp').onclick = () => reasonModal(i.disputed ? 'Resolve dispute' : 'Mark invoice disputed', i.disputed ? 'Record how it was resolved.' : 'Record what the customer disputes.', i.disputed ? 'Resolve' : 'Mark disputed', (reason) => api(`payments/invoices/${i.id}/dispute`, { body: { disputed: !i.disputed, reason } }));
  if ($('#adj')) $('#adj').onclick = () => adjustmentModal(i);
  if ($('#fu')) $('#fu').onclick = () => followUpModal(i);
  if ($('#att')) $('#att').onchange = async (e) => { const f = await upload(e.target); if (f) { await tryAct(() => api(`payments/invoices/${i.id}/files`, { body: { fileId: f.id } }), 'Attached'); router(); } };
}
function editDraftModal(i) {
  const f = (k, l, t = 'number') => `<div><label class="f">${l}</label><input class="input" type="${t}" ${t === 'number' ? 'step="0.01"' : ''} data-k="${k}" value="${esc(i[k] ?? '')}"></div>`;
  const m = modal({ title: `Edit draft ${i.ref}`, wide: true, body: `<div class="form-grid">${f('number', 'Invoice number', 'text')}${f('invoiceDate', 'Invoice date', 'date')}${f('customerGstin', 'Customer GSTIN', 'text')}${f('creditDays', 'Credit days')}${f('subtotal', 'Subtotal')}${f('discount', 'Discount')}${f('cgst', 'CGST')}${f('sgst', 'SGST')}${f('igst', 'IGST')}${f('otherCharges', 'Other charges')}</div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Save</button>' });
  $('#ok', m.el).onclick = async () => { const b = {}; $$('[data-k]', m.el).forEach((x) => (b[x.dataset.k] = x.type === 'number' ? Number(x.value) || 0 : x.value)); await tryAct(() => api(`payments/invoices/${i.id}`, { method: 'PUT', body: b }), 'Draft updated'); m.close(); router(); };
}
function reasonModal(title, text, okLabel, fn, done = 'Done') {
  const m = modal({ title, body: `<p style="margin-top:0">${text}</p><label class="f">Reason *</label><textarea class="input" id="rs" rows="3"></textarea>`, foot: `<button class="btn" data-dismiss>Back</button><button class="btn black" id="ok">${esc(okLabel)}</button>` });
  $('#ok', m.el).onclick = async () => { await tryAct(() => fn($('#rs', m.el).value.trim()), done); m.close(); router(); };
}

// ======================================================================
// Payments
// ======================================================================
async function viewPayments(view, q) {
  await meta();
  const [rows, custs] = await Promise.all([api(`payments/payments?${qs({ customer: q.get('customer'), status: q.get('status'), kind: q.get('kind'), from: q.get('from'), to: q.get('to') })}`), api('payments/customers')]);
  view.innerHTML = `<div class="page-head"><div><h2>Payment Records</h2><p>Receipts from customers. A payment reduces outstanding only after an Accounts Manager verifies it; anything not applied to an invoice stays as the customer's unallocated advance.</p></div><span class="spacer"></span>${can('payment.record') ? `<button class="btn black lg" id="new-pmt">${icon('plus')} Record payment</button>` : ''}</div>
  <div class="toolbar"><select class="input" id="f-c"><option value="">All customers</option>${custs.map((c) => opt(c.key, c.name, q.get('customer'))).join('')}</select>
    <select class="input" id="f-s"><option value="">All statuses</option>${META.paymentStatus.map((s) => opt(s, s, q.get('status'))).join('')}</select>
    <select class="input" id="f-k">${opt('', 'All receipts', q.get('kind'))}${opt('advance', 'With unallocated balance', q.get('kind'))}</select>
    <label class="small">From <input class="input sm" type="date" id="f-from" value="${esc(q.get('from') || '')}" style="width:auto"></label><label class="small">to <input class="input sm" type="date" id="f-to" value="${esc(q.get('to') || '')}" style="width:auto"></label></div>
  <div class="card"><div class="card-body flush">${rows.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Receipt</th><th>Date</th><th>Customer</th><th>Mode / reference</th><th class="right">Amount</th><th class="right">Applied</th><th class="right">Unallocated</th><th>Status</th><th>Recorded / verified</th></tr></thead><tbody>
  ${rows.map((p) => `<tr class="click" data-pmt="${p.id}"><td class="mono">${esc(p.ref)}<div class="sub">${esc(p.kind)}</div></td><td class="small nowrap">${dmy(p.paymentDate)}</td><td class="small">${esc(p.customer)}</td><td class="small">${esc(p.mode)}<div class="sub mono">${esc(p.transactionRef || p.chequeNo || '')}</div></td><td class="right num">${inr(p.amount)}</td><td class="right num">${inr(p.status === 'Verified' ? p.allocated : p.planned)}</td><td class="right num">${p.unallocated ? `<strong>${inr(p.unallocated)}</strong>` : '—'}</td><td>${sp(p.status)}</td><td class="small">${esc(p.recordedBy)}<div class="sub">${esc(p.verifiedBy || '')}</div></td></tr>`).join('')}</tbody></table></div>` : empty('No payments recorded.', 'check')}</div></div>`;
  const apply = () => { location.hash = `#/f-payments?${qs({ customer: $('#f-c').value, status: $('#f-s').value, kind: $('#f-k').value, from: $('#f-from').value, to: $('#f-to').value })}`; };
  ['#f-c', '#f-s', '#f-k', '#f-from', '#f-to'].forEach((s) => ($(s).onchange = apply));
  go(view, 'pmt', 'f-payments');
  if ($('#new-pmt')) $('#new-pmt').onclick = () => paymentModal(custs);
  if (q.get('new') && can('payment.record')) paymentModal(custs, q.get('new'));
}
async function paymentModal(custs, preKey) {
  const m = modal({
    title: 'Record a customer payment', wide: true,
    body: `<div class="form-grid">
      <div class="full"><label class="f">Customer *</label><select class="input" id="p-c"><option value="">Select…</option>${custs.map((c) => opt(c.key, c.name, preKey)).join('')}</select></div>
      <div><label class="f">Amount received *</label><input class="input" type="number" step="0.01" id="p-amt"></div>
      <div><label class="f">Payment date *</label><input class="input" type="date" id="p-date" value="${today()}" max="${today()}"></div>
      <div><label class="f">Mode</label><select class="input" id="p-mode">${META.settings.paymentModes.map((x) => opt(x, x)).join('')}</select></div>
      <div><label class="f">Transaction / UTR reference</label><input class="input mono" id="p-ref"></div>
      <div><label class="f">Cheque no. (cheque)</label><input class="input mono" id="p-chq"></div>
      <div><label class="f">Bank name</label><input class="input" id="p-bank"></div>
      <div><label class="f">Received into</label><select class="input" id="p-into"><option value=""></option>${META.settings.receivedInto.map((x) => opt(x, x)).join('')}</select></div>
      <div><label class="f">Proof (optional)</label><input class="input" type="file" id="p-file" accept=".pdf,.png,.jpg,.jpeg"></div>
      <div class="full"><label class="f">Remarks</label><input class="input" id="p-rem"></div>
      <div class="full" id="p-open"></div>
      <div class="full" id="p-dup"></div>
    </div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn" id="p-draft">Save as draft</button><button class="btn black" id="p-ok">Submit for verification</button>',
  });
  let open = [];
  const sum = () => $$('[data-al]', m.el).reduce((s, x) => s + (Number(x.value) || 0), 0);
  const info = () => { const a = Number($('#p-amt', m.el).value) || 0; const s = sum(); const el = $('#p-alsum', m.el); if (el) el.innerHTML = `Applied ${inr(s)} of ${inr(a)} · <strong>${inr(Math.max(0, a - s))} left as unallocated advance</strong>${s > a ? ' <span style="color:var(--red-600)">– allocations exceed the payment</span>' : ''}`; };
  const load = async () => {
    const key = $('#p-c', m.el).value; if (!key) { $('#p-open', m.el).innerHTML = ''; return; }
    open = (await api(`payments/receivables?customer=${encodeURIComponent(key)}`)).filter((i) => i.state === 'Issued');
    $('#p-open', m.el).innerHTML = `<label class="f">Apply to outstanding invoices</label>${open.length ? `<table class="t"><thead><tr><th>Invoice</th><th>SO</th><th>Due</th><th class="right">Outstanding</th><th class="right">Available</th><th class="right" style="width:160px">Apply</th></tr></thead><tbody>${open.map((i) => `<tr><td class="mono xs">${esc(i.number)}</td><td class="mono xs">${esc(i.soNo)}</td><td class="small">${dmy(i.dueDate)}</td><td class="right num">${inr(i.outstanding)}</td><td class="right num">${inr(i.allocatable)}${i.pendingPlanned ? `<div class="sub">${inr0(i.pendingPlanned)} awaiting verification</div>` : ''}</td><td><input class="input sm" type="number" step="0.01" min="0" max="${i.allocatable}" data-al="${i.id}" placeholder="0"></td></tr>`).join('')}</tbody></table><div class="small" id="p-alsum" style="margin-top:6px"></div><button class="btn sm" type="button" id="p-auto" style="margin-top:6px">Fill oldest first</button>` : '<div class="hint">No outstanding issued invoices – the whole amount will be held as an unallocated advance.</div>'}`;
    $$('[data-al]', m.el).forEach((x) => (x.oninput = info)); info();
    if ($('#p-auto', m.el)) $('#p-auto', m.el).onclick = () => { let left = Number($('#p-amt', m.el).value) || 0; for (const i of open) { const x = $(`[data-al="${i.id}"]`, m.el); const v = Math.min(left, i.allocatable); x.value = v > 0 ? v.toFixed(2) : ''; left -= v; } info(); };
  };
  $('#p-c', m.el).onchange = load; $('#p-amt', m.el).oninput = info; if (preKey) load();
  let fileId = null; $('#p-file', m.el).onchange = async (e) => { const f = await upload(e.target); fileId = f?.id || null; };
  const send = async (submit) => {
    const b = { customerKey: $('#p-c', m.el).value, amount: Number($('#p-amt', m.el).value), paymentDate: $('#p-date', m.el).value, mode: $('#p-mode', m.el).value, transactionRef: $('#p-ref', m.el).value.trim(), chequeNo: $('#p-chq', m.el).value.trim(), bankName: $('#p-bank', m.el).value, receivedInto: $('#p-into', m.el).value, remarks: $('#p-rem', m.el).value, fileId, submit, allocations: $$('[data-al]', m.el).map((x) => ({ invoiceId: x.dataset.al, amount: Number(x.value) || 0 })).filter((a) => a.amount > 0), duplicateReason: $('#p-dupr', m.el)?.value || undefined };
    try { const p = await api('payments/payments', { body: b }); toast(submit ? 'Submitted for verification' : 'Draft saved'); m.close(); location.hash = `#/f-payments/${p.id}`; }
    catch (e) {
      if (/already recorded on/.test(e.message) && can('payment.duplicate.override') && !$('#p-dupr', m.el)) $('#p-dup', m.el).innerHTML = `<div class="banner amber">${icon('alert')}<div>${esc(e.message)}<label class="f" style="margin-top:6px">Reason this is a genuine second payment</label><input class="input" id="p-dupr"></div></div>`;
      else toast(e.message, true);
    }
  };
  $('#p-ok', m.el).onclick = () => send(true); $('#p-draft', m.el).onclick = () => send(false);
}
async function viewPayment(view, id) {
  await meta();
  const p = await api(`payments/payments/${encodeURIComponent(id)}`);
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/f-payments">← Payment Records</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id mono">${esc(p.ref)}</span>${sp(p.status)}<span class="spacer"></span>
    ${can('payment.record') && p.status === 'Draft' ? `<button class="btn black" id="sub">Submit for verification</button>` : ''}
    ${can('payment.verify') && p.status === 'Pending Verification' ? `<button class="btn" id="rej">Reject</button>${p.recordedBy !== state.user?.name ? `<button class="btn black" id="ver">${icon('check')} Verify payment</button>` : ''}` : ''}
    ${can('payment.allocate') && p.status === 'Verified' && p.unallocated > 0 ? `<button class="btn black" id="alc">Allocate ${inr(p.unallocated)}</button>` : ''}
    ${can('payment.reverse') && p.status === 'Verified' ? `<button class="btn danger" id="rev">Reverse payment</button>` : ''}</div>
  <h2>${inr(p.amount)} from ${esc(p.customer)}</h2>
  <div class="muted">${esc(p.kind)} · ${dmy(p.paymentDate)} · ${esc(p.mode)}${p.transactionRef ? ` · ref ${esc(p.transactionRef)}` : ''}${p.chequeNo ? ` · cheque ${esc(p.chequeNo)} ${esc(p.bankName)}` : ''}${p.receivedInto ? ` · into ${esc(p.receivedInto)}` : ''}</div>
  <div class="muted small">Recorded by ${esc(p.recordedBy)} ${dmy(p.recordedAt)}${p.verifiedBy ? ` · verified by ${esc(p.verifiedBy)} ${dmy(p.verifiedAt)}` : ''}${p.duplicateOf ? ` · duplicate reference of ${esc(p.duplicateOf)} confirmed: ${esc(p.duplicateReason)}` : ''}</div>
  ${p.status === 'Pending Verification' ? `<div class="banner amber" style="margin-top:10px">${icon('info')}<div>Not yet counted. Outstanding balances change only once an Accounts Manager (not ${esc(p.recordedBy)}) verifies this receipt against the bank.</div></div>` : ''}
  ${p.status === 'Reversed' ? `<div class="banner red" style="margin-top:10px">${icon('alert')}<div>Reversed by ${esc(p.reversedBy)} – ${esc(p.reverseReason)}. Its allocations were released and the invoices' outstanding restored.</div></div>` : ''}
  ${p.status === 'Rejected' ? `<div class="banner red" style="margin-top:10px">${icon('alert')}<div>Rejected – ${esc(p.rejectReason)}</div></div>` : ''}</div>
  <div class="grid g-2" style="align-items:start">
    <div class="card"><div class="card-head"><h3>Allocations</h3><span class="spacer"></span><span class="small">applied ${inr(p.allocated)} · unallocated <strong>${inr(p.unallocated)}</strong></span></div><div class="card-body flush">${p.allocations.length ? `<table class="t"><thead><tr><th>Invoice</th><th>When</th><th class="right">Amount</th><th>Status</th><th></th></tr></thead><tbody>${p.allocations.map((a) => `<tr><td class="mono xs"><a href="#/f-invoices/${a.invoiceId}">${esc(a.invoiceNumber)}</a></td><td class="small">${dmy(a.at)} · ${esc(a.by)}</td><td class="right num">${inr(a.amount)}</td><td>${sp(a.status === 'Pending' ? 'Pending Verification' : a.status)}</td><td>${can('payment.reverse') && a.status === 'Active' ? `<button class="btn sm" data-rel="${a.id}">Release</button>` : ''}</td></tr>`).join('')}</tbody></table>` : empty('Not applied to any invoice – held as an advance.', 'check')}</div></div>
    <div class="card"><div class="card-head"><h3>Proof &amp; history</h3></div><div class="card-body small">${p.files.map((f) => `<div>${icon('clip')} <a target="_blank" href="/api/payments/files/${f.id}">${esc(f.name)}</a></div>`).join('') || '<div class="muted">No proof attached.</div>'}<div style="margin-top:10px">${p.history.map((h) => `<div>${dmy(h.at)} – ${esc(h.action)}${h.note ? ` (${esc(h.note)})` : ''} <span class="xs muted">${esc(h.by)}</span></div>`).join('')}</div></div></div>
  </div>`;
  if ($('#sub')) $('#sub').onclick = () => tryAct(() => api(`payments/payments/${p.id}/submit`, { method: 'POST' }), 'Submitted').then(router);
  if ($('#ver')) $('#ver').onclick = async () => { if (await confirmBox('Verify payment?', `Confirm ${inr(p.amount)} from ${esc(p.customer)} (${esc(p.mode)} ${esc(p.transactionRef || p.chequeNo || '')}) has been received in the bank. Planned allocations are re-checked against current balances and applied.`, 'Verify')) { await tryAct(() => api(`payments/payments/${p.id}/verify`, { method: 'POST' }), 'Payment verified'); router(); } };
  if ($('#rej')) $('#rej').onclick = () => reasonModal('Reject payment', 'The receipt is kept on record as rejected; its planned allocations are dropped.', 'Reject', (reason) => api(`payments/payments/${p.id}/reject`, { body: { reason } }));
  if ($('#rev')) $('#rev').onclick = () => reasonModal('Reverse payment', `All ${p.allocations.filter((a) => a.status === 'Active').length} allocation(s) are released and every invoice it paid becomes outstanding again (e.g. cheque bounced).`, 'Reverse payment', (reason) => api(`payments/payments/${p.id}/reverse`, { body: { reason } }));
  $$('[data-rel]', view).forEach((b) => (b.onclick = () => reasonModal('Release allocation', 'The amount returns to this payment\'s unallocated balance so it can be applied to another invoice.', 'Release', (reason) => api(`payments/allocations/${b.dataset.rel}/release`, { body: { reason } }))));
  if ($('#alc')) $('#alc').onclick = async () => {
    const open = (await api(`payments/receivables?customer=${encodeURIComponent(p.customerKey)}`)).filter((i) => i.state === 'Issued');
    const m = modal({ title: `Allocate ${p.ref}`, body: open.length ? `<p class="small" style="margin-top:0">Unallocated: <strong>${inr(p.unallocated)}</strong>. Nothing is allocated automatically.</p><label class="f">Invoice</label><select class="input" id="a-i">${open.map((i) => opt(i.id, `${i.number} · SO ${i.soNo} · available ${inr(i.allocatable)}`)).join('')}</select><label class="f" style="margin-top:8px">Amount</label><input class="input" type="number" step="0.01" id="a-amt">` : empty('No outstanding invoice for this customer.', 'check'), foot: `<button class="btn" data-dismiss>Cancel</button>${open.length ? '<button class="btn black" id="a-ok">Allocate</button>' : ''}` });
    const fill = () => { const i = open.find((x) => x.id === $('#a-i', m.el).value); $('#a-amt', m.el).value = Math.min(p.unallocated, i.allocatable).toFixed(2); };
    if (open.length) { $('#a-i', m.el).onchange = fill; fill(); $('#a-ok', m.el).onclick = async () => { await tryAct(() => api(`payments/payments/${p.id}/allocate`, { body: { invoiceId: $('#a-i', m.el).value, amount: Number($('#a-amt', m.el).value) } }), 'Allocated'); m.close(); router(); }; }
  };
}

// ======================================================================
// Receivables
// ======================================================================
async function viewReceivables(view, q) {
  await meta();
  const tab = q.get('tab') || 'list';
  const bucket = q.get('bucket') === 'overdue' ? '' : q.get('bucket');
  const custs = await api('payments/customers');
  view.innerHTML = `<div class="page-head"><div><h2>Receivables</h2><p>Open issued invoices. Ageing is counted from each invoice's due date to today.</p></div><span class="spacer"></span><a class="btn" href="/api/payments/reports/${tab === 'ageing' ? 'ageing' : tab === 'customers' ? 'customerOutstanding' : 'outstanding'}?format=csv&${q}">${icon('dl')} CSV</a> <a class="btn" target="_blank" href="/api/payments/reports/${tab === 'ageing' ? 'ageing' : tab === 'customers' ? 'customerOutstanding' : 'outstanding'}?format=print&${q}">${icon('ext')} Print / PDF</a></div>
  <div class="tabs proj-tabs">${[['list', 'Open invoices'], ['ageing', 'Ageing'], ['customers', 'Customer-wise']].map(([k, l]) => `<button class="${k === tab ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
  <div id="rb"></div>`;
  $$('[data-tab]', view).forEach((b) => (b.onclick = () => (location.hash = `#/f-receivables?tab=${b.dataset.tab}`)));
  const el = $('#rb');
  if (tab === 'ageing') {
    const a = await api('payments/ageing');
    el.innerHTML = `<div class="card"><div class="card-body flush">${a.rows.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Customer</th>${a.labels.map((l) => `<th class="right">${esc(l)}</th>`).join('')}<th class="right">Total</th></tr></thead><tbody>${a.rows.map((r) => `<tr class="click" data-cust="${esc(r.customerKey)}"><td>${esc(r.customer)}</td>${a.labels.map((l) => `<td class="right num" style="${r[l] && l !== 'Not Yet Due' ? 'color:var(--red-600)' : ''}">${r[l] ? inr(r[l]) : '—'}</td>`).join('')}<td class="right num"><strong>${inr(r.total)}</strong></td></tr>`).join('')}${a.totals ? `<tr><td><strong>Total</strong></td>${a.labels.map((l) => `<td class="right num"><strong>${inr(a.totals[l])}</strong></td>`).join('')}<td class="right num"><strong>${inr(a.totals.total)}</strong></td></tr>` : ''}</tbody></table></div>` : empty('Nothing outstanding.', 'check')}</div></div>`;
    go(el, 'cust', 'f-customers'); return;
  }
  if (tab === 'customers') {
    const rows = custs.filter((c) => c.invoiced > 0);
    el.innerHTML = `<div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Customer</th><th class="right">Invoiced</th><th class="right">Received</th><th class="right">Outstanding</th><th class="right">Overdue</th><th class="right">Open invoices</th><th class="right">Advances</th></tr></thead><tbody>${rows.map((c) => `<tr class="click" data-cust="${esc(c.key)}"><td>${esc(c.name)}</td><td class="right num">${inr(c.invoiced)}</td><td class="right num">${inr(c.received)}</td><td class="right num"><strong>${inr(c.outstanding)}</strong></td><td class="right num" style="${c.overdue ? 'color:var(--red-600)' : ''}">${inr(c.overdue)}</td><td class="right num">${c.openInvoices}</td><td class="right num">${inr(c.advances)}</td></tr>`).join('')}</tbody></table>` : empty('No invoiced customers.', 'people')}</div></div>`;
    go(el, 'cust', 'f-customers'); return;
  }
  const rows = (await api(`payments/receivables?${qs({ customer: q.get('customer'), status: q.get('status'), bucket, min: q.get('min'), max: q.get('max'), dueFrom: q.get('dueFrom'), dueTo: q.get('dueTo') })}`)).filter((r) => q.get('bucket') !== 'overdue' || r.daysOverdue > 0);
  const tot = rows.reduce((s, r) => s + r.outstanding, 0);
  el.innerHTML = `<div class="toolbar"><select class="input" id="f-c"><option value="">All customers</option>${custs.map((c) => opt(c.key, c.name, q.get('customer'))).join('')}</select>
    <select class="input" id="f-b"><option value="">All ageing</option>${opt('overdue', 'Any overdue', q.get('bucket'))}${META.buckets.map((b) => opt(b, b, q.get('bucket'))).join('')}</select>
    <select class="input" id="f-s"><option value="">All statuses</option>${['Issued', 'Partially Paid', 'Overdue', 'Disputed'].map((s) => opt(s, s, q.get('status'))).join('')}</select>
    <input class="input sm" type="number" id="f-min" placeholder="Min ₹" value="${esc(q.get('min') || '')}" style="width:110px"><input class="input sm" type="number" id="f-max" placeholder="Max ₹" value="${esc(q.get('max') || '')}" style="width:110px">
    <label class="small">Due <input class="input sm" type="date" id="f-df" value="${esc(q.get('dueFrom') || '')}" style="width:auto"></label><label class="small">to <input class="input sm" type="date" id="f-dt" value="${esc(q.get('dueTo') || '')}" style="width:auto"></label><span class="spacer"></span><span class="small">${rows.length} invoice(s) · <strong>${inr(tot)}</strong></span></div>
  <div class="card"><div class="card-body flush">${rows.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Customer</th><th>Invoice</th><th>Sales order</th><th>Invoice date</th><th>Due</th><th class="right">Invoice</th><th class="right">Received</th><th class="right">Outstanding</th><th class="right">Days overdue</th><th>Status</th><th>Last follow-up</th></tr></thead><tbody>
  ${rows.map((r) => `<tr class="click" data-inv="${r.id}"><td class="small">${esc(r.customer)}</td><td class="mono xs">${esc(r.number)}</td><td class="mono xs">${esc(r.soNo)}</td><td class="small">${dmy(r.invoiceDate)}</td><td class="small">${dmy(r.dueDate)}</td><td class="right num">${inr(r.total)}</td><td class="right num">${inr(r.allocated)}</td><td class="right num"><strong>${inr(r.outstanding)}</strong></td><td class="right num" style="${r.daysOverdue ? 'color:var(--red-600)' : ''}">${r.daysOverdue || '—'}</td><td>${sp(r.status)}</td><td class="small">${dmy(r.lastFollowUpDate)}</td></tr>`).join('')}</tbody></table></div>` : empty('Nothing outstanding for these filters.', 'check')}</div></div>`;
  const apply = () => { location.hash = `#/f-receivables?${qs({ customer: $('#f-c').value, bucket: $('#f-b').value, status: $('#f-s').value, min: $('#f-min').value, max: $('#f-max').value, dueFrom: $('#f-df').value, dueTo: $('#f-dt').value })}`; };
  ['#f-c', '#f-b', '#f-s', '#f-min', '#f-max', '#f-df', '#f-dt'].forEach((s) => ($(s).onchange = apply));
  go(el, 'inv', 'f-invoices');
}

// ======================================================================
// Follow-ups
// ======================================================================
async function viewFollowUps(view, q) {
  await meta();
  const all = await api('payments/followups');
  const t = today();
  const open = all.filter((f) => f.status !== 'Closed');
  const groups = [
    ['Today', open.filter((f) => f.dueToday)], ['Overdue follow-ups', open.filter((f) => f.overdue)], ['Upcoming', open.filter((f) => f.nextFollowUpDate > t)],
    ['Payment promises due', open.filter((f) => f.promisedDate && f.promisedDate <= t && !f.invoicePaid)], ['Awaiting customer response', open.filter((f) => f.status === 'Awaiting Customer Response')], ['Escalated / disputed', open.filter((f) => ['Escalated', 'Disputed'].includes(f.status))],
  ];
  const show = q.get('show') || 'open';
  const list = show === 'all' ? all : show === 'closed' ? all.filter((f) => f.status === 'Closed') : open;
  view.innerHTML = `<div class="page-head"><div><h2>Payment Follow-ups</h2><p>Records of calls, emails and meetings about pending payments. Nothing here contacts the customer – start a follow-up from an outstanding invoice.</p></div><span class="spacer"></span>${can('followup.manage') ? `<a class="btn black lg" href="#/f-receivables">${icon('plus')} From an outstanding invoice</a>` : ''}</div>
  <div class="grid g-3" style="margin-bottom:16px">${groups.map(([l, rs]) => `<div class="card"><div class="card-head"><h3>${l}</h3><span class="xs muted">${rs.length}</span></div><div class="card-body flush">${rs.length ? `<table class="t"><tbody>${rs.slice(0, 5).map((f) => `<tr class="click" data-fu="${f.id}"><td><div class="primary-text">${esc(f.customer)}</div><div class="sub">${esc(f.invoiceNumber)} · ${inr0(f.outstanding)}</div></td><td class="small nowrap">${dmy(l === 'Payment promises due' ? f.promisedDate : f.nextFollowUpDate)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty" style="padding:12px">None.</div>'}</div></div>`).join('')}</div>
  <div class="toolbar"><div class="tabs" style="margin:0">${[['open', 'Open'], ['closed', 'Closed'], ['all', 'All']].map(([k, l]) => `<button class="${k === show ? 'active' : ''}" data-show="${k}">${l}</button>`).join('')}</div></div>
  <div class="card"><div class="card-body flush">${list.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Follow-up</th><th>Customer</th><th>Invoice</th><th class="right">Outstanding</th><th>Owner</th><th>Last contact</th><th>Next</th><th>Promised</th><th>Status</th></tr></thead><tbody>${list.map((f) => `<tr class="click" data-fu="${f.id}"><td class="mono xs">${esc(f.number)}</td><td class="small">${esc(f.customer)}</td><td class="mono xs">${esc(f.invoiceNumber)}${f.invoicePaid ? ` ${pill('paid', 'green')}` : ''}</td><td class="right num">${inr(f.outstanding)}</td><td class="small">${esc(f.ownerName)}</td><td class="small">${dmy(f.lastFollowUpDate)}</td><td class="small" style="${f.overdue ? 'color:var(--red-600)' : ''}">${dmy(f.nextFollowUpDate)}</td><td class="small">${f.promisedDate ? `${dmy(f.promisedDate)}${f.promisedAmount ? ` · ${inr0(f.promisedAmount)}` : ''}` : '—'}</td><td>${sp(f.status)}</td></tr>`).join('')}</tbody></table></div>` : empty('No follow-ups.', 'phone')}</div></div>`;
  $$('[data-show]', view).forEach((b) => (b.onclick = () => (location.hash = `#/f-followups?show=${b.dataset.show}`)));
  $$('[data-fu]', view).forEach((r) => (r.onclick = () => followUpDetail(all.find((f) => f.id === r.dataset.fu))));
}
async function followUpModal(inv) {
  const m = modal({ title: `New follow-up – ${inv.number}`, body: `<p class="small" style="margin-top:0">${esc(inv.customer)} · outstanding ${inr(inv.outstanding)} · due ${dmy(inv.dueDate)}</p><div class="form-grid">
    <div><label class="f">Owner</label><select class="input" id="fu-o">${META.users.map((u) => opt(u.id, `${u.name} (${META.roles[u.role] || u.role})`, state.user.id)).join('')}</select></div>
    <div><label class="f">First follow-up on</label><input class="input" type="date" id="fu-d" value="${today()}"></div>
    <div><label class="f">Contact person</label><input class="input" id="fu-cp"></div><div><label class="f">Contact number</label><input class="input" id="fu-cn"></div></div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Create follow-up</button>' });
  $('#ok', m.el).onclick = async () => { await tryAct(() => api('payments/followups', { body: { invoiceId: inv.id, ownerId: $('#fu-o', m.el).value, nextFollowUpDate: $('#fu-d', m.el).value, contactPerson: $('#fu-cp', m.el).value, contactNumber: $('#fu-cn', m.el).value } }), 'Follow-up created'); m.close(); location.hash = '#/f-followups'; };
}
function followUpDetail(f) {
  const m = modal({ title: `${f.number} · ${f.customer}`, wide: true, body: `<div class="small">Invoice <a href="#/f-invoices/${f.invoiceId}">${esc(f.invoiceNumber)}</a> · SO ${esc(f.soNo)} · outstanding <strong>${inr(f.outstanding)}</strong> · due ${dmy(f.dueDate)} · owner ${esc(f.ownerName)} · ${sp(f.status)}${f.contactPerson ? ` · ${esc(f.contactPerson)} ${esc(f.contactNumber)}` : ''}</div>
    ${f.invoicePaid && f.status !== 'Closed' ? `<div class="banner green" style="margin-top:8px">${icon('check')}<div>The invoice is now fully paid – record the outcome and close this follow-up.</div></div>` : ''}
    ${f.status !== 'Closed' && can('followup.manage') ? `<div class="form-grid" style="margin-top:12px">
      <div><label class="f">Date</label><input class="input" type="date" id="l-d" value="${today()}"></div>
      <div><label class="f">Method</label><select class="input" id="l-m">${META.followUpMethods.map((x) => opt(x, x)).join('')}</select></div>
      <div><label class="f">New status</label><select class="input" id="l-s">${META.followUpStatus.map((x) => opt(x, x, f.status)).join('')}</select></div>
      <div><label class="f">Next follow-up</label><input class="input" type="date" id="l-n"></div>
      <div><label class="f">Promised payment date</label><input class="input" type="date" id="l-p"></div><div><label class="f">Promised amount</label><input class="input" type="number" step="0.01" id="l-pa"></div>
      <div class="full"><label class="f">Customer response</label><textarea class="input" id="l-r" rows="2"></textarea></div></div>` : ''}
    <h4 style="margin:16px 0 6px">Interactions</h4>${f.interactions.length ? `<table class="t"><tbody>${f.interactions.map((x) => `<tr><td class="small nowrap">${dmy(x.date)}</td><td class="small">${esc(x.method)}</td><td class="small">${esc(x.response)}${x.promisedDate ? `<div class="sub">promised ${dmy(x.promisedDate)}${x.promisedAmount ? ` · ${inr(x.promisedAmount)}` : ''}</div>` : ''}</td><td>${sp(x.status)}</td><td class="xs muted">${esc(x.by)}</td></tr>`).join('')}</tbody></table>` : '<div class="muted small">No interactions recorded yet.</div>'}`,
    foot: `<button class="btn" data-dismiss>Close</button>${f.status !== 'Closed' && can('followup.manage') ? '<button class="btn black" id="ok">Record interaction</button>' : ''}` });
  if ($('#ok', m.el)) $('#ok', m.el).onclick = async () => { await tryAct(() => api(`payments/followups/${f.id}/log`, { body: { date: $('#l-d', m.el).value, method: $('#l-m', m.el).value, status: $('#l-s', m.el).value, nextFollowUpDate: $('#l-n', m.el).value || undefined, promisedDate: $('#l-p', m.el).value || undefined, promisedAmount: $('#l-pa', m.el).value || undefined, response: $('#l-r', m.el).value } }), 'Recorded'); m.close(); router(); };
}

// ======================================================================
// Customer accounts
// ======================================================================
async function viewCustomers(view) {
  await meta();
  const rows = await api('payments/customers');
  view.innerHTML = `<div class="page-head"><div><h2>Customer Accounts</h2><p>Financial view of the customers already held in the CRM and on sales orders – no separate customer master.</p></div></div>
  <div class="card"><div class="card-body flush">${rows.length ? `<table class="t"><thead><tr><th>Customer</th><th>Code</th><th class="right">Order value</th><th class="right">Invoiced</th><th class="right">Received</th><th class="right">Outstanding</th><th class="right">Overdue</th><th class="right">Advances</th></tr></thead><tbody>${rows.map((c) => `<tr class="click" data-cust="${esc(c.key)}"><td>${esc(c.name)}${c.gstin ? `<div class="sub mono">${esc(c.gstin)}</div>` : ''}</td><td class="mono xs">${esc(c.customerCode || '—')}</td><td class="right num">${c.totalOrderValue ? inr(c.totalOrderValue) : '—'}</td><td class="right num">${inr(c.invoiced)}</td><td class="right num">${inr(c.received)}</td><td class="right num"><strong>${inr(c.outstanding)}</strong></td><td class="right num" style="${c.overdue ? 'color:var(--red-600)' : ''}">${inr(c.overdue)}</td><td class="right num">${inr(c.advances)}</td></tr>`).join('')}</tbody></table>` : empty('No customers yet.', 'people')}</div></div>`;
  go(view, 'cust', 'f-customers');
}
async function viewCustomer(view, key, q) {
  await meta();
  const a = await api(`payments/customers/${encodeURIComponent(key)}`);
  const c = a.profile, s = a.summary;
  const tab = q?.get('tab') || 'invoices';
  const from = q?.get('from') || '', to = q?.get('to') || '';
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/f-customers">← Customer Accounts</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id mono">${esc(c.customerCode || c.key)}</span>${sp(c.accountStatus === 'Active' ? 'Active' : c.accountStatus)}<span class="spacer"></span>${can('customer.edit') ? `<button class="btn" id="edit">${icon('edit')} Edit finance details</button>` : ''}</div>
  <h2>${esc(c.name)}</h2><div class="muted small">${esc(c.contactPerson || '')} ${c.email ? `· ${esc(c.email)}` : ''} ${c.phone ? `· ${esc(c.phone)}` : ''} ${c.gstin ? `· GSTIN ${esc(c.gstin)}` : ''} ${c.billingAddress ? `· ${esc(c.billingAddress)}` : ''} · terms ${esc(c.paymentTerms || '—')}${c.creditDays != null ? ` (${c.creditDays} days)` : ''}${c.creditLimit ? ` · credit limit ${inr0(c.creditLimit)}${s.creditLimitUsed != null ? ` (${s.creditLimitUsed.toFixed(0)}% used)` : ''}` : ''}${c.crmAccountId ? ` · CRM ${esc(c.crmAccountId)}` : ''}</div></div>
  ${strip(kpi('Sales order value', s.totalOrderValue ? lakh(s.totalOrderValue) : '—', s.ordersWithoutValue ? `${s.ordersWithoutValue} order(s) without a recorded value` : 'Confirmed values') + kpi('Invoiced', lakh(s.invoiced), `${a.invoices.length} invoice record(s)`) + kpi('Received', lakh(s.received), `${inr0(s.advances)} unallocated advances`) + kpi('Outstanding', lakh(s.outstanding), s.overdue ? `${inr0(s.overdue)} overdue` : `${s.openInvoices} open invoice(s)`, null, s.overdue > 0), true)}
  <div style="height:16px"></div>
  <div class="tabs proj-tabs">${[['invoices', 'Invoices'], ['payments', 'Payments'], ['orders', 'Sales orders'], ['adjustments', 'Credits & adjustments'], ['followups', 'Follow-ups'], ['statement', 'Statement']].map(([k, l]) => `<button class="${k === tab ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
  <div id="cb"></div>`;
  $$('[data-tab]', view).forEach((b) => (b.onclick = () => (location.hash = `#/f-customers/${encodeURIComponent(key)}?tab=${b.dataset.tab}`)));
  const el = $('#cb');
  if (tab === 'invoices') { el.innerHTML = `<div class="card"><div class="card-body flush">${invoiceTable(a.invoices)}</div></div>`; go(el, 'inv', 'f-invoices'); }
  if (tab === 'payments') { el.innerHTML = `<div class="card"><div class="card-body flush">${a.payments.length ? `<table class="t"><thead><tr><th>Receipt</th><th>Date</th><th>Mode</th><th class="right">Amount</th><th class="right">Applied</th><th class="right">Unallocated</th><th>Status</th></tr></thead><tbody>${a.payments.map((p) => `<tr class="click" data-pmt="${p.id}"><td class="mono xs">${esc(p.ref)}</td><td class="small">${dmy(p.paymentDate)}</td><td class="small">${esc(p.mode)}</td><td class="right num">${inr(p.amount)}</td><td class="right num">${inr(p.allocated)}</td><td class="right num">${inr(p.unallocated)}</td><td>${sp(p.status)}</td></tr>`).join('')}</tbody></table>` : empty('No payments.', 'check')}</div></div>`; go(el, 'pmt', 'f-payments'); }
  if (tab === 'orders') { el.innerHTML = `<div class="card"><div class="card-body flush">${a.salesOrders.length ? `<table class="t"><thead><tr><th>Sales order</th><th>Order date</th><th class="right">Order value</th><th>Job cards</th><th>Closure</th></tr></thead><tbody>${a.salesOrders.map((o) => `<tr class="click" data-so="${esc(o.soNo)}"><td class="mono">${esc(o.soNo)}</td><td class="small">${dmy(o.orderDate)}</td><td class="right num">${o.orderValue ? inr(o.orderValue) : '<span class="muted">not recorded</span>'}</td><td class="mono xs">${esc(o.jobIds.join(', '))}</td><td>${sp(o.closureStatus)}</td></tr>`).join('')}</tbody></table>` : empty('No sales orders.', 'enq')}</div></div>`; go(el, 'so', 'f-closure'); }
  if (tab === 'adjustments') el.innerHTML = `<div class="card"><div class="card-body flush">${adjTable(a.adjustments)}</div></div>`;
  if (tab === 'followups') el.innerHTML = `<div class="card"><div class="card-body flush">${a.followUps.length ? `<table class="t"><tbody>${a.followUps.map((f) => `<tr><td class="mono xs">${esc(f.number)}</td><td class="mono xs">${esc(f.invoiceNumber)}</td><td class="small">${esc(f.interactions[0]?.response || '')}</td><td class="small">${dmy(f.nextFollowUpDate)}</td><td>${sp(f.status)}</td></tr>`).join('')}</tbody></table>` : empty('No follow-ups.', 'phone')}</div></div>`;
  if (tab === 'statement') {
    const st = await api(`payments/customers/${encodeURIComponent(key)}/statement?${qs({ from, to })}`);
    el.innerHTML = `<div class="toolbar"><label class="small">From <input class="input sm" type="date" id="s-f" value="${esc(from)}" style="width:auto"></label><label class="small">to <input class="input sm" type="date" id="s-t" value="${esc(to)}" style="width:auto"></label><span class="spacer"></span><a class="btn" href="/api/payments/customers/${encodeURIComponent(key)}/statement?format=csv&${qs({ from, to })}">${icon('dl')} Excel / CSV</a> <a class="btn" target="_blank" href="/api/payments/customers/${encodeURIComponent(key)}/statement?format=print&${qs({ from, to })}">${icon('ext')} Print / PDF</a></div>
    <div class="card"><div class="card-body flush"><table class="t"><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>SO</th><th class="right">Debit</th><th class="right">Credit</th><th class="right">Balance</th></tr></thead><tbody><tr><td colspan="6"><em>Opening balance</em></td><td class="right num">${inr(st.opening)}</td></tr>${st.lines.map((l) => `<tr><td class="small nowrap">${dmy(l.date)}</td><td class="small">${esc(l.type)}</td><td class="small mono">${esc(l.ref)}</td><td class="mono xs">${esc(l.so || '')}</td><td class="right num">${l.debit ? inr(l.debit) : ''}</td><td class="right num">${l.credit ? inr(l.credit) : ''}</td><td class="right num">${inr(l.balance)}</td></tr>`).join('')}<tr><td colspan="6"><strong>Closing balance</strong> <span class="xs muted">(positive = customer owes; negative = advance held)</span></td><td class="right num"><strong>${inr(st.closing)}</strong></td></tr></tbody></table></div></div>`;
    ['#s-f', '#s-t'].forEach((x) => ($(x).onchange = () => (location.hash = `#/f-customers/${encodeURIComponent(key)}?${qs({ tab: 'statement', from: $('#s-f').value, to: $('#s-t').value })}`)));
  }
  if ($('#edit')) $('#edit').onclick = () => {
    const f = (k, l, t = 'text') => `<div><label class="f">${l}</label><input class="input" type="${t}" data-k="${k}" value="${esc(c[k] ?? '')}"></div>`;
    const m = modal({ title: `Finance details – ${c.name}`, wide: true, body: `<div class="hint" style="margin-bottom:8px">Name and contacts come from the CRM; these finance fields are kept against the same customer.</div><div class="form-grid">${f('gstin', 'GSTIN')}${f('paymentTerms', 'Payment terms')}${f('creditDays', 'Credit period (days)', 'number')}${f('creditLimit', 'Credit limit (₹)', 'number')}${f('contactPerson', 'Accounts contact')}${f('email', 'Accounts email')}${f('phone', 'Accounts phone')}<div><label class="f">Account status</label><select class="input" data-k="accountStatus">${['Active', 'On Hold', 'Inactive'].map((x) => opt(x, x, c.accountStatus)).join('')}</select></div><div class="full"><label class="f">Billing address</label><input class="input" data-k="billingAddress" value="${esc(c.billingAddress)}"></div></div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Save</button>' });
    $('#ok', m.el).onclick = async () => { const b = {}; $$('[data-k]', m.el).forEach((x) => (b[x.dataset.k] = x.value)); await tryAct(() => api(`payments/customers/${encodeURIComponent(key)}`, { method: 'PUT', body: b }), 'Saved'); m.close(); router(); };
  };
}

// ======================================================================
// Credit notes & adjustments
// ======================================================================
function adjTable(rows) {
  if (!rows.length) return empty('No adjustments.', 'edit');
  return `<div class="table-wrap"><table class="t"><thead><tr><th>Adjustment</th><th>Date</th><th>Type</th><th>Customer</th><th>Invoice</th><th class="right">Amount</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>${rows.map((a) => `<tr><td class="mono xs">${esc(a.number)}${a.documentNo ? `<div class="sub">${esc(a.documentNo)}</div>` : ''}</td><td class="small">${dmy(a.date)}</td><td class="small">${esc(a.type)}</td><td class="small">${esc(a.customer)}</td><td class="mono xs"><a href="#/f-invoices/${a.invoiceId}">${esc(a.invoiceNumber)}</a></td><td class="right num">${a.type === 'Debit Adjustment' ? '+' : '−'}${inr(a.amount)}</td><td class="small" style="max-width:260px">${esc(a.reason)}</td><td>${sp(a.status)}<div class="sub">${esc(a.createdBy)}${a.approvedBy ? ` → ${esc(a.approvedBy)}` : ''}</div></td><td class="nowrap">${can('adjustment.approve') && a.status === 'Pending Approval' ? `<button class="btn sm" data-dec="${a.id}" data-d="Rejected">Reject</button> <button class="btn sm black" data-dec="${a.id}" data-d="Approved">Approve</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}
async function viewAdjustments(view) {
  await meta();
  const rows = await api('payments/adjustments');
  view.innerHTML = `<div class="page-head"><div><h2>Credit Notes &amp; Adjustments</h2><p>Controlled changes to what a customer owes. The original invoice amount never changes; every adjustment needs a reason and approval by someone other than the person who raised it. Raise one from the invoice it adjusts.</p></div><span class="spacer"></span>${can('adjustment.create') ? `<a class="btn black lg" href="#/f-invoices?status=Issued">${icon('plus')} From an invoice</a>` : ''}</div>
  <div class="card"><div class="card-body flush">${adjTable(rows)}</div></div>`;
  $$('[data-dec]', view).forEach((b) => (b.onclick = async () => {
    const a = rows.find((x) => x.id === b.dataset.dec);
    if (!(await confirmBox(`${b.dataset.d === 'Approved' ? 'Approve' : 'Reject'} ${a.number}?`, `${esc(a.type)} of ${inr(a.amount)} on invoice ${esc(a.invoiceNumber)} – “${esc(a.reason)}”.`, b.dataset.d === 'Approved' ? 'Approve' : 'Reject', b.dataset.d !== 'Approved'))) return;
    await tryAct(() => api(`payments/adjustments/${a.id}/decide`, { body: { decision: b.dataset.d } }), `Adjustment ${b.dataset.d.toLowerCase()}`); router();
  }));
}
function adjustmentModal(inv) {
  const m = modal({ title: `Adjustment on ${inv.number}`, body: `<p class="small" style="margin-top:0">Invoice ${inr(inv.total)} · outstanding ${inr(inv.outstanding)}</p><div class="form-grid">
    <div><label class="f">Type</label><select class="input" id="a-t">${META.adjTypes.map((x) => opt(x, x)).join('')}</select></div><div><label class="f">Amount *</label><input class="input" type="number" step="0.01" id="a-a"></div>
    <div><label class="f">Date</label><input class="input" type="date" id="a-d" value="${today()}"></div><div><label class="f">Credit note / document no.</label><input class="input mono" id="a-n"></div>
    <div><label class="f">Tax component (if any)</label><input class="input" type="number" step="0.01" id="a-x" value="0"></div><div><label class="f">Supporting document</label><input class="input" type="file" id="a-f" accept=".pdf,.png,.jpg,.jpeg"></div>
    <div class="full"><label class="f">Reason *</label><textarea class="input" id="a-r" rows="2"></textarea></div></div><div class="hint">Goes for approval; it changes the outstanding only once approved by someone else.</div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Submit for approval</button>' });
  let fileId = null; $('#a-f', m.el).onchange = async (e) => { fileId = (await upload(e.target))?.id || null; };
  $('#ok', m.el).onclick = async () => { await tryAct(() => api('payments/adjustments', { body: { invoiceId: inv.id, type: $('#a-t', m.el).value, amount: Number($('#a-a', m.el).value), date: $('#a-d', m.el).value, documentNo: $('#a-n', m.el).value, taxAdjustment: Number($('#a-x', m.el).value), reason: $('#a-r', m.el).value, fileId } }), 'Submitted for approval'); m.close(); router(); };
}

// ======================================================================
// Order closure
// ======================================================================
async function viewClosure(view, q) {
  await meta();
  const rows = await api('payments/closure');
  const n = (pred) => rows.filter(pred).length;
  const st = q.get('status');
  const list = rows.filter((r) => !st || r.status === st);
  view.innerHTML = `<div class="page-head"><div><h2>Order Closure</h2><p>Each sales order's operational and financial completion, read from Production, Quality, Dispatch and the records here. Closing needs a manager's approval; paying an invoice never closes an order on its own.</p></div></div>
  ${strip(kpi('Open orders', n((r) => !r.closure), 'Not yet closed', '#/f-closure') + kpi('Awaiting production', n((r) => r.status === 'Awaiting Production'), 'Job cards not complete', '#/f-closure?status=Awaiting%20Production') + kpi('Awaiting quality', n((r) => r.status === 'Awaiting Quality Clearance'), 'Inspection / documents pending', '#/f-closure?status=Awaiting%20Quality%20Clearance') + kpi('Awaiting dispatch / delivery', n((r) => ['Awaiting Dispatch', 'Awaiting Delivery Confirmation'].includes(r.status)), 'Not fully shipped or confirmed', '#/f-closure?status=Awaiting%20Dispatch'), true)}
  ${strip(kpi('Awaiting invoice', n((r) => r.status === 'Awaiting Invoice'), 'Not fully invoiced', '#/f-closure?status=Awaiting%20Invoice') + kpi('Awaiting payment', n((r) => r.status === 'Awaiting Payment'), 'Balance above allowed retention', '#/f-closure?status=Awaiting%20Payment') + kpi('Ready / in review', n((r) => ['Ready for Closure', 'Pending Review'].includes(r.status)), 'Need a closure decision', '#/f-closure?status=Ready%20for%20Closure') + kpi('Closed', n((r) => !!r.closure), 'Including approved exceptions', '#/f-closed'))}
  <div class="toolbar" style="margin-top:16px"><select class="input" id="f-s"><option value="">All statuses</option>${META.closureStatus.map((s) => opt(s, s, st)).join('')}</select></div>
  <div class="card"><div class="card-body flush">${closureTable(list)}</div></div>`;
  bindHref(view); go(view, 'so', 'f-closure');
  $('#f-s').onchange = () => (location.hash = `#/f-closure?${qs({ status: $('#f-s').value })}`);
}
const tick = (ok) => (ok ? `<span style="color:var(--green-600)">${icon('check')}</span>` : `<span style="color:var(--grey-300)">○</span>`);
function closureTable(rows) {
  if (!rows.length) return empty('No sales orders.', 'shield');
  return `<div class="table-wrap"><table class="t"><thead><tr><th>Sales order</th><th>Customer</th><th>Order date</th><th class="right">Order value</th><th title="Production">Prod</th><th title="Quality">Qual</th><th title="Dispatch">Disp</th><th title="Delivery">Deliv</th><th title="Invoices">Inv</th><th title="Payment">Pay</th><th class="right">Outstanding</th><th>Closure status</th></tr></thead><tbody>
  ${rows.map((r) => `<tr class="click" data-so="${esc(r.soNo)}"><td class="mono">${esc(r.soNo)}</td><td class="small">${esc(r.customer)}</td><td class="small">${dmy(r.orderDate)}</td><td class="right num">${r.orderValue ? inr0(r.orderValue) : '<span class="muted">—</span>'}</td>${['production', 'quality', 'dispatch', 'delivery', 'invoices', 'payment'].map((k) => `<td>${tick(r.checklist[k])}</td>`).join('')}<td class="right num">${inr(r.outstanding)}</td><td>${sp(r.status)}${r.reopened && !r.closure ? ` ${pill('reopened', 'amber')}` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}
async function viewOrder(view, soNo) {
  await meta();
  const l = await api(`payments/orders/${encodeURIComponent(soNo)}`);
  const so = l.so, fz = l.finance, P = l.production, Dd = l.dispatch;
  const closed = ['Closed', 'Closed with Approved Exception'].includes(l.status);
  const kv = (rows) => `<table class="t"><tbody>${rows.map(([k, v]) => `<tr><td class="muted small" style="width:48%">${k}</td><td class="small">${v}</td></tr>`).join('')}</tbody></table>`;
  view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/f-closure">← Order Closure</a></div>
  <div class="enq-head"><div class="row wrap"><span class="id mono">SO ${esc(so.soNo)}</span>${sp(l.status)}${l.reopened && !closed ? pill('previously closed – reopened', 'amber') : ''}<span class="spacer"></span>
    <a class="btn" target="_blank" href="/api/payments/orders/${encodeURIComponent(so.soNo)}/summary">${icon('ext')} Order summary (print / PDF)</a>
    ${can('terms.edit') && !closed ? `<button class="btn" id="terms">${icon('edit')} Commercial terms</button>` : ''}
    ${can('closure.initiate') && !closed && l.status !== 'Pending Review' ? `<button class="btn black" id="submit">Submit for closure review</button>` : ''}
    ${can('closure.approve') && l.status === 'Pending Review' ? `<button class="btn" id="back">Send back</button><button class="btn black" id="approve">Review &amp; close</button>` : ''}
    ${can('closure.reopen') && closed ? `<button class="btn" id="reopen">Reopen order</button>` : ''}</div>
  <h2>${esc(so.customer)}</h2><div class="muted">Order date ${dmy(so.orderDate)} · confirmed quantity ${so.confirmedQty ?? '—'} · customer PO ${esc(so.customerPoRef || '—')} · terms ${esc(so.paymentTerms || '—')}</div>
  ${!so.termsRecorded ? `<div class="banner amber" style="margin-top:10px">${icon('alert')}<div>The confirmed order value, customer PO and payment terms are not recorded for this SO${so.quotedValue ? ` (the design costing quote was ${inr0(so.quotedValue)} – a quotation, not the order value)` : ''}. Record them under “Commercial terms” so invoicing completeness can be verified.</div></div>` : ''}
  ${closed ? `<div class="banner ${l.status === 'Closed' ? 'green' : 'blue'}" style="margin-top:10px">${icon('check')}<div>${esc(l.status)} on ${dmy(l.closure.approvedAt)} by ${esc(l.closure.approvedBy)} (submitted by ${esc(l.closure.submittedBy)}). Financial records for this order are read-only until it is reopened.${l.closure.exceptions?.length ? `<div style="margin-top:4px">Approved exceptions: ${l.closure.exceptions.map((e) => `<strong>${esc(e.label)}</strong> – ${esc(e.reason)}`).join('; ')}</div>` : ''}</div></div>` : ''}
  ${l.status === 'Pending Review' ? `<div class="banner amber" style="margin-top:10px">${icon('info')}<div>Submitted for closure by ${esc(l.closure.submittedBy)} on ${dmy(l.closure.submittedAt)}${l.closure.note ? ` – “${esc(l.closure.note)}”` : ''}. A Closure Approver (not the submitter) decides.</div></div>` : ''}</div>
  <div class="card" style="margin-bottom:16px"><div class="card-head"><h3>Closure checklist</h3><span class="xs muted">derived from linked records</span></div><div class="card-body flush"><table class="t"><tbody>${l.checklist.map((c) => `<tr><td style="width:1%">${tick(c.ok)}</td><td><strong>${esc(c.label)}</strong>${!c.ok && !c.waivable ? ' <span class="xs" style="color:var(--red-600)">mandatory</span>' : ''}</td><td class="small">${esc(c.detail)}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="grid g-3" style="align-items:start">
    <div class="card"><div class="card-head"><h3>A · Sales</h3></div><div class="card-body flush">${kv([['Sales order', esc(so.soNo)], ['Customer', `<a href="#/f-customers/${encodeURIComponent(so.customerKey)}">${esc(so.customer)}</a>`], ['Order value', so.orderValue ? inr(so.orderValue) : '<span class="muted">not recorded</span>'], ['Design quote (reference)', so.quotedValue ? inr(so.quotedValue) : '—'], ['Order date', dmy(so.orderDate)], ['Confirmed quantity', so.confirmedQty ?? '—'], ['Customer PO', esc(so.customerPoRef || '—')], ['Retention allowed at closure', `${so.retentionPct ?? META.settings.closure.defaultRetentionPct}%`]])}</div></div>
    <div class="card"><div class="card-head"><h3>B · Production</h3></div><div class="card-body flush">${kv([['Job cards', P.jobs.map((j) => `<a href="#/p-jobs/${j.jobId}">${esc(j.jobId)}</a> · ${esc(j.status)}`).join('<br>') || '—'], ['Ordered quantity', P.orderedQty], ['Manufactured', P.manufacturedQty], ['Pending', P.pendingQty], ['Completed on', dmy(P.completedOn)]])}</div></div>
    <div class="card"><div class="card-head"><h3>C · Quality</h3></div><div class="card-body flush">${kv([['Document package', P.jobs.map((j) => `${esc(j.jobId)}: ${esc(j.qualityPackage ? `${j.qualityPackage.number} · ${j.qualityPackage.status}` : 'none')}`).join('<br>') || '—'], ['Approved reports', esc(P.jobs.flatMap((j) => j.approvedReports).join(', ') || '—')], ['Pending reports', esc(P.jobs.flatMap((j) => j.pendingReports).join(', ') || 'none')], ['MTCs', esc(P.jobs.flatMap((j) => j.mtcs.map((m) => `${m.certNo || '?'} (${m.status})`)).join(', ') || '—')], ['Customer documents submitted', P.jobs.length && P.jobs.every((j) => j.qualityDocsSubmitted) ? 'Yes' : 'No']])}</div></div>
    <div class="card"><div class="card-head"><h3>D · Dispatch</h3></div><div class="card-body flush">${kv([['Dispatches', P.jobs.flatMap((j) => j.dispatches).map((d) => `${esc(d.number)} · ${d.quantity} · ${esc(d.status)}${d.challan ? ` · ${esc(d.challan)}` : ''}`).join('<br>') || '—'], ['Dispatched', Dd.dispatched], ['Confirmed delivered', Dd.delivered], ['Pending delivery', Dd.pendingDelivery], ['Delivery exceptions', esc(Dd.exceptions.join(', ') || 'none')], ['Last dispatch', dmy(Dd.lastDispatchDate)]])}</div></div>
    <div class="card"><div class="card-head"><h3>E · Invoices</h3></div><div class="card-body flush">${kv([['Invoiced (net)', inr(fz.invoiced)], ['Invoices', fz.invoiceCount], ['Not yet invoiced', fz.pendingInvoiceAmount != null ? inr(fz.pendingInvoiceAmount) : 'order value not recorded'], ['Records', fz.invoices.map((i) => `<a href="#/f-invoices/${i.id}">${esc(i.number || i.ref)}</a> · ${esc(i.status)}`).join('<br>') || '—']])}</div></div>
    <div class="card"><div class="card-head"><h3>F · Payments</h3></div><div class="card-body flush">${kv([['Received (verified)', inr(fz.received)], ['Outstanding', `<strong>${inr(fz.outstanding)}</strong>`], ['Overdue', inr(fz.overdue)], ['Unallocated advances', inr(fz.advances)]])}</div></div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Closure history</h3></div><div class="card-body flush">${l.closureHistory.length ? `<table class="t"><tbody>${l.closureHistory.map((c) => `<tr><td class="small nowrap">${dmy(c.submittedAt)}</td><td>${sp(c.status)}</td><td class="small">${esc(c.submittedBy)}${c.approvedBy ? ` → ${esc(c.approvedBy)}` : ''}</td><td class="small">${esc(c.note || c.decisionNote || '')}${c.exceptions?.length ? ` · exceptions: ${esc(c.exceptions.map((e) => e.label).join(', '))}` : ''}</td></tr>`).join('')}</tbody></table>` : empty('No closure actions yet.', 'shield')}</div></div>`;
  const unmetWaivable = l.checklist.filter((c) => !c.ok && c.waivable);
  if ($('#submit')) $('#submit').onclick = () => {
    const blocking = l.checklist.filter((c) => !c.ok && !c.waivable);
    const m = modal({ title: `Submit SO ${so.soNo} for closure`, body: blocking.length ? `<div class="banner red">${icon('alert')}<div>Cannot be submitted yet – mandatory: ${blocking.map((c) => esc(c.label)).join(', ')}.</div></div>` : `${unmetWaivable.length ? `<div class="banner amber">${icon('alert')}<div>${unmetWaivable.length} item(s) are not met and will need an approved exception: ${unmetWaivable.map((c) => esc(c.label)).join(', ')}.</div></div>` : `<div class="banner green">${icon('check')}<div>Every checklist item is met.</div></div>`}<label class="f" style="margin-top:10px">Note for the approver</label><textarea class="input" id="n" rows="2"></textarea>`, foot: `<button class="btn" data-dismiss>Cancel</button>${blocking.length ? '' : '<button class="btn black" id="ok">Submit</button>'}` });
    if ($('#ok', m.el)) $('#ok', m.el).onclick = async () => { await tryAct(() => api(`payments/closure/${encodeURIComponent(so.soNo)}/submit`, { body: { note: $('#n', m.el).value } }), 'Submitted for closure review'); m.close(); router(); };
  };
  if ($('#approve')) $('#approve').onclick = () => {
    const m = modal({ title: `Close SO ${so.soNo}`, wide: true, body: `${unmetWaivable.length ? `<p class="small" style="margin-top:0">These items are not met. Closing over them is an <strong>approved exception</strong> – give the reason for each.</p>${unmetWaivable.map((c) => `<label class="f">${esc(c.label)} <span class="xs muted">${esc(c.detail)}</span></label><textarea class="input" data-ex="${c.key}" rows="2" style="margin-bottom:10px"></textarea>`).join('')}` : `<div class="banner green">${icon('check')}<div>All requirements are met. The order will be closed and its financial records become read-only.</div></div>`}<label class="f" style="margin-top:6px">Note</label><input class="input" id="n">`, foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">${unmetWaivable.length ? 'Close with approved exception' : 'Close order'}</button>` });
    $('#ok', m.el).onclick = async () => { const exceptions = Object.fromEntries($$('[data-ex]', m.el).map((x) => [x.dataset.ex, x.value.trim()])); await tryAct(() => api(`payments/closure/${encodeURIComponent(so.soNo)}/decide`, { body: { decision: 'Approved', exceptions, note: $('#n', m.el).value } }), 'Order closed'); m.close(); router(); };
  };
  if ($('#back')) $('#back').onclick = () => reasonModal('Send back', 'The order returns to its derived status; it can be resubmitted.', 'Send back', (reason) => api(`payments/closure/${encodeURIComponent(so.soNo)}/decide`, { body: { decision: 'Rejected', reason } }));
  if ($('#reopen')) $('#reopen').onclick = () => reasonModal(`Reopen SO ${so.soNo}`, 'The closure stays in history; the order becomes editable again and must be closed again through review.', 'Reopen', (reason) => api(`payments/closure/${encodeURIComponent(so.soNo)}/reopen`, { body: { reason } }));
  if ($('#terms')) $('#terms').onclick = () => {
    const m = modal({ title: `Commercial terms – SO ${so.soNo}`, body: `<div class="hint" style="margin-bottom:8px">Recorded here because the sales order itself carries no value or terms. The sales order is not modified.</div><div class="form-grid">
      <div><label class="f">Confirmed order value (₹, incl. tax) *</label><input class="input" type="number" step="0.01" id="t-v" value="${so.orderValue ?? ''}"></div><div><label class="f">Confirmed quantity</label><input class="input" type="number" id="t-q" value="${so.confirmedQty ?? ''}"></div>
      <div><label class="f">Customer PO reference</label><input class="input" id="t-po" value="${esc(so.customerPoRef)}"></div><div><label class="f">Credit period (days)</label><input class="input" type="number" id="t-d" value="${so.creditDays ?? ''}"></div>
      <div class="full"><label class="f">Payment terms</label><input class="input" id="t-pt" value="${esc(so.paymentTerms)}"></div>
      <div><label class="f">Retention allowed at closure (%)</label><input class="input" type="number" step="0.1" id="t-r" value="${so.retentionPct ?? ''}" placeholder="default ${META.settings.closure.defaultRetentionPct}"></div></div>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">Save</button>' });
    $('#ok', m.el).onclick = async () => { await tryAct(() => api(`payments/orders/${encodeURIComponent(so.soNo)}/terms`, { method: 'PUT', body: { orderValue: $('#t-v', m.el).value, confirmedQty: $('#t-q', m.el).value, customerPoRef: $('#t-po', m.el).value, creditDays: $('#t-d', m.el).value, paymentTerms: $('#t-pt', m.el).value, retentionPct: $('#t-r', m.el).value } }), 'Terms saved'); m.close(); router(); };
  };
}
async function viewClosed(view, q) {
  await meta();
  const rows = (await api('payments/closure')).filter((r) => r.closure);
  const s = (q.get('q') || '').toLowerCase();
  const list = rows.filter((r) => (!s || `${r.soNo} ${r.customer}`.toLowerCase().includes(s)) && (!q.get('from') || r.closure.at.slice(0, 10) >= q.get('from')) && (!q.get('to') || r.closure.at.slice(0, 10) <= q.get('to')));
  view.innerHTML = `<div class="page-head"><div><h2>Closed Orders</h2><p>Read-only. Reopening needs a Closure Approver and a reason.</p></div><span class="spacer"></span><a class="btn" href="/api/payments/reports/closed?format=csv&${qs({ from: q.get('from'), to: q.get('to') })}">${icon('dl')} CSV</a></div>
  <div class="toolbar"><div class="search-box">${icon('search')}<input class="input" id="f-q" placeholder="Sales order or customer" value="${esc(q.get('q') || '')}"></div><label class="small">Closed from <input class="input sm" type="date" id="f-from" value="${esc(q.get('from') || '')}" style="width:auto"></label><label class="small">to <input class="input sm" type="date" id="f-to" value="${esc(q.get('to') || '')}" style="width:auto"></label></div>
  <div class="card"><div class="card-body flush">${list.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Sales order</th><th>Customer</th><th class="right">Order value</th><th class="right">Invoiced</th><th class="right">Received</th><th class="right">Outstanding</th><th>Production done</th><th>Final dispatch</th><th>Closed</th><th>Closed by</th><th>Type</th></tr></thead><tbody>${list.map((r) => `<tr class="click" data-so="${esc(r.soNo)}"><td class="mono">${esc(r.soNo)}</td><td class="small">${esc(r.customer)}</td><td class="right num">${inr0(r.orderValue)}</td><td class="right num">${inr(r.invoiced)}</td><td class="right num">${inr(r.received)}</td><td class="right num">${inr(r.outstanding)}</td><td class="small">${dmy(r.completedOn)}</td><td class="small">${dmy(r.lastDispatchDate)}</td><td class="small">${dmy(r.closure.at)}</td><td class="small">${esc(r.closure.by)}</td><td>${sp(r.closure.type)}</td></tr>`).join('')}</tbody></table></div>` : empty('No closed orders.', 'arch')}</div></div>`;
  go(view, 'so', 'f-closure');
  const apply = () => (location.hash = `#/f-closed?${qs({ q: $('#f-q').value, from: $('#f-from').value, to: $('#f-to').value })}`);
  $('#f-q').onkeydown = (e) => e.key === 'Enter' && apply(); ['#f-from', '#f-to'].forEach((x) => ($(x).onchange = apply));
}

// ======================================================================
// Reports
// ======================================================================
async function viewReports(view, q) {
  await meta();
  const type = q.get('r') || 'invoices';
  const custs = await api('payments/customers');
  const f = { customer: q.get('customer'), soNo: q.get('soNo'), status: q.get('status'), from: q.get('from'), to: q.get('to'), bucket: q.get('bucket') };
  let rep = null, err = null;
  try { rep = await api(`payments/reports/${type}?${qs(f)}`); } catch (e) { err = e.message; }
  const fmt = (c, v) => (c.money ? (v === '' || v == null ? '' : inr(v)) : esc(v ?? ''));
  view.innerHTML = `<div class="page-head"><div><h2>Reports</h2><p>Every report filters by date, customer, sales order and status, and exports to Excel (CSV) or a printable PDF.</p></div></div>
  <div class="grid" style="grid-template-columns:260px minmax(0,1fr);gap:16px;align-items:start">
    <div class="card"><div class="card-body flush"><table class="t"><tbody>${Object.entries(META.reports).map(([k, l], i) => `<tr class="click" data-r="${k}" style="${k === type ? 'background:var(--blue-50)' : ''}"><td class="xs muted" style="width:1%">${i + 1}</td><td class="small">${k === type ? `<strong>${esc(l)}</strong>` : esc(l)}</td></tr>`).join('')}</tbody></table></div></div>
    <div style="min-width:0">
      <div class="toolbar"><select class="input" id="f-c"><option value="">${type === 'statement' ? 'Select customer…' : 'All customers'}</option>${custs.map((c) => opt(c.key, c.name, f.customer)).join('')}</select>
        <input class="input sm" id="f-so" placeholder="Sales order" value="${esc(f.soNo || '')}" style="width:130px">
        <input class="input sm" id="f-st" placeholder="Status" value="${esc(f.status || '')}" style="width:130px" list="stl"><datalist id="stl">${[...META.invoiceStatus, ...META.paymentStatus, ...META.followUpStatus].map((s) => `<option value="${esc(s)}">`).join('')}</datalist>
        <label class="small">From <input class="input sm" type="date" id="f-from" value="${esc(f.from || '')}" style="width:auto"></label><label class="small">to <input class="input sm" type="date" id="f-to" value="${esc(f.to || '')}" style="width:auto"></label>
        <span class="spacer"></span>${rep ? `<a class="btn" href="/api/payments/reports/${type}?format=csv&${qs(f)}">${icon('dl')} Excel / CSV</a> <a class="btn" target="_blank" href="/api/payments/reports/${type}?format=print&${qs(f)}">${icon('ext')} PDF</a>` : ''}</div>
      <div class="card"><div class="card-head"><h3>${esc(META.reports[type])}</h3><span class="xs muted">${rep ? `${rep.rows.length} row(s)` : ''}</span></div><div class="card-body flush">${err ? `<div class="banner amber" style="margin:12px">${icon('info')}<div>${esc(err)}</div></div>` : rep.rows.length ? `<div class="table-wrap"><table class="t"><thead><tr>${rep.columns.map((c) => `<th class="${c.money ? 'right' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rep.rows.map((r) => `<tr>${rep.columns.map((c) => `<td class="${c.money ? 'right num' : 'small'}">${fmt(c, r[c.key])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : empty('No rows for these filters.', 'logs')}</div></div>
    </div></div>`;
  const apply = (r = type) => (location.hash = `#/f-reports?${qs({ r, customer: $('#f-c').value, soNo: $('#f-so').value, status: $('#f-st').value, from: $('#f-from').value, to: $('#f-to').value })}`);
  $$('[data-r]', view).forEach((x) => (x.onclick = () => apply(x.dataset.r)));
  ['#f-c', '#f-from', '#f-to'].forEach((s) => ($(s).onchange = () => apply()));
  ['#f-so', '#f-st'].forEach((s) => ($(s).onkeydown = (e) => e.key === 'Enter' && apply()));
}

// ======================================================================
// Settings
// ======================================================================
async function viewSettings(view) {
  await meta(true);
  const s = META.settings, ed = can('config.edit');
  view.innerHTML = `<div class="page-head"><div><h2>Payment Settings</h2></div><span class="spacer"></span>${ed ? '<button class="btn black" id="save">Save</button>' : ''}</div>
  <div class="grid g-2" style="align-items:start">
    <div class="card"><div class="card-head"><h3>Payments &amp; receivables</h3></div><div class="card-body"><div class="form-grid">
      <div class="full"><label class="f">Payment modes (comma-separated)</label><input class="input" id="s-modes" value="${esc(s.paymentModes.join(', '))}" ${ed ? '' : 'disabled'}></div>
      <div class="full"><label class="f">“Received into” accounts</label><input class="input" id="s-into" value="${esc(s.receivedInto.join(', '))}" ${ed ? '' : 'disabled'}></div>
      <div class="full"><label class="f">Ageing bucket limits (days overdue)</label><input class="input" id="s-age" value="${esc(s.ageingBuckets.join(', '))}" ${ed ? '' : 'disabled'}><div class="hint">e.g. 30, 60, 90 → Not yet due · 1–30 · 31–60 · 61–90 · more than 90.</div></div>
      <div><label class="f">Default credit period (days)</label><input class="input" type="number" id="s-cd" value="${s.defaultCreditDays}" ${ed ? '' : 'disabled'}></div>
      <div><label class="f">Remind about due dates (days ahead)</label><input class="input" type="number" id="s-rd" value="${s.reminderDaysAhead}" ${ed ? '' : 'disabled'}></div>
      <div><label class="f">Default retention allowed at closure (%)</label><input class="input" type="number" step="0.1" id="s-ret" value="${s.closure.defaultRetentionPct}" ${ed ? '' : 'disabled'}><div class="hint">Outstanding up to this % of order value doesn't block closure. Overridable per order.</div></div>
    </div></div></div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Accounting software</h3></div><div class="card-body small"><p style="margin-top:0">No accounting product is assumed. Invoices, receipts, allocations and approved adjustments can be exported in a neutral JSON format for an import or an integration adapter.</p>${ed ? `<a class="btn" href="/api/payments/export/accounting">${icon('dl')} Export receivables data</a>` : ''}</div></div>
      <div class="card"><div class="card-head"><h3>Rules built in</h3></div><div class="card-body small"><ul style="margin:0;padding-left:18px;line-height:1.7">
        <li>Only payments verified by an Accounts Manager (not the person who recorded them) reduce outstanding.</li>
        <li>Issued invoices are never edited – cancel with a reason, or raise a credit note / debit adjustment.</li>
        <li>Advances are never applied automatically.</li><li>Paying an invoice never closes an order; closure needs a Closure Approver.</li>
        <li>Production, quality, dispatch and delivery can't be waived at closure; invoicing, payment, documents and disputes can, with a recorded reason.</li>
        <li>No email or message is sent to customers from this module.</li></ul></div></div>
    </div></div>`;
  if ($('#save')) $('#save').onclick = async () => { const list = (x) => $(x).value.split(',').map((v) => v.trim()).filter(Boolean); await tryAct(() => api('payments/settings', { method: 'PUT', body: { paymentModes: list('#s-modes'), receivedInto: list('#s-into'), ageingBuckets: list('#s-age').map(Number), defaultCreditDays: $('#s-cd').value, reminderDaysAhead: $('#s-rd').value, defaultRetentionPct: $('#s-ret').value } }), 'Saved'); META = null; router(); };
}
