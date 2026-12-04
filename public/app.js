// Shivam Cast – Sales Enquiry Automation · SPA (vanilla JS, hash routing)
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
import { registerDesign, openNewDesignProject } from './design.js';
import { registerProduction } from './production.js';
import { registerQuality } from './quality.js';
import { registerInventory } from './inventory.js';
import { registerDispatch } from './dispatch.js';
import { registerPayments } from './payments.js';
const state = { user: null, meta: null, es: null, notifOpen: false, counts: {}, module: 'sales' };

// ---------- icons ----------
const I = {
  dash: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  enq: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  assign: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11 2 2 4-4"/>',
  approve: '<path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7M16 19l2 2 4-4"/>',
  people: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  tpl: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
  logs: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  alert: '<path d="m10.29 3.86-8.47 14.14A2 2 0 0 0 3.53 21h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>',
  crm: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12"/>',
  refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  send: '<path d="m22 2-7 20-4-9-9-4zM22 2 11 13"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/>',
  ext: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3"/>',
  dl: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.93 4.93 14.14 14.14"/>',
  clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  arch: '<rect x="2" y="3" width="6" height="6" rx="1"/><rect x="16" y="3" width="6" height="6" rx="1"/><rect x="9" y="15" width="6" height="6" rx="1"/><path d="M5 9v3h14V9M12 12v3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  shield: '<path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z"/><circle cx="12" cy="11" r="3"/>',
  dots: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
  task: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${I[n] || ''}</svg>`;

// ---------- api ----------
// Latency tracking: no extra requests. Each call's measured round trip is attached to the NEXT call (x-prev), as are page render times (x-page).
const LAT = { region: 'unknown', prev: [], pages: [] };
const latId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
async function api(path, opts = {}) {
  const id = latId(), t0 = performance.now();
  const headers = { ...(opts.body ? { 'content-type': 'application/json' } : {}), 'x-call': id, 'x-region': LAT.region, 'x-sent': String(Date.now()) };
  if (LAT.prev.length) headers['x-prev'] = LAT.prev.splice(0, 10).join(',');
  if (LAT.pages.length) headers['x-page'] = LAT.pages.splice(0, 10).join(',');
  const res = await fetch('/api/' + path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (res.status === 401 && path !== 'login') { state.user = null; renderLogin(); throw new Error('Signed out'); }
  const data = await res.json().catch(() => ({}));
  try { LAT.prev.push(`${id}:${Math.round(performance.now() - t0)}`); if (LAT.prev.length > 20) LAT.prev.shift(); const vid = res.headers.get('x-vercel-id'); if (vid) LAT.region = vid.split('::')[0].slice(0, 16); } catch { /* never affects the call */ }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
function toast(msg, err = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  $('#toast-root').append(t);
  setTimeout(() => t.remove(), err ? 6000 : 3200);
}
const tryAct = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok); return r; } catch (e) { toast(e.message, true); e.shown = true; throw e; } };
// Errors already shown to the user as a toast must not also appear as uncaught-promise noise.
window.addEventListener('unhandledrejection', (ev) => { if (ev.reason?.shown) ev.preventDefault(); });

// ---------- formatting ----------
const fmtDate = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtShort = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
function ago(d) {
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
const STATUS_COLOR = { 'Manual Review': 'amber', Assigned: 'blue', Approved: 'violet', Acknowledged: 'green', 'Awaiting Customer': 'navy', Irrelevant: 'grey', Duplicate: 'grey', 'Pending Approval': 'amber', Sent: 'green', Rejected: 'red', Cancelled: 'grey', Superseded: 'grey', Converted: 'green', Linked: 'blue', Ignored: 'grey', 'Needs Review': 'amber', Error: 'red', New: 'blue', Processing: 'blue', Available: 'green', Missing: 'red', 'Needs Verification': 'amber', Created: 'green', Queued: 'amber', Failed: 'red', 'Not Created': 'grey', 'Engineering Review': 'amber', 'Text Extracted': 'green', Stored: 'grey', Unsupported: 'grey', 'Extraction Failed': 'red', 'No Text': 'grey', 'Too Large': 'amber' };
const pill = (s, c) => `<span class="pill ${c || STATUS_COLOR[s] || 'grey'}">${esc(s)}</span>`;
const conf = (n) => {
  if (n == null) return '<span class="muted">—</span>';
  const p = Math.round(n * 100);
  return `<span class="conf ${p < 50 ? 'vlow' : p < 70 ? 'low' : ''}"><span class="bar"><i style="width:${p}%"></i></span>${p}%</span>`;
};
const SRC = { email_body: 'Email body', email_signature: 'Signature', attachment: 'Attachment', not_found: '—', manual: 'Edited manually' };
const initials = (n) => String(n || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const empty = (msg, ic = 'inbox') => `<div class="empty">${icon(ic)}${esc(msg)}</div>`;

// ---------- modal / drawer ----------
function modal({ title, body, foot, wide }) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="overlay"><div class="modal ${wide ? 'wide' : ''}"><div class="modal-head"><h3>${esc(title)}</h3><span class="spacer"></span><button class="icon-btn" data-close>${icon('x')}</button></div><div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div></div>`;
  const close = () => (root.innerHTML = '');
  root.querySelector('[data-close]').onclick = close;
  root.querySelector('.overlay').onclick = (e) => { if (e.target.classList.contains('overlay')) close(); };
  root.querySelectorAll('[data-dismiss]').forEach((b) => (b.onclick = close));
  return { el: root.querySelector('.modal'), close };
}
function drawer(html) {
  closeDrawer();
  const d = document.createElement('div');
  d.innerHTML = `<div class="overlay" style="background:rgba(7,20,38,.25);place-items:stretch" data-drawer-ov></div><aside class="drawer">${html}</aside>`;
  d.id = 'drawer';
  document.body.append(d);
  $('[data-drawer-ov]', d).onclick = closeDrawer;
  $$('[data-close-drawer]', d).forEach((b) => (b.onclick = closeDrawer));
  return d;
}
const closeDrawer = () => $('#drawer')?.remove();
function confirmBox(title, text, okLabel = 'Confirm', danger = false) {
  return new Promise((resolve) => {
    const m = modal({ title, body: `<p style="margin:0">${text}</p>`, foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button>` });
    $('[data-ok]', m.el).onclick = () => { m.close(); resolve(true); };
    $$('[data-dismiss]', m.el).forEach((b) => b.addEventListener('click', () => resolve(false)));
  });
}

// ---------- shell ----------
const DESIGN = registerDesign({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router });
const PROD = registerProduction({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router });
const QUAL = registerQuality({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router });
const INV = registerInventory({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router });
const DISP = registerDispatch({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router });
const PAY = registerPayments({ $, $$, esc, icon, api, toast, tryAct, modal, confirmBox, fmtDate, fmtShort, ago, pill, empty, initials, state, router });
const NAV_SALES = [
  ['dashboard', 'Dashboard', 'dash'],
  ['inbox', 'Inbox', 'mail'],
  ['enquiries', 'Enquiries', 'enq'],
  ['assignments', 'Sales Assignments', 'assign'],
  ['approvals', 'Approvals', 'mail'],
  ['-', 'CRM'],
  ['crm', 'Pipeline & Leads', 'target'],
  ['accounts', 'Accounts & Contacts', 'enq'],
  ['tasks', 'Follow-ups', 'task'],
  ['-', 'Configuration'],
  ['salespersons', 'Salespersons', 'assign'],
  ['routing', 'Routing Rules', 'shield'],
  ['templates', 'Email Templates', 'cal'],
  ['logs', 'Automation Logs', 'logs'],
  ['latency', 'Latency', 'dash'],
  ['settings', 'Settings', 'settings'],
  ['users', 'Users & Access', 'people'],
  ['architecture', 'System Architecture', 'arch'],
];
const NAV_DESIGN = DESIGN.nav;
const NAV_PROD = PROD.nav;
const NAV_QUAL = QUAL.nav;
const NAV_INV = INV.nav;
const NAV_DISP = DISP.nav;
const NAV_PAY = PAY.nav;
const NAV = [...NAV_SALES, ...NAV_DESIGN, ...NAV_PROD, ...NAV_QUAL, ...NAV_INV, ...NAV_DISP, ...NAV_PAY];
const TITLES = Object.fromEntries(NAV.filter((n) => n[0] !== '-').map((n) => [n[0], n[1]]));
// Breadcrumb section for each page (the sidebar group it lives in)
const SECTION = (() => { let sec = 'Sales'; const m = {}; for (const [k, l] of NAV_SALES) { if (k === '-') sec = l; else m[k] = sec; } for (const [k] of NAV_DESIGN) m[k] = 'Design & Costing'; for (const [k] of NAV_PROD) m[k] = 'Production'; for (const [k] of NAV_QUAL) m[k] = 'Quality'; for (const [k] of NAV_INV) m[k] = 'Inventory'; for (const [k] of NAV_DISP) m[k] = 'Dispatch'; for (const [k] of NAV_PAY) m[k] = 'Payments'; return m; })();
const ROLE_NAME = { admin: 'Sales Manager · Admin', salesperson: 'Salesperson', design_engineer: 'Design Engineer', design_manager: 'Design Manager', production_manager: 'Production Manager', production_supervisor: 'Production Supervisor', production_operator: 'Production Operator', quality: 'Quality Inspector', quality_manager: 'Quality Manager', management: 'Management', inventory_manager: 'Inventory Manager', purchase_executive: 'Purchase Executive', purchase_manager: 'Purchase Manager', dispatch_manager: 'Dispatch Manager', dispatch_executive: 'Dispatch Executive', packing_supervisor: 'Packing Supervisor', accounts_executive: 'Accounts Executive', accounts_manager: 'Accounts Manager', sales_manager: 'Sales Manager', closure_approver: 'Closure Approver' };
const isProdRole = (u) => /^production/.test(u?.role || '');
const isQualRole = (u) => /^quality|^management/.test(u?.role || '');
const isDesignRole = (u) => ['design_engineer', 'design_manager'].includes(u?.role);
const isInvRole = (u) => ['inventory_manager', 'purchase_executive', 'purchase_manager'].includes(u?.role);
const isDispRole = (u) => ['dispatch_manager', 'dispatch_executive', 'packing_supervisor'].includes(u?.role);
const isPayRole = (u) => ['accounts_executive', 'accounts_manager', 'sales_manager', 'closure_approver'].includes(u?.role);

function renderShell() {
  const u = state.user;
  const role = ROLE_NAME[u.role] || u.role;
  const navOf = (list) => list.filter((n) => n[0] !== 'latency' || u.role === 'admin').map((n) => (n[0] === '-'
    ? `<div class="nav-sep"></div><div class="nav-section">${n[1]}</div>`
    : `<a href="#/${n[0]}" data-nav="${n[0]}">${icon(n[2])}<span>${n[1]}</span><span class="badge hidden" data-badge="${n[0]}"></span></a>`)).join('');
  const navHtml = `<div class="mod-switch seven"><a href="#/dashboard" data-mod="sales">Sales</a><a href="#/d-dashboard" data-mod="design">Design</a><a href="#/p-dashboard" data-mod="production">Production</a><a href="#/q-dashboard" data-mod="quality">Quality</a><a href="#/i-dashboard" data-mod="inventory">Inventory</a><a href="#/x-dashboard" data-mod="dispatch">Dispatch</a><a href="#/f-dashboard" data-mod="payments">Payments</a></div><div data-module="sales">${navOf(NAV_SALES)}</div><div data-module="design" class="hidden">${navOf(NAV_DESIGN)}</div><div data-module="production" class="hidden">${navOf(NAV_PROD)}</div><div data-module="quality" class="hidden">${navOf(NAV_QUAL)}</div><div data-module="inventory" class="hidden">${navOf(NAV_INV)}</div><div data-module="dispatch" class="hidden">${navOf(NAV_DISP)}</div><div data-module="payments" class="hidden">${navOf(NAV_PAY)}</div>`;
  $('#app').innerHTML = `
  <div class="shell">
    <aside class="sidebar">
      <a class="brand" href="#/dashboard"><img class="brand-mark-img" src="/logo-mark-light.png" alt=""><div><div class="brand-name">Shivam Cast Products</div><div class="brand-sub">Manufacturers &amp; Engineers</div></div></a>
      <nav class="nav">${navHtml}</nav>
      <div class="sidebar-foot" id="me-btn"><span class="me-av">${esc(initials(u.name).slice(0, 1))}</span><div class="me-txt"><div class="who">${esc(u.name.replace(/ –.*$/, ''))}</div><div class="role">${role}</div></div><svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>
        <div class="me-menu hidden" id="me-menu"><div class="xs muted" style="padding:8px 12px">${esc(u.email)}</div><button id="chpw">${icon('edit')} Change password</button><button id="logout">${icon('logout')} Sign out</button></div></div>
    </aside>
    <div class="main">
      <header class="topbar">
        <nav class="crumbs" id="crumbs"></nav>
        <span class="spacer"></span>
        <button class="tb-btn" id="search-btn" title="Search">${icon('search')}</button>
        <div style="position:relative"><button class="tb-btn" id="bell" title="Notifications">${icon('bell')}<span class="reddot hidden" id="pip"></span></button><div id="notif"></div></div>
        <span class="tb-av" title="${esc(state.meta.companyName)}">${esc((state.meta.companyName || 'S')[0])}</span>
      </header>
      ${state.meta?.demoWorkspace ? `<div class="demo-bar">${icon('info')}<span><strong>DEMO WORKSPACE</strong> – sample data for presentations. Your real data is untouched and is not shown here.</span><span class="spacer"></span>${u.role === 'admin' ? `<button class="btn sm" id="demo-exit">Exit demo</button>` : ''}</div>` : ''}
      <main class="content" id="view"></main>
    </div>
  </div>`;
  if ($('#demo-exit')) $('#demo-exit').onclick = async () => { await tryAct(() => api('demo/workspace', { method: 'POST', body: { on: false } })); location.hash = '#/settings'; location.reload(); };
  $('#me-btn').onclick = (e) => { if (!e.target.closest('#me-menu')) $('#me-menu').classList.toggle('hidden'); };
  $('#chpw').onclick = () => renderChangePassword(false);
  $('#logout').onclick = async () => { await api('logout', { method: 'POST' }); state.user = null; state.es?.close(); renderLogin(); };
  $('#bell').onclick = toggleNotifs;
  $('#search-btn').onclick = globalSearch;
  connectStream();
  refreshBadges();
}

async function globalSearch() {
  const m = modal({ title: 'Search', body: `<div class="search-box">${icon('search')}<input class="input" id="gs" placeholder="Search enquiries, leads, companies, contacts…"></div><div id="gs-out" style="margin-top:12px"></div>` });
  const inp = $('#gs', m.el);
  inp.focus();
  let t;
  inp.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
    const q = inp.value.trim();
    if (q.length < 2) { $('#gs-out', m.el).innerHTML = ''; return; }
    const [enq, leads] = await Promise.all([api(`enquiries?q=${encodeURIComponent(q)}`), api(`crm/leads?q=${encodeURIComponent(q)}`)]);
    const row = (href, a, b, c) => `<a class="gs-row" href="${href}"><span class="mono xs muted">${esc(a)}</span><strong>${esc(b)}</strong><span class="muted small">${esc(c)}</span></a>`;
    $('#gs-out', m.el).innerHTML = ((leads.length ? `<div class="gs-h">Leads</div>${leads.slice(0, 6).map((l) => row(`#/crm/${l.id}`, l.id, l.account, `${l.title} · ${l.stage}`)).join('')}` : '') + (enq.length ? `<div class="gs-h">Enquiries</div>${enq.slice(0, 6).map((e) => row(`#/enquiries/${e.id}`, e.id, e.company || e.customer || e.email, `${e.industry} · ${e.status}`)).join('')}` : '')) || '<div class="muted small">No matches.</div>';
    $$('.gs-row', m.el).forEach((a) => a.addEventListener('click', m.close));
  }, 200); };
}

async function refreshBadges() {
  try {
    const [d, n, emails] = await Promise.all([api('dashboard'), api('notifications'), api('emails')]);
    const set = (k, v) => { const b = $(`[data-badge="${k}"]`); if (!b) return; b.textContent = v; b.classList.toggle('hidden', !v); };
    set('inbox', emails.filter((e) => ['Needs Review', 'Error', 'New', 'Processing'].includes(e.state)).length);
    set('enquiries', d.kpis.pendingReview);
    set('approvals', d.kpis.pendingApprovals);
    api('design/dashboard').then((dd) => { set('d-approvals', dd.kpis.pendingApprovals); set('d-projects', dd.kpis.awaitingReview); }).catch(() => {});
    api('quality/dashboard').then((qd) => { set('q-dimensional', qd.kpis.pendingApproval); set('q-mtc', qd.kpis.missingMtc); }).catch(() => {});
    api('production/dashboard').then((pd) => { set('p-jobs', pd.kpis.delayed); set('p-materials', pd.awaitingMaterial.length); }).catch(() => {});
    $('#pip').classList.toggle('hidden', !n.some((x) => !x.read));
  } catch {}
}

async function toggleNotifs() {
  const box = $('#notif');
  if (state.notifOpen) { box.innerHTML = ''; state.notifOpen = false; return; }
  state.notifOpen = true;
  const list = await api('notifications');
  box.innerHTML = `<div class="dropdown"><div class="row" style="padding:10px 14px;border-bottom:1px solid var(--grey-100)"><strong>Notifications</strong><span class="spacer"></span><button class="btn ghost sm" id="mark-read">Mark all read</button></div>
    ${list.length ? list.map((n) => `<div class="item ${n.read ? '' : 'unread'}" data-go="${esc(n.enquiryId)}"><div>${esc(n.message)}</div><div class="xs muted">${state.user.role === 'admin' && n.salesperson ? esc(n.salesperson) + ' · ' : ''}${ago(n.at)}</div></div>`).join('') : empty('No notifications', 'bell')}</div>`;
  $('#mark-read').onclick = async (e) => { e.stopPropagation(); await api('notifications', { method: 'POST' }); refreshBadges(); toggleNotifs(); };
  $$('[data-go]', box).forEach((el) => (el.onclick = () => { location.hash = `#/enquiries/${el.dataset.go}`; box.innerHTML = ''; state.notifOpen = false; }));
}

function connectStream() {
  state.es?.close();
  const es = new EventSource('/api/stream');
  state.es = es;
  let t;
  const soft = () => { clearTimeout(t); t = setTimeout(() => { refreshBadges(); state.onLive?.(); }, 400); };
  es.addEventListener('log', (e) => { const entry = JSON.parse(e.data); state.onLog?.(entry); soft(); });
  es.addEventListener('refresh', soft);
  es.addEventListener('notify', soft);
}


// ======================================================================
// Users & Access (administrator) – one place for every module's accounts
// ======================================================================
async function viewUsers(view) {
  if (state.user.role !== 'admin') { view.innerHTML = `<div class="banner amber">${icon('info')}<div>Only an administrator can manage users.</div></div>`; return; }
  const [users, roles, sec, sps] = await Promise.all([api('users'), api('users/roles'), api('users/security-log'), api('salespersons')]);
  const dt = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  view.innerHTML = `<div class="page-head"><div><h2>Users &amp; Access</h2><p>Every account across all seven modules. New and reset passwords are temporary – the person must choose their own at first sign-in. Disabled people can't sign in and are signed out immediately.</p></div><span class="spacer"></span><button class="btn black lg" id="add">${icon('plus')} Add user</button></div>
  <div class="card"><div class="card-body flush"><div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th>Role</th><th>Last sign-in</th><th>Sessions</th><th>Status</th><th></th></tr></thead><tbody>
  ${users.map((u) => `<tr><td><div class="primary-text">${esc(u.name)}</div><div class="sub">${esc(u.email)}</div></td><td><select class="input sm" data-role="${u.id}" style="width:auto">${Object.entries(roles).map(([k, l]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td><td class="small">${dt(u.lastLoginAt)}</td><td class="small">${u.activeSessions}</td><td>${u.disabled ? pill('Disabled', 'red') : u.mustChangePassword ? pill('Temporary password', 'amber') : pill('Active', 'green')}</td><td class="nowrap"><button class="btn sm" data-reset="${u.id}">Reset password</button> <button class="btn sm ${u.disabled ? '' : 'danger'}" data-dis="${u.id}" ${u.id === state.user.id ? 'disabled' : ''}>${u.disabled ? 'Enable' : 'Disable'}</button></td></tr>`).join('')}</tbody></table></div></div></div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Sign-in &amp; security activity</h3><span class="xs muted">latest 50</span></div><div class="card-body flush"><table class="t"><tbody>${sec.slice(0, 50).map((e) => `<tr><td class="nowrap small">${dt(e.at)}</td><td class="mono xs">${esc(e.action)}</td><td class="small">${esc(e.detail)}</td><td class="xs muted">${esc(e.ip)}</td></tr>`).join('') || `<tr><td class="small muted">Nothing yet.</td></tr>`}</tbody></table></div></div>`;
  $$('[data-role]', view).forEach((sel) => (sel.onchange = async () => { try { await tryAct(() => api(`users/${sel.dataset.role}`, { method: 'PATCH', body: { role: sel.value } }), 'Role updated'); } catch { /* error toast shown */ } router(); }));
  $$('[data-dis]', view).forEach((b) => (b.onclick = async () => { const u = users.find((x) => x.id === b.dataset.dis); if (!u.disabled && !(await confirmBox(`Disable ${u.name}?`, 'They are signed out immediately and cannot sign in until re-enabled. Their records stay.', 'Disable', true))) return; try { await tryAct(() => api(`users/${u.id}`, { method: 'PATCH', body: { disabled: !u.disabled } }), u.disabled ? 'Enabled' : 'Disabled'); } catch { /* shown */ } router(); }));
  const pwModal = (title, okLabel, extra, fn) => {
    const m = modal({ title, body: `${extra}<label class="f">Temporary password</label><input class="input mono" id="tp" autocomplete="off"><div class="hint">10+ characters, letters and numbers. Share it with the person privately; they must change it at first sign-in.</div>`, foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn black" id="ok">${okLabel}</button>` });
    $('#ok', m.el).onclick = async () => { try { await tryAct(() => fn(m.el), 'Done'); m.close(); router(); } catch { /* error toast shown */ } };
  };
  $$('[data-reset]', view).forEach((b) => (b.onclick = () => { const u = users.find((x) => x.id === b.dataset.reset); pwModal(`Reset password – ${u.name}`, 'Reset', `<p class="small" style="margin-top:0">All of ${esc(u.name)}'s sessions are signed out.</p>`, (el) => api(`users/${u.id}/reset-password`, { body: { password: $('#tp', el).value } })); }));
  $('#add').onclick = () => pwModal('Add user', 'Create user', `<div class="form-grid"><div><label class="f">Name</label><input class="input" id="un"></div><div><label class="f">Email</label><input class="input" id="ue" type="email"></div><div><label class="f">Role</label><select class="input" id="ur">${Object.entries(roles).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div><div><label class="f">Salesperson record (salesperson role only)</label><select class="input" id="us"><option value="">—</option>${sps.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div></div><div style="height:8px"></div>`, (el) => api('users', { body: { name: $('#un', el).value, email: $('#ue', el).value, role: $('#ur', el).value, salespersonId: $('#us', el).value || undefined, password: $('#tp', el).value } }));
}

// ---------- router ----------
const routes = {
  dashboard: viewDashboard, inbox: viewInbox, enquiries: viewEnquiries, assignments: viewAssignments, approvals: viewApprovals,
  salespersons: viewSalespersons, routing: viewRouting, templates: viewTemplates, logs: viewLogs, settings: viewSettings, latency: viewLatency, users: viewUsers, architecture: viewArchitecture, crm: viewCrm, accounts: viewAccounts, tasks: viewTasks,
  ...DESIGN.routes,
  ...PROD.routes,
  ...QUAL.routes,
  ...INV.routes,
  ...DISP.routes,
  ...PAY.routes,
};
async function router() {
  if (!state.user) return;
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  const [name, id] = path.split('/');
  const key = routes[name] ? name : isQualRole(state.user) ? 'q-dashboard' : isProdRole(state.user) ? 'p-dashboard' : isDesignRole(state.user) ? 'd-dashboard' : isInvRole(state.user) ? 'i-dashboard' : isDispRole(state.user) ? 'x-dashboard' : isPayRole(state.user) ? 'f-dashboard' : 'dashboard';
  state.module = key.startsWith('d-') ? 'design' : key.startsWith('p-') ? 'production' : key.startsWith('q-') ? 'quality' : key.startsWith('i-') ? 'inventory' : key.startsWith('x-') ? 'dispatch' : key.startsWith('f-') ? 'payments' : 'sales';
  $$('[data-module]').forEach((m) => m.classList.toggle('hidden', m.dataset.module !== state.module));
  $$('[data-mod]').forEach((m) => m.classList.toggle('on', m.dataset.mod === state.module));
  state.onLog = null;
  state.onLive = null;
  closeDrawer();
  $('#modal-root').innerHTML = '';
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === key));
  $('#crumbs').innerHTML = `<span>${esc(SECTION[key])}</span><span class="sep">/</span>${id ? `<a href="#/${key}">${esc(TITLES[key])}</a><span class="sep">/</span><strong>${esc(decodeURIComponent(id))}</strong>` : `<strong>${esc(TITLES[key])}</strong>`}`;
  const view = $('#view');
  view.scrollTop = 0;
  const pageT0 = performance.now();
  try {
    if (key === 'enquiries' && id) await viewEnquiryDetail(view, decodeURIComponent(id));
    else if (key === 'crm' && id) await viewLeadDetail(view, decodeURIComponent(id));
    else if (DESIGN.detail[key] && id) await DESIGN.detail[key](view, decodeURIComponent(id), new URLSearchParams(query || ''));
    else if (PROD.detail[key] && id) await PROD.detail[key](view, decodeURIComponent(id), new URLSearchParams(query || ''));
    else if (QUAL.detail[key] && id) await QUAL.detail[key](view, decodeURIComponent(id), new URLSearchParams(query || ''));
    else if (INV.detail[key] && id) await INV.detail[key](view, decodeURIComponent(id), new URLSearchParams(query || ''));
    else if (DISP.detail[key] && id) await DISP.detail[key](view, decodeURIComponent(id), new URLSearchParams(query || ''));
    else if (PAY.detail[key] && id) await PAY.detail[key](view, decodeURIComponent(id), new URLSearchParams(query || ''));
    else await routes[key](view, new URLSearchParams(query || ''), id);
  } catch (e) {
    if (e.message !== 'Signed out') view.innerHTML = `<div class="banner red">${icon('alert')}<div>${esc(e.message)}</div></div>`;
  }
  try { if (key !== 'latency') { LAT.pages.push(`${key}${id ? '/:id' : ''}:${Math.round(performance.now() - pageT0)}`); if (LAT.pages.length > 20) LAT.pages.shift(); } } catch { /* never affects the page */ }
}
window.addEventListener('hashchange', router);


// ======================================================================
// Latency (admin only) – read-only report of the tracker in lib/latency.js
// ======================================================================
async function viewLatency(view) {
  if (state.user.role !== 'admin') { view.innerHTML = `<div class="banner red">${icon('alert')}<div>Administrator access required</div></div>`; return; }
  const ms = (v) => (v === null || v === undefined ? '–' : `${v} ms`);
  const draw = async () => {
    const d = await api('latency/summary');
    const o = d.overall;
    const tbl = (head, rows) => `<div class="card"><div class="card-body flush"><div class="table-wrap"><table class="t"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${head.length}" class="muted">No data yet – use the app and come back.</td></tr>`}</tbody></table></div></div></div>`;
    view.innerHTML = `
    <div class="page-head"><div><h2>Latency</h2><p>Live view of the last ${d.sampleSize.calls.toLocaleString()} API calls and ${d.sampleSize.pages.toLocaleString()} page renders. Refreshes every 15 s. Admin only.</p></div><span class="spacer"></span>
      <a class="btn" href="/api/latency/csv?type=calls" download>Download calls CSV</a> <a class="btn" href="/api/latency/csv?type=pages" download>Download pages CSV</a></div>
    <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="kpi"><div class="k-label">Calls tracked</div><div class="k-val">${o.count.toLocaleString()}</div></div>
      <div class="kpi"><div class="k-label">Avg total round trip</div><div class="k-val">${ms(o.avgTotal)}</div><div class="k-sub">p95 ${ms(o.p95Total)}</div></div>
      <div class="kpi"><div class="k-label">Server time (handler)</div><div class="k-val">${ms(o.avgDb)}</div><div class="k-sub">p95 ${ms(o.p95Db)}</div></div>
      <div class="kpi"><div class="k-label">Network (total − server)</div><div class="k-val">${ms(o.avgNet)}</div></div>
    </div>
    <h3 style="margin:18px 0 8px">By region</h3>
    ${tbl(['Region', 'Calls', 'Avg total', 'p95 total', 'Avg server', 'Avg network'], d.regions.map((r) => `<tr><td class="mono">${esc(r.region)}</td><td>${r.count}</td><td>${ms(r.avgTotal)}</td><td>${ms(r.p95Total)}</td><td>${ms(r.avgDb)}</td><td>${ms(r.avgNet)}</td></tr>`).join(''))}
    <h3 style="margin:18px 0 8px">Slowest endpoints by total time spent</h3>
    ${tbl(['Endpoint', 'Calls', 'Avg total', 'p95 total', 'Avg server', 'Avg network', 'Avg rows', 'Avg bytes', 'Time spent'], d.ops.map((r) => `<tr><td class="mono small">${esc(r.op)}</td><td>${r.count}</td><td>${ms(r.avgTotal)}</td><td>${ms(r.p95Total)}</td><td>${ms(r.avgDb)}</td><td>${ms(r.avgNet)}</td><td>${r.avgRows ?? '–'}</td><td>${r.avgBytes.toLocaleString()}</td><td>${ms(r.sumTotal)}</td></tr>`).join(''))}
    <h3 style="margin:18px 0 8px">Slowest pages (time to render, including its data calls)</h3>
    ${tbl(['Page', 'Views', 'Avg', 'p95', 'Max'], d.pages.map((r) => `<tr><td class="mono small">${esc(r.path)}</td><td>${r.count}</td><td>${ms(r.avg)}</td><td>${ms(r.p95)}</td><td>${ms(r.max)}</td></tr>`).join(''))}
    <h3 style="margin:18px 0 8px">Latest calls</h3>
    ${tbl(['Time', 'Region', 'Endpoint', 'Server', 'Total', 'Network', 'Rows', 'Bytes'], d.latest.map((c) => `<tr><td class="small">${new Date(c.at).toLocaleTimeString()}</td><td class="mono small">${esc(c.region)}</td><td class="mono small">${esc(c.op)}</td><td>${ms(c.dbMs)}</td><td>${ms(c.clientMs)}</td><td>${c.clientMs === null ? '–' : ms(Math.max(0, Math.round((c.clientMs - c.dbMs) * 10) / 10))}</td><td>${c.rows}</td><td>${c.bytes.toLocaleString()}</td></tr>`).join(''))}`;
  };
  await draw();
  clearInterval(state.latTimer);
  state.latTimer = setInterval(() => { if (location.hash.startsWith('#/latency') && document.body.contains(view)) draw().catch(() => {}); else clearInterval(state.latTimer); }, 15000);
}

// ======================================================================
// Dashboard
// ======================================================================
const LOG_ICON = (l) => (l.level === 'error' ? ['error', 'x'] : l.level === 'warn' ? ['warn', 'alert'] : l.actor !== 'AI' && l.actor !== 'System' ? ['user', 'user'] : ['', l.event.startsWith('crm') ? 'crm' : l.event.startsWith('email') || l.event.startsWith('draft') ? 'mail' : 'cpu']);
const feedItem = (l, fresh) => { const [cls, ic] = LOG_ICON(l); return `<li class="${fresh ? 'fresh' : ''}"><span class="ic ${cls}">${icon(ic)}</span><div><div class="msg">${esc(l.message)}</div><div class="meta">${ago(l.at)} · ${esc(l.actor)}${l.enquiryId ? ` · <a href="#/enquiries/${esc(l.enquiryId)}">${esc(l.enquiryId)}</a>` : ''}</div></div></li>`; };

function enquiryTable(rows, { compact = false } = {}) {
  if (!rows.length) return empty('No enquiries match.', 'enq');
  return `<div class="table-wrap"><table class="t"><thead><tr><th>Enquiry ID</th><th>Customer</th>${compact ? '' : '<th>Company</th>'}<th>Industry</th><th>Product</th><th>Assigned to</th><th>Received</th><th>Status</th></tr></thead><tbody>
  ${rows.map((r) => `<tr class="click" data-enq="${esc(r.id)}">
    <td class="nowrap"><span class="mono">${esc(r.id)}</span>${r.possibleDuplicateOf ? ' <span class="pill grey xs" title="Possible duplicate">dup?</span>' : ''}</td>
    <td><div class="primary-text">${esc(r.customer || r.email)}</div>${compact ? `<div class="sub">${esc(r.company)}</div>` : ''}</td>
    ${compact ? '' : `<td>${esc(r.company || '—')}</td>`}
    <td class="nowrap">${esc(r.industry)}</td>
    <td><div>${esc(r.product)}</div>${r.quantity ? `<div class="sub">${esc(r.quantity)}</div>` : ''}</td>
    <td class="nowrap">${r.salesperson ? esc(r.salesperson) : '<span class="pill amber">Unassigned</span>'}</td>
    <td class="nowrap num">${fmtShort(r.receivedAt)}</td>
    <td class="nowrap">${pill(r.status)}${r.pendingDrafts ? ` <span class="pill grey" title="Drafts awaiting approval">${r.pendingDrafts} draft${r.pendingDrafts > 1 ? 's' : ''}</span>` : ''}</td>
  </tr>`).join('')}</tbody></table></div>`;
}
const bindEnqRows = (el) => $$('[data-enq]', el).forEach((tr) => (tr.onclick = () => (location.hash = `#/enquiries/${tr.dataset.enq}`)));

async function viewDashboard(view) {
  const d = await api('dashboard');
  const k = d.kpis;
  const max = Math.max(1, ...d.industries.map((i) => i.count));
  const cards = [
    ['Total Enquiries Received', k.total, `${k.emailsReceived} emails monitored`, 'enq', '', '#/enquiries'],
    ['New Enquiries', k.new24h, 'Last 24 hours', 'inbox', '', '#/enquiries'],
    ['Automatically Assigned', k.autoAssigned, `${k.total ? Math.round((k.autoAssigned / k.total) * 100) : 0}% routed by rules`, 'route', 'ok', '#/assignments'],
    ['Pending Salesperson Review', k.pendingReview, `${k.manualReview} in manual review`, 'assign', k.manualReview ? 'warn' : '', '#/enquiries?status=Manual%20Review'],
    ['Pending Email Approvals', k.pendingApprovals, 'Drafts awaiting sign-off', 'approve', k.pendingApprovals ? 'warn' : '', '#/approvals'],
    ['Registered in CRM', k.crmRegistered, state.meta.integrations.zoho.configured ? 'Built-in CRM + Zoho sync' : 'Leads in built-in CRM', 'crm', 'ok', '#/crm'],
  ];
  view.innerHTML = `
  <div class="page-head"><div><h2>Sales enquiry overview</h2><p>Live view of the email-to-CRM pipeline. ${state.user.salespersonId && d.mine != null ? `<strong>${d.mine}</strong> enquiries are waiting for you.` : ''}</p></div><span class="spacer"></span>
    <a class="btn" href="#/inbox">${icon('inbox')} Email inbox</a><a class="btn primary" href="#/approvals">${icon('approve')} Review approvals</a></div>
  <div class="kpis">${cards.map(([l, v, s, ic, cls, href]) => `<div class="kpi ${cls}" data-href="${href}"><div class="k-ico">${icon(ic)}</div><div class="k-label">${l}</div><div class="k-val">${v}</div><div class="k-sub">${s}</div></div>`).join('')}</div>
  <div class="grid g-dash">
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Recent enquiries</h3><span class="spacer"></span><a class="small" href="#/enquiries">View all →</a></div><div class="card-body flush" id="recent">${enquiryTable(d.recent, { compact: true })}</div></div>
      <div class="card"><div class="card-head"><h3>Industry-wise enquiries</h3><span class="spacer"></span><span class="xs muted">Configurable segments</span></div>
        <div class="hbars">${d.industries.map((i) => `<div class="hbar ${['Unknown', 'Other'].includes(i.name) ? 'unk' : ''}" data-ind="${esc(i.name)}"><span class="lbl">${esc(i.name)}</span><span class="track"><span class="fill" style="width:${(i.count / max) * 100}%"></span></span><span class="v">${i.count}</span></div>`).join('')}</div></div>
    </div>
    <div class="card" style="align-self:start"><div class="card-head"><h3>AI automation activity</h3><span class="spacer"></span><span class="live">Live</span></div>
      <ul class="feed" id="feed" style="max-height:690px;overflow-y:auto">${d.activity.map((l) => feedItem(l)).join('')}</ul></div>
  </div>`;
  $$('[data-href]', view).forEach((c) => (c.onclick = () => (location.hash = c.dataset.href)));
  $$('[data-ind]', view).forEach((c) => (c.onclick = () => (location.hash = `#/enquiries?industry=${encodeURIComponent(c.dataset.ind)}`)));
  bindEnqRows(view);
  state.onLog = (l) => { const f = $('#feed'); if (f) { f.insertAdjacentHTML('afterbegin', feedItem(l, true)); while (f.children.length > 60) f.lastChild.remove(); } };
  state.onLive = async () => {
    const nd = await api('dashboard');
    $$('.kpi .k-val', view).forEach((el, i) => (el.textContent = [nd.kpis.total, nd.kpis.new24h, nd.kpis.autoAssigned, nd.kpis.pendingReview, nd.kpis.pendingApprovals, nd.kpis.crmRegistered][i]));
    const r = $('#recent'); if (r) { r.innerHTML = enquiryTable(nd.recent, { compact: true }); bindEnqRows(r); }
  };
}

// ======================================================================
// Email Inbox
// ======================================================================
async function viewInbox(view, q) {
  const tab = q.get('state') || '';
  const [emails, settings] = await Promise.all([api('emails'), api('settings')]);
  const ig = settings.integrations;
  const counts = emails.reduce((a, e) => ((a[e.state] = (a[e.state] || 0) + 1), a), {});
  const tabs = [['', 'All', emails.length], ['Converted', 'Enquiries', counts.Converted], ['Linked', 'Thread replies', counts.Linked], ['Needs Review', 'Needs review', counts['Needs Review']], ['Ignored', 'Ignored', counts.Ignored], ['Error', 'Errors', counts.Error]];
  const list = emails.filter((e) => !tab || e.state === tab);
  view.innerHTML = `
  <div class="page-head"><div><h2>Email inbox</h2><p>${ig.gmail.connected ? `Monitoring <strong>${esc(ig.gmail.email)}</strong> · last sync ${ig.gmail.lastSyncAt ? ago(ig.gmail.lastSyncAt) : 'never'} · ${ig.gmail.pushConfigured ? 'push notifications + ' : ''}sync every ${settings.syncIntervalMin} min` : ig.demoMode ? 'Demo inbox – connect Gmail in Settings to monitor the real company mailbox.' : 'Gmail is not connected.'} Only emails after ${fmtDate(settings.monitoringStartDate)} are processed${settings.historicalImport ? ' (historical import ON)' : ''}.</p></div><span class="spacer"></span>
    ${ig.gmail.connected ? `<button class="btn" id="sync">${icon('refresh')} Sync now</button>` : ''}
    <button class="btn primary" id="simulate">${icon('plus')} Simulate incoming email</button></div>
  <div class="tabs">${tabs.map(([k, l, n]) => `<button class="${k === tab ? 'active' : ''}" data-tab="${k}">${l}<span class="n">${n || 0}</span></button>`).join('')}</div>
  <div class="card"><div class="card-body flush">${list.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>From</th><th>Subject</th><th>Received</th><th>AI classification</th><th>Confidence</th><th>Result</th></tr></thead><tbody>
  ${list.map((e) => `<tr class="click" data-email="${e.id}">
    <td><div class="primary-text">${esc(e.from.name || e.from.email)}</div><div class="sub">${esc(e.from.email)}</div></td>
    <td style="max-width:420px"><div class="primary-text">${esc(e.subject)} ${e.attachments ? `<span class="muted" title="${e.attachments} attachment(s)">📎${e.attachments}</span>` : ''}</div><div class="sub" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(e.snippet)}</div></td>
    <td class="nowrap num">${fmtShort(e.receivedAt)}</td>
    <td class="nowrap">${e.classification ? esc(e.classification.category) : '<span class="muted">Pending…</span>'}</td>
    <td>${conf(e.classification?.confidence)}</td>
    <td class="nowrap">${pill(e.state)}${e.enquiryId ? ` <a class="mono xs" href="#/enquiries/${e.enquiryId}">${e.enquiryId}</a>` : ''}</td></tr>`).join('')}</tbody></table></div>` : empty('No emails in this view.')}</div></div>`;
  $$('[data-tab]', view).forEach((b) => (b.onclick = () => (location.hash = `#/inbox${b.dataset.tab ? '?state=' + encodeURIComponent(b.dataset.tab) : ''}`)));
  $$('[data-email]', view).forEach((tr) => (tr.onclick = () => openEmail(tr.dataset.email)));
  $('#simulate').onclick = simulateEmail;
  if ($('#sync')) $('#sync').onclick = async () => { const r = await tryAct(() => api('gmail/sync', { method: 'POST' })); toast(`Sync complete – ${r.count ?? 0} new email(s)`); router(); };
  state.onLive = () => router();
}

async function openEmail(id) {
  const e = await api(`emails/${id}`);
  const c = e.classification;
  const d = drawer(`<div class="drawer-head"><div><div class="xs muted">${esc(e.source === 'gmail' ? 'Gmail' : e.source === 'demo' ? 'Demo inbox' : 'Manual test')} · ${fmtDate(e.receivedAt)}</div><strong>${esc(e.subject)}</strong></div><span class="spacer"></span><button class="icon-btn" data-close-drawer>${icon('x')}</button></div>
  <div class="drawer-body stack">
    ${c ? `<div class="banner ${c.confidence < 0.7 ? 'amber' : 'blue'}">${icon('cpu')}<div><strong>${esc(c.category)}</strong> · ${Math.round(c.confidence * 100)}% confidence · engine ${esc(c.engine)}<br>${esc(c.reason)}</div></div>` : ''}
    <div class="email-box"><div class="email-meta"><div><strong>${esc(e.from.name)}</strong> &lt;${esc(e.from.email)}&gt;</div><div class="muted">To: ${esc(e.to)} · Thread ${esc(e.gmailThreadId)}${e.gmailMessageId ? ` · Msg ${esc(e.gmailMessageId)}` : ''}</div></div><div class="email-body">${esc(e.body)}</div></div>
    ${e.attachments.length ? `<div><label class="f">Attachments</label>${attList(e.attachments)}</div>` : ''}
    <div class="row wrap">${pill(e.state)}<span class="spacer"></span>
      ${e.enquiryId ? `<a class="btn primary" href="#/enquiries/${e.enquiryId}">Open ${esc(e.enquiryId)}</a>` : `<button class="btn" data-a="reprocess">${icon('refresh')} Re-run AI</button><button class="btn primary" data-a="convert">${icon('plus')} Convert to enquiry</button>${e.state !== 'Ignored' ? `<button class="btn danger" data-a="ignore">${icon('ban')} Mark irrelevant</button>` : ''}`}
    </div>
  </div>`);
  $$('[data-a]', d).forEach((b) => (b.onclick = async () => {
    const r = await tryAct(() => api(`emails/${id}/${b.dataset.a}`, { method: 'POST' }), b.dataset.a === 'convert' ? 'Enquiry created' : 'Done');
    closeDrawer();
    if (r?.enquiryId) location.hash = `#/enquiries/${r.enquiryId}`; else router();
  }));
}

async function simulateEmail() {
  const samples = await api('emails/samples');
  const m = modal({
    title: 'Simulate an incoming customer email',
    wide: true,
    body: `<p class="muted" style="margin-top:0">Injects an email into the pipeline exactly as if it arrived in the monitored Gmail inbox. Useful for demos and testing routing rules.</p>
    <div class="tabs"><button class="active" data-st="sample">Use a sample</button><button data-st="compose">Compose</button></div>
    <div data-pane="sample"><div class="stack">${samples.map((s) => `<label class="row" style="padding:9px 12px;border:1px solid var(--grey-200);border-radius:7px;cursor:pointer"><input type="radio" name="sample" value="${s.id}"><div><div class="primary-text" style="font-weight:600">${esc(s.subject)}</div><div class="xs muted">${esc(s.from.name)} &lt;${esc(s.from.email)}&gt;</div></div></label>`).join('')}</div></div>
    <div data-pane="compose" class="hidden"><div class="form-grid">
      <div><label class="f">Sender name</label><input class="input" id="s-name" placeholder="e.g. Rohan Gupta"></div>
      <div><label class="f">Sender email *</label><input class="input" id="s-email" placeholder="rohan@customer.com"></div>
      <div class="full"><label class="f">Subject *</label><input class="input" id="s-subj" placeholder="Enquiry for expansion bellows"></div>
      <div class="full"><label class="f">Body</label><textarea class="input" id="s-body" rows="9" placeholder="Paste the customer email, including signature…"></textarea></div>
      <div class="full"><label class="f">Attachments (PDF, DOCX, XLSX, JPG, PNG, CAD)</label><input type="file" id="s-files" multiple></div>
    </div></div>`,
    foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="s-go">${icon('send')} Inject email</button>`,
  });
  let mode = 'sample';
  $$('[data-st]', m.el).forEach((b) => (b.onclick = () => { mode = b.dataset.st; $$('[data-st]', m.el).forEach((x) => x.classList.toggle('active', x === b)); $$('[data-pane]', m.el).forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== mode)); }));
  $('#s-go', m.el).onclick = async () => {
    let payload;
    if (mode === 'sample') {
      const v = $('input[name=sample]:checked', m.el)?.value;
      if (!v) return toast('Choose a sample email', true);
      payload = { sampleId: v };
    } else {
      const files = [...$('#s-files', m.el).files];
      const attachments = await Promise.all(files.map((f) => new Promise((res) => { const r = new FileReader(); r.onload = () => res({ filename: f.name, mimeType: f.type || 'application/octet-stream', data: String(r.result).split(',')[1] }); r.readAsDataURL(f); })));
      payload = { fromName: $('#s-name', m.el).value, fromEmail: $('#s-email', m.el).value, subject: $('#s-subj', m.el).value, body: $('#s-body', m.el).value, attachments };
    }
    await tryAct(() => api('emails/simulate', { body: payload }), 'Email received – AI pipeline running');
    m.close();
    location.hash = '#/dashboard';
  };
}

const attList = (atts) => `<div class="att-list">${atts.map((a) => {
  const ext = (a.filename.split('.').pop() || '').toUpperCase().slice(0, 4);
  const viewable = /^(application\/pdf|image\/(png|jpeg))$/.test(a.mimeType);
  return `<div class="att"><div class="ext ${a.kind}">${esc(ext)}</div><div><div class="name">${esc(a.filename)}</div><div class="xs muted">${(a.size / 1024).toFixed(1)} KB · ${pill(a.status)} ${esc(a.notes || '')}</div>${a.aiFinding ? `<div class="xs" style="margin-top:3px">AI: ${esc(a.aiFinding)}</div>` : ''}</div>
    <div class="row">${viewable ? `<a class="btn sm" target="_blank" rel="noopener" href="/api/attachments/${a.id}">${icon('eye')} Preview</a>` : a.textPreview ? `<button class="btn sm" data-text="${a.id}">${icon('eye')} Text</button>` : ''}<a class="btn sm" href="/api/attachments/${a.id}?download=1">${icon('dl')}</a></div></div>`;
}).join('')}</div>`;

// ======================================================================
// Enquiries
// ======================================================================
async function viewEnquiries(view, q) {
  const [rows, sps, inds] = await Promise.all([api(`enquiries?${q}`), api('salespersons'), api('industries')]);
  const opt = (v, l, sel) => `<option value="${esc(v)}" ${sel === v ? 'selected' : ''}>${esc(l)}</option>`;
  view.innerHTML = `
  <div class="page-head"><div><h2>Enquiries</h2><p>${rows.length} enquir${rows.length === 1 ? 'y' : 'ies'} · every genuine customer enquiry detected by the AI pipeline.</p></div></div>
  <div class="toolbar">
    <input class="input" id="f-q" placeholder="Search ID, customer, company, product…" value="${esc(q.get('q') || '')}" style="min-width:280px">
    <select class="input" id="f-status"><option value="">All statuses</option>${state.meta.statuses.map((s) => opt(s, s, q.get('status'))).join('')}</select>
    <select class="input" id="f-ind"><option value="">All industries</option>${inds.map((i) => opt(i.name, i.name, q.get('industry'))).join('')}</select>
    <select class="input" id="f-sp"><option value="">All salespeople</option>${state.user.salespersonId ? opt('me', 'Assigned to me', q.get('salesperson')) : ''}${opt('unassigned', 'Unassigned', q.get('salesperson'))}${sps.map((s) => opt(s.id, s.name, q.get('salesperson'))).join('')}</select>
    ${[...q.keys()].length ? '<button class="btn ghost" id="f-clear">Clear filters</button>' : ''}
  </div>
  <div class="card"><div class="card-body flush">${enquiryTable(rows)}</div></div>`;
  const apply = () => {
    const p = new URLSearchParams();
    [['q', '#f-q'], ['status', '#f-status'], ['industry', '#f-ind'], ['salesperson', '#f-sp']].forEach(([k, s]) => { const v = $(s).value; if (v) p.set(k, v); });
    location.hash = `#/enquiries${p.toString() ? '?' + p : ''}`;
  };
  ['#f-status', '#f-ind', '#f-sp'].forEach((s) => ($(s).onchange = apply));
  $('#f-q').onkeydown = (e) => e.key === 'Enter' && apply();
  if ($('#f-clear')) $('#f-clear').onclick = () => (location.hash = '#/enquiries');
  bindEnqRows(view);
  state.onLive = () => router();
}

async function viewEnquiryDetail(view, id) {
  const [e, sps, reqs, inds] = await Promise.all([api(`enquiries/${encodeURIComponent(id)}`), api('salespersons'), api('required-fields'), api('industries')]);
  const required = new Set(reqs.filter((r) => r.required).map((r) => r.key));
  const f = e.fields;
  const val = (k) => (f[k] && f[k].status !== 'Missing' ? esc(f[k].value) : '<span class="muted">—</span>');
  const closed = ['Irrelevant', 'Duplicate'].includes(e.status);
  const pendingDrafts = e.drafts.filter((d) => d.status === 'Pending Approval');
  const can = e.canAct;
  const dis = can ? '' : 'disabled title="Only the assigned salesperson or an administrator can act"';

  const specRows = state.meta.fieldGroups.filter((g) => g.key !== 'customer').map((g) => `<tr><td colspan="5" class="spec-group">${esc(g.label)}</td></tr>` + g.fields.map(([k, label]) => {
    const x = f[k] || { status: 'Missing', confidence: 0, source: 'not_found', value: '' };
    return `<tr class="${x.status === 'Missing' ? 'missing' : ''} ${required.has(k) ? 'req' : ''}"><td class="lbl">${esc(label)}</td><td class="val">${x.status === 'Missing' ? 'Not mentioned' : esc(x.value)}</td><td class="src nowrap">${esc(SRC[x.source] || x.source)}</td><td>${x.status === 'Missing' ? '' : conf(x.confidence)}</td><td class="nowrap">${pill(x.status)}</td></tr>`;
  }).join('')).join('');

  view.innerHTML = `
  <div class="row small" style="margin-bottom:10px"><a href="#/enquiries">← All enquiries</a></div>
  <div class="enq-head">
    <div class="row"><span class="id">${esc(e.id)}</span>${pill(e.status)}${e.crm?.status === 'Created' ? `<a href="${esc(e.crm.url)}">${pill(`CRM lead ${e.crm.leadId}`, 'green')}</a>` : pill(`CRM: ${e.crm?.status || 'Not Created'}`)}<span class="spacer"></span><span class="xs muted">Received ${fmtDate(e.receivedAt)} · engine ${esc(e.engine)}</span></div>
    <h2>${esc(f.company_name?.value || f.customer_name?.value || f.email?.value)}</h2>
    <div class="muted">${esc(e.summary)}</div>
    <div class="actions">
      <button class="btn primary" data-act="approve" ${dis} ${closed || e.status === 'Approved' ? 'disabled' : ''}>${icon('check')} Approve Enquiry</button>
      <button class="btn" data-act="reassign" ${dis}>${icon('assign')} ${e.assignedTo ? 'Reassign Salesperson' : 'Assign Salesperson'}</button>
      <button class="btn" data-act="acknowledgement" ${dis} ${closed ? 'disabled' : ''}>${icon('mail')} Generate Acknowledgement</button>
      <button class="btn" data-act="clarification" ${dis} ${closed ? 'disabled' : ''}>${icon('edit')} Request Technical Clarification</button>
      <button class="btn danger" data-act="irrelevant" ${dis} ${closed ? 'disabled' : ''}>${icon('ban')} Mark as Irrelevant</button>
      <button class="btn" data-act="duplicate" ${dis} ${closed ? 'disabled' : ''}>${icon('copy')} Mark as Duplicate</button>
      ${e.crm?.status === 'Created' ? `<a class="btn" href="${esc(e.crm.url)}">${icon('crm')} Open CRM lead ${esc(e.crm.leadId)}</a>` : `<button class="btn" data-act="crm" ${dis}>${icon('crm')} Register in CRM</button>`}
      <button class="btn" data-act="design" ${closed ? 'disabled' : ''}>${icon('edit')} Send to Design &amp; Costing</button>
      ${e.crm?.zohoUrl ? `<a class="btn" target="_blank" rel="noopener" href="${esc(e.crm.zohoUrl)}">${icon('ext')} Open in Zoho CRM</a>` : ''}
      ${closed ? `<button class="btn" data-act="reopen" ${dis}>${icon('refresh')} Reopen</button>` : ''}
    </div>
  </div>
  ${e.reviewReasons?.length && e.status === 'Manual Review' ? `<div class="banner amber">${icon('alert')}<div><strong>Manual review required.</strong> ${e.reviewReasons.map(esc).join(' · ')}. Confirm the industry and assign a salesperson – no CRM record or customer email is created until then.</div></div>` : ''}
  ${e.possibleDuplicateOf && !closed ? `<div class="banner blue">${icon('copy')}<div>Possible duplicate of <a href="#/enquiries/${esc(e.possibleDuplicateOf)}">${esc(e.possibleDuplicateOf)}</a> – same sender within 14 days.</div></div>` : ''}
  ${e.duplicateOf ? `<div class="banner blue">${icon('copy')}<div>Marked as duplicate of <a href="#/enquiries/${esc(e.duplicateOf)}">${esc(e.duplicateOf)}</a>.</div></div>` : ''}
  ${pendingDrafts.length ? `<div class="banner green">${icon('mail')}<div>${pendingDrafts.length} AI-drafted email${pendingDrafts.length > 1 ? 's' : ''} awaiting approval: ${pendingDrafts.map((d) => `<a href="#/approvals/${d.id}">${d.type === 'clarification' ? 'Technical clarification' : 'Acknowledgement'}</a>`).join(', ')}. Nothing is sent to the customer without explicit approval.</div></div>` : ''}
  ${e.crm?.status === 'Failed' ? `<div class="banner red">${icon('alert')}<div>Zoho CRM error: ${esc(e.crm.error)}</div></div>` : ''}

  <div class="grid g-main">
    <div class="stack">
      <div class="card"><div class="card-head"><span class="sec">A</span><h3>Customer details</h3><span class="spacer"></span><button class="btn sm ghost" data-edit="customer" ${dis}>${icon('edit')} Edit</button></div><div class="card-body">
        <dl class="kv">${state.meta.fieldGroups[0].fields.map(([k, l]) => `<dt>${esc(l)}</dt><dd>${val(k)}${f[k]?.status === 'Needs Verification' ? ' ' + pill('Verify') : ''}</dd>`).join('')}</dl></div></div>

      <div class="card"><div class="card-head"><span class="sec">B</span><h3>Original email</h3></div><div class="card-body stack">
        ${e.email ? `<div class="email-box"><div class="email-meta"><div><strong>${esc(e.email.subject)}</strong></div><div class="muted">${esc(e.email.from.name)} &lt;${esc(e.email.from.email)}&gt; · ${fmtDate(e.email.receivedAt)}</div></div><div class="email-body">${esc(e.email.body)}</div></div>` : ''}
        ${e.attachments.length ? `<div><label class="f">Attachments (${e.attachments.length})</label>${attList(e.attachments)}</div>` : '<div class="xs muted">No attachments.</div>'}
      </div></div>

      <div class="card"><div class="card-head"><span class="sec">C</span><h3>AI analysis</h3><span class="spacer"></span><button class="btn sm ghost" data-edit="specs" ${dis}>${icon('edit')} Correct fields</button></div>
        <div class="card-body" style="padding-bottom:6px"><div class="grid g-3">
          <div><label class="f">Enquiry classification</label><div>${esc(e.classification?.category)}</div><div class="row" style="margin-top:4px">${conf(e.classification?.confidence)}</div><div class="xs muted" style="margin-top:4px">${esc(e.classification?.reason)}</div></div>
          <div><label class="f">Industry</label><div>${esc(e.industry?.name)}</div><div class="row" style="margin-top:4px">${conf(e.industry?.confidence)}</div><div class="xs muted" style="margin-top:4px">${esc(e.industry?.reason)}</div></div>
          <div><label class="f">Product identified</label><div>${val('product_name')}</div><div class="xs muted" style="margin-top:4px">${val('product_category')}${f.quantity?.value ? ' · Qty ' + esc(f.quantity.value) : ''}</div></div>
        </div>
        <div class="banner ${e.missingFields.length ? 'amber' : 'green'}" style="margin:14px 0 6px">${icon(e.missingFields.length ? 'alert' : 'check')}<div>${e.missingFields.length ? `<strong>Missing required information (${e.missingFields.length}):</strong> ${e.missingFields.map((k) => esc(labelOf(k))).join(', ')}` : '<strong>All required technical information is available.</strong>'}${e.verifyFields?.length ? `<br><strong>Needs verification:</strong> ${e.verifyFields.map((k) => esc(labelOf(k))).join(', ')}` : ''}</div></div></div>
        <div class="card-body flush"><table class="t spec-table"><thead><tr><th>Field</th><th>Extracted value</th><th>Source</th><th>Confidence</th><th>Status</th></tr></thead><tbody>${specRows}</tbody></table>
        <div class="xs muted" style="padding:8px 12px">* Required for proposal – configured under Email Templates → Required technical information. Values are never assumed; anything not stated is marked Missing.</div></div></div>
    </div>

    <div class="stack">
      <div class="card"><div class="card-head"><span class="sec">D</span><h3>Assignment</h3></div><div class="card-body">
        ${e.salesperson ? `<div class="row"><div class="lane-head" style="padding:0"><span class="av">${initials(e.salesperson.name)}</span></div><div><div style="font-weight:650">${esc(e.salesperson.name)}</div><div class="xs muted">${esc(e.salesperson.designation)} · ${esc(e.salesperson.email)}</div></div></div>
          <div class="small" style="margin-top:10px"><span class="muted">Reason:</span> ${esc(e.assignment?.reason)} ${pill(e.assignment?.method === 'auto' ? 'Auto' : 'Manual', e.assignment?.method === 'auto' ? 'blue' : 'violet')}</div>` : `<div class="banner amber" style="margin:0">${icon('alert')}<div>Unassigned – in the manual review queue.</div></div>`}
        ${e.assignmentHistory.length ? `<label class="f" style="margin-top:14px">Assignment history</label><ul class="timeline" style="padding:0">${e.assignmentHistory.slice().reverse().map((h) => `<li class="${h.method === 'manual' ? 'user' : ''}"><div>${h.from ? `${esc(e.names[h.from] || '?')} → ` : ''}<strong>${esc(e.names[h.to] || '?')}</strong></div><div class="meta">${fmtShort(h.at)} · ${esc(h.by)} · ${esc(h.reason)}</div></li>`).join('')}</ul>` : ''}
      </div></div>

      <div class="card"><div class="card-head"><span class="sec">E</span><h3>Communication history</h3><span class="spacer"></span><span class="xs muted">${e.communications.length} message${e.communications.length > 1 ? 's' : ''} · thread ${esc(String(e.threadId).slice(0, 18))}</span></div><div class="card-body">
        ${e.communications.slice().reverse().map((c, i) => `<div class="comm ${c.direction === 'outbound' ? 'out' : ''}"><div class="comm-head" data-toggle>${pill(c.direction === 'outbound' ? 'Sent' : 'Received', c.direction === 'outbound' ? 'blue' : 'grey')}<strong style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.subject)}</strong><span class="xs muted nowrap">${fmtShort(c.at)}</span></div>
          <div class="comm-body ${i ? 'hidden' : ''}"><div class="xs muted" style="margin-bottom:6px">${esc(c.from)} → ${esc(c.to)}${c.approvedBy ? ` · approved by ${esc(c.approvedBy)}` : ''}${c.mode === 'simulated' ? ' · demo send (not delivered)' : ''}</div>${esc(c.body)}</div></div>`).join('')}
        ${e.drafts.filter((d) => ['Pending Approval', 'Rejected'].includes(d.status)).map((d) => `<div class="comm"><div class="comm-head">${pill(d.status === 'Rejected' ? 'Rejected draft' : 'Draft', d.status === 'Rejected' ? 'red' : 'amber')}<strong style="flex:1">${esc(d.subject)}</strong>${d.status === 'Pending Approval' ? `<a class="btn sm" href="#/approvals/${d.id}">Review</a>` : ''}</div></div>`).join('')}
      </div></div>

      <div class="card"><div class="card-head"><span class="sec">F</span><h3>Activity timeline</h3></div>
        <ul class="timeline">${e.timeline.slice().reverse().map((t) => `<li class="${t.actor !== 'AI' && t.actor !== 'System' ? 'user' : ''}"><div>${esc(t.message)}</div><div class="meta">${fmtShort(t.at)} · ${esc(t.actor)}</div></li>`).join('')}</ul></div>
    </div>
  </div>`;

  $$('[data-toggle]', view).forEach((h) => (h.onclick = () => h.nextElementSibling.classList.toggle('hidden')));
  $$('[data-text]', view).forEach((b) => (b.onclick = () => { const a = e.attachments.find((x) => x.id === b.dataset.text); modal({ title: `Extracted text · ${a.filename}`, wide: true, body: `<pre style="white-space:pre-wrap;font-size:12px;margin:0" class="mono">${esc(a.textPreview)}</pre>` }); }));
  const act = async (action, extra = {}, okMsg) => { await tryAct(() => api(`enquiries/${encodeURIComponent(e.id)}/action`, { body: { action, ...extra } }), okMsg); router(); };

  $$('[data-act]', view).forEach((b) => (b.onclick = async () => {
    const a = b.dataset.act;
    if (a === 'design') {
      const ex = (await api(`design/projects?q=${encodeURIComponent(e.id)}`)).find((x) => x.enquiryNo === e.id);
      if (ex) { location.hash = `#/d-projects/${ex.id}`; return; }
      return openNewDesignProject({ enquiryId: e.id });
    }
    if (a === 'approve') return act('approve', {}, 'Enquiry approved');
    if (a === 'acknowledgement') { await act('acknowledgement', {}, 'Acknowledgement drafted – see Email Approvals'); return; }
    if (a === 'clarification') { await act('clarification', {}, 'Clarification drafted – see Email Approvals'); return; }
    if (a === 'crm') return act('crm', {}, 'CRM lead created');
    if (a === 'reopen') return act('reopen', {}, 'Reopened');
    if (a === 'irrelevant') {
      const m = modal({ title: 'Mark as irrelevant', body: '<label class="f">Reason (optional)</label><input class="input" id="rs" placeholder="e.g. Job application, not a customer">', foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn danger" id="ok">Mark irrelevant</button>' });
      $('#ok', m.el).onclick = async () => { m.close(); await act('irrelevant', { reason: $('#rs', m.el).value }, 'Marked irrelevant'); };
      return;
    }
    if (a === 'duplicate') {
      const m = modal({ title: 'Mark as duplicate', body: `<label class="f">Original enquiry ID</label><input class="input mono" id="dup" value="${esc(e.possibleDuplicateOf || '')}" placeholder="SC-ENQ-…">`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="ok">Mark duplicate</button>' });
      $('#ok', m.el).onclick = async () => { m.close(); await act('duplicate', { duplicateOf: $('#dup', m.el).value.trim() }, 'Marked duplicate'); };
      return;
    }
    if (a === 'reassign') {
      const active = sps.filter((s) => s.active);
      const m = modal({
        title: e.assignedTo ? 'Reassign salesperson' : 'Assign salesperson',
        body: `<div class="stack"><div><label class="f">Confirm industry</label><select class="input" id="ind">${inds.filter((i) => i.active).map((i) => `<option ${i.name === e.industry?.name ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select><div class="hint">AI suggested: ${esc(e.industry?.name)} (${Math.round((e.industry?.confidence || 0) * 100)}%)</div></div>
          <div><label class="f">Salesperson</label><select class="input" id="sp">${active.map((s) => `<option value="${s.id}" ${s.id === e.assignedTo ? 'selected' : ''}>${esc(s.name)} – ${esc(s.designation)}</option>`).join('')}</select></div>
          <div><label class="f">Reason</label><input class="input" id="rs" placeholder="e.g. Existing account owner"></div></div>`,
        foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn" id="auto">Apply routing rules</button><button class="btn primary" id="ok">Assign</button>`,
      });
      const saveInd = async () => { if ($('#ind', m.el).value !== e.industry?.name) await api(`enquiries/${encodeURIComponent(e.id)}/fields`, { method: 'PATCH', body: { industry: $('#ind', m.el).value } }); };
      $('#ok', m.el).onclick = async () => { await saveInd(); m.close(); await act('reassign', { salespersonId: $('#sp', m.el).value, reason: $('#rs', m.el).value || undefined }, 'Salesperson assigned'); };
      $('#auto', m.el).onclick = async () => { await saveInd(); m.close(); await act('route', {}, 'Routing rules applied'); };
    }
  }));

  $$('[data-edit]', view).forEach((b) => (b.onclick = () => {
    const groups = b.dataset.edit === 'customer' ? [state.meta.fieldGroups[0]] : state.meta.fieldGroups.slice(1);
    const m = modal({
      title: b.dataset.edit === 'customer' ? 'Edit customer details' : 'Correct extracted information',
      wide: true,
      body: groups.map((g) => `<h4 style="margin:4px 0 10px;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--navy-800)">${esc(g.label)}</h4><div class="form-grid" style="margin-bottom:18px">${g.fields.map(([k, l]) => `<div><label class="f">${esc(l)}${required.has(k) ? ' *' : ''}</label><input class="input" data-k="${k}" value="${esc(f[k]?.status === 'Missing' ? '' : f[k]?.value)}"></div>`).join('')}</div>`).join('') + '<div class="hint">Edited values are marked "Edited manually" with 100% confidence. Clear a field to mark it Missing.</div>',
      foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="ok">Save</button>',
    });
    $('#ok', m.el).onclick = async () => {
      const fields = {};
      $$('[data-k]', m.el).forEach((i) => { const cur = f[i.dataset.k]?.status === 'Missing' ? '' : f[i.dataset.k]?.value || ''; if (i.value.trim() !== cur) fields[i.dataset.k] = i.value; });
      if (!Object.keys(fields).length) return m.close();
      await tryAct(() => api(`enquiries/${encodeURIComponent(e.id)}/fields`, { method: 'PATCH', body: { fields } }), 'Saved');
      m.close();
      router();
    };
  }));
  state.onLog = (l) => { if (l.enquiryId === e.id) setTimeout(router, 300); };
}
const labelOf = (k) => state.meta.fieldGroups.flatMap((g) => g.fields).find(([x]) => x === k)?.[1] || k;

// ======================================================================
// Sales Assignments
// ======================================================================
async function viewAssignments(view) {
  const [{ board, unassigned, history }, sps] = await Promise.all([api('assignments'), api('salespersons')]);
  const mini = (r, assign) => `<div class="mini" data-enq="${esc(r.id)}"><div class="row"><span class="mono xs muted">${esc(r.id)}</span><span class="spacer"></span>${pill(r.status)}</div><div class="t1">${esc(r.company || r.customer || r.email)}</div><div class="t2">${esc(r.industry)} · ${esc(r.product)}</div>${assign ? `<div class="row" style="margin-top:7px" onclick="event.stopPropagation()"><select class="input sm" data-assign="${esc(r.id)}"><option value="">Assign to…</option>${sps.filter((s) => s.active).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>` : ''}</div>`;
  view.innerHTML = `
  <div class="page-head"><div><h2>Sales assignments</h2><p>Enquiries routed by industry. Unassigned items wait here for a human decision.</p></div></div>
  <div class="board" style="margin-bottom:18px">
    <div class="lane unassigned"><div class="lane-head"><span class="av" style="background:#b25e09">?</span><div><div style="font-weight:650">Unassigned queue</div><div class="xs muted">${unassigned.length} waiting</div></div></div>${unassigned.map((r) => mini(r, true)).join('') || '<div class="xs muted" style="padding:6px">Queue is clear.</div>'}</div>
    ${board.map((s) => `<div class="lane"><div class="lane-head"><span class="av" style="${s.active ? '' : 'background:var(--grey-300)'}">${initials(s.name)}</span><div style="min-width:0"><div style="font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.name)}</div><div class="xs muted">${s.open.length} open${s.isFallback ? ' · fallback' : ''}${s.active ? '' : ' · disabled'}</div></div></div>${s.open.map((r) => mini(r)).join('') || '<div class="xs muted" style="padding:6px">No open enquiries.</div>'}</div>`).join('')}
  </div>
  <div class="card"><div class="card-head"><h3>Assignment history</h3></div><div class="card-body flush">${history.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>Enquiry</th><th>From</th><th>To</th><th>Method</th><th>By</th><th>Reason</th></tr></thead><tbody>${history.map((h) => `<tr class="click" data-enq="${esc(h.enquiryId)}"><td class="nowrap num">${fmtShort(h.at)}</td><td class="mono">${esc(h.enquiryId)}</td><td>${esc(h.fromName || '—')}</td><td><strong>${esc(h.toName)}</strong></td><td>${pill(h.method === 'auto' ? 'Auto' : 'Manual', h.method === 'auto' ? 'blue' : 'violet')}</td><td>${esc(h.by)}</td><td class="small">${esc(h.reason)}</td></tr>`).join('')}</tbody></table></div>` : empty('No assignments yet.', 'assign')}</div></div>`;
  bindEnqRows(view);
  $$('[data-assign]', view).forEach((s) => (s.onchange = async () => { if (!s.value) return; await tryAct(() => api(`enquiries/${encodeURIComponent(s.dataset.assign)}/action`, { body: { action: 'reassign', salespersonId: s.value } }), 'Assigned'); router(); }));
  state.onLive = () => router();
}

// ======================================================================
// Email Approvals
// ======================================================================
async function viewApprovals(view, q, selId) {
  const tab = q.get('status') || 'Pending Approval';
  const all = await api('drafts');
  const list = all.filter((d) => d.status === tab);
  const sel = all.find((d) => d.id === selId) || list[0];
  const counts = all.reduce((a, d) => ((a[d.status] = (a[d.status] || 0) + 1), a), {});
  view.innerHTML = `
  <div class="page-head"><div><h2>Email approvals</h2><p>AI drafts customer emails; a salesperson or administrator must review and explicitly approve every send.</p></div></div>
  <div class="tabs">${['Pending Approval', 'Sent', 'Rejected', 'Cancelled'].map((s) => `<button class="${s === tab ? 'active' : ''}" data-tab="${s}">${s}<span class="n">${counts[s] || 0}</span></button>`).join('')}</div>
  <div class="split">
    <div class="card"><div class="card-body flush">${list.length ? list.map((d) => `<div class="list-item ${sel?.id === d.id ? 'active' : ''}" data-id="${d.id}"><div class="row">${pill(d.type === 'clarification' ? 'Clarification' : 'Acknowledgement', d.type === 'clarification' ? 'violet' : 'blue')}<span class="mono xs muted">${esc(d.enquiryId)}</span><span class="spacer"></span><span class="xs muted">${ago(d.createdAt)}</span></div><div style="font-weight:600;margin-top:5px">${esc(d.company || d.customer || d.to)}</div><div class="xs muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(d.subject)}</div><div class="xs muted">Owner: ${esc(d.owner || 'Unassigned')}</div></div>`).join('') : empty(tab === 'Pending Approval' ? 'No drafts waiting for approval.' : 'Nothing here.', 'approve')}</div></div>
    <div id="editor">${sel ? '' : '<div class="card"><div class="card-body">' + empty('Select a draft to review.', 'mail') + '</div></div>'}</div>
  </div>`;
  $$('[data-tab]', view).forEach((b) => (b.onclick = () => (location.hash = `#/approvals?status=${encodeURIComponent(b.dataset.tab)}`)));
  $$('[data-id]', view).forEach((el) => (el.onclick = () => (location.hash = `#/approvals/${el.dataset.id}${tab !== 'Pending Approval' ? '?status=' + encodeURIComponent(tab) : ''}`)));
  if (sel) renderDraftEditor($('#editor'), sel);
}

function renderDraftEditor(el, d) {
  const editable = d.status === 'Pending Approval' && d.canApprove;
  const ig = state.meta.integrations;
  el.innerHTML = `<div class="card"><div class="card-head">${pill(d.type === 'clarification' ? 'Technical clarification' : 'Acknowledgement', d.type === 'clarification' ? 'violet' : 'blue')}${pill(d.status)}<span class="spacer"></span><a class="small" href="#/enquiries/${esc(d.enquiryId)}">Open ${esc(d.enquiryId)} →</a></div>
  <div class="card-body stack">
    ${d.lastError ? `<div class="banner red">${icon('alert')}<div>Last send attempt failed: ${esc(d.lastError)}</div></div>` : ''}
    ${!d.canApprove && d.status === 'Pending Approval' ? `<div class="banner amber">${icon('info')}<div>Only the assigned salesperson (${esc(d.owner || 'unassigned')}) or an administrator can approve this email.</div></div>` : ''}
    ${d.status === 'Sent' ? `<div class="banner green">${icon('check')}<div>Sent ${fmtDate(d.sentAt)} · approved by ${esc(d.approvedBy)} · ${d.mode === 'simulated' ? 'demo mode (not delivered)' : 'via Gmail, in the original thread'}</div></div>` : ''}
    <div class="tabs" style="margin-bottom:0"><button class="active" data-m="edit">Edit</button><button data-m="preview">Preview</button></div>
    <div data-pane="edit" class="stack">
      <div class="form-grid"><div class="full"><label class="f">To</label><input class="input" id="d-to" value="${esc(d.to)}" ${editable ? '' : 'disabled'}></div>
      <div class="full"><label class="f">Subject</label><input class="input" id="d-subj" value="${esc(d.subject)}" ${editable ? '' : 'disabled'}></div>
      <div class="full"><label class="f">Message</label><textarea class="input" id="d-body" rows="18" ${editable ? '' : 'disabled'}>${esc(d.body)}</textarea></div></div>
      <div class="xs muted">Thread: ${esc(d.threadId)} · In-Reply-To ${esc(d.inReplyTo)} · drafted by ${esc(d.createdBy)} ${fmtShort(d.createdAt)}</div>
    </div>
    <div data-pane="preview" class="hidden"><div class="preview"><div class="pv-head"><div><span class="muted">From:</span> ${esc(ig.gmail.email || 'Company sales inbox')}</div><div><span class="muted">To:</span> <span id="pv-to"></span></div><div><span class="muted">Subject:</span> <strong id="pv-subj"></strong></div></div><div class="pv-body" id="pv-body"></div></div></div>
    ${editable ? `<div class="row"><button class="btn danger" id="d-reject">${icon('x')} Reject</button><span class="spacer"></span><button class="btn" id="d-save">Save changes</button><button class="btn primary" id="d-send">${icon('send')} Approve &amp; send</button></div>` : ''}
    ${d.history?.length ? `<div class="xs muted">${d.history.map((h) => `${esc(h.action)} by ${esc(h.by)} · ${fmtShort(h.at)}`).join(' &nbsp;·&nbsp; ')}</div>` : ''}
  </div></div>`;
  const syncPv = () => { $('#pv-to').textContent = $('#d-to').value; $('#pv-subj').textContent = $('#d-subj').value; $('#pv-body').textContent = $('#d-body').value; };
  $$('[data-m]', el).forEach((b) => (b.onclick = () => { syncPv(); $$('[data-m]', el).forEach((x) => x.classList.toggle('active', x === b)); $$('[data-pane]', el).forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== b.dataset.m)); }));
  if (!editable) return;
  const vals = () => ({ to: $('#d-to').value.trim(), subject: $('#d-subj').value, body: $('#d-body').value });
  $('#d-save').onclick = async () => { await tryAct(() => api(`drafts/${d.id}`, { method: 'PATCH', body: vals() }), 'Draft saved'); };
  $('#d-reject').onclick = () => {
    const m = modal({ title: 'Reject draft', body: '<label class="f">Reason</label><input class="input" id="rs" placeholder="e.g. Customer already contacted by phone">', foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn danger" id="ok">Reject</button>' });
    $('#ok', m.el).onclick = async () => { m.close(); await tryAct(() => api(`drafts/${d.id}/reject`, { body: { reason: $('#rs', m.el).value } }), 'Draft rejected'); location.hash = '#/approvals'; router(); };
  };
  $('#d-send').onclick = () => {
    const v = vals();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.to)) return toast('Enter a valid recipient address', true);
    const m = modal({
      title: 'Approve and send this email?',
      wide: true,
      body: `<div class="banner ${ig.gmail.connected ? 'blue' : 'amber'}">${icon('info')}<div>${ig.gmail.connected ? `This will be sent from <strong>${esc(ig.gmail.email)}</strong> to <strong>${esc(v.to)}</strong> as a reply in the customer's original thread.` : 'Demo mode: Gmail is not connected, so the send is simulated and recorded – nothing is delivered.'}</div></div>
        <div class="preview"><div class="pv-head"><div><span class="muted">To:</span> ${esc(v.to)}</div><div><span class="muted">Subject:</span> <strong>${esc(v.subject)}</strong></div></div><div class="pv-body">${esc(v.body)}</div></div>
        <label class="row" style="margin-top:14px"><input type="checkbox" id="cf"> I have reviewed this email and approve sending it to the customer.</label>`,
      foot: `<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="ok" disabled>${icon('send')} Send now</button>`,
    });
    $('#cf', m.el).onchange = (e) => ($('#ok', m.el).disabled = !e.target.checked);
    $('#ok', m.el).onclick = async () => {
      $('#ok', m.el).disabled = true;
      try { await tryAct(() => api(`drafts/${d.id}/send`, { body: { ...v, confirm: true } }), 'Email approved and sent'); m.close(); location.hash = '#/approvals'; router(); } catch { $('#ok', m.el).disabled = false; }
    };
  };
}

// ======================================================================
// Salespersons
// ======================================================================
async function viewSalespersons(view) {
  const [sps, rules, inds, rows] = await Promise.all([api('salespersons'), api('routing-rules'), api('industries'), api('enquiries')]);
  const admin = state.user.role === 'admin';
  view.innerHTML = `
  <div class="page-head"><div><h2>Salespersons</h2><p>People who receive routed enquiries. Disable to stop new assignments; the fallback person receives enquiries with no matching rule.</p></div><span class="spacer"></span>${admin ? `<button class="btn primary" id="add">${icon('plus')} Add salesperson</button>` : ''}</div>
  <div class="card"><div class="card-body flush"><table class="t"><thead><tr><th>Name</th><th>Contact</th><th>Industries routed</th><th class="right">Open</th><th>Fallback</th><th>Active</th><th></th></tr></thead><tbody>
  ${sps.map((s) => {
    const indNames = rules.filter((r) => r.salespersonId === s.id && r.active).map((r) => inds.find((i) => i.id === r.industryId)?.name).filter(Boolean);
    const open = rows.filter((r) => r.assignedTo === s.id && !['Irrelevant', 'Duplicate'].includes(r.status)).length;
    return `<tr><td><div class="row"><span class="lane-head" style="padding:0"><span class="av">${initials(s.name)}</span></span><div><div class="primary-text">${esc(s.name)}</div><div class="sub">${esc(s.designation)}</div></div></div></td>
    <td><div>${esc(s.email)}</div><div class="sub">${esc(s.phone)}${s.zohoUserId ? ` · Zoho ${esc(s.zohoUserId)}` : ''}</div></td>
    <td>${indNames.map((n) => pill(n, 'grey')).join(' ') || '<span class="muted">—</span>'}</td>
    <td class="right num">${open}</td>
    <td>${admin ? `<label class="switch"><input type="checkbox" data-fb="${s.id}" ${s.isFallback ? 'checked' : ''}><span></span></label>` : s.isFallback ? 'Yes' : '—'}</td>
    <td>${admin ? `<label class="switch"><input type="checkbox" data-active="${s.id}" ${s.active ? 'checked' : ''}><span></span></label>` : s.active ? 'Yes' : 'No'}</td>
    <td class="right">${admin ? `<button class="btn sm" data-edit="${s.id}">${icon('edit')} Edit</button>` : ''}</td></tr>`;
  }).join('')}</tbody></table></div></div>`;
  if (!admin) return;
  const form = (s = {}) => {
    const m = modal({
      title: s.id ? 'Edit salesperson' : 'Add salesperson',
      body: `<div class="form-grid"><div class="full"><label class="f">Full name *</label><input class="input" id="n" value="${esc(s.name)}"></div>
      <div><label class="f">Email *</label><input class="input" id="e" value="${esc(s.email)}"></div><div><label class="f">Phone</label><input class="input" id="p" value="${esc(s.phone)}"></div>
      <div class="full"><label class="f">Designation</label><input class="input" id="dg" value="${esc(s.designation)}"></div>
      <div class="full"><label class="f">Zoho CRM user ID</label><input class="input mono" id="z" value="${esc(s.zohoUserId)}" placeholder="Optional – sets the Lead Owner in Zoho"></div>
      ${s.id ? '' : '<div class="full"><label class="f">Login password</label><input class="input" id="pw" type="password" placeholder="Min 8 characters – creates a salesperson login"></div>'}</div>`,
      foot: `${s.id ? `<button class="btn danger" id="del" style="margin-right:auto">${icon('trash')} Delete</button>` : ''}<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="ok">Save</button>`,
    });
    $('#ok', m.el).onclick = async () => {
      const b = { name: $('#n', m.el).value.trim(), email: $('#e', m.el).value.trim(), phone: $('#p', m.el).value.trim(), designation: $('#dg', m.el).value.trim(), zohoUserId: $('#z', m.el).value.trim() };
      if (!b.name || !b.email) return toast('Name and email are required', true);
      const saved = await tryAct(() => api(s.id ? `salespersons/${s.id}` : 'salespersons', { method: s.id ? 'PUT' : 'POST', body: b }), 'Saved');
      const pw = $('#pw', m.el)?.value;
      if (!s.id && pw) await tryAct(() => api('users', { body: { name: b.name, email: b.email, password: pw, role: 'salesperson', salespersonId: saved.id } }), 'Login created');
      m.close();
      router();
    };
    if ($('#del', m.el)) $('#del', m.el).onclick = async () => { if (await confirmBox('Delete salesperson', `Delete ${esc(s.name)}? Their routing rules are removed too.`, 'Delete', true)) { await tryAct(() => api(`salespersons/${s.id}`, { method: 'DELETE' }), 'Deleted'); router(); } };
  };
  $('#add').onclick = () => form();
  $$('[data-edit]', view).forEach((b) => (b.onclick = () => form(sps.find((s) => s.id === b.dataset.edit))));
  $$('[data-active]', view).forEach((c) => (c.onchange = async () => { await tryAct(() => api(`salespersons/${c.dataset.active}`, { method: 'PATCH', body: { active: c.checked } }), c.checked ? 'Enabled' : 'Disabled'); }));
  $$('[data-fb]', view).forEach((c) => (c.onchange = async () => {
    if (c.checked) for (const s of sps.filter((x) => x.isFallback && x.id !== c.dataset.fb)) await api(`salespersons/${s.id}`, { method: 'PATCH', body: { isFallback: false } });
    await tryAct(() => api(`salespersons/${c.dataset.fb}`, { method: 'PATCH', body: { isFallback: c.checked } }), 'Fallback updated');
    router();
  }));
}

// ======================================================================
// Industry routing rules
// ======================================================================
async function viewRouting(view) {
  const [inds, rules, sps] = await Promise.all([api('industries'), api('routing-rules'), api('salespersons')]);
  const admin = state.user.role === 'admin';
  const spName = (id) => sps.find((s) => s.id === id)?.name || '—';
  const fb = sps.find((s) => s.isFallback && s.active);
  view.innerHTML = `
  <div class="page-head"><div><h2>Industry routing rules</h2><p>The AI identifies the industry; these rules decide who receives the enquiry. Low-confidence or "Unknown" industries always go to manual review.</p></div></div>
  <div class="grid g-2" style="align-items:start">
    <div class="card"><div class="card-head"><h3>Routing rules</h3><span class="spacer"></span>${admin ? `<button class="btn sm primary" id="add-rule">${icon('plus')} Add rule</button>` : ''}</div><div class="card-body flush">
      <table class="t"><thead><tr><th>Industry</th><th></th><th>Salesperson</th><th class="right">Priority</th><th>Active</th><th></th></tr></thead><tbody>
      ${rules.map((r) => `<tr><td><strong>${esc(inds.find((i) => i.id === r.industryId)?.name || '(deleted)')}</strong></td><td class="muted">→</td><td>${esc(spName(r.salespersonId))}${sps.find((s) => s.id === r.salespersonId)?.active === false ? ' ' + pill('disabled') : ''}</td><td class="right num">${r.priority}</td><td>${admin ? `<label class="switch"><input type="checkbox" data-ractive="${r.id}" ${r.active ? 'checked' : ''}><span></span></label>` : r.active ? 'Yes' : 'No'}</td><td class="right">${admin ? `<button class="btn sm ghost" data-redit="${r.id}">${icon('edit')}</button>` : ''}</td></tr>`).join('')}
      </tbody></table>
      <div class="small" style="padding:12px 14px;border-top:1px solid var(--grey-100)"><strong>Fallback salesperson:</strong> ${fb ? esc(fb.name) : '<span style="color:var(--red-600)">none – unmatched enquiries stay unassigned</span>'} <span class="muted">(set on the Salespersons page)</span></div>
    </div></div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Test routing</h3></div><div class="card-body"><div class="row"><select class="input" id="t-ind">${inds.map((i) => `<option>${esc(i.name)}</option>`).join('')}</select><button class="btn" id="t-go">Test</button></div><div id="t-out" class="small" style="margin-top:10px"></div></div></div>
      <div class="card"><div class="card-head"><h3>Industry categories</h3><span class="spacer"></span>${admin ? `<button class="btn sm primary" id="add-ind">${icon('plus')} Add industry</button>` : ''}</div><div class="card-body flush">
        <table class="t"><thead><tr><th>Industry</th><th>Signals used by the classifier</th><th></th></tr></thead><tbody>
        ${inds.map((i) => `<tr><td><div class="primary-text">${esc(i.name)} ${i.active ? '' : pill('inactive')}</div><div class="sub">${esc(i.description)}</div></td><td class="small">${(i.keywords || []).slice(0, 8).map(esc).join(', ') || '<span class="muted">—</span>'}</td><td class="right">${admin ? `<button class="btn sm ghost" data-iedit="${i.id}">${icon('edit')}</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div></div>
    </div>
  </div>`;
  $('#t-go').onclick = async () => { const r = await api('route-test', { body: { industry: $('#t-ind').value } }); $('#t-out').innerHTML = ['Unknown'].includes($('#t-ind').value) ? `${pill('Manual Review')} Unknown industry is always sent to manual review.` : r.salesperson ? `→ <strong>${esc(r.salesperson)}</strong> ${pill(r.via === 'rule' ? 'via rule' : 'via fallback', r.via === 'rule' ? 'blue' : 'amber')}` : `${pill('Unassigned', 'amber')} No rule and no active fallback.`; };
  if (!admin) return;
  const ruleForm = (r = {}) => {
    const m = modal({
      title: r.id ? 'Edit routing rule' : 'Add routing rule',
      body: `<div class="form-grid"><div><label class="f">Industry</label><select class="input" id="ri">${inds.map((i) => `<option value="${i.id}" ${i.id === r.industryId ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></div>
      <div><label class="f">Salesperson</label><select class="input" id="rs">${sps.map((s) => `<option value="${s.id}" ${s.id === r.salespersonId ? 'selected' : ''}>${esc(s.name)}${s.active ? '' : ' (disabled)'}</option>`).join('')}</select></div>
      <div><label class="f">Priority</label><input class="input" id="rp" type="number" min="1" value="${r.priority || 1}"><div class="hint">Lower runs first. If that person is disabled, the next rule for the industry is used.</div></div></div>`,
      foot: `${r.id ? `<button class="btn danger" id="del" style="margin-right:auto">${icon('trash')} Delete</button>` : ''}<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="ok">Save</button>`,
    });
    $('#ok', m.el).onclick = async () => { await tryAct(() => api(r.id ? `routing-rules/${r.id}` : 'routing-rules', { method: r.id ? 'PUT' : 'POST', body: { industryId: $('#ri', m.el).value, salespersonId: $('#rs', m.el).value, priority: Number($('#rp', m.el).value) || 1 } }), 'Rule saved'); m.close(); router(); };
    if ($('#del', m.el)) $('#del', m.el).onclick = async () => { await tryAct(() => api(`routing-rules/${r.id}`, { method: 'DELETE' }), 'Rule deleted'); m.close(); router(); };
  };
  const indForm = (i = {}) => {
    const m = modal({
      title: i.id ? 'Edit industry' : 'Add industry',
      body: `<div class="form-grid"><div class="full"><label class="f">Name *</label><input class="input" id="in" value="${esc(i.name)}"></div>
      <div class="full"><label class="f">Description (given to the AI classifier)</label><textarea class="input" id="idsc" rows="3">${esc(i.description)}</textarea></div>
      <div class="full"><label class="f">Keywords (comma separated)</label><textarea class="input" id="ik" rows="3">${esc((i.keywords || []).join(', '))}</textarea><div class="hint">Used by the rule engine and as hints for the AI.</div></div>
      <div class="full row"><label class="switch"><input type="checkbox" id="ia" ${i.active !== false ? 'checked' : ''}><span></span></label> Active</div></div>`,
      foot: `${i.id ? `<button class="btn danger" id="del" style="margin-right:auto">${icon('trash')} Delete</button>` : ''}<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="ok">Save</button>`,
    });
    $('#ok', m.el).onclick = async () => {
      const b = { name: $('#in', m.el).value.trim(), description: $('#idsc', m.el).value.trim(), keywords: $('#ik', m.el).value.split(',').map((x) => x.trim()).filter(Boolean), active: $('#ia', m.el).checked };
      if (!b.name) return toast('Name is required', true);
      await tryAct(() => api(i.id ? `industries/${i.id}` : 'industries', { method: i.id ? 'PUT' : 'POST', body: b }), 'Industry saved');
      m.close(); router();
    };
    if ($('#del', m.el)) $('#del', m.el).onclick = async () => { if (await confirmBox('Delete industry', `Delete "${esc(i.name)}" and its routing rules?`, 'Delete', true)) { await tryAct(() => api(`industries/${i.id}`, { method: 'DELETE' }), 'Deleted'); router(); } };
  };
  $('#add-rule').onclick = () => ruleForm();
  $('#add-ind').onclick = () => indForm();
  $$('[data-redit]', view).forEach((b) => (b.onclick = () => ruleForm(rules.find((r) => r.id === b.dataset.redit))));
  $$('[data-iedit]', view).forEach((b) => (b.onclick = () => indForm(inds.find((i) => i.id === b.dataset.iedit))));
  $$('[data-ractive]', view).forEach((c) => (c.onchange = () => tryAct(() => api(`routing-rules/${c.dataset.ractive}`, { method: 'PATCH', body: { active: c.checked } }), 'Rule updated')));
}

// ======================================================================
// Email templates + required technical checklist
// ======================================================================
async function viewTemplates(view) {
  const [tpls, reqs] = await Promise.all([api('templates'), api('required-fields')]);
  const admin = state.user.role === 'admin';
  const ph = ['customer_name', 'company_name', 'product', 'enquiry_id', 'original_subject', 'missing_list', 'verify_list', 'salesperson_name', 'salesperson_designation', 'salesperson_phone', 'company'];
  view.innerHTML = `
  <div class="page-head"><div><h2>Email templates</h2><p>Approved wording the AI starts from. When Claude is enabled it personalises lightly from the customer's email but never adds prices, dates or commitments.</p></div></div>
  <div class="grid g-main" style="align-items:start">
    <div class="stack">${tpls.map((t) => `<div class="card"><div class="card-head">${pill(t.type === 'clarification' ? 'Clarification' : 'Acknowledgement', t.type === 'clarification' ? 'violet' : 'blue')}<h3>${esc(t.name)}</h3><span class="spacer"></span>${admin ? `<button class="btn sm primary" data-save="${t.id}">Save</button>` : ''}</div><div class="card-body stack">
      <div><label class="f">Subject</label><input class="input" data-subj="${t.id}" value="${esc(t.subject)}" ${admin ? '' : 'disabled'}></div>
      <div><label class="f">Body</label><textarea class="input mono" data-body="${t.id}" rows="16" ${admin ? '' : 'disabled'} style="font-size:12.5px">${esc(t.body)}</textarea></div></div></div>`).join('')}</div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Placeholders</h3></div><div class="card-body small">${ph.map((p) => `<div class="row" style="padding:3px 0"><code class="mono">{{${p}}}</code></div>`).join('')}</div></div>
      <div class="card"><div class="card-head"><h3>Required technical information</h3><span class="spacer"></span>${admin ? '<button class="btn sm primary" id="save-req">Save</button>' : ''}</div><div class="card-body">
        <p class="small muted" style="margin-top:0">Fields the AI checks for. Missing required fields trigger a technical clarification draft, listed in this order.</p>
        ${reqs.map((r) => `<label class="row" style="padding:5px 0"><label class="switch"><input type="checkbox" data-req="${r.key}" ${r.required ? 'checked' : ''} ${admin ? '' : 'disabled'}><span></span></label>${esc(r.label)}</label>`).join('')}
      </div></div>
    </div>
  </div>`;
  if (!admin) return;
  $$('[data-save]', view).forEach((b) => (b.onclick = () => tryAct(() => api(`templates/${b.dataset.save}`, { method: 'PUT', body: { subject: $(`[data-subj="${b.dataset.save}"]`).value, body: $(`[data-body="${b.dataset.save}"]`).value } }), 'Template saved')));
  $('#save-req').onclick = () => tryAct(() => api('required-fields', { method: 'PUT', body: { fields: $$('[data-req]', view).map((c) => ({ key: c.dataset.req, required: c.checked })) } }), 'Checklist saved');
}

// ======================================================================
// Automation logs
// ======================================================================
async function viewLogs(view, q) {
  const logs = await api(`logs?${q}`);
  view.innerHTML = `
  <div class="page-head"><div><h2>Automation logs</h2><p>Every AI decision and user action, newest first. ${logs.length} entries shown.</p></div></div>
  <div class="toolbar">
    <input class="input" id="l-q" placeholder="Search message, enquiry ID, actor…" value="${esc(q.get('q') || '')}" style="min-width:280px">
    <select class="input" id="l-lvl"><option value="">All levels</option>${['info', 'warn', 'error'].map((l) => `<option ${q.get('level') === l ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select class="input" id="l-ev"><option value="">All events</option>${['email', 'enquiry', 'industry', 'assignment', 'crm', 'draft', 'gmail', 'attachment', 'config', 'pipeline'].map((e) => `<option ${q.get('event') === e ? 'selected' : ''}>${e}</option>`).join('')}</select>
  </div>
  <div class="card"><div class="card-body flush">${logs.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Time</th><th>Level</th><th>Event</th><th>Message</th><th>Enquiry</th><th>Actor</th></tr></thead><tbody id="log-body">${logs.map(logRow).join('')}</tbody></table></div>` : empty('No log entries.', 'logs')}</div></div>`;
  const apply = () => { const p = new URLSearchParams(); if ($('#l-q').value) p.set('q', $('#l-q').value); if ($('#l-lvl').value) p.set('level', $('#l-lvl').value); if ($('#l-ev').value) p.set('event', $('#l-ev').value); location.hash = `#/logs${p.toString() ? '?' + p : ''}`; };
  $('#l-lvl').onchange = apply; $('#l-ev').onchange = apply; $('#l-q').onkeydown = (e) => e.key === 'Enter' && apply();
  if (![...q.keys()].length) state.onLog = (l) => $('#log-body')?.insertAdjacentHTML('afterbegin', logRow(l));
}
const logRow = (l) => `<tr><td class="nowrap num small">${fmtDate(l.at)}</td><td>${pill(l.level, l.level === 'error' ? 'red' : l.level === 'warn' ? 'amber' : 'grey')}</td><td class="mono nowrap">${esc(l.event)}</td><td class="small">${esc(l.message)}</td><td class="nowrap">${l.enquiryId ? `<a class="mono xs" href="#/enquiries/${esc(l.enquiryId)}">${esc(l.enquiryId)}</a>` : ''}</td><td class="nowrap small">${esc(l.actor)}</td></tr>`;

// ======================================================================
// Settings
// ======================================================================
async function viewSettings(view, q) {
  const s = await api('settings');
  const ig = s.integrations;
  const admin = state.user.role === 'admin';
  const dis = admin ? '' : 'disabled';
  const local = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
  const card = (title, status, body) => `<div class="card"><div class="card-head"><h3>${title}</h3><span class="spacer"></span>${status}</div><div class="card-body">${body}</div></div>`;
  view.innerHTML = `
  <div class="page-head"><div><h2>Settings</h2><p>Monitoring rules, AI thresholds and integrations.</p></div><span class="spacer"></span>${admin ? '<button class="btn primary" id="save">Save settings</button>' : ''}</div>
  ${q.get('gmail') === 'connected' ? `<div class="banner green">${icon('check')}<div>Gmail connected. Monitoring starts now.</div></div>` : q.get('gmail') === 'error' ? `<div class="banner red">${icon('alert')}<div>Gmail connection failed: ${esc(q.get('msg'))}</div></div>` : ''}
  <div class="grid g-2" style="align-items:start">
    <div class="stack">
      ${card('Company', '', `<div class="form-grid"><div><label class="f">Company name</label><input class="input" id="companyName" value="${esc(s.companyName)}" ${dis}></div><div><label class="f">Company email domain</label><input class="input" id="companyDomain" value="${esc(s.companyDomain)}" ${dis}><div class="hint">Emails from this domain are treated as internal – never turned into leads.</div></div></div>`)}
      ${card('Inbox monitoring', '', `<div class="form-grid">
        <div><label class="f">Monitoring start date</label><input class="input" type="datetime-local" id="monitoringStartDate" value="${local(s.monitoringStartDate)}" ${dis}><div class="hint">Emails received before this are ignored.</div></div>
        <div><label class="f">Periodic sync (fallback)</label><select class="input" id="syncIntervalMin" ${dis}>${[1, 2, 5, 10, 15, 30].map((m) => `<option value="${m}" ${Number(s.syncIntervalMin) === m ? 'selected' : ''}>Every ${m} min</option>`).join('')}</select></div>
        <div class="full row"><label class="switch"><input type="checkbox" id="historicalImport" ${s.historicalImport ? 'checked' : ''} ${dis}><span></span></label><div><strong>Historical import</strong><div class="hint" style="margin:0">Also process older emails from the date below on the next full sync.</div></div></div>
        <div><label class="f">Import emails from</label><input class="input" type="datetime-local" id="historicalImportFrom" value="${local(s.historicalImportFrom)}" ${dis}></div></div>`)}
      ${card('AI decision thresholds', '', `<div class="form-grid">
        <div><label class="f">Min. classification confidence</label><input class="input" type="number" step="0.05" min="0" max="1" id="th-c" value="${s.thresholds.classification}" ${dis}><div class="hint">Below this → manual review.</div></div>
        <div><label class="f">Min. industry confidence</label><input class="input" type="number" step="0.05" min="0" max="1" id="th-i" value="${s.thresholds.industry}" ${dis}><div class="hint">Below this → unassigned queue.</div></div></div>`)}
      ${card('CRM behaviour', '', `<div class="form-grid">
        <div><label class="f">Create Zoho lead</label><select class="input" id="crmCreateOn" ${dis}><option value="auto" ${s.crmCreateOn === 'auto' ? 'selected' : ''}>Automatically, once routed</option><option value="approval" ${s.crmCreateOn === 'approval' ? 'selected' : ''}>Only after salesperson approval</option></select></div>
        <div class="row" style="align-self:end"><label class="switch"><input type="checkbox" id="zohoDedupe" ${s.zohoDedupe ? 'checked' : ''} ${dis}><span></span></label> Link existing lead with same email</div></div>`)}
    </div>
    <div class="stack">
      ${card('Gmail', `<span class="chip ${ig.gmail.connected ? 'on' : 'off'}"><span class="dot"></span>${ig.gmail.connected ? 'Connected' : 'Not connected'}</span>`, ig.gmail.connected
        ? `<dl class="kv"><dt>Mailbox</dt><dd>${esc(ig.gmail.email)}</dd><dt>Last sync</dt><dd>${fmtDate(ig.gmail.lastSyncAt)}</dd><dt>Push (Pub/Sub)</dt><dd>${ig.gmail.pushConfigured ? `Watch active until ${fmtDate(ig.gmail.watchExpiry)}` : 'Not configured – using periodic sync'}</dd><dt>Push endpoint</dt><dd class="mono xs">${esc(location.origin + s.pushEndpoint)}</dd></dl>
           <div class="row" style="margin-top:12px">${admin ? `<button class="btn" id="g-sync">${icon('refresh')} Sync now</button>${ig.gmail.pushConfigured ? `<button class="btn" id="g-watch">Renew push watch</button>` : ''}<span class="spacer"></span><button class="btn danger" id="g-disc">Disconnect</button>` : ''}</div>`
        : `<p class="small" style="margin-top:0">Connect the company sales mailbox with Google OAuth 2.0. Scopes requested: <span class="mono">gmail.readonly</span> (monitor) and <span class="mono">gmail.send</span> (approved replies only).</p>
           ${ig.gmail.configured ? (admin ? `<button class="btn primary" id="g-conn">${icon('mail')} Connect Gmail account</button>` : '') : `<div class="banner amber" style="margin:0">${icon('info')}<div>Add <span class="mono">GOOGLE_CLIENT_ID</span>, <span class="mono">GOOGLE_CLIENT_SECRET</span> and <span class="mono">GOOGLE_REDIRECT_URI</span> to <span class="mono">.env</span> and restart. Optional: <span class="mono">GMAIL_PUBSUB_TOPIC</span> for push notifications.</div></div>`}`)}
      ${card('Zoho CRM', `<span class="chip ${ig.zoho.configured ? 'on' : 'off'}"><span class="dot"></span>${ig.zoho.configured ? 'Configured' : 'Not connected'}</span>`, ig.zoho.configured
        ? `<dl class="kv"><dt>Data centre</dt><dd>zoho.${esc(ig.zoho.dc)}</dd><dt>Module</dt><dd>Leads (Lead Source = Email)</dd></dl>`
        : `<div class="banner amber" style="margin:0">${icon('info')}<div>Create a Zoho Self Client and set <span class="mono">ZOHO_CLIENT_ID</span>, <span class="mono">ZOHO_CLIENT_SECRET</span>, <span class="mono">ZOHO_REFRESH_TOKEN</span>, <span class="mono">ZOHO_DC</span> in <span class="mono">.env</span>. Scope: <span class="mono">ZohoCRM.modules.leads.ALL</span>.</div></div>`)}
      ${card('AI engine', `<span class="chip ${ig.ai.enabled ? 'on' : 'demo'}"><span class="dot"></span>${ig.ai.enabled ? 'Claude' : 'Rule engine'}</span>`, ig.ai.enabled
        ? `<dl class="kv"><dt>Model</dt><dd class="mono">${esc(ig.ai.model)}</dd><dt>Used for</dt><dd>Classification, extraction (incl. PDF &amp; image attachments), industry, draft personalisation</dd></dl>`
        : `<p class="small" style="margin:0">Running the built-in rule engine (conservative pattern matching – never invents values). Set <span class="mono">ANTHROPIC_API_KEY</span> in <span class="mono">.env</span> to enable Claude for full-language understanding, PDF drawings and images.</p>`)}
      ${admin ? card('Demo workspace', `<span class="chip ${state.meta.demoWorkspace ? 'demo' : 'off'}"><span class="dot"></span>${state.meta.demoWorkspace ? 'ON' : 'Off'}</span>`, `<p class="small" style="margin-top:0">Switch on to fill every module (Sales, Design, Production, Quality, Inventory, Dispatch, Payments) with realistic sample data for a customer demo. It is a <strong>separate dataset</strong> – your real data is never changed, and it comes back when you switch off. Everyone using the system sees the demo while it is on, so use it when the team is not working. Zoho and Gmail are never touched.</p>
        <div class="row"><button class="btn ${state.meta.demoWorkspace ? '' : 'primary'}" id="demo-ws">${state.meta.demoWorkspace ? 'Switch demo OFF' : 'Switch demo ON'}</button>${state.meta.demoWorkspace ? '<button class="btn danger" id="demo-rebuild">Rebuild demo data</button>' : ''}</div>`) : ''}
      ${card('Demo mode', `<label class="switch"><input type="checkbox" id="demoMode" ${s.demoMode ? 'checked' : ''} ${dis}><span></span></label>`, `<p class="small" style="margin-top:0">When integrations are not connected, CRM leads and approved sends are simulated and clearly labelled. Turn off for production so nothing is silently simulated.</p>${admin ? `<button class="btn danger" id="reset">${icon('refresh')} Reset demo data</button>` : ''}`)}
    </div>
  </div>`;
  if (!admin) return;
  const flipDemo = async (on, rebuild) => {
    const btn = $(on ? '#demo-ws' : '#demo-ws') || $('#demo-rebuild'); if (btn) { btn.disabled = true; btn.textContent = on ? 'Building demo data… (first time takes a little while)' : 'Switching…'; }
    try { await api('demo/workspace', { method: 'POST', body: { on, rebuild } }); location.hash = '#/dashboard'; location.reload(); }
    catch (e) { toast(e.message || 'Could not switch'); router(); }
  };
  if ($('#demo-ws')) $('#demo-ws').onclick = async () => {
    const on = !state.meta.demoWorkspace;
    if (await confirmBox(on ? 'Switch demo workspace ON' : 'Switch demo workspace OFF', on ? 'Everyone will see sample data until you switch it off. Real data is not changed. Continue?' : 'Go back to the real data?', on ? 'Switch ON' : 'Switch OFF', on)) await flipDemo(on, false);
  };
  if ($('#demo-rebuild')) $('#demo-rebuild').onclick = async () => { if (await confirmBox('Rebuild demo data', 'Throws away the current demo data and generates a fresh set. Real data is not affected.', 'Rebuild', true)) await flipDemo(true, true); };
  $('#save').onclick = async () => {
    const iso = (id) => ($('#' + id).value ? new Date($('#' + id).value).toISOString() : null);
    await tryAct(() => api('settings', { method: 'PUT', body: {
      companyName: $('#companyName').value, companyDomain: $('#companyDomain').value.trim().toLowerCase(), monitoringStartDate: iso('monitoringStartDate'), historicalImport: $('#historicalImport').checked, historicalImportFrom: iso('historicalImportFrom'),
      syncIntervalMin: Number($('#syncIntervalMin').value), thresholds: { classification: Number($('#th-c').value), industry: Number($('#th-i').value) }, crmCreateOn: $('#crmCreateOn').value, zohoDedupe: $('#zohoDedupe').checked, demoMode: $('#demoMode').checked,
    } }), 'Settings saved');
    state.meta = await api('meta');
  };
  if ($('#g-conn')) $('#g-conn').onclick = async () => { const r = await tryAct(() => api('gmail/auth')); location.href = r.url; };
  if ($('#g-sync')) $('#g-sync').onclick = async () => { const r = await tryAct(() => api('gmail/sync', { method: 'POST' })); toast(`Sync complete – ${r.count ?? 0} new`); router(); };
  if ($('#g-watch')) $('#g-watch').onclick = () => tryAct(() => api('gmail/watch', { method: 'POST' }), 'Push watch renewed');
  if ($('#g-disc')) $('#g-disc').onclick = async () => { if (await confirmBox('Disconnect Gmail', 'Stop monitoring the mailbox? Stored emails and enquiries are kept.', 'Disconnect', true)) { await api('gmail/disconnect', { method: 'POST' }); location.reload(); } };
  $('#reset').onclick = async () => { if (await confirmBox('Reset demo data', 'This clears all emails, enquiries, drafts and logs and replays the sample inbox. Configuration is kept.', 'Reset', true)) { await tryAct(() => api('demo/reset', { method: 'POST' }), 'Demo reset – replaying sample inbox'); location.hash = '#/dashboard'; } };
}

// ======================================================================
// Built-in CRM
// ======================================================================
const inr = (n) => {
  if (n == null || n === '' || isNaN(n)) return '—';
  n = Number(n);
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1).replace(/\.0$/, '')} L`;
  return `₹${n.toLocaleString('en-IN')}`;
};
const STAGE_COLOR = { New: 'grey', Contacted: 'blue', 'Requirement Clarification': 'amber', 'Quotation Sent': 'violet', Negotiation: 'navy', Won: 'green', Lost: 'red' };
const stagePill = (s) => pill(s, STAGE_COLOR[s]);
const dueTxt = (d) => {
  if (!d) return '';
  const days = Math.round((new Date(d.slice(0, 10)) - new Date(new Date().toISOString().slice(0, 10))) / 864e5);
  return days < 0 ? `<span style="color:var(--red-600);font-weight:600">${-days}d overdue</span>` : days === 0 ? '<span style="color:var(--amber-600);font-weight:600">due today</span>' : `due in ${days}d`;
};

async function askLostReason() {
  return new Promise((resolve) => {
    const m = modal({ title: 'Mark lead as Lost', body: `<label class="f">Reason *</label><select class="input" id="lr">${['Lost on price', 'Lost on delivery time', 'Technical non-compliance', 'Project cancelled / on hold', 'Went with existing supplier', 'No response from customer', 'Duplicate / not genuine'].map((r) => `<option>${r}</option>`).join('')}</select>`, foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn danger" id="ok">Mark Lost</button>' });
    $('#ok', m.el).onclick = () => { const v = $('#lr', m.el).value; m.close(); resolve(v); };
    $$('[data-dismiss]', m.el).forEach((b) => b.addEventListener('click', () => resolve(null)));
  });
}
async function moveStage(id, stage) {
  let lostReason;
  if (stage === 'Lost') { lostReason = await askLostReason(); if (!lostReason) return false; }
  await tryAct(() => api(`crm/leads/${id}`, { method: 'PATCH', body: { stage, lostReason } }), `Moved to ${stage}`);
  return true;
}

async function viewCrm(view, q) {
  const mode = q.get('view') || 'board';
  const params = new URLSearchParams(q);
  params.delete('view');
  const [leads, sum, inds, sps] = await Promise.all([api(`crm/leads?${params}`), api('crm/summary'), api('industries'), api('salespersons')]);
  const stages = state.meta.crmStages;
  const opt = (v, l, sel) => `<option value="${esc(v)}" ${sel === v ? 'selected' : ''}>${esc(l)}</option>`;
  const dueRow = (l) => {
    if (!l.nextTask?.dueAt) return '';
    const days = Math.round((new Date(l.nextTask.dueAt.slice(0, 10)) - new Date(new Date().toISOString().slice(0, 10))) / 864e5);
    const txt = days < 0 ? `${-days} day${days === -1 ? '' : 's'} overdue` : days === 0 ? 'Due today' : `Due in ${days} day${days === 1 ? '' : 's'}`;
    return `<div class="due ${days < 0 ? 'late' : ''}" title="${esc(l.nextTask.text)}">${icon('cal')}<span>${txt}</span></div>`;
  };
  const card = (l) => `<div class="deal" draggable="true" data-lead="${l.id}">
      <div class="deal-top"><span class="deal-id">${l.id}</span><button class="deal-more" data-more="${l.id}" title="Actions">${icon('dots')}</button></div>
      <div class="deal-co">${esc(l.account || l.contact)}</div>
      <div class="deal-title">${esc(l.title)}</div>
      <span class="deal-chip">${esc(l.vertical)}</span>
      ${dueRow(l)}
    </div>`;
  const overdue = sum.tasksOverdue;
  view.innerHTML = `
  <div class="page-head"><div><h2>Pipeline &amp; Leads</h2><p>Track enquiries, manage your sales pipeline and convert opportunities to orders.</p></div></div>
  <div class="kpis kpi-strip">
    <div class="kpi"><div class="k-label">Open Leads</div><div class="k-val">${sum.openLeads}</div><div class="k-sub">${sum.accounts} accounts · ${sum.contacts} contacts</div></div>
    <div class="kpi"><div class="k-label">Pipeline Value</div><div class="k-val">${inr(sum.openValue)}</div><div class="k-sub">Estimated, where entered</div></div>
    <div class="kpi"><div class="k-label">Won</div><div class="k-val">${sum.won}</div><div class="k-sub">${inr(sum.byStage.find((s) => s.stage === 'Won')?.value)}</div></div>
    <div class="kpi"><div class="k-label">Lost</div><div class="k-val">${sum.lost}</div><div class="k-sub">Reasons logged per lead</div></div>
    <div class="kpi" data-href="#/tasks"><div class="k-label">Follow-ups</div><div class="k-val">${sum.tasksOpen}</div><div class="k-sub ${overdue ? 'red' : ''}">${overdue ? `${overdue} overdue` : 'None overdue'}</div></div>
  </div>
  <div class="crm-bar">
    <div class="utabs">${[['board', 'Board'], ['list', 'List'], ['vertical', 'By Vertical']].map(([k, l]) => `<button class="${mode === k ? 'active' : ''}" data-mode="${k}">${l}</button>`).join('')}</div>
    <div class="search-box">${icon('search')}<input class="input" id="c-q" placeholder="Search lead, company, contact..." value="${esc(q.get('q') || '')}"></div>
    <select class="input sel" id="c-v"><option value="">All Verticals</option>${inds.filter((i) => i.name !== 'Unknown').map((i) => opt(i.name, i.name, q.get('vertical'))).join('')}</select>
    <select class="input sel" id="c-o"><option value="">All Salespeople</option>${state.user.salespersonId ? opt('me', 'My leads', q.get('owner')) : ''}${sps.map((s) => opt(s.id, s.name, q.get('owner'))).join('')}</select>
    ${mode === 'list' ? `<select class="input sel" id="c-s"><option value="">All Stages</option>${opt('open', 'Open stages', q.get('stage'))}${stages.map((s) => opt(s, s, q.get('stage'))).join('')}</select>` : ''}
    <span class="spacer"></span>
    <button class="btn black lg" id="new-lead">${icon('plus')} New Lead</button>
  </div>
  <div id="crm-body"></div>`;
  const body = $('#crm-body');
  if (mode === 'board') {
    body.innerHTML = `<div class="pipe">${stages.map((s) => {
      const ls = leads.filter((l) => l.stage === s);
      return `<div class="pcol" data-stage="${esc(s)}"><div class="pcol-head"><span class="pcol-name">${esc(s)}</span><span class="pcol-meta">${ls.length} · ${ls.length ? inr(ls.reduce((n, l) => n + (l.value || 0), 0)) : '₹0'}</span></div><div class="pcol-body">${ls.map(card).join('')}</div></div>`;
    }).join('')}</div>`;
    let dragId = null;
    $$('.deal', body).forEach((c) => { c.ondragstart = (e) => { dragId = c.dataset.lead; e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); }; c.ondragend = () => c.classList.remove('dragging'); });
    $$('.pcol', body).forEach((col) => {
      col.ondragover = (e) => { e.preventDefault(); col.classList.add('over'); };
      col.ondragleave = () => col.classList.remove('over');
      col.ondrop = async (e) => { e.preventDefault(); col.classList.remove('over'); const l = leads.find((x) => x.id === dragId); if (l && l.stage !== col.dataset.stage) { if (await moveStage(l.id, col.dataset.stage)) router(); } };
    });
    $$('[data-more]', body).forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      $$('.deal-menu').forEach((m) => m.remove());
      const l = leads.find((x) => x.id === b.dataset.more);
      const menu = document.createElement('div');
      menu.className = 'deal-menu';
      menu.innerHTML = `<button data-open>Open lead</button><div class="dm-h">Move to</div>${stages.filter((s) => s !== l.stage).map((s) => `<button data-to="${esc(s)}">${esc(s)}</button>`).join('')}`;
      b.closest('.deal').append(menu);
      menu.onclick = async (ev) => {
        ev.stopPropagation();
        const t = ev.target.closest('button');
        if (!t) return;
        menu.remove();
        if (t.hasAttribute('data-open')) location.hash = `#/crm/${l.id}`;
        else if (await moveStage(l.id, t.dataset.to)) router();
      };
      setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }));
    }));
  } else if (mode === 'list') {
    body.innerHTML = `<div class="card"><div class="card-body flush">${leads.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Lead</th><th>Account / contact</th><th>Vertical</th><th>Owner</th><th>Stage</th><th class="right">Value</th><th>Next follow-up</th><th>Last activity</th></tr></thead><tbody>
      ${leads.map((l) => `<tr class="click" data-lead="${l.id}"><td><div class="mono xs muted">${l.id}</div><div class="primary-text">${esc(l.title)}</div></td><td><div class="primary-text">${esc(l.account)}</div><div class="sub">${esc(l.contact)}</div></td><td class="nowrap">${esc(l.vertical)}</td><td class="nowrap">${esc(l.owner || '—')}</td><td>${stagePill(l.stage)}</td><td class="right num nowrap">${inr(l.value)}</td><td class="small">${l.nextTask ? `${esc(l.nextTask.text.slice(0, 40))}<div class="xs">${dueTxt(l.nextTask.dueAt)}</div>` : '<span class="muted">—</span>'}</td><td class="nowrap small">${ago(l.lastActivityAt)}</td></tr>`).join('')}</tbody></table></div>` : empty('No leads match.', 'crm')}</div></div>`;
  } else {
    body.innerHTML = `<div class="card"><div class="card-body flush"><table class="t"><thead><tr><th>Vertical</th><th>Salesperson</th><th class="right">Open leads</th><th class="right">Open value</th><th class="right">Won</th><th></th></tr></thead><tbody>
      ${sum.byVertical.filter((v) => v.vertical !== 'Unknown').map((v) => { const lead = leads.find((l) => l.vertical === v.vertical); return `<tr class="click" data-vert="${esc(v.vertical)}"><td class="primary-text">${esc(v.vertical)}</td><td>${esc(lead?.owner || '—')}</td><td class="right num">${v.open}</td><td class="right num">${inr(v.value)}</td><td class="right num">${v.won}</td><td class="right small muted">View board →</td></tr>`; }).join('')}
    </tbody></table></div></div>`;
    $$('[data-vert]', body).forEach((r) => (r.onclick = () => (location.hash = `#/crm?vertical=${encodeURIComponent(r.dataset.vert)}`)));
  }
  $$('[data-lead]', body).forEach((el) => el.addEventListener('click', (e) => { if (!e.target.closest('.deal-menu,[data-more]')) location.hash = `#/crm/${el.dataset.lead}`; }));
  $$('[data-href]', view).forEach((c) => (c.onclick = () => (location.hash = c.dataset.href)));
  const apply = (m = mode) => {
    const p = new URLSearchParams();
    if (m !== 'board') p.set('view', m);
    [['q', '#c-q'], ['vertical', '#c-v'], ['owner', '#c-o'], ['stage', '#c-s']].forEach(([k, s]) => { const v = $(s)?.value; if (v) p.set(k, v); });
    location.hash = `#/crm${p.toString() ? '?' + p : ''}`;
  };
  $$('[data-mode]', view).forEach((b) => (b.onclick = () => apply(b.dataset.mode)));
  ['#c-v', '#c-o', '#c-s'].forEach((s) => $(s) && ($(s).onchange = () => apply()));
  $('#c-q').onkeydown = (e) => e.key === 'Enter' && apply();
  $('#new-lead').onclick = () => newLeadModal(inds, sps);
}

function newLeadModal(inds, sps) {
  const m = modal({
    title: 'New lead',
    wide: true,
    body: `<p class="muted small" style="margin-top:0">For enquiries that arrive by phone, WhatsApp, exhibitions or walk-ins. Email enquiries are created automatically.</p>
    <div class="form-grid">
      <div><label class="f">Company *</label><input class="input" id="nl-co"></div><div><label class="f">City</label><input class="input" id="nl-city"></div>
      <div><label class="f">Contact name</label><input class="input" id="nl-name"></div><div><label class="f">Contact email</label><input class="input" id="nl-email"></div>
      <div><label class="f">Phone</label><input class="input" id="nl-phone"></div><div><label class="f">Source</label><select class="input" id="nl-src">${['Phone', 'WhatsApp', 'Exhibition / trade fair', 'Walk-in', 'Referral', 'Website form', 'Existing customer'].map((s) => `<option>${s}</option>`).join('')}</select></div>
      <div class="full"><label class="f">Requirement</label><input class="input" id="nl-title" placeholder="e.g. Metallic bellows DN 300 – 6 Nos"></div>
      <div><label class="f">Industry vertical *</label><select class="input" id="nl-v"><option value="">Choose…</option>${inds.filter((i) => i.name !== 'Unknown').map((i) => `<option>${esc(i.name)}</option>`).join('')}</select><div class="hint">Owner is set by the routing rules unless you pick one.</div></div>
      <div><label class="f">Owner</label><select class="input" id="nl-o"><option value="">Auto (routing rules)</option>${sps.filter((s) => s.active).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
      <div><label class="f">Estimated value (₹)</label><input class="input" id="nl-val" type="number" min="0"></div><div><label class="f">Expected close</label><input class="input" id="nl-close" type="date"></div>
    </div>`,
    foot: '<button class="btn" data-dismiss>Cancel</button><button class="btn primary" id="ok">Create lead</button>',
  });
  $('#ok', m.el).onclick = async () => {
    const b = { company: $('#nl-co', m.el).value.trim(), city: $('#nl-city', m.el).value.trim(), contact: $('#nl-name', m.el).value.trim(), email: $('#nl-email', m.el).value.trim(), phone: $('#nl-phone', m.el).value.trim(), source: $('#nl-src', m.el).value, title: $('#nl-title', m.el).value.trim(), vertical: $('#nl-v', m.el).value, ownerId: $('#nl-o', m.el).value || undefined, value: $('#nl-val', m.el).value, expectedClose: $('#nl-close', m.el).value };
    if (!b.company) return toast('Company is required', true);
    if (!b.vertical) return toast('Choose an industry vertical', true);
    const l = await tryAct(() => api('crm/leads', { body: b }), 'Lead created');
    m.close();
    location.hash = `#/crm/${l.id}`;
  };
}

async function viewLeadDetail(view, id) {
  const [l, sps] = await Promise.all([api(`crm/leads/${encodeURIComponent(id)}`), api('salespersons')]);
  const stages = state.meta.crmStages;
  const cur = stages.indexOf(l.stage);
  const ed = l.canEdit;
  const ACT = { note: ['edit', 'Note'], call: ['phone', 'Call'], meeting: ['people', 'Meeting'], task: ['task', 'Follow-up'], email: ['mail', 'Email'], stage: ['route', 'Stage'], system: ['cpu', 'System'] };
  view.innerHTML = `
  <div class="row small" style="margin-bottom:10px"><a href="#/crm">← Pipeline</a></div>
  <div class="enq-head">
    <div class="row"><span class="id">${esc(l.id)}</span>${stagePill(l.stage)}${pill(l.vertical, 'grey')}<span class="xs muted">Source: ${esc(l.source)}</span><span class="spacer"></span><span class="xs muted">Created ${fmtDate(l.createdAt)}</span></div>
    <h2>${esc(l.account)}</h2><div class="muted">${esc(l.title)}</div>
    <div class="stepper">${stages.map((s, i) => `<button class="st ${i < cur && l.stage !== 'Lost' ? 'done' : ''} ${s === l.stage ? 'cur ' + (s === 'Lost' ? 'lost' : s === 'Won' ? 'won' : '') : ''}" data-stage="${esc(s)}" ${ed ? '' : 'disabled'}>${esc(s)}</button>`).join('')}</div>
    ${l.stage === 'Lost' && l.lostReason ? `<div class="banner red" style="margin:12px 0 0">${icon('x')}<div>Lost – ${esc(l.lostReason)}</div></div>` : ''}
  </div>
  <div class="grid g-main" style="align-items:start">
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Lead details</h3><span class="spacer"></span>${ed ? '<button class="btn sm primary" id="save-lead">Save</button>' : ''}</div><div class="card-body"><div class="form-grid">
        <div class="full"><label class="f">Requirement</label><input class="input" id="ld-title" value="${esc(l.title)}" ${ed ? '' : 'disabled'}></div>
        <div><label class="f">Estimated value (₹)</label><input class="input" type="number" min="0" id="ld-val" value="${l.value ?? ''}" ${ed ? '' : 'disabled'}><div class="hint">${inr(l.value)}</div></div>
        <div><label class="f">Expected close</label><input class="input" type="date" id="ld-close" value="${esc(l.expectedClose || '')}" ${ed ? '' : 'disabled'}></div>
        <div><label class="f">Owner</label><select class="input" id="ld-owner" ${ed ? '' : 'disabled'}>${sps.map((s) => `<option value="${s.id}" ${s.id === l.ownerId ? 'selected' : ''}>${esc(s.name)}${s.active ? '' : ' (disabled)'}</option>`).join('')}</select></div>
        <div><label class="f">Industry vertical</label><input class="input" value="${esc(l.vertical)}" disabled></div>
      </div></div></div>
      <div class="grid g-2">
        <div class="card"><div class="card-head">${icon('building')}<h3>Account</h3><span class="spacer"></span><a class="small" href="#/accounts/${esc(l.accountId)}">Open →</a></div><div class="card-body"><dl class="kv"><dt>Company</dt><dd>${esc(l.accountObj?.name)}</dd><dt>Location</dt><dd>${esc([l.accountObj?.city, l.accountObj?.country].filter(Boolean).join(', ') || '—')}</dd><dt>Website</dt><dd>${esc(l.accountObj?.website || '—')}</dd><dt>Domain</dt><dd>${esc(l.accountObj?.domain || '—')}</dd></dl></div></div>
        <div class="card"><div class="card-head">${icon('user')}<h3>Contact</h3></div><div class="card-body"><dl class="kv"><dt>Name</dt><dd>${esc(l.contactObj?.name)}</dd><dt>Email</dt><dd>${esc(l.contactObj?.email || '—')}</dd><dt>Phone</dt><dd>${esc(l.contactObj?.phone || '—')}</dd></dl></div></div>
      </div>
      <div class="card"><div class="card-head"><h3>Linked enquiries</h3><span class="spacer"></span><span class="xs muted">${l.enquiries.length}</span></div><div class="card-body flush">${l.enquiries.length ? enquiryTable(l.enquiries, { compact: true }) : '<div class="empty">Created manually – no email enquiry.</div>'}</div></div>
    </div>
    <div class="stack">
      ${ed ? `<div class="card"><div class="card-head"><h3>Log activity</h3></div><div class="card-body stack">
        <div class="seg" id="act-type">${['note', 'call', 'meeting', 'task'].map((t, i) => `<button class="${i === 0 ? 'on' : ''}" data-t="${t}">${ACT[t][1]}</button>`).join('')}</div>
        <textarea class="input" id="act-text" rows="3" placeholder="What happened, or what needs to happen next?"></textarea>
        <div class="row"><div id="due-wrap" class="row hidden"><label class="f" style="margin:0">Due</label><input class="input sm" type="date" id="act-due" style="width:auto"></div><span class="spacer"></span><button class="btn primary" id="act-add">Add</button></div>
      </div></div>` : ''}
      <div class="card"><div class="card-head"><h3>Activity</h3><span class="spacer"></span><span class="xs muted">${l.activities.length}</span></div>
        <ul class="feed">${l.activities.map((a) => `<li><span class="ic ${a.type === 'task' ? 'warn' : a.by !== 'AI' && a.by !== 'System' ? 'user' : ''}">${icon(ACT[a.type]?.[0] || 'info')}</span><div>
          <div class="msg">${a.type === 'task' ? `<label class="row" style="align-items:flex-start;gap:7px"><input type="checkbox" data-task="${a.id}" ${a.done ? 'checked' : ''} ${ed ? '' : 'disabled'}><span style="${a.done ? 'text-decoration:line-through;color:var(--grey-500)' : ''}">${esc(a.text)}</span></label>` : esc(a.text)}</div>
          <div class="meta">${esc(ACT[a.type]?.[1] || a.type)} · ${esc(a.by)} · ${fmtShort(a.at)}${a.type === 'task' && a.dueAt && !a.done ? ` · ${dueTxt(a.dueAt)}` : ''}</div></div></li>`).join('')}</ul></div>
    </div>
  </div>`;
  if (!ed) return;
  $$('.stepper .st', view).forEach((b) => (b.onclick = async () => { if (b.dataset.stage !== l.stage && (await moveStage(l.id, b.dataset.stage))) router(); }));
  $('#save-lead').onclick = async () => {
    const body = { title: $('#ld-title').value, value: $('#ld-val').value, expectedClose: $('#ld-close').value, ownerId: $('#ld-owner').value };
    if (String(l.value ?? '') === body.value) delete body.value;
    await tryAct(() => api(`crm/leads/${l.id}`, { method: 'PATCH', body }), 'Lead saved');
    router();
  };
  let type = 'note';
  $$('#act-type button', view).forEach((b) => (b.onclick = () => { type = b.dataset.t; $$('#act-type button', view).forEach((x) => x.classList.toggle('on', x === b)); $('#due-wrap').classList.toggle('hidden', type !== 'task'); }));
  $('#act-add').onclick = async () => {
    const text = $('#act-text').value.trim();
    if (!text) return toast('Write something first', true);
    await tryAct(() => api(`crm/leads/${l.id}/activities`, { body: { type, text, dueAt: type === 'task' ? $('#act-due').value || null : null } }), 'Activity logged');
    router();
  };
  $$('[data-task]', view).forEach((c) => (c.onchange = async () => { await tryAct(() => api(`crm/activities/${c.dataset.task}`, { method: 'PATCH', body: { done: c.checked } }), c.checked ? 'Follow-up done' : 'Reopened'); router(); }));
}

async function viewAccounts(view, q, id) {
  if (id) {
    const a = await api(`crm/accounts/${encodeURIComponent(id)}`);
    view.innerHTML = `<div class="row small" style="margin-bottom:10px"><a href="#/accounts">← Accounts</a></div>
    <div class="enq-head"><div class="row"><span class="id">${esc(a.id)}</span>${a.vertical ? pill(a.vertical, 'grey') : ''}</div><h2>${esc(a.name)}</h2><div class="muted">${esc([a.city, a.country].filter(Boolean).join(', '))}${a.website ? ' · ' + esc(a.website) : ''}${a.domain ? ' · ' + esc(a.domain) : ''}</div></div>
    <div class="grid g-main" style="align-items:start">
      <div class="card"><div class="card-head"><h3>Leads</h3></div><div class="card-body flush"><table class="t"><thead><tr><th>Lead</th><th>Vertical</th><th>Owner</th><th>Stage</th><th class="right">Value</th></tr></thead><tbody>${a.leads.map((l) => `<tr class="click" data-lead="${l.id}"><td><div class="mono xs muted">${l.id}</div><div class="primary-text">${esc(l.title)}</div></td><td>${esc(l.vertical)}</td><td>${esc(l.owner || '—')}</td><td>${stagePill(l.stage)}</td><td class="right num">${inr(l.value)}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="card"><div class="card-head"><h3>Contacts</h3></div><div class="card-body flush">${a.contacts.map((p) => `<div class="list-item" style="cursor:default"><div style="font-weight:600">${esc(p.name)}</div><div class="xs muted">${esc(p.email)}${p.phone ? ' · ' + esc(p.phone) : ''}</div></div>`).join('')}</div></div>
    </div>`;
    $$('[data-lead]', view).forEach((r) => (r.onclick = () => (location.hash = `#/crm/${r.dataset.lead}`)));
    return;
  }
  const tab = q.get('tab') || 'accounts';
  const [accs, cons] = await Promise.all([api('crm/accounts'), api('crm/contacts')]);
  view.innerHTML = `<div class="page-head"><div><h2>Accounts &amp; contacts</h2><p>Companies and people, built up automatically from enquiries and deduplicated by email domain and contact email.</p></div></div>
  <div class="tabs"><button class="${tab === 'accounts' ? 'active' : ''}" data-tab="accounts">Accounts<span class="n">${accs.length}</span></button><button class="${tab === 'contacts' ? 'active' : ''}" data-tab="contacts">Contacts<span class="n">${cons.length}</span></button></div>
  <div class="card"><div class="card-body flush">${tab === 'accounts'
    ? `<table class="t"><thead><tr><th>Account</th><th>Vertical</th><th>Location</th><th class="right">Contacts</th><th class="right">Open leads</th><th class="right">Open value</th><th class="right">Won</th></tr></thead><tbody>${accs.map((a) => `<tr class="click" data-acc="${a.id}"><td><div class="mono xs muted">${a.id}</div><div class="primary-text">${esc(a.name)}</div></td><td>${esc(a.vertical || '—')}</td><td>${esc([a.city, a.country].filter(Boolean).join(', ') || '—')}</td><td class="right num">${a.contacts}</td><td class="right num">${a.openLeads}</td><td class="right num">${inr(a.value)}</td><td class="right num">${a.won}</td></tr>`).join('')}</tbody></table>`
    : `<table class="t"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Account</th><th class="right">Leads</th></tr></thead><tbody>${cons.map((p) => `<tr class="click" data-acc="${p.accountId}"><td class="primary-text">${esc(p.name)}</td><td>${esc(p.email || '—')}</td><td>${esc(p.phone || '—')}</td><td>${esc(p.account)}</td><td class="right num">${p.leads}</td></tr>`).join('')}</tbody></table>`}</div></div>`;
  $$('[data-tab]', view).forEach((b) => (b.onclick = () => (location.hash = `#/accounts?tab=${b.dataset.tab}`)));
  $$('[data-acc]', view).forEach((r) => (r.onclick = () => (location.hash = `#/accounts/${r.dataset.acc}`)));
}

async function viewTasks(view, q) {
  const mine = q.get('mine') === '1' || (q.get('mine') == null && !!state.user.salespersonId);
  const tasks = await api(`crm/tasks${mine ? '?mine=1' : ''}`);
  const today = new Date().toISOString().slice(0, 10);
  const groups = [['Overdue', (t) => !t.done && t.dueAt && t.dueAt < today], ['Today', (t) => !t.done && t.dueAt === today], ['Upcoming', (t) => !t.done && (!t.dueAt || t.dueAt > today)], ['Done', (t) => t.done]];
  view.innerHTML = `<div class="page-head"><div><h2>Follow-ups</h2><p>Tasks across all leads – calls to make, offers to send, drawings to review.</p></div><span class="spacer"></span>
    <div class="seg"><button class="${mine ? '' : 'on'}" data-m="0">Everyone</button><button class="${mine ? 'on' : ''}" data-m="1">Mine</button></div></div>
  ${groups.map(([g, fn]) => { const ts = tasks.filter(fn); return ts.length ? `<div class="card" style="margin-bottom:14px"><div class="card-head"><h3>${g}</h3><span class="xs muted">${ts.length}</span></div><div class="card-body flush"><table class="t"><tbody>${ts.map((t) => `<tr><td style="width:30px"><input type="checkbox" data-task="${t.id}" ${t.done ? 'checked' : ''}></td><td><div class="primary-text" style="${t.done ? 'text-decoration:line-through;color:var(--grey-500)' : ''}">${esc(t.text)}</div><div class="sub"><a href="#/crm/${t.lead.id}">${esc(t.lead.id)} · ${esc(t.lead.account)}</a> · ${esc(t.lead.vertical)}</div></td><td class="nowrap small">${esc(t.lead.owner || '—')}</td><td class="nowrap small">${t.dueAt ? fmtDate(t.dueAt).split(',')[0] : 'No date'}</td><td class="nowrap small">${t.done ? '' : dueTxt(t.dueAt)}</td></tr>`).join('')}</tbody></table></div></div>` : ''; }).join('') || `<div class="card">${empty('No follow-ups yet. Add one from any lead.', 'task')}</div>`}`;
  $$('[data-m]', view).forEach((b) => (b.onclick = () => (location.hash = `#/tasks?mine=${b.dataset.m}`)));
  $$('[data-task]', view).forEach((c) => (c.onchange = async () => { await tryAct(() => api(`crm/activities/${c.dataset.task}`, { method: 'PATCH', body: { done: c.checked } }), c.checked ? 'Done' : 'Reopened'); router(); }));
}

// ======================================================================
// System architecture (live from configuration)
// ======================================================================
async function viewArchitecture(view) {
  const [inds, rules, sps, rows] = await Promise.all([api('industries'), api('routing-rules'), api('salespersons'), api('enquiries')]);
  const ig = state.meta.integrations;
  const mode = (live, label) => pill(live ? `Live · ${label}` : `Mock · ${label}`, live ? 'green' : 'amber');
  const stages = [
    ['1', 'Email arrives', 'Company sales inbox. Push notification + periodic sync; duplicates and pre-start-date mail skipped.', mode(ig.gmail.connected, ig.gmail.connected ? 'Gmail API' : 'demo inbox')],
    ['2', 'Classify', 'Enquiry / quotation / follow-up / vendor / spam. Spam, vendor and internal mail never become leads.', mode(ig.ai.enabled, ig.ai.enabled ? 'Claude' : 'rule engine')],
    ['3', 'Extract', 'Customer, enquiry and technical specs from body + PDF / DOCX / XLSX / images. Missing = Missing, never assumed.', mode(ig.ai.enabled, ig.ai.enabled ? 'Claude' : 'rule engine')],
    ['4', 'Identify vertical', 'One of the 7 Shivam Cast verticals, with reason and confidence. Low confidence → manual review.', mode(ig.ai.enabled, ig.ai.enabled ? 'Claude' : 'rule engine')],
    ['5', 'Route', 'Vertical N → Salesperson N via the routing table below. In-app notification to the owner.', pill('Routing engine', 'blue')],
    ['6', 'Create CRM lead', 'Account, contact and lead in the built-in CRM for every vertical; owner = assigned salesperson. Repeat enquiries link to the open lead.', pill(ig.zoho.configured ? 'Built-in CRM + Zoho sync' : 'Built-in CRM', 'blue')],
    ['7', 'Draft replies', 'Acknowledgement always; technical clarification when required fields are missing.', pill('Templates + AI', 'blue')],
    ['8', 'Human approval → send', 'Salesperson edits, previews and explicitly approves. Sent in the customer’s original thread.', mode(ig.gmail.connected, ig.gmail.connected ? 'Gmail send' : 'simulated send')],
  ];
  const verticals = inds.filter((i) => i.name !== 'Unknown');
  const matrix = verticals.map((v, n) => {
    const r = rules.filter((x) => x.industryId === v.id && x.active).sort((a, b) => a.priority - b.priority)[0];
    const s = r && sps.find((x) => x.id === r.salespersonId);
    const mine = rows.filter((e) => e.industry === v.name);
    return `<tr><td class="num muted">${n + 1}</td><td><div class="primary-text">${esc(v.name)}</div><div class="sub">${esc(v.description)}</div></td><td class="muted">→</td>
      <td>${s ? `<div class="row"><span class="lane-head" style="padding:0"><span class="av">${initials(s.name)}</span></span><div><div class="primary-text">${esc(s.name)}</div><div class="sub">${esc(s.email)}</div></div></div>` : pill('No rule – manual review', 'amber')}</td>
      <td class="right num">${mine.length}</td><td class="right num">${mine.filter((e) => e.crm === 'Created').length}</td></tr>`;
  }).join('');
  const unk = rows.filter((e) => !e.assignedTo && !['Irrelevant', 'Duplicate'].includes(e.status)).length;
  const box = (t, items, tone) => `<div class="arch-box ${tone || ''}"><div class="arch-title">${t}</div>${items.map((i) => { const m = i.match(/^(<svg[^]*?<\/svg>)\s*([^]*)$/); return `<div class="arch-item">${m ? `${m[1]}<span>${m[2]}</span>` : i}</div>`; }).join('')}</div>`;
  view.innerHTML = `
  <div class="page-head"><div><h2>System architecture</h2><p>How an emailed enquiry becomes an assigned CRM lead. Everything on this page reflects the current configuration.</p></div><span class="spacer"></span>
    ${!ig.gmail.connected && !ig.zoho.configured ? pill('Mock-up mode – no external systems connected', 'amber') : ''}</div>

  <div class="card" style="margin-bottom:16px"><div class="card-head"><h3>Enquiry pipeline</h3><span class="spacer"></span><span class="xs muted">Runs automatically per email · nothing leaves the company without step 8</span></div>
    <div class="flow-steps">${stages.map(([n, t, d, m], i) => `<div class="fstep"><div class="fnum">${n}</div><div class="ftitle">${t}</div><div class="fdesc">${d}</div><div class="fmode">${m}</div></div>${i < stages.length - 1 ? '<div class="farrow">→</div>' : ''}`).join('')}</div></div>

  <div class="grid g-main" style="align-items:start">
    <div class="card"><div class="card-head"><h3>Vertical → salesperson routing</h3><span class="spacer"></span><a class="small" href="#/routing">Edit rules →</a></div><div class="card-body flush">
      <table class="t"><thead><tr><th>#</th><th>Industry vertical</th><th></th><th>Salesperson</th><th class="right">Enquiries</th><th class="right">CRM leads</th></tr></thead><tbody>${matrix}
      <tr style="background:var(--amber-50)"><td class="muted">—</td><td><div class="primary-text">Unknown / low confidence</div><div class="sub">AI can't tell the vertical with confidence</div></td><td class="muted">→</td><td>${pill('Manual review queue', 'amber')}<div class="sub">Sales manager confirms the vertical, then it routes</div></td><td class="right num">${unk}</td><td class="right num">—</td></tr></tbody></table></div></div>
    <div class="stack">
      ${box('Inputs', [`${icon('mail')} Company sales inbox – ${ig.gmail.connected ? 'Gmail API (OAuth 2.0)' : '<strong>mock</strong>: demo inbox + “Simulate incoming email”'}`, `${icon('clip')} Attachments: PDF, DOCX, XLSX, JPG, PNG; CAD kept for engineering`])}
      ${box('Core (this application)', [`${icon('cpu')} AI engine – ${ig.ai.enabled ? esc(ig.ai.model) : 'rule engine (Claude when a key is added)'}`, `${icon('route')} Routing engine – vertical rules, fallback, unassigned queue`, `${icon('approve')} Approval gate – drafts, edit, preview, explicit send`, `${icon('logs')} Audit log, activity timeline, notifications`, `${icon('tpl')} Store – JSON file now, Postgres-ready`], 'core')}
      ${box('Outputs', [`${icon('crm')} Built-in CRM – pipeline, accounts, contacts, follow-ups${ig.zoho.configured ? ' (mirrored to Zoho)' : ''}`, `${icon('ext')} Zoho CRM sync – ${ig.zoho.configured ? 'live' : 'optional, off'}`, `${icon('send')} Customer replies – ${ig.gmail.connected ? 'Gmail, same thread' : '<strong>simulated</strong> send, recorded in history'}`, `${icon('bell')} Salesperson in-app notifications`])}
      <div class="banner blue" style="margin:0">${icon('info')}<div><strong>Going live later</strong> needs no code change: add Gmail, Zoho and Claude keys to <span class="mono">.env</span>, connect the inbox in Settings, and turn Demo mode off. Zoho users map to salespeople via “Zoho CRM user ID”.</div></div>
    </div>
  </div>`;
}

// ======================================================================
// Login + boot
// ======================================================================
async function renderLogin(err) {
  const cfg = await fetch('/api/public-config').then((r) => r.json()).catch(() => ({ demo: false }));
  $('#app').innerHTML = `<div class="login">
    <div class="login-art">
      <div class="brand-logo lg"><img src="/logo.png" alt="Shivam Cast Products – Manufacturers &amp; Engineers"></div>
      <h1>Every enquiry read, routed and ready for your sales team.</h1>
      <p>Monitors the sales inbox, extracts customer and technical details, flags what's missing, assigns the right salesperson and prepares replies – nothing is sent without approval.</p>
      <div class="flow">${['Email received', 'Classified', 'Specs extracted', 'Industry identified', 'Salesperson assigned', 'Zoho CRM lead', 'Reply drafted', 'Human approval'].map((s, i, a) => `<span>${s}</span>${i < a.length - 1 ? '<span class="arrow">→</span>' : ''}`).join('')}</div>
    </div>
    <div class="login-form"><form id="lf">
      <img src="/logo.png" alt="Shivam Cast Products" style="height:44px;display:block;margin-bottom:22px"><h2>Sign in</h2><p class="muted" style="margin:0 0 22px">Sales Enquiry Automation System</p>
      ${err ? `<div class="banner red">${icon('alert')}<div>${esc(err)}</div></div>` : ''}
      <div class="stack"><div><label class="f">Email</label><input class="input" id="le" type="email" autocomplete="username" required></div>
      <div><label class="f">Password</label><input class="input" id="lp" type="password" autocomplete="current-password" required></div>
      <button class="btn primary" style="width:100%;justify-content:center;height:38px">Sign in</button></div>
      ${cfg.demo ? `<div class="demo-creds"><strong>Demo logins</strong> (password <span class="mono">shivam123</span>)<br>
        <button type="button" data-u="admin@shivamcast.demo">admin@shivamcast.demo – Administrator</button>
        <button type="button" data-u="arjun.rao@shivamcast.demo">arjun.rao@shivamcast.demo – Power &amp; Energy</button>
        <button type="button" data-u="neha.shah@shivamcast.demo">neha.shah@shivamcast.demo – HVAC &amp; Building Services</button>
        <button type="button" data-u="ketan.joshi@shivamcast.demo">ketan.joshi@shivamcast.demo – Design Engineer</button>
        <button type="button" data-u="mehul.trivedi@shivamcast.demo">mehul.trivedi@shivamcast.demo – Design Manager</button>
        <button type="button" data-u="ramesh.iyer@shivamcast.demo">ramesh.iyer@shivamcast.demo – Production Manager</button>
        <button type="button" data-u="manoj.kumar@shivamcast.demo">manoj.kumar@shivamcast.demo – Production Operator</button>
        <button type="button" data-u="vikas.rao@shivamcast.demo">vikas.rao@shivamcast.demo – Quality Manager</button>
        <button type="button" data-u="anita.desai@shivamcast.demo">anita.desai@shivamcast.demo – Quality Inspector</button>
        <span class="xs muted">…one login per vertical salesperson (see Salespersons)</span></div>` : ''}
    </form></div></div>`;
  $$('[data-u]').forEach((b) => (b.onclick = () => { $('#le').value = b.dataset.u; $('#lp').value = 'shivam123'; }));
  if (!cfg.demo) $('#le').focus();
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    try { state.user = await api('login', { body: { email: $('#le').value, password: $('#lp').value } }); await boot(); } catch (er) { renderLogin(er.message); }
  };
}

async function boot() {
  try { state.user = state.user || (await api('me')); } catch { return renderLogin(); }
  if (state.user.mustChangePassword) return renderChangePassword(true);
  state.meta = await api('meta');
  renderShell();
  router();
}
function renderChangePassword(forced) {
  $('#app').innerHTML = `<div class="login"><div class="login-form" style="margin:auto"><form id="cp">
    <img src="/logo.png" alt="Shivam Cast Products" style="height:44px;display:block;margin-bottom:22px"><h2>${forced ? 'Choose a new password' : 'Change password'}</h2>
    <p class="muted" style="margin:0 0 18px">${forced ? 'Your account was set up with a temporary password. Choose your own before continuing.' : 'You stay signed in here; your other sessions are signed out.'}</p>
    <div id="cp-err"></div>
    <div class="stack"><div><label class="f">Current password</label><input class="input" id="cp-c" type="password" autocomplete="current-password" required></div>
    <div><label class="f">New password</label><input class="input" id="cp-n" type="password" autocomplete="new-password" required><div class="hint">At least 10 characters, with letters and numbers. Not a common password.</div></div>
    <div><label class="f">Repeat new password</label><input class="input" id="cp-r" type="password" autocomplete="new-password" required></div>
    <button class="btn primary" style="width:100%;justify-content:center;height:38px">Save password</button>
    ${forced ? '' : '<button type="button" class="btn" id="cp-x" style="width:100%;justify-content:center;margin-top:8px">Cancel</button>'}</div></form></div></div>`;
  if ($('#cp-x')) $('#cp-x').onclick = () => boot();
  $('#cp').onsubmit = async (e) => {
    e.preventDefault();
    const err = (m) => ($('#cp-err').innerHTML = `<div class="banner red" style="margin-bottom:12px">${icon('alert')}<div>${esc(m)}</div></div>`);
    if ($('#cp-n').value !== $('#cp-r').value) return err("The two new passwords don't match");
    try { state.user = await api('account/password', { body: { current: $('#cp-c').value, next: $('#cp-n').value } }); toast('Password changed'); await boot(); } catch (er) { err(er.message); }
  };
}
boot();
