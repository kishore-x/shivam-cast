// HTTP routes for Inventory & Procurement (/api/inventory/...). Roles enforced here, not only in the UI.
import { db } from '../store.js';
import * as M from './model.js';
import * as S from './service.js';

export async function inventoryApi(req, res, url, user, h) {
  const { json, fail, body } = h;
  const [r0, r1, r2, r3] = url.pathname.replace(/^\/api\/inventory\/?/, '').split('/').map(decodeURIComponent);
  M.ensureInventory();
  const need = (perm) => { if (!M.can(user, perm)) throw new M.Rule(`Your role (${M.INV_ROLES[user.role] || user.role}) cannot do this`, 403); };
  try {
    need('view');

    if (r0 === 'meta') {
      return json(res, 200, {
        roles: { ...M.INV_ROLES },
        permissions: M.permissionsFor(user),
        matrix: M.PERM_MATRIX,
        binStatus: M.BIN_STATUS, mrStatus: M.MR_STATUS, prStatus: M.PR_STATUS, poStatus: M.PO_STATUS, grnStatus: M.GRN_STATUS, returnStatus: M.RETURN_STATUS, adjStatus: M.ADJ_STATUS,
        locations: M.I().locations,
        settings: M.I().settings, approverRoles: ['admin', 'purchase_manager', 'inventory_manager', 'accounts_manager'],
        users: db.users.filter((u) => ['admin', 'inventory_manager', 'purchase_executive', 'purchase_manager', 'production_manager', 'quality', 'quality_manager'].includes(u.role)).map((u) => ({ id: u.id, name: u.name, role: u.role, email: u.email })),
      });
    }
    if (r0 === 'dashboard') return json(res, 200, S.dashboard());
    if (r0 === 'settings' && req.method === 'PUT') { need('config.edit'); return json(res, 200, S.updateApprovalSettings(await body(req), user)); }
    if (r0 === 'audit') { need('audit.view'); return json(res, 200, S.auditLog()); }
    if (r0 === 'reports' && r1 === 'valuation') { need('reports.view'); return json(res, 200, S.valuationReport()); }

    // ---- Material master ----
    if (r0 === 'materials') {
      if (req.method === 'GET' && !r1) return json(res, 200, S.listMaterials());
      if (req.method === 'POST' && !r1) { need('material.manage'); return json(res, 201, S.createMaterial(await body(req), user)); }
      if (r1 === 'template' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': 'attachment; filename="material-master-template.xlsx"' });
        return res.end(S.materialTemplate());
      }
      if (r1 === 'import' && req.method === 'POST') {
        need('material.manage');
        const b = await body(req);
        if (!b.data) return fail(res, 400, 'No file uploaded');
        const buf = Buffer.from(b.data, 'base64');
        if (buf.length > 5e6) return fail(res, 413, 'File too large (5 MB max)');
        return json(res, 200, S.importMaterials(buf, { commit: !!b.commit }, user));
      }
      if (r1 && r2 === 'conversions' && req.method === 'PUT') { need('material.manage'); return json(res, 200, S.setConversions(r1, (await body(req)).conversions, user)); }
      if (req.method === 'PUT' && r1) { need('material.manage'); return json(res, 200, S.updateMaterial(r1, await body(req), user)); }
      if (req.method === 'GET' && r1) {
        const m = M.findMaterial(r1); if (!m) return fail(res, 404, 'Material not found');
        return json(res, 200, { ...m, bins: S.binsFor(m.id), ledger: S.ledgerFor(m.id, 200), available: S.availableQty(m.id), onHand: S.onHandQty(m.id) });
      }
    }

    // ---- Supplier master ----
    if (r0 === 'suppliers') {
      if (req.method === 'GET' && !r1) return json(res, 200, S.listSuppliers());
      if (req.method === 'POST') { need('supplier.manage'); return json(res, 201, S.createSupplier(await body(req), user)); }
      if (req.method === 'PUT' && r1) { need('supplier.manage'); return json(res, 200, S.updateSupplier(r1, await body(req), user)); }
    }

    // ---- Stock overview / ledger ----
    if (r0 === 'stock' && r1 === 'overview') return json(res, 200, S.stockOverview());
    if (r0 === 'stock' && r1 === 'ledger') return json(res, 200, M.I().ledger.slice(0, Number(url.searchParams.get('limit')) || 500));
    if (r0 === 'stock' && r1 === 'transfer' && req.method === 'POST') { need('stock.transfer'); return json(res, 201, S.createTransfer(await body(req), user)); }
    if (r0 === 'stock' && r1 === 'adjust' && req.method === 'POST') { need('stock.adjust'); return json(res, 201, S.createAdjustment(await body(req), user)); }
    if (r0 === 'stock' && r1 === 'adjust' && r2 && r3 === 'decide') { need('stock.adjust.approve'); const b = await body(req); return json(res, 200, S.decideAdjustment(r2, b.decision, b.note, user)); }
    if (r0 === 'stock' && r1 === 'adjust') return json(res, 200, S.listAdjustments());
    if (r0 === 'stock' && r1 === 'scrap' && req.method === 'POST') { need('stock.scrap'); return json(res, 201, S.scrapDirect(await body(req), user)); }

    // ---- Material Requests ----
    if (r0 === 'mrs') {
      if (req.method === 'GET' && !r1) return json(res, 200, S.listMRs());
      if (req.method === 'POST' && !r1) { need('mr.create'); return json(res, 201, S.createMR(await body(req), user)); }
      if (r1 && r2 === 'reserve' && req.method === 'POST') { need('stock.reserve'); return json(res, 201, S.reserveForMR(r1, await body(req), user)); }
      if (r1 && r2 === 'unreserve' && req.method === 'POST') { need('stock.reserve'); const b = await body(req); return json(res, 200, S.unreserve(r1, b.lineId, user)); }
      if (r1 && r2 === 'issue' && req.method === 'POST') { need('stock.issue'); return json(res, 201, S.issueForMR(r1, await body(req), user)); }
      if (r1 && r2 === 'cancel' && req.method === 'POST') { need('mr.cancel'); return json(res, 200, S.cancelMR(r1, user)); }
      if (r1 && req.method === 'GET') { const mr = M.findMR(r1); if (!mr) return fail(res, 404, 'Material Request not found'); return json(res, 200, S.mrView(mr)); }
    }

    // ---- Issues ----
    if (r0 === 'issues') return json(res, 200, S.listIssues(url.searchParams.get('jobId')));

    // ---- Returns ----
    if (r0 === 'returns') {
      if (req.method === 'GET' && !r1) return json(res, 200, S.listReturns());
      if (req.method === 'POST' && !r1) { need('stock.return'); return json(res, 201, S.createReturn(await body(req), user)); }
      if (r1 && r2 === 'decide' && req.method === 'POST') { need('inspect.perform'); return json(res, 200, S.decideReturn(r1, await body(req), user)); }
    }

    // ---- Purchase Requisitions ----
    if (r0 === 'prs') {
      if (req.method === 'GET' && !r1) return json(res, 200, S.listPRs());
      if (req.method === 'POST' && !r1) { need('pr.create'); return json(res, 201, S.createPR(await body(req), user)); }
      if (r1 && r2 === 'submit' && req.method === 'POST') { need('pr.create'); return json(res, 200, S.submitPR(r1, user)); }
      if (r1 && r2 === 'decide' && req.method === 'POST') { need('pr.approve'); const b = await body(req); return json(res, 200, S.decidePR(r1, b.decision, b.note, user)); }
      if (r1 && req.method === 'GET') { const pr = M.findPR(r1); if (!pr) return fail(res, 404, 'PR not found'); return json(res, 200, S.prView(pr)); }
    }

    // ---- Purchase Orders ----
    if (r0 === 'pos') {
      if (req.method === 'GET' && !r1) return json(res, 200, S.listPOs());
      if (req.method === 'POST' && !r1) { need('po.create'); return json(res, 201, S.createPO(await body(req), user)); }
      if (r1 && r2 === 'submit' && req.method === 'POST') { need('po.create'); return json(res, 200, S.submitPO(r1, user)); }
      if (r1 && r2 === 'decide' && req.method === 'POST') { need('po.approve'); const b = await body(req); return json(res, 200, S.decidePO(r1, b.decision, b.note, user)); }
      if (r1 && r2 === 'send' && req.method === 'POST') { need('po.send'); return json(res, 200, S.sendPO(r1, user)); }
      if (r1 && r2 === 'cancel' && req.method === 'POST') { need('po.cancel'); return json(res, 200, S.cancelPO(r1, user)); }
      if (r1 && req.method === 'GET') { const po = M.findPO(r1); if (!po) return fail(res, 404, 'PO not found'); return json(res, 200, S.poView(po)); }
    }

    // ---- GRN + Inspection ----
    if (r0 === 'grns') {
      if (req.method === 'GET' && !r1) return json(res, 200, S.listGRNs());
      if (req.method === 'POST' && !r1) { need('grn.create'); return json(res, 201, S.createGRN(await body(req), user)); }
      if (r1 && r2 === 'inspect' && req.method === 'POST') { need('inspect.perform'); return json(res, 200, S.recordInspection(r1, await body(req), user)); }
      if (r1 && req.method === 'GET') { const g = M.findGRN(r1); if (!g) return fail(res, 404, 'GRN not found'); return json(res, 200, S.grnView(g)); }
    }
    if (r0 === 'inspections' && r1 === 'pending') { need('inspect.perform'); return json(res, 200, S.pendingInspections()); }

    return fail(res, 404, 'Not found');
  } catch (e) {
    if (e instanceof M.Rule) return fail(res, e.code, e.message);
    throw e;
  }
}
