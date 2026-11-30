// HTTP routes for the Design & Costing module (/api/design/...). Every write checks the role on the server.
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { db, save, uid, now } from '../store.js';
import * as M from './model.js';
import * as S from './service.js';
import { SHAPES, runValidation, DEFAULT_CONSTANTS, ENGINE_VERSION } from './calc.js';
import { ocrAvailable } from './pdf.js';
import { aiInfo } from '../ai.js';

const SAMPLES = path.resolve('samples');

export async function designApi(req, res, url, user, h) {
  const { json, fail, body } = h;
  const parts = url.pathname.replace(/^\/api\/design\/?/, '').split('/').map(decodeURIComponent);
  const [r0, r1, r2, r3, r4] = parts;
  const D = M.ensureDesign();
  const need = (perm) => { if (!M.can(user, perm)) { const e = new S.Rule(`Your role (${M.ROLE_LABEL[user.role] || user.role}) cannot do this`, 403); throw e; } };
  const by = user.name;

  try {
    if (!M.can(user, 'view')) return fail(res, 403, 'No access to Design & Costing');

    // ---------- meta / config ----------
    if (r0 === 'meta') {
      return json(res, 200, {
        statuses: M.STATUSES, workflows: M.WORKFLOWS, fieldDefs: D.fieldDefs, components: D.components, shapes: SHAPES, constants: D.constants, costRules: D.costRules, materialRates: D.materialRates, settings: D.settings,
        roles: M.ROLE_LABEL, permissions: M.permissionsFor(user), engine: ENGINE_VERSION, ocr: await ocrAvailable(), ai: aiInfo(),
        engineers: db.users.filter((u) => ['design_engineer', 'design_manager'].includes(u.role)).map((u) => ({ id: u.id, name: u.name, role: u.role })),
        salespersons: db.salespersons.map((s) => ({ id: s.id, name: s.name })),
        samples: fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES).filter((f) => f.endsWith('.pdf') || fs.statSync(path.join(SAMPLES, f)).isDirectory()) : [],
      });
    }
    if (r0 === 'samples' && r1) {
      const f = path.join(SAMPLES, path.basename(r1));
      if (!f.endsWith('.pdf') || !fs.existsSync(f)) return fail(res, 404, 'Sample not found');
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${path.basename(f)}"` });
      return fs.createReadStream(f).pipe(res);
    }
    if (r0 === 'validation') return json(res, 200, { engine: ENGINE_VERSION, cases: runValidation(), constants: D.constants });

    if (r0 === 'field-defs') {
      need('config.edit');
      const b = await body(req);
      if (req.method === 'POST') {
        if (!b.key || !b.label || D.fieldDefs.some((f) => f.key === b.key)) return fail(res, 400, 'Unique key and label are required');
        const f = { id: uid('fd_'), key: String(b.key).replace(/\W/g, '_').toLowerCase(), label: b.label, group: b.group === 'legacy' ? 'legacy' : 'manual', unit: b.unit || '', type: b.type === 'number' ? 'number' : 'text', pdfLabels: (b.pdfLabels || []).filter(Boolean), mapsTo: b.mapsTo || null, section: b.section || null, active: true };
        D.fieldDefs.push(f); M.audit(null, 'config.field', `Field "${f.label}" added`, by); return json(res, 201, f);
      }
      const f = D.fieldDefs.find((x) => x.id === r1);
      if (!f) return fail(res, 404, 'Field not found');
      for (const k of ['label', 'unit', 'type', 'group', 'pdfLabels', 'mapsTo', 'section', 'active']) if (k in b) f[k] = b[k];
      save(); M.audit(null, 'config.field', `Field "${f.label}" updated`, by); return json(res, 200, f);
    }
    if (r0 === 'components') {
      if (req.method === 'GET') return json(res, 200, D.components);
      need('config.edit');
      const b = await body(req);
      if (b.shape && !SHAPES[b.shape]) return fail(res, 400, 'Unknown shape');
      if (req.method === 'POST') {
        if (!b.name || !b.code || !b.shape) return fail(res, 400, 'Name, code and shape are required');
        const c = { id: uid('cl_'), key: String(b.code).toLowerCase().replace(/\W/g, '_'), code: b.code, name: b.name, shape: b.shape, material: b.material || '', form: b.form || 'sheet', description: b.description || '', uom: b.uom || 'Nos', defaults: b.defaults || {}, active: true };
        D.components.push(c); M.audit(null, 'config.component', `Component ${c.code} ${c.name} added`, by); return json(res, 201, c);
      }
      const c = D.components.find((x) => x.id === r1);
      if (!c) return fail(res, 404, 'Component not found');
      for (const k of ['name', 'code', 'shape', 'material', 'form', 'description', 'uom', 'defaults', 'active']) if (k in b) c[k] = b[k];
      save(); M.audit(null, 'config.component', `Component ${c.code} updated`, by); return json(res, 200, c);
    }
    if (r0 === 'rates') {
      if (req.method === 'GET') return json(res, 200, D.materialRates);
      need('rates.edit');
      const b = await body(req);
      if (req.method === 'POST') {
        if (!b.grade || !(Number(b.rate) >= 0)) return fail(res, 400, 'Grade and rate are required');
        const r = { id: uid('mr_'), grade: b.grade, form: b.form || 'sheet', rate: Number(b.rate), validated: false, updatedAt: now(), updatedBy: by };
        D.materialRates.push(r); M.audit(null, 'rates', `Rate added: ${r.grade} (${r.form}) ₹${r.rate}/kg`, by); return json(res, 201, r);
      }
      const r = D.materialRates.find((x) => x.id === r1);
      if (!r) return fail(res, 404, 'Rate not found');
      if (req.method === 'DELETE') { D.materialRates = D.materialRates.filter((x) => x.id !== r1); M.audit(null, 'rates', `Rate removed: ${r.grade} (${r.form})`, by); return json(res, 200, { ok: true }); }
      const old = r.rate;
      for (const k of ['grade', 'form']) if (k in b) r[k] = b[k];
      if ('rate' in b) r.rate = Number(b.rate);
      r.updatedAt = now(); r.updatedBy = by;
      save(); M.audit(null, 'rates', `Rate ${r.grade} (${r.form}): ₹${old} → ₹${r.rate}/kg`, by); return json(res, 200, r);
    }
    if (r0 === 'cost-rules') {
      need('config.edit');
      const b = await body(req);
      if (!Array.isArray(b.rules)) return fail(res, 400, 'rules[] required');
      D.costRules = b.rules.map((r) => ({ key: r.key || uid('cr_'), name: String(r.name), type: ['pct', 'fixed', 'subtotal'].includes(r.type) ? r.type : 'pct', value: Number(r.value) || 0, base: r.base === 'rm' ? 'rm' : 'running', final: !!r.final }));
      if (b.usdRate) D.settings.usdRate = Number(b.usdRate);
      save(); M.audit(null, 'config.costing', 'Costing rules updated', by); return json(res, 200, D.costRules);
    }
    if (r0 === 'constants') {
      need('config.edit');
      const b = await body(req);
      for (const [k, v] of Object.entries(b)) if (D.constants[k]) D.constants[k].value = typeof DEFAULT_CONSTANTS[k].value === 'object' ? v : Number(v);
      save(); M.audit(null, 'config.constants', `Calculation constants updated: ${Object.keys(b).join(', ')}`, by); return json(res, 200, D.constants);
    }

    // ---------- dashboard / lists ----------
    if (r0 === 'dashboard') {
      const P = D.projects;
      const has = (...st) => P.filter((p) => st.includes(p.status)).length;
      const week = Date.now() - 7 * 864e5;
      return json(res, 200, {
        kpis: {
          total: P.length,
          newDesigns: P.filter((p) => new Date(p.createdAt) > week).length,
          awaitingReview: has('Design Under Review', 'Extraction Review Required', 'Engineering Verification Pending', 'Awaiting Technical Information', 'Awaiting Customer Drawing'),
          awaitingCosting: has('Costing In Progress', 'Data Entry Pending'),
          costingDone: P.filter((p) => p.approvals.costing?.status === 'Approved').length,
          pendingApprovals: P.reduce((n, p) => n + Object.values(p.approvals).filter((a) => a.status === 'Pending').length + p.documents.filter((d) => d.status === 'Pending').length, 0),
          readyForQuote: has('Ready for Sales Quotation'),
          awaitingSO: has('Sales Handoff Completed', 'Awaiting Sales Order'),
          bomsReady: has('Ready for Procurement / Production Handoff'),
        },
        recent: [...P].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 10).map(S.projectSummary),
        activity: D.audit.slice(0, 20),
        byStatus: M.STATUSES.map((s) => ({ status: s, count: P.filter((p) => p.status === s).length })).filter((x) => x.count),
      });
    }
    if (r0 === 'approvals') {
      const out = [];
      for (const p of D.projects) {
        for (const [item, a] of Object.entries(p.approvals)) if (a.status === 'Pending') out.push({ projectId: p.id, customer: p.customer, item, kind: 'item', rev: a.rev, requestedBy: a.requestedBy, requestedAt: a.requestedAt, status: p.status });
        for (const d of p.documents) if (d.status === 'Pending') out.push({ projectId: p.id, customer: p.customer, item: d.type, kind: 'doc', docId: d.id, number: d.number, rev: d.rev, final: d.final, requestedBy: d.submittedBy, requestedAt: d.history.at(-1)?.at, status: p.status });
      }
      return json(res, 200, { pending: out.sort((a, b) => String(a.requestedAt).localeCompare(String(b.requestedAt))), log: D.approvalsLog.slice(0, 100), canDecide: M.can(user, 'approval.decide') });
    }
    if (r0 === 'reports') {
      const P = D.projects;
      const byEngineer = {};
      for (const p of P) { const n = db.users.find((u) => u.id === p.engineerId)?.name || 'Unassigned'; (byEngineer[n] ||= { engineer: n, open: 0, ready: 0, total: 0 }).total++; if (['Ready for Sales Quotation', 'Ready for Procurement / Production Handoff'].includes(p.status)) byEngineer[n].ready++; else byEngineer[n].open++; }
      const costed = P.filter((p) => p.costing?.result).map((p) => ({ id: p.id, customer: p.customer, product: p.productType, qty: p.quantity, rm: Math.round(p.costing.result.rawMaterial), final: Math.round(p.costing.result.finalPrice), weight: p.calc?.totalWeight, rev: p.revisions.costing || 0, approved: p.approvals.costing?.status === 'Approved' }));
      const turnaround = P.filter((p) => p.salesHandoff).map((p) => ({ id: p.id, days: Math.max(0, (new Date(p.salesHandoff.at) - new Date(p.createdAt)) / 864e5) }));
      return json(res, 200, { byStatus: M.STATUSES.map((s) => ({ status: s, count: P.filter((p) => p.status === s).length })), byWorkflow: Object.keys(M.WORKFLOWS).map((w) => ({ workflow: w, name: M.WORKFLOWS[w].name, count: P.filter((p) => p.workflow === w).length })), byEngineer: Object.values(byEngineer), costed, turnaround, validation: runValidation() });
    }
    if (r0 === 'files' && r1) {
      const f = S.getFile(r1);
      if (!f) return fail(res, 404, 'File not found');
      const abs = S.fileAbs(f);
      if (!fs.existsSync(abs)) return fail(res, 410, 'File missing from storage');
      const inline = !url.searchParams.get('download') && /^(application\/pdf|image\/(png|jpeg))$/.test(f.mime);
      res.writeHead(200, { 'content-type': inline ? f.mime : 'application/octet-stream', 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.filename.replace(/"/g, '')}"`, 'x-content-type-options': 'nosniff' });
      return fs.createReadStream(abs).pipe(res);
    }

    // ---------- projects ----------
    if (r0 === 'projects' && !r1) {
      if (req.method === 'GET') {
        let list = D.projects;
        const st = url.searchParams.get('status'), wf = url.searchParams.get('workflow'), eng = url.searchParams.get('engineer'), q = (url.searchParams.get('q') || '').toLowerCase();
        if (st) list = list.filter((p) => p.status === st);
        if (wf) list = list.filter((p) => p.workflow === wf);
        if (eng) list = list.filter((p) => (eng === 'me' ? p.engineerId === user.id : p.engineerId === eng));
        if (user.role === 'salesperson' && url.searchParams.get('mine') === '1') list = list.filter((p) => p.salespersonId === user.salespersonId);
        if (q) list = list.filter((p) => JSON.stringify([p.id, p.enquiryNo, p.customer, p.productType, p.salesOrderNo, p.size]).toLowerCase().includes(q));
        return json(res, 200, list.map(S.projectSummary));
      }
      need('project.create');
      const b = await body(req);
      let p;
      if (b.enquiryId) {
        const enq = db.enquiries.find((e) => e.id === b.enquiryId);
        if (!enq) return fail(res, 404, 'Enquiry not found');
        const existing = D.projects.find((x) => x.enquiryId === enq.id);
        if (existing) return fail(res, 409, `Design project ${existing.id} already exists for ${enq.id}`);
        p = S.projectFromEnquiry(enq, user, b);
      } else {
        if (!b.customer) return fail(res, 400, 'Customer is required');
        if (b.workflow && !M.WORKFLOWS[b.workflow]) return fail(res, 400, 'Unknown workflow');
        p = M.blankProject(b, by);
        if (b.enquiryNo) M.setCopyField(p, 'enquiry_no', { value: b.enquiryNo, status: 'manual' }, by);
        if (b.salesOrderNo) { p.workflow = 'B'; M.setStatus(p, 'Sales Order Received', by, `SO ${b.salesOrderNo}`); }
      }
      save();
      return json(res, 201, S.projectSummary(p));
    }

    if (r0 === 'projects' && r1) {
      const p = S.getProject(r1);
      if (!p) return fail(res, 404, 'Design project not found');
      if (user.role === 'salesperson' && req.method !== 'GET' && !['sales-order', 'handoff'].includes(r2)) return fail(res, 403, 'Sales users have read-only access to design projects');

      if (!r2 && req.method === 'GET') {
        const files = D.files.filter((f) => f.projectId === p.id);
        return json(res, 200, { ...p, summary: S.projectSummary(p), checklist: M.checklist(p), nextAction: M.nextAction(p), files, audit: D.audit.filter((a) => a.projectId === p.id).slice(0, 300), engineerName: db.users.find((u) => u.id === p.engineerId)?.name || null, salespersonName: db.salespersons.find((s) => s.id === p.salespersonId)?.name || null, enquiry: p.enquiryId ? db.enquiries.find((e) => e.id === p.enquiryId) && { id: p.enquiryId, status: db.enquiries.find((e) => e.id === p.enquiryId).status } : null, permissions: M.permissionsFor(user) });
      }
      if (!r2 && req.method === 'PATCH') {
        need('project.edit');
        const b = await body(req);
        const changed = [];
        if ('engineerId' in b && b.engineerId !== p.engineerId) { need('project.assign'); p.engineerId = b.engineerId || null; changed.push(`engineer → ${db.users.find((u) => u.id === b.engineerId)?.name || 'none'}`); }
        for (const k of ['customer', 'customerRef', 'productType', 'description', 'size', 'targetDate', 'enquiryNo']) if (k in b && b[k] !== p[k]) { p[k] = b[k]; changed.push(k); }
        if ('quantity' in b) { p.quantity = Math.max(1, Number(b.quantity) || 1); changed.push('quantity'); if (p.costing) S.refreshCosting(p); }
        for (const k of ['customerDrawing', 'customerSpec']) if (k in b) { p[k] = !!b[k]; changed.push(k); }
        if ('salespersonId' in b) { p.salespersonId = b.salespersonId || null; changed.push('salesperson'); }
        if ('workflow' in b && b.workflow !== p.workflow) {
          if (p.salesOrderNo) return fail(res, 409, 'Workflow is fixed once a sales order is linked');
          if (!['A1', 'A2'].includes(b.workflow)) return fail(res, 400, 'Choose A1 or A2 (B starts by linking a sales order)');
          p.workflow = b.workflow; changed.push(`workflow → ${b.workflow}`);
        }
        if (b.inputsReviewed) { p.inputsReviewedAt = now(); p.inputsReviewedBy = by; changed.push('customer inputs reviewed'); if (['New Design Project', 'Design Under Review', 'Awaiting Customer Drawing', 'Awaiting Technical Information'].includes(p.status)) M.setStatus(p, p.workflow === 'A2' ? 'Design In Progress' : 'Legacy PDF Pending', by); }
        if (b.status) { if (!M.STATUSES.includes(b.status)) return fail(res, 400, 'Unknown status'); M.setStatus(p, b.status, by, b.note); }
        if (changed.length) M.audit(p.id, 'project.edit', changed.join(', '), by);
        save();
        return json(res, 200, S.projectSummary(p));
      }
      if (r2 === 'pdfs' && req.method === 'POST') {
        need('pdf.upload');
        if (r3 && r4 === 'reprocess') {
          const rec = p.pdfs.find((x) => x.id === r3);
          if (!rec) return fail(res, 404, 'PDF not found');
          S.processPdf(p, rec, user);
          return json(res, 202, { ok: true });
        }
        const b = await body(req);
        // One upload = one legacy document: a PDF, or one or more screenshots (pages in the order given).
        let items = [];
        if (b.sample) {
          const name = path.basename(b.sample);
          const dir = path.join(SAMPLES, name);
          if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) items = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort().map((f) => ({ filename: f, buf: fs.readFileSync(path.join(dir, f)) }));
          else if (fs.existsSync(path.join(SAMPLES, name)) && name.endsWith('.pdf')) items = [{ filename: name, buf: fs.readFileSync(path.join(SAMPLES, name)) }];
          else return fail(res, 404, 'Sample not found');
        } else items = (b.files || [{ filename: b.filename, data: b.data }]).map((x) => ({ filename: x.filename, buf: Buffer.from(x.data || '', 'base64') }));
        const kindOf = (buf) => (buf.slice(0, 4).toString() === '%PDF' ? 'pdf' : buf.slice(1, 4).toString() === 'PNG' ? 'image/png' : buf[0] === 0xff && buf[1] === 0xd8 ? 'image/jpeg' : buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP' ? 'image/webp' : null);
        if (!items.length || items.some((x) => !x.buf.length || !kindOf(x.buf))) return fail(res, 400, 'Upload a PDF, or PNG / JPG / WEBP screenshots of the report');
        const kinds = items.map((x) => kindOf(x.buf));
        if (kinds.includes('pdf') && items.length > 1) return fail(res, 400, 'Upload PDFs one at a time (screenshots can be uploaded together)');
        const files = items.map((x, i) => S.storeFile(p.id, x.filename || `page-${i + 1}`, kinds[i] === 'pdf' ? 'application/pdf' : kinds[i], x.buf, by, { kind: 'legacy_pdf' }));
        const isImg = kinds[0] !== 'pdf';
        const rec = { id: uid('pdf_'), kind: isImg ? 'images' : 'pdf', fileId: files[0].id, fileIds: files.map((f) => f.id), filename: isImg ? `${files[0].filename}${files.length > 1 ? ` + ${files.length - 1} more` : ''}` : files[0].filename, status: 'Queued', uploadedBy: by, at: now() };
        p.pdfs.push(rec);
        M.audit(p.id, 'pdf.uploaded', isImg ? `Legacy report screenshots uploaded (${files.length} image${files.length > 1 ? 's' : ''})` : `Legacy design PDF uploaded: ${files[0].filename}`, by);
        S.processPdf(p, rec, user);
        return json(res, 202, rec);
      }
      if (r2 === 'copy') {
        need('data.edit');
        const b = await body(req);
        if (r3 === 'accept-high') { const n = S.acceptHigh(p, user); save(); return json(res, 200, { accepted: n }); }
        S.verifyField(p, b.key, b.action, b.value, user);
        save();
        return json(res, 200, p.copyPaste[b.key]);
      }
      if (r2 === 'map' && req.method === 'POST') { need('data.edit'); S.assertUnlocked(p, 'data'); const n = S.mapToDataEntry(p, user); save(); return json(res, 200, { mapped: n }); }
      if (r2 === 'data' && req.method === 'PATCH') { need('data.edit'); const b = await body(req); S.editDataEntry(p, b.changes, user); save(); return json(res, 200, { calc: p.calc }); }
      if (r2 === 'costing') {
        need('costing.edit');
        if (r3 === 'build' && req.method === 'POST') { S.assertUnlocked(p, 'costing'); S.buildCosting(p); M.audit(p.id, 'costing.built', 'Price sheet rebuilt from engineering data', by); save(); return json(res, 200, p.costing); }
        if (req.method === 'PATCH') { const b = await body(req); S.editCosting(p, b, user); save(); return json(res, 200, p.costing); }
      }
      if (r2 === 'bom') {
        if (r3 === 'generate' && req.method === 'POST') { need('bom.generate'); S.generateBom(p, user); save(); return json(res, 200, p.bom); }
        if (req.method === 'PATCH') { need('bom.generate'); const b = await body(req); S.correctBom(p, b, user); save(); return json(res, 200, p.bom); }
        if (r3 === 'xlsx') return sendBomXlsx(res, p);
        if (r3 === 'print') return sendBomHtml(res, p);
      }
      if (r2 === 'price' && r3 === 'print') return sendPriceHtml(res, p);
      if (r2 === 'documents') {
        if (!r3 && req.method === 'POST') {
          need('docs.upload');
          const b = await body(req);
          let fileId = null;
          if (b.data) { const buf = Buffer.from(b.data, 'base64'); if (buf.length > 25e6) return fail(res, 413, 'File too large (25 MB max)'); fileId = S.storeFile(p.id, b.filename || 'document', b.mime, buf, by, { kind: b.type }).id; }
          const doc = S.addDocument(p, { ...b, fileId }, user);
          save();
          return json(res, 201, doc);
        }
        if (r3 && r4) {
          const b = await body(req);
          if (r4 === 'submit') need('approval.request'); else need('approval.decide');
          S.docDecision(p, r3, r4 === 'submit' ? 'submit' : r4 === 'approve' ? 'Approved' : r4 === 'reject' ? 'Rejected' : 'Changes Requested', b.comment, user);
          save();
          return json(res, 200, { ok: true });
        }
      }
      if (r2 === 'approvals' && r3) {
        const b = await body(req);
        if (!['extraction', 'engineering', 'costing', 'bom'].includes(r3)) return fail(res, 400, 'Unknown approval item');
        if (r4 === 'request') { need('approval.request'); S.requestApproval(p, r3, user, b.note); }
        else if (r4 === 'decide') { need('approval.decide'); S.decide(p, r3, user, b.decision, b.comment); }
        else if (r4 === 'revise') { need('approval.request'); S.newRevision(p, r3, user, b.reason); }
        else if (r4 === 'withdraw') { need('approval.request'); const a = p.approvals[r3]; if (a?.status !== 'Pending') return fail(res, 409, 'Nothing to withdraw'); a.status = 'Draft'; a.history.push({ decision: 'Withdrawn', by, comment: b.comment || '', at: now(), rev: a.rev }); M.audit(p.id, 'approval.withdraw', `${r3} approval request withdrawn`, by); }
        else return fail(res, 400, 'Unknown approval action');
        save();
        return json(res, 200, p.approvals[r3]);
      }
      if (r2 === 'handoff') {
        if (r3 === 'sales') { need('handoff.sales'); S.handoffToSales(p, user); }
        else if (r3 === 'ack') { if (!['salesperson', 'admin', 'design_manager'].includes(user.role)) return fail(res, 403, 'Sales acknowledges the handoff'); S.acknowledgeHandoff(p, user); }
        else if (r3 === 'production') { need('handoff.production'); S.handoffToProduction(p, user); }
        else return fail(res, 400, 'Unknown handoff');
        save();
        return json(res, 200, S.projectSummary(p));
      }
      if (r2 === 'sales-order' && req.method === 'POST') { need('so.link'); const b = await body(req); S.linkSalesOrder(p, b.salesOrderNo, user); save(); return json(res, 200, S.projectSummary(p)); }
      if (r2 === 'final-review' && req.method === 'POST') { need('project.edit'); const b = await body(req); S.finalReview(p, b, user); save(); return json(res, 200, S.projectSummary(p)); }
    }
    return fail(res, 404, 'Unknown design endpoint');
  } catch (e) {
    if (e instanceof S.Rule) return fail(res, e.code, e.message);
    throw e;
  }
}

// ---------- exports ----------
const fmt = (v, d = 2) => (v == null || v === '' ? '' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(d)) : String(v));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function bomRows(p) {
  const rows = [];
  for (const l of p.bom.lines) {
    if (l.sub) l.sub.forEach((s, i) => rows.push([i === 0 ? l.row : '', s.name, s.length, s.width, s.thk, s.qty, 'Nos.', i === 0 ? l.weight : '', i === 0 ? l.material : l.material]));
    else rows.push([l.row, l.name, l.length, l.width, l.thk, l.qty, l.uom === 'Nos' ? 'Nos.' : l.uom, l.weight, l.material]);
  }
  return rows;
}

function sendBomXlsx(res, p) {
  if (!p.bom) { res.writeHead(409, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'Generate the BOM first' })); }
  const h = p.bom.header;
  const aoa = [
    ['BILL OF MATERIAL – Shivam Cast Products'],
    ['Design Project', p.id, 'Enquiry No.', h.enquiryNo, 'S.O. No.', h.salesOrderNo || '—'],
    ['Item', h.item, 'Size', h.size, 'Qty (Nos.)', h.quantity],
    [`${h.plies} PLY`, '', 'Depth', h.depth, 'Pitch', h.pitch, 'Dist.', h.dist],
    ['BOM revision', p.bom.rev, 'Approval', p.approvals.bom?.status || 'Draft', 'Generated', p.bom.generatedAt],
    [],
    ['No.', 'Part Name', 'Length', 'Width', 'Thk.', 'Qty', 'UOM', 'Weight (kg)', 'M.O.C.'],
    ...bomRows(p).map((r) => r.map((v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))),
    [],
    ['', 'Total weight (kg)', '', '', '', '', '', Math.round(p.bom.totalWeight * 100) / 100],
  ];
  if (p.bom.corrections.length) { aoa.push([], ['Engineering corrections']); for (const c of p.bom.corrections) aoa.push([c.row, c.field, c.value, c.reason, c.by, c.at]); }
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 6 }, { wch: 26 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 6 }, { wch: 6 }, { wch: 12 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Bill of Material');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.writeHead(200, { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="BOM_${p.id}_rev${p.bom.rev}.xlsx"` });
  res.end(buf);
}

const PRINT_CSS = `body{font-family:Arial,Helvetica,sans-serif;margin:24px;color:#111;font-size:12px}h1{font-size:18px;text-align:center;margin:0 0 4px;letter-spacing:.04em}h2{font-size:13px;text-align:center;margin:0 0 14px;color:#444;font-weight:normal}
table{border-collapse:collapse;width:100%;margin-bottom:12px}td,th{border:1px solid #333;padding:4px 6px;text-align:left}th{background:#eef1f5;font-size:11px;text-transform:uppercase}td.n{text-align:right;font-variant-numeric:tabular-nums}.meta td{border:1px solid #333}.x{color:#888;text-align:center;width:12px;border-left:none;border-right:none}
.foot{display:flex;justify-content:space-between;margin-top:36px}.sig{border-top:1px solid #333;width:200px;text-align:center;padding-top:4px}.stamp{display:inline-block;border:2px solid #b00;color:#b00;padding:2px 8px;font-weight:bold;transform:rotate(-4deg)}
@media print{button{display:none}body{margin:10mm}}`;

function sendBomHtml(res, p) {
  if (!p.bom) { res.writeHead(409, { 'content-type': 'text/plain' }); return res.end('Generate the BOM first'); }
  const h = p.bom.header;
  const ap = p.approvals.bom;
  const approved = ap?.status === 'Approved';
  const rows = bomRows(p).map((r) => `<tr><td class="n">${esc(r[0])}</td><td>${esc(r[1])}</td><td class="n">${fmt(r[2], 0)}</td><td class="x">X</td><td class="n">${fmt(r[3], 1)}</td><td class="x">X</td><td class="n">${fmt(r[4], 2)}</td><td class="x">X</td><td class="n">${fmt(r[5], 0)}</td><td>${esc(r[6])}</td><td class="n">${r[7] === '' ? '' : fmt(r[7], 2)}</td><td>${esc(r[8])}</td></tr>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>BOM ${esc(p.id)} rev ${p.bom.rev}</title><style>${PRINT_CSS}</style></head><body>
<button onclick="print()" style="float:right;padding:6px 14px">Print / Save as PDF</button>
<h1>BILL OF MATERIAL</h1><h2>Shivam Cast Products – Manufacturers &amp; Engineers</h2>
${approved ? '' : '<p><span class="stamp">DRAFT – NOT APPROVED FOR RELEASE</span></p>'}
<table class="meta"><tr><td><b>Design Project</b></td><td>${esc(p.id)}</td><td><b>Enquiry No.</b></td><td>${esc(h.enquiryNo)}</td><td><b>S.O. No.</b></td><td>${esc(h.salesOrderNo || '—')}</td></tr>
<tr><td><b>Item</b></td><td>${esc(h.item)}</td><td><b>Size</b></td><td>${esc(h.size)}</td><td><b>Qty</b></td><td>${esc(h.quantity)} Nos.</td></tr>
<tr><td><b>${esc(h.plies)} PLY</b></td><td>Depth ${esc(h.depth)} · Pitch ${esc(h.pitch)}</td><td><b>Dist.</b></td><td>${fmt(h.dist)}</td><td><b>OAL</b></td><td>${fmt(h.oal, 0)} mm</td></tr>
<tr><td><b>BOM Rev.</b></td><td>${p.bom.rev}</td><td><b>Status</b></td><td>${esc(ap?.status || 'Draft')}</td><td><b>Customer</b></td><td>${esc(p.customer)}</td></tr></table>
<table><tr><th>No.</th><th>Part Name</th><th>Length</th><th></th><th>Width</th><th></th><th>Thk.</th><th></th><th>Qty</th><th></th><th>Weight</th><th>M.O.C.</th></tr>${rows}
<tr><td></td><td><b>Total Weight</b></td><td colspan="8"></td><td class="n"><b>${fmt(p.bom.totalWeight)}</b></td><td>kg</td></tr></table>
${p.bom.corrections.length ? `<p><b>Engineering corrections:</b> ${p.bom.corrections.map((c) => `row ${c.row} ${esc(c.field)} → ${esc(c.value)} (${esc(c.reason)}, ${esc(c.by)})`).join('; ')}</p>` : ''}
<div class="foot"><div class="sig">Prepared by<br>${esc(p.bom.generatedBy)}</div><div class="sig">Approved by<br>${esc(approved ? ap.history.filter((x) => x.decision === 'Approved').at(-1)?.by : '')}</div><div class="sig">Date<br>${new Date().toLocaleDateString('en-IN')}</div></div>
<p style="color:#666;font-size:10px;margin-top:20px">Generated by Shivam Cast Design &amp; Costing (${esc(p.bom.engine)}). Values derived from verified engineering data; items marked "awaiting validation" use formulas not yet confirmed against the master workbook.</p>
</body></html>`;
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(html);
}

function sendPriceHtml(res, p) {
  const cs = p.costing;
  if (!cs?.result) { res.writeHead(409, { 'content-type': 'text/plain' }); return res.end('Prepare the costing first'); }
  const r = cs.result;
  const inr = (v) => Math.round(v).toLocaleString('en-IN');
  const lines = cs.lines.map((l) => `<tr><td>${esc(l.name)}</td><td>${esc(l.material)}</td><td class="n">${fmt(l.weight)}</td><td class="n">${l.rate ?? '—'}</td><td class="n">${l.rate == null ? '—' : inr(l.weight * l.rate)}</td></tr>`).join('') + cs.extras.map((e) => `<tr><td>${esc(e.name)}</td><td></td><td></td><td></td><td class="n">${inr(e.amount)}</td></tr>`).join('');
  const rows = r.rows.map((x) => `<tr${x.type === 'subtotal' ? ' style="font-weight:bold;background:#f5f6f8"' : ''}><td>${esc(x.name)}</td><td class="n">${x.type === 'pct' ? `${x.value}%` : x.type === 'fixed' ? '' : ''}</td><td class="n">${inr(x.amount)}</td></tr>`).join('');
  const approved = p.approvals.costing?.status === 'Approved';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html><head><meta charset="utf-8"><title>Price Sheet ${esc(p.id)}</title><style>${PRINT_CSS}</style></head><body>
<button onclick="print()" style="float:right;padding:6px 14px">Print / Save as PDF</button><h1>PRICE SHEET</h1><h2>Shivam Cast Products</h2>
${approved ? '' : '<p><span class="stamp">DRAFT – COSTING NOT APPROVED</span></p>'}
<table class="meta"><tr><td><b>Client</b></td><td>${esc(p.customer)}</td><td><b>Design Project</b></td><td>${esc(p.id)}</td><td><b>Rev</b></td><td>${p.revisions.costing || 0}</td></tr>
<tr><td><b>Size (NB)</b></td><td>${esc(p.size)}</td><td><b>Qty (Nos.)</b></td><td>${p.quantity}</td><td><b>Type</b></td><td>${esc(p.productType)}</td></tr></table>
<table><tr><th>Name of Part</th><th>Material</th><th>Weight (kg)</th><th>Rate ₹/kg</th><th>Price ₹</th></tr>${lines}</table>
<table style="width:55%;margin-left:auto">${rows}<tr><td>USD rate</td><td class="n">${r.usdRate}</td><td class="n">$ ${r.inUsd?.toFixed(2)}</td></tr></table>
<p style="color:#666;font-size:10px">Per-unit price. Total for ${p.quantity} Nos.: ₹${inr(r.finalPrice * p.quantity)}. Costing engine ${esc(cs.engine)}.</p></body></html>`);
}
