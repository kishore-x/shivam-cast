// HTTP routes for Quality & Inspection (/api/quality/...). Roles enforced here.
import fs from 'node:fs';
import { db, save, uid, now } from '../store.js';
import * as S from './service.js';
import { FORMATS, REPORT_TYPES, REPORT_STATUS, MTC_STATUS, PACKAGE_STATUS } from './formats.js';
import { textPages } from '../design/pdf.js';
import { printReport, printPackage } from './print.js';

export async function qualityApi(req, res, url, user, h) {
  const { json, fail, body } = h;
  const [r0, r1, r2, r3] = url.pathname.replace(/^\/api\/quality\/?/, '').split('/').map(decodeURIComponent);
  const Q = S.ensureQuality();
  const need = (perm) => { if (!S.can(user, perm)) throw new S.Rule(`Your role (${S.ROLE_LABEL[user.role] || user.role}) cannot do this`, 403); };
  try {
    need('view');
    if (r0 === 'meta') {
      return json(res, 200, { formats: FORMATS, reportTypes: REPORT_TYPES, reportStatus: REPORT_STATUS, mtcStatus: MTC_STATUS, packageStatus: PACKAGE_STATUS, roles: S.ROLE_LABEL, permissions: S.permissionsFor(user), matrix: S.PERM_MATRIX, settings: Q.settings,
        inspectors: db.users.filter((u) => ['quality', 'quality_manager'].includes(u.role)).map((u) => ({ id: u.id, name: u.name, role: u.role })),
        jobs: (await import('../production/service.js')).ensureProduction().jobs.filter((j) => j.status !== 'Cancelled').map((j) => ({ id: j.id, soNo: j.soNo, customer: j.customer, status: j.status, quantity: j.quantity })) });
    }
    if (r0 === 'dashboard') return json(res, 200, S.dashboard());
    if (r0 === 'audit') return json(res, 200, Q.audit.slice(0, 500));
    if (r0 === 'trace') return json(res, 200, S.traceability(r1));
    if (r0 === 'settings' && req.method === 'PUT') { need('config.edit'); const b = await body(req); if (b.company) Q.settings.company = b.company; if (b.requiredDocs) Q.settings.requiredDocs = b.requiredDocs; if (b.defaultApplicability) Q.settings.defaultApplicability = b.defaultApplicability; save(); S.log(null, 'config', 'Quality settings updated', user.name); return json(res, 200, Q.settings); }

    if (r0 === 'workspace' && r1) {
      if (req.method === 'PATCH') { need('report.create'); const b = await body(req); S.setApplicability(r1, b, user); save(); }
      return json(res, 200, S.workspaceView(r1));
    }

    // ---------- reports ----------
    if (r0 === 'reports' && !r1) {
      if (req.method === 'GET') {
        let list = Q.reports.map(S.reportSummary);
        const f = (k) => url.searchParams.get(k);
        if (f('type')) list = list.filter((x) => x.type === f('type'));
        if (f('status')) list = list.filter((x) => x.status === f('status'));
        if (f('job')) list = list.filter((x) => x.jobId === f('job'));
        if (f('so')) list = list.filter((x) => x.soNo === f('so'));
        if (f('customer')) list = list.filter((x) => x.customer.toLowerCase().includes(f('customer').toLowerCase()));
        if (f('inspector')) list = list.filter((x) => x.inspector === f('inspector'));
        if (f('from')) list = list.filter((x) => x.date >= f('from'));
        if (f('to')) list = list.filter((x) => x.date <= f('to'));
        if (f('q')) list = list.filter((x) => JSON.stringify([x.number, x.soNo, x.customer, x.jobId, x.component]).toLowerCase().includes(f('q').toLowerCase()));
        return json(res, 200, list);
      }
      need('report.create');
      const b = await body(req);
      const r = S.createReport(b.type, b.jobId, b, user);
      save();
      return json(res, 201, S.reportSummary(r));
    }
    if (r0 === 'reports' && r1) {
      const r = S.getReport(r1);
      if (!r) return fail(res, 404, 'Report not found');
      if (!r2 && req.method === 'GET') return json(res, 200, { ...r, format: FORMATS[r.type], context: S.jobContext(r.jobId).values, progress: r.type === 'dimensional' ? Object.fromEntries(r.serials.map((sn) => [sn, S.serialProgress(r, sn)])) : null, permissions: S.permissionsFor(user), jobSerials: S.jobContext(r.jobId).job.serials.map((s) => s.sn), canEdit: S.can(user, 'report.edit') });
      if (r2 === 'print') return printReport(res, r, { serials: url.searchParams.get('serials')?.split(',').filter(Boolean), preview: url.searchParams.get('preview') === '1' });
      if (!r2 && req.method === 'PATCH') { need('report.edit'); const b = await body(req); S.editReport(r, b, user); save(); return json(res, 200, { ok: true }); }
      if (r2 === 'measure') { need('report.edit'); const b = await body(req); S.measure(r, b, user); save(); return json(res, 200, S.serialProgress(r, b.serial)); }
      if (r2 === 'plan-from-design') { need('report.edit'); const n = S.planFromDesign(r, user); save(); return json(res, 200, { added: n }); }
      if (r2 === 'file' && r3) {
        need('report.edit'); const b = await body(req);
        S.assertEditable?.(r);
        if (['Approved', 'Ready for Submission', 'Submitted', 'Awaiting Review'].includes(r.status)) return fail(res, 409, 'Report is locked');
        const f = S.storeFile(b.filename || 'drawing', b.mime || 'application/octet-stream', Buffer.from(b.data || '', 'base64'), user.name);
        r.files[r3] = f.id; S.log(r, 'report.file', `${r.number}: ${r3} uploaded (${f.name})`, user.name); save(); return json(res, 200, f);
      }
      if (r2 === 'submit') { need('report.submit'); S.submit(r, user); }
      else if (r2 === 'withdraw') { need('report.submit'); S.withdraw(r, user); }
      else if (r2 === 'review') { need('report.approve'); const b = await body(req); S.review(r, b.decision, b.comment, user); }
      else if (r2 === 'revise') { need('report.edit'); const b = await body(req); S.revise(r, b.reason, user); }
      else if (r2 === 'customer') { need('report.customer'); const b = await body(req); S.customer(r, r3, b, user); }
      else return fail(res, 404, 'Unknown report action');
      save();
      return json(res, 200, S.reportSummary(r));
    }

    // ---------- MTC ----------
    if (r0 === 'mtcs' && !r1) {
      if (req.method === 'GET') {
        let list = Q.mtcs;
        const f = (k) => url.searchParams.get(k)?.toLowerCase();
        if (f('q')) list = list.filter((m) => JSON.stringify([m.certNo, m.supplier, m.material, m.grade, m.heat, m.purchaseRef]).toLowerCase().includes(f('q')));
        if (f('status')) list = list.filter((m) => m.status.toLowerCase() === f('status'));
        if (f('job')) list = list.filter((m) => m.jobs.includes(url.searchParams.get('job')));
        return json(res, 200, list);
      }
      need('mtc.upload');
      const b = await body(req);
      let file = null, suggestions = null;
      if (b.data) {
        const buf = Buffer.from(b.data, 'base64');
        if (buf.length > 25e6) return fail(res, 413, 'File too large (25 MB max)');
        if (!/^(%PDF|\x89PNG|\xff\xd8)/.test(buf.slice(0, 4).toString('latin1'))) return fail(res, 400, 'Upload a PDF, PNG or JPG');
        file = S.storeFile(b.filename || 'mtc', b.mime || 'application/octet-stream', buf, user.name);
        if (buf.slice(0, 4).toString() === '%PDF') { const t = textPages(buf).join('\n'); if (t.length > 40) suggestions = S.mtcSuggestions(t); }
      }
      const m = S.uploadMtc({ ...b, suggestions }, file, user);
      save();
      return json(res, 201, m);
    }
    if (r0 === 'mtcs' && r1) {
      const m = Q.mtcs.find((x) => x.id === r1);
      if (!m) return fail(res, 404, 'MTC not found');
      if (!r2 && req.method === 'GET') return json(res, 200, m);
      if (!r2 && req.method === 'PATCH') { need('mtc.upload'); const b = await body(req); S.updateMtc(m, b, user); save(); return json(res, 200, m); }
      if (r2 === 'file' && req.method === 'POST') {
        need('mtc.upload'); if (m.fileId && ['Verified', 'Linked to Job', 'Submitted to Customer'].includes(m.status)) return fail(res, 409, 'The original document of a verified MTC cannot be replaced');
        const b = await body(req); const f = S.storeFile(b.filename || 'mtc', b.mime || 'application/octet-stream', Buffer.from(b.data || '', 'base64'), user.name);
        m.fileId = f.id; m.fileName = f.name; if (m.status === 'Awaiting MTC') m.status = 'Uploaded'; S.log(m, 'mtc.file', `MTC ${m.certNo}: document uploaded (${f.name})`, user.name); save(); return json(res, 200, m);
      }
      if (r2 === 'status') { const b = await body(req); need(b.status === 'Under Verification' ? 'mtc.upload' : 'mtc.verify'); S.mtcStatus(m, b.status, b.comment, user); save(); return json(res, 200, m); }
    }
    if (r0 === 'files' && r1) {
      const f = S.getFile(r1);
      if (!f || !fs.existsSync(S.fileAbs(f))) return fail(res, 404, 'File not found');
      const inline = !url.searchParams.get('download') && /^(application\/pdf|image\/(png|jpeg))$/.test(f.mime);
      res.writeHead(200, { 'content-type': inline ? f.mime : 'application/octet-stream', 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.name.replace(/"/g, '')}"`, 'x-content-type-options': 'nosniff' });
      return fs.createReadStream(S.fileAbs(f)).pipe(res);
    }

    // ---------- packages ----------
    if (r0 === 'packages' && !r1) {
      if (req.method === 'GET') return json(res, 200, Q.packages.map((p) => { const v = S.packageView(p); return { id: p.id, number: p.number, jobId: p.jobId, soNo: p.soNo, customer: p.customer, status: p.status, docs: p.docs.length, missing: v.missing, preparedBy: p.preparedBy, approvedBy: p.approvedBy, submission: p.submission, createdAt: p.createdAt }; }));
      need('package.prepare'); const b = await body(req); const p = S.createPackage(b.jobId, user); save(); return json(res, 201, S.packageView(p));
    }
    if (r0 === 'packages' && r1) {
      const p = Q.packages.find((x) => x.id === r1);
      if (!p) return fail(res, 404, 'Package not found');
      if (!r2 && req.method === 'GET') return json(res, 200, { ...S.packageView(p), available: { reports: Q.reports.filter((r) => r.jobId === p.jobId).map(S.reportSummary), mtcs: Q.mtcs.filter((m) => m.jobs.includes(p.jobId)) }, permissions: S.permissionsFor(user) });
      if (!r2 && req.method === 'PATCH') { need('package.prepare'); const b = await body(req); S.editPackage(p, b, user); save(); return json(res, 200, S.packageView(p)); }
      if (r2 === 'print') return printPackage(res, p, S.packageView(p));
      if (r2 === 'other' && req.method === 'POST') { need('package.prepare'); const b = await body(req); const f = S.storeFile(b.filename || 'document', b.mime || 'application/octet-stream', Buffer.from(b.data || '', 'base64'), user.name); p.other.push({ id: f.id, name: b.title || f.name, fileId: f.id }); save(); return json(res, 200, S.packageView(p)); }
      if (r2) {
        const b = await body(req);
        need(r2 === 'review' ? 'package.prepare' : r2 === 'submitted' ? 'package.approve' : 'package.approve');
        S.packageAction(p, r2, b, user); save(); return json(res, 200, S.packageView(p));
      }
    }
    return fail(res, 404, 'Unknown quality endpoint');
  } catch (e) {
    if (e instanceof S.Rule) return fail(res, e.code, e.message);
    throw e;
  }
}
