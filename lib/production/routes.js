// HTTP routes for Production & Job Cards (/api/production/...). Roles are enforced here, not only in the UI.
import { db, save, uid, now, hashPassword } from '../store.js';
import * as S from './service.js';
import * as D from '../design/model.js';
import { passwordProblem } from '../security.js';

export async function productionApi(req, res, url, user, h) {
  const { json, fail, body } = h;
  const [r0, r1, r2, r3, r4, r5] = url.pathname.replace(/^\/api\/production\/?/, '').split('/').map(decodeURIComponent);
  const P = S.ensureProduction();
  const need = (perm) => { if (!S.can(user, perm)) throw new S.Rule(`Your role (${S.ROLE_LABEL[user.role] || user.role}) cannot do this`, 403); };
  try {
    need('view');
    if (r0 === 'meta') {
      return json(res, 200, {
        stages: S.STAGES, stageLabels: S.STAGE_LABEL, stepStatus: S.STEP_STATUS, jobStatus: S.JOB_STATUS, materialStatus: S.MATERIAL_STATUS,
        roles: S.ROLE_LABEL, permissions: S.permissionsFor(user), matrix: S.PERM_MATRIX, routes: P.routes, settings: P.settings,
        users: db.users.filter((u) => u.role.startsWith('production') || u.role === 'quality' || u.role === 'admin').map((u) => ({ id: u.id, name: u.name, role: u.role, email: u.email })),
        readyProjects: (D.ensureDesign().projects || []).filter((p) => p.status === 'Ready for Procurement / Production Handoff' && !P.jobs.some((j) => j.designProjectId === p.id && j.status !== 'Cancelled')).map((p) => ({ id: p.id, customer: p.customer, soNo: p.salesOrderNo, productType: p.productType, size: p.size, quantity: p.quantity })),
      });
    }
    if (r0 === 'dashboard') return json(res, 200, S.dashboard());
    if (r0 === 'calendar') return json(res, 200, S.calendar(url.searchParams.get('from'), url.searchParams.get('to')));
    if (r0 === 'reports') return json(res, 200, S.reports());
    if (r0 === 'audit') return json(res, 200, P.audit.slice(0, 500));

    // ---- configuration ----
    if (r0 === 'routes') {
      if (req.method === 'GET') return json(res, 200, P.routes);
      need('config.edit');
      const b = await body(req);
      if (req.method === 'POST') {
        const base = b.cloneOf ? P.routes.find((r) => r.id === b.cloneOf) : S.formatRoute();
        const r = JSON.parse(JSON.stringify(base));
        r.id = uid('rt_'); r.name = b.name || `${base.name} (copy)`; r.productMatch = b.productMatch || base.productMatch;
        for (const s of r.sections) { s.key = uid('sec_'); for (const x of s.steps) x.key = uid('st_'); }
        P.routes.push(r); S.log(null, 'config.route', `Route "${r.name}" created`, user.name); return json(res, 201, r);
      }
      const r = P.routes.find((x) => x.id === r1);
      if (!r) return fail(res, 404, 'Route not found');
      if (req.method === 'DELETE') { if (P.routes.length === 1) return fail(res, 409, 'Keep at least one route'); P.routes = P.routes.filter((x) => x.id !== r1); S.log(null, 'config.route', `Route "${r.name}" deleted`, user.name); return json(res, 200, { ok: true }); }
      if (!Array.isArray(b.sections)) return fail(res, 400, 'sections[] required');
      for (const s of b.sections) { if (!S.STAGES.includes(s.stage)) return fail(res, 400, `Unknown stage for ${s.name}`); s.key ||= uid('sec_'); for (const x of s.steps || []) x.key ||= uid('st_'); }
      Object.assign(r, { name: b.name ?? r.name, productMatch: b.productMatch ?? r.productMatch, sections: b.sections });
      save(); S.log(null, 'config.route', `Route "${r.name}" updated (${r.sections.length} sections) – existing job cards keep their own copy`, user.name);
      return json(res, 200, r);
    }
    if (r0 === 'settings' && req.method === 'PUT') { need('config.edit'); const b = await body(req); Object.assign(P.settings, { serialPattern: b.serialPattern || P.settings.serialPattern, warnDays: Number(b.warnDays) || P.settings.warnDays }); save(); S.log(null, 'config.settings', 'Production settings updated', user.name); return json(res, 200, P.settings); }
    if (r0 === 'users') {
      need('users.manage');
      const b = await body(req);
      if (req.method === 'POST') {
        if (!b.email || !b.name) return fail(res, 400, 'Name and email are required');
        const weak = passwordProblem(b.password, { email: b.email });
        if (weak) return fail(res, 400, `Temporary password: ${weak}`);
        if (!S.ROLE_LABEL[b.role]) return fail(res, 400, 'Unknown role');
        if (db.users.some((u) => u.email.toLowerCase() === b.email.toLowerCase())) return fail(res, 409, 'User exists');
        const u = { id: uid('usr_'), name: b.name, email: b.email, role: b.role, salespersonId: null, password: hashPassword(b.password), mustChangePassword: true, createdAt: now() };
        db.users.push(u); save(); S.log(null, 'users', `User ${u.name} (${S.ROLE_LABEL[u.role]}) added`, user.name);
        return json(res, 201, { id: u.id, name: u.name, email: u.email, role: u.role });
      }
      const u = db.users.find((x) => x.id === r1);
      if (!u) return fail(res, 404, 'User not found');
      if (b.role && S.ROLE_LABEL[b.role]) { if (u.id === user.id) return fail(res, 409, 'You cannot change your own role'); S.log(null, 'users', `${u.name}: role ${S.ROLE_LABEL[u.role]} → ${S.ROLE_LABEL[b.role]}`, user.name); u.role = b.role; }
      save(); return json(res, 200, { id: u.id, name: u.name, role: u.role });
    }

    // ---- job cards ----
    if (r0 === 'jobs' && !r1) {
      if (req.method === 'GET') {
        let list = P.jobs.map(S.jobSummary);
        const q = (url.searchParams.get('q') || '').toLowerCase(), st = url.searchParams.get('status'), stage = url.searchParams.get('stage'), from = url.searchParams.get('from'), to = url.searchParams.get('to'), person = url.searchParams.get('person');
        if (q) list = list.filter((j) => JSON.stringify([j.id, j.soNo, j.customer, j.partDescription]).toLowerCase().includes(q));
        if (st === 'Delayed') list = list.filter((j) => j.delayed); else if (st) list = list.filter((j) => j.status === st);
        if (stage) list = list.filter((j) => j.stage === stage);
        if (from) list = list.filter((j) => (j.committedDate || j.issueDate) >= from);
        if (to) list = list.filter((j) => (j.committedDate || j.issueDate) <= to);
        if (person) list = list.filter((j) => { const job = S.getJob(j.id); return job.managerId === person || job.sections.some((s) => s.assigneeId === person); });
        if (user.role === 'production_operator') list = list.filter((j) => S.getJob(j.id).sections.some((s) => s.assigneeId === user.id));
        return json(res, 200, list);
      }
      need('job.create');
      const b = await body(req);
      let job;
      if (b.designProjectId) {
        const p = D.ensureDesign().projects.find((x) => x.id === b.designProjectId);
        if (!p) return fail(res, 404, 'Design project not found');
        job = S.jobFromDesign(p, b, user);
      } else job = S.importedJob(b, user);
      save();
      return json(res, 201, S.jobSummary(job));
    }
    if (r0 === 'jobs' && r1) {
      const job = S.getJob(r1);
      if (!job) return fail(res, 404, 'Job card not found');
      if (user.role === 'production_operator' && !job.sections.some((s) => s.assigneeId === user.id)) return fail(res, 403, 'This job is not assigned to you');
      if (!r2 && req.method === 'GET') {
        const v = S.jobView(job);
        const dp = job.designProjectId && D.ensureDesign().projects.find((p) => p.id === job.designProjectId);
        return json(res, 200, { ...v, managerName: db.users.find((u) => u.id === job.managerId)?.name || null, assigneeNames: Object.fromEntries(db.users.map((u) => [u.id, u.name])), permissions: S.permissionsFor(user), design: dp ? { id: dp.id, status: dp.status, bomRev: dp.revisions?.bom, drawing: job.drawingNo, files: dp.documents.filter((d) => !d.superseded && ['drawing', 'qap'].includes(d.type) && d.status === 'Approved').map((d) => ({ type: d.type, number: d.number, rev: d.rev, fileId: d.fileId, final: d.final })) } : null });
      }
      if (r2 === 'print') return sendPrint(res, job, url.searchParams.get('blank') === '1');
      if (!r2 && req.method === 'PATCH') { need('job.edit'); const b = await body(req); S.editHeader(job, b, user); save(); return json(res, 200, S.jobSummary(job)); }
      if (r2 === 'status') { need('job.edit'); const b = await body(req); S.setJobStatus(job, b.status, b.reason, user); save(); return json(res, 200, S.jobSummary(job)); }
      if (r2 === 'override') { need('override'); const b = await body(req); S.override(job, b.stage, b.reason, user); save(); return json(res, 200, { ok: true }); }
      if (r2 === 'complete') { need('complete'); S.completeProduction(job, user); save(); return json(res, 200, S.jobSummary(job)); }
      if (r2 === 'reopen') { need('complete'); const b = await body(req); S.reopen(job, b.reason, user); save(); return json(res, 200, S.jobSummary(job)); }
      if (r2 === 'handover') {
        if (r3 === 'receive') { need('handover.receive'); S.receiveHandover(job, user); }
        else { need('complete'); const b = await body(req); S.handover(job, user, b.components); }
        save(); return json(res, 200, job.handover);
      }
      if (r2 === 'serials' && req.method === 'PATCH') {
        need('plan.edit'); const b = await body(req);
        const u = job.serials.find((s) => s.sn === r3); if (!u) return fail(res, 404, 'Serial not found');
        if (b.notes != null) u.notes = String(b.notes); if (b.status) u.status = b.status;
        S.log(job, 'serial', `${u.sn}: ${b.status || ''} ${b.notes || ''}`.trim(), user.name); save(); return json(res, 200, u);
      }
      if (r2 === 'sections' && r3) {
        const b = await body(req);
        if (!r4) { need('plan.edit'); S.setSection(job, r3, b, user); }
        else if (r4 === 'applicability') { need('applicability.edit'); S.setApplicability(job, r3, null, b, user); }
        else if (r4 === 'steps' && r5) {
          const action = url.searchParams.get('action');
          if (action === 'approve') { need('step.approve'); S.approveStep(job, r3, r5, user); }
          else if (action === 'applicability') { need('applicability.edit'); S.setApplicability(job, r3, r5, b, user); }
          else {
            if ('plan' in b) need('plan.edit');
            if ('materialStatus' in b || 'requiredQty' in b) need('material.update');
            need('step.update');
            S.updateStep(job, r3, r5, b, user);
          }
        } else return fail(res, 400, 'Unknown section action');
        save();
        return json(res, 200, S.jobView(job).sections.find((s) => s.key === r3));
      }
    }
    return fail(res, 404, 'Unknown production endpoint');
  } catch (e) {
    if (e instanceof S.Rule) return fail(res, e.code, e.message);
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Printed job card – laid out like the original "JOB CARD - EXPANSION BELLOW" sheet.
// ---------------------------------------------------------------------------
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const dmy = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('.') : '');

function sendPrint(res, job, blank) {
  const v = S.jobView(job);
  const box = (on) => `<span class="cb">${on ? '✓' : ''}</span>`;
  const rows = [];
  for (const s of v.sections) {
    const steps = s.steps;
    const label = `${esc(s.name)}${s.personLabel ? `<br><span class="pl">(${esc(s.personLabel)})</span>` : ''}${s.person && !blank ? `<div class="who">${esc(s.person)}</div>` : ''}`;
    steps.forEach((x, i) => {
      const strike = s.na || x.na;
      rows.push(`<tr class="${strike ? 'na' : ''}">${i === 0 ? `<td class="sr" rowspan="${steps.length}">${esc(s.no)}</td><td class="pd ${s.na ? 'strike' : ''}" rowspan="${steps.length}">${label}</td>` : ''}<td class="ps ${strike ? 'strike' : ''} ${s.descriptive ? 'desc' : ''}">${esc(x.name)}${s.stage === 'material' && x.requiredQty && !blank ? `<div class="rq">${esc(x.requiredQty).replace(/\n/g, '<br>')}</div>` : ''}</td><td class="d">${blank || strike ? '' : esc(dmy(x.plan))}</td><td class="d">${blank || strike ? '' : esc(dmy(x.actual))}</td><td class="rm">${blank ? '' : esc(x.remarks)}${!blank && x.na && x.naReason ? `<span class="nr">N/A – ${esc(x.naReason)}</span>` : ''}</td></tr>`);
    });
    if (s.conclusion) rows.push(`<tr class="concl"><td colspan="2" class="c">Conclusion</td><td>Accepted: ${box(!blank && s.conclusionValue === 'Accepted')}</td><td colspan="2">Rework: ${box(!blank && s.conclusionValue === 'Rework')} &nbsp; Rejected: ${box(!blank && s.conclusionValue === 'Rejected')}</td><td class="rm">${blank || !s.conclusionBy ? '' : `${esc(s.conclusionBy)} · ${dmy(s.conclusionAt)}`}</td></tr>`);
  }
  const si = [...job.specialInstructions];
  while (si.length < 6) si.push('');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(job.id)} – Job Card SO ${esc(job.soNo)}</title><style>
  @page { size: A4; margin: 10mm; }
  body { font-family: Calibri, Carlito, "Segoe UI", Arial, sans-serif; color: #000; margin: 18px; font-size: 13px; }
  table { border-collapse: collapse; width: 100%; }
  td, th { border: 1px solid #000; padding: 4px 6px; vertical-align: middle; }
  .hdr td { font-weight: bold; font-size: 14px; }
  .hdr td.title { font-size: 25px; font-weight: 800; letter-spacing: .01em; }
  .hdr td.so { font-size: 22px; font-weight: 800; white-space: nowrap; }
  .hdr td.sono { font-size: 30px; font-weight: 800; text-align: center; }
  .hdr td.big { font-size: 16px; text-align: center; font-weight: bold; }
  .arrow { display: inline-block; width: 0; height: 0; border-top: 14px solid transparent; border-bottom: 14px solid transparent; border-left: 22px solid #999; vertical-align: middle; margin-left: 10px; }
  .spec td { border-top: none; border-bottom: none; font-weight: bold; padding: 3px 18px; }
  .main th { background: #d9d9d9; font-style: italic; font-size: 14px; }
  .sr { text-align: center; font-weight: bold; width: 28px; }
  .pd { font-weight: bold; width: 130px; }
  .pl { font-weight: bold; }
  .who { font-weight: normal; font-style: italic; margin-top: 4px; color: #1d3a63; }
  .ps { font-weight: bold; width: 33%; }
  .ps.desc { font-weight: bold; font-size: 12px; }
  .rq { font-weight: normal; font-size: 10.5px; color: #333; margin-top: 2px; }
  .d { width: 90px; text-align: center; }
  .rm { font-size: 12px; }
  .strike { text-decoration: line-through; }
  tr.na .d, tr.na .rm { color: #777; }
  .nr { font-size: 10px; color: #777; }
  .concl td { font-weight: bold; white-space: nowrap; }
  .concl .c { text-align: center; }
  .cb { display: inline-block; width: 34px; height: 18px; border: 1.5px solid #a33; vertical-align: middle; text-align: center; line-height: 18px; color: #1d3a63; margin-left: 6px; }
  .foot { text-align: right; padding: 18px 120px 18px 0; font-weight: bold; border: 1px solid #000; border-top: none; }
  .meta { font-size: 10px; color: #555; margin-top: 8px; display: flex; justify-content: space-between; }
  .brand { display: flex; align-items: center; gap: 8px; font-size: 11px; color: #444; margin-bottom: 6px; }
  .brand img { height: 26px; }
  tr { page-break-inside: avoid; }
  @media print { button { display: none; } body { margin: 0; } }
  </style></head><body>
  <button onclick="print()" style="float:right;padding:6px 14px;margin-bottom:6px">Print / Save as PDF</button>
  <div class="brand"><img src="/logo.png" alt=""> ${esc(job.imported ? 'Imported job card' : `Design project ${job.designProjectId}`)} · ${esc(job.id)} · route: ${esc(job.routeName)}${job.revisions.length ? ` · Rev ${job.revisions.length}` : ''}</div>
  <table class="hdr">
    <tr><td colspan="2" class="title">${esc(job.title || 'JOB CARD - EXPANSION BELLOW')}</td><td>Issue Date</td><td class="big">${blank ? '' : esc(dmy(job.issueDate))}</td><td rowspan="2" class="so">SO NO. <span class="arrow"></span></td><td rowspan="2" class="sono">${esc(job.soNo)}</td></tr>
    <tr><td>Part Description</td><td style="font-weight:bold;font-size:13px">${esc(job.partDescription)}</td><td>Quantity</td><td class="big">${esc(job.quantity)}</td></tr>
    <tr><td>Delivery Date as per PO</td><td>${esc(dmy(job.deliveryDatePO))}</td><td>Actual Completion Date</td><td class="big">${blank ? '' : esc(dmy(job.actualCompletionDate))}</td><td style="font-size:13px;text-align:center">Our Commited Date to Client</td><td class="big">${esc(dmy(job.committedDate))}</td></tr>
    <tr><td>Drawing No.</td><td>${esc(job.drawingNo)}</td><td>Drawing Revision</td><td class="big">${esc(job.drawingRev)}</td><td style="font-size:13px;text-align:center">QAP No. with Revision</td><td class="big">${esc(job.qapNo)}</td></tr>
    <tr><td colspan="4" style="font-size:16px">Special Instructions:</td><td style="font-size:13px">Drawing Approval Date</td><td class="big">${esc(dmy(job.drawingApprovalDate)) || (job.drawingExpectedDate ? `exp. ${esc(dmy(job.drawingExpectedDate))}` : '')}</td></tr>
  </table>
  <table>${si.map((t) => `<tr class="spec"><td style="border-left:1px solid #000;border-right:1px solid #000">• &nbsp; ${esc(t)}</td></tr>`).join('')}</table>
  <table class="main"><tr><th>SR.</th><th>Part details</th><th>Process steps</th><th>Plan completion</th><th>Actual date</th><th>Remarks ( Reasons for Delay or Deviation )</th></tr>${rows.join('')}</table>
  <div class="foot">Signature:</div>
  <div class="meta"><span>Units: ${esc(job.serials.map((s) => s.sn).join(', '))}</span><span>Printed ${new Date().toLocaleString('en-IN')} · Shivam Cast Products – Production &amp; Job Card System</span></div>
  </body></html>`);
}
