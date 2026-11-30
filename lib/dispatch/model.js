// Dispatch Management – data model, RBAC, enums, defaults, audit helpers.
// Storage lives in db.dispatch. Reads (never writes) production job status and quality document
// package status to compute readiness; never duplicates those modules' own records.
import { db, save, uid, now } from '../store.js';

export const DISPATCH_ROLES = {
  dispatch_manager: 'Dispatch Manager',
  dispatch_executive: 'Dispatch Executive',
  packing_supervisor: 'Packing Supervisor',
};

const P = (...roles) => roles;
const MGRS = ['admin', 'dispatch_manager'];
const PERMS = {
  'view': P('admin', 'dispatch_manager', 'dispatch_executive', 'packing_supervisor', 'quality_manager', 'production_manager', 'management'),
  'request.create': P(...MGRS, 'dispatch_executive'),
  'request.approve': P(...MGRS),
  'request.cancel': P(...MGRS, 'dispatch_executive'),
  'packing.manage': P(...MGRS, 'dispatch_executive', 'packing_supervisor'),
  'order.create': P(...MGRS, 'dispatch_executive'),
  'order.approve': P(...MGRS),
  'order.plan': P(...MGRS, 'dispatch_executive'),
  'order.cancel': P(...MGRS),
  'challan.generate': P(...MGRS, 'dispatch_executive'),
  'eway.manage': P(...MGRS, 'dispatch_executive'),
  'transporter.manage': P(...MGRS),
  'shipment.update': P(...MGRS, 'dispatch_executive'),
  'delivery.record': P(...MGRS, 'dispatch_executive'),
  'delivery.approve': P(...MGRS),
  'docpackage.manage': P(...MGRS, 'dispatch_executive', 'quality_manager'),
  'reports.view': P(...MGRS, 'management', 'production_manager', 'quality_manager'),
  'audit.view': P(...MGRS, 'management'),
  'config.edit': P('admin'),
  'users.manage': P('admin'),
};
export const can = (u, action) => !!u && (PERMS[action] || []).includes(u.role);
export const permissionsFor = (u) => Object.keys(PERMS).filter((a) => can(u, a));
export const PERM_MATRIX = PERMS;

export class Rule extends Error { constructor(msg, code = 409) { super(msg); this.code = code; } }

// --------------------------------------------------------------------------
// Enums
// --------------------------------------------------------------------------
export const REQ_STATUS = ['Draft', 'Submitted', 'Pending Approval', 'Approved', 'Rejected', 'Packing in Progress', 'Ready for Dispatch', 'Dispatched', 'Cancelled'];
export const ORDER_STATUS = ['Draft', 'Pending Approval', 'Approved', 'Packing', 'Ready for Dispatch', 'Dispatched', 'In Transit', 'Delivered', 'Delivery Exception', 'Cancelled'];
export const SHIPMENT_STATUS = ['Awaiting Pickup', 'Picked Up', 'Dispatched', 'In Transit', 'Reached Destination', 'Out for Delivery', 'Delivered', 'Delayed', 'Delivery Exception'];
export const PACKAGE_TYPES = ['Wooden Box', 'Wooden Crate', 'Pallet', 'Carton', 'Drum', 'Bundle', 'Other'];
export const EWAY_STATUS = ['Not Required', 'Pending', 'Available'];
export const DOC_STATUS = ['Not Required', 'Pending', 'Available', 'Under Review', 'Approved', 'Submitted'];

export const DEFAULT_SETTINGS = () => ({
  company: { name: 'Shivam Cast Products', address: '', gstin: '', phone: '', email: '' },
  challanPrefix: 'DC', ewayAlertDays: 2,
  docTypes: ['delivery_challan', 'packing_list', 'dimensional', 'pmi', 'overlay', 'final', 'mtc', 'eway_bill'],
});

export function ensureDispatch() {
  if (!db.dispatch) {
    db.dispatch = {
      transporters: [], requests: [], orders: [], packingRecords: [], docPackages: [],
      audit: [], settings: DEFAULT_SETTINGS(),
    };
    save();
  }
  const D = db.dispatch;
  for (const k of ['transporters', 'requests', 'orders', 'packingRecords', 'docPackages', 'audit']) D[k] ||= [];
  D.settings ||= DEFAULT_SETTINGS();
  return D;
}
export const D = () => ensureDispatch();

export function audit(action, detail, user, refType = null, refId = null) {
  const e = { id: uid('da_'), action, detail, by: user?.name || 'system', at: now(), refType, refId };
  D().audit.unshift(e);
  if (D().audit.length > 20000) D().audit.length = 20000;
  save();
  return e;
}

export const findTransporter = (id) => D().transporters.find((t) => t.id === id || t.code === id);
export const findRequest = (id) => D().requests.find((r) => r.id === id || r.number === id);
export const findOrder = (id) => D().orders.find((o) => o.id === id || o.number === id);
export const findPacking = (id) => D().packingRecords.find((p) => p.id === id || p.number === id);
