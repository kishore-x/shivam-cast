// HTTP routes for Dispatch Management (/api/dispatch/...). Roles enforced here, not only in the UI.
import { db } from '../store.js';
import * as M from './model.js';
import * as S from './service.js';
import { printChallan, printPackingList } from './print.js';

export async function dispatchApi(req, res, url, user, h) {
  const { json, fail, body } = h;
  const [r0, r1, r2, r3] = url.pathname.replace(/^\/api\/dispatch\/?/, '').split('/').map(decodeURIComponent);
  M.ensureDispatch();
  const need = (perm) => { if (!M.can(user, perm)) throw new M.Rule(`Your role (${M.DISPATCH_ROLES[user.role] || user.role}) cannot do this`, 403); };
  try {
    need('view');

    if (r0 === 'meta') {
      return json(res, 200, {
        roles: { ...M.DISPATCH_ROLES }, permissions: M.permissionsFor(user), matrix: M.PERM_MATRIX,
        reqStatus: M.REQ_STATUS, orderStatus: M.ORDER_STATUS, shipmentStatus: M.SHIPMENT_STATUS, packageTypes: M.PACKAGE_TYPES, ewayStatus: M.EWAY_STATUS, exceptionResolutions: S.EXCEPTION_RESOLUTIONS, docStatus: M.DOC_STATUS,
        settings: M.D().settings,
        users: db.users.filter((u) => ['admin', 'dispatch_manager', 'dispatch_executive', 'packing_supervisor', 'quality_manager', 'production_manager'].includes(u.role)).map((u) => ({ id: u.id, name: u.name, role: u.role })),
      });
    }
    if (r0 === 'dashboard') return json(res, 200, S.dashboard());
    if (r0 === 'audit') { need('audit.view'); return json(res, 200, S.auditLog()); }
    if (r0 === 'reports') { need('reports.view'); return json(res, 200, S.reports()); }
    if (r0 === 'history') return json(res, 200, S.history(Object.fromEntries(url.searchParams)));

    if (r0 === 'readiness') return json(res, 200, S.readinessList());

    if (r0 === 'transporters') {
      if (req.method === 'GET' && !r1) return json(res, 200, S.listTransporters());
      if (req.method === 'POST' && !r1) { need('transporter.manage'); return json(res, 201, S.createTransporter(await body(req), user)); }
      if (req.method === 'PUT' && r1) { need('transporter.manage'); return json(res, 200, S.updateTransporter(r1, await body(req), user)); }
      if (req.method === 'GET' && r1) return json(res, 200, S.transporterDetail(r1));
    }

    if (r0 === 'requests') {
      if (req.method === 'GET' && !r1) return json(res, 200, S.listRequests());
      if (req.method === 'POST' && !r1) { need('request.create'); return json(res, 201, S.createRequest(await body(req), user)); }
      if (r1 && r2 === 'submit' && req.method === 'POST') { need('request.create'); return json(res, 200, S.submitRequest(r1, user)); }
      if (r1 && r2 === 'decide' && req.method === 'POST') { need('request.approve'); const b = await body(req); return json(res, 200, S.decideRequest(r1, b.decision, b.note, user)); }
      if (r1 && r2 === 'cancel' && req.method === 'POST') { need('request.cancel'); return json(res, 200, S.cancelRequest(r1, user)); }
      if (r1 && req.method === 'GET') { const rq = M.findRequest(r1); if (!rq) return fail(res, 404, 'Request not found'); return json(res, 200, rq); }
    }

    if (r0 === 'packing') {
      if (req.method === 'GET' && !r1) return json(res, 200, S.listPacking());
      if (req.method === 'POST' && !r1) { need('packing.manage'); return json(res, 201, S.createPacking(await body(req), user)); }
      if (r1 && r2 === 'verify' && req.method === 'POST') { need('packing.manage'); return json(res, 200, S.verifyPacking(r1, user)); }
      if (r1 && r2 === 'print') { const rec = M.findPacking(r1); if (!rec) return fail(res, 404, 'Packing record not found'); return printPackingList(res, rec); }
      if (r1 && req.method === 'GET') { const rec = M.findPacking(r1); if (!rec) return fail(res, 404, 'Packing record not found'); return json(res, 200, rec); }
    }

    if (r0 === 'orders') {
      if (req.method === 'GET' && !r1) return json(res, 200, S.listOrders());
      if (req.method === 'POST' && !r1) { need('order.create'); return json(res, 201, S.createOrder(await body(req), user)); }
      if (r1 && r2 === 'plan' && req.method === 'POST') { need('order.plan'); return json(res, 200, S.planOrder(r1, await body(req), user)); }
      if (r1 && r2 === 'decide' && req.method === 'POST') { need('order.approve'); const b = await body(req); return json(res, 200, S.decideOrder(r1, b.decision, b.note, user)); }
      if (r1 && r2 === 'cancel' && req.method === 'POST') { need('order.cancel'); return json(res, 200, S.cancelOrder(r1, user)); }
      if (r1 && r2 === 'challan' && !r3 && req.method === 'POST') { need('challan.generate'); return json(res, 201, S.generateChallan(r1, await body(req), user)); }
      if (r1 && r2 === 'challan' && r3 === 'cancel' && req.method === 'POST') { need('challan.generate'); return json(res, 200, S.cancelChallan(r1, user)); }
      if (r1 && r2 === 'challan' && r3 === 'print') { const o = M.findOrder(r1); if (!o) return fail(res, 404, 'Order not found'); return printChallan(res, S.orderView(o)); }
      if (r1 && r2 === 'eway' && req.method === 'POST') { need('eway.manage'); return json(res, 200, S.recordEway(r1, await body(req), user)); }
      if (r1 && r2 === 'shipment' && req.method === 'POST') { need('shipment.update'); return json(res, 200, S.updateShipment(r1, await body(req), user)); }
      if (r1 && r2 === 'delivery' && !r3 && req.method === 'POST') { need('delivery.record'); return json(res, 201, S.recordDelivery(r1, await body(req), user)); }
      if (r1 && r2 === 'delivery' && r3 === 'resolve' && req.method === 'POST') { need('delivery.approve'); return json(res, 200, S.resolveException(r1, await body(req), user)); }
      if (r1 && r2 === 'delivery' && r3 === 'approve' && req.method === 'POST') { need('delivery.approve'); return json(res, 200, S.approveDelivery(r1, user)); }
      if (r1 && r2 === 'docpackage' && !r3 && req.method === 'GET') { need('docpackage.manage'); return json(res, 200, S.docPackageFor(r1, user)); }
      if (r1 && r2 === 'docpackage' && !r3 && req.method === 'PUT') { need('docpackage.manage'); return json(res, 200, S.updateDocPackage(r1, await body(req), user)); }
      if (r1 && r2 === 'docpackage' && r3 === 'approve' && req.method === 'POST') { need('docpackage.manage'); return json(res, 200, S.approveDocPackage(r1, user)); }
      if (r1 && r2 === 'docpackage' && r3 === 'submit' && req.method === 'POST') { need('docpackage.manage'); return json(res, 200, S.submitDocPackage(r1, await body(req), user)); }
      if (r1 && r2 === 'docpackage' && r3 === 'zip') {
        need('docpackage.manage');
        const { filename, buffer } = S.buildDocPackageZip(r1, user);
        res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${filename}"` });
        return res.end(buffer);
      }
      if (r1 && req.method === 'GET') { const o = M.findOrder(r1); if (!o) return fail(res, 404, 'Order not found'); return json(res, 200, S.orderView(o)); }
    }

    return fail(res, 404, 'Not found');
  } catch (e) {
    if (e instanceof M.Rule) return fail(res, e.code, e.message);
    throw e;
  }
}
