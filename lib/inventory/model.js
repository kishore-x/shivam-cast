// Inventory & Procurement – data model, RBAC, defaults, audit helpers.
// Storage lives in db.inventory (same JSON store as the other modules). Every quantity-changing
// operation writes to db.inventory.ledger – that ledger is the single source of truth and the
// stock_bins table is a materialised view maintained in lockstep.
import { db, save, uid, now, nextSeq } from '../store.js';

// --------------------------------------------------------------------------
// Roles & permissions
// --------------------------------------------------------------------------
// New inventory roles. These are additive: production / quality / admin keep their existing
// roles and are granted a read / cross-module slice through the matrix below.
export const INV_ROLES = {
  inventory_manager: 'Inventory Manager',
  purchase_executive: 'Purchase Executive',
  purchase_manager: 'Purchase Manager',
};

const P = (...roles) => roles;
const ALL_ADMINS = ['admin', 'inventory_manager'];
const PERMS = {
  'view': P('admin', 'inventory_manager', 'purchase_executive', 'purchase_manager', 'production_manager', 'production_supervisor', 'production_operator', 'quality', 'quality_manager', 'management', 'design_engineer', 'design_manager'),
  // Material master
  'material.manage': P(...ALL_ADMINS, 'purchase_executive'),
  // Supplier master
  'supplier.manage': P(...ALL_ADMINS, 'purchase_executive', 'purchase_manager'),
  // Material Requests – production team raises, inventory acts
  'mr.create': P(...ALL_ADMINS, 'production_manager', 'production_supervisor'),
  'mr.cancel': P(...ALL_ADMINS, 'production_manager'),
  // Purchase Requisition
  'pr.create': P(...ALL_ADMINS, 'purchase_executive'),
  'pr.approve': P('admin', 'purchase_manager'),
  // Purchase Order
  'po.create': P(...ALL_ADMINS, 'purchase_executive'),
  'po.approve': P('admin', 'purchase_manager'),
  'po.send': P(...ALL_ADMINS, 'purchase_executive', 'purchase_manager'),
  'po.cancel': P('admin', 'purchase_manager'),
  // GRN
  'grn.create': P(...ALL_ADMINS, 'purchase_executive'),
  // Incoming inspection – Quality owns the disposition call
  'inspect.perform': P('admin', 'inventory_manager', 'quality', 'quality_manager'),
  // Stock operations
  'stock.reserve': P(...ALL_ADMINS, 'production_manager', 'production_supervisor'),
  'stock.issue': P(...ALL_ADMINS),
  'stock.return': P(...ALL_ADMINS, 'production_manager', 'production_supervisor'),
  'stock.scrap': P(...ALL_ADMINS, 'production_manager'),
  'stock.transfer': P(...ALL_ADMINS),
  'stock.adjust': P(...ALL_ADMINS), // creates adjustment – still needs approval if above threshold
  'stock.adjust.approve': P('admin'),
  // Reports / audit
  'reports.view': P(...ALL_ADMINS, 'purchase_manager', 'production_manager', 'quality_manager', 'management'),
  'audit.view': P(...ALL_ADMINS, 'purchase_manager', 'management'),
  // Config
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
export const BIN_STATUS = ['Quarantine', 'Available', 'Hold', 'Rejected', 'Consumed', 'Scrapped'];
export const MR_STATUS = ['Draft', 'Submitted', 'Partially Fulfilled', 'Fulfilled', 'Cancelled'];
export const PR_STATUS = ['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Converted to PO', 'Cancelled'];
export const PO_STATUS = ['Draft', 'Pending Approval', 'Approved', 'Sent to Supplier', 'Partially Received', 'Fully Received', 'Closed', 'Cancelled'];
export const GRN_STATUS = ['Awaiting Inspection', 'Partially Accepted', 'Accepted', 'Rejected'];
export const ISSUE_STATUS = ['Issued', 'Partially Consumed', 'Fully Consumed', 'Returned'];
export const RETURN_STATUS = ['Awaiting Inspection', 'Accepted back to stock', 'Scrapped', 'Rejected'];
export const ADJ_STATUS = ['Draft', 'Pending Approval', 'Approved', 'Rejected'];
export const LEDGER_TYPES = [
  'GRN_QUARANTINE', 'INSPECT_ACCEPT', 'INSPECT_REJECT', 'INSPECT_HOLD',
  'RESERVE', 'UNRESERVE', 'ISSUE', 'CONSUME', 'RETURN_QUARANTINE', 'RETURN_ACCEPT',
  'SCRAP', 'XFER_OUT', 'XFER_IN', 'ADJ_IN', 'ADJ_OUT',
  'FG_RECEIPT', 'FG_RESERVE', 'FG_UNRESERVE', 'FG_ISSUE',
];

// --------------------------------------------------------------------------
// Defaults
// --------------------------------------------------------------------------
const L = (code, name, type) => ({ id: uid('loc_'), code, name, type, active: true });
export const DEFAULT_LOCATIONS = () => [
  L('STORE', 'Main Stores', 'store'),
  L('QUARANTINE', 'Receiving Quarantine', 'quarantine'),
  L('HOLD', 'Inspection Hold', 'hold'),
  L('REJECTED', 'Rejected / Return to Supplier', 'rejected'),
  L('SHOPFLOOR', 'Shop Floor (WIP)', 'shopfloor'),
  L('SCRAP', 'Scrap / Wastage', 'scrap'),
];

export const DEFAULT_SETTINGS = () => ({
  valuationMethod: 'WAC',
  // approvals
  pr: { approvers: ['purchase_manager', 'admin'], requireAbove: 0 }, // any PR needs approval
  po: { tiers: [{ upto: 50000, approvers: ['purchase_manager', 'admin'] }, { upto: null, approvers: ['purchase_manager', 'admin'] }] },
  adj: { requireAboveQty: 0, approvers: ['admin'] },
  // misc
  defaultCurrency: 'INR',
  landedCostPct: 0, // freight/duty uplift applied to GRN unit cost
  issuePolicy: 'FIFO', // or 'MANUAL'
  reorderPointsOn: true,
  requireMtcForMetal: true,
});

// --------------------------------------------------------------------------
// Ensure + helpers
// --------------------------------------------------------------------------
export function ensureInventory() {
  if (!db.inventory) {
    db.inventory = {
      materials: [],
      suppliers: [],
      locations: DEFAULT_LOCATIONS(),
      supplierMaterials: [],
      bins: [],
      ledger: [],
      mrs: [],
      prs: [],
      pos: [],
      grns: [],
      inspections: [],
      reservations: [],
      issues: [],
      returns: [],
      transfers: [],
      adjustments: [],
      audit: [],
      settings: DEFAULT_SETTINGS(),
    };
    save();
  }
  // forwards-compat: fill in collections added later
  const I = db.inventory;
  for (const k of ['materials', 'suppliers', 'locations', 'supplierMaterials', 'bins', 'ledger', 'mrs', 'prs', 'pos', 'grns', 'inspections', 'reservations', 'issues', 'returns', 'transfers', 'adjustments', 'audit']) I[k] ||= [];
  I.settings ||= DEFAULT_SETTINGS();
  return I;
}
export const I = () => ensureInventory();

export function audit(action, detail, user, refType = null, refId = null) {
  const e = { id: uid('ia_'), action, detail, by: user?.name || 'system', byId: user?.id || null, at: now(), refType, refId };
  I().audit.unshift(e);
  if (I().audit.length > 20000) I().audit.length = 20000;
  save();
  return e;
}

// Ledger-touching operations run synchronously end-to-end (no internal await), so on Node's
// single-threaded event loop they cannot interleave with each other — calling fn() directly is
// already atomic. Kept as a named seam for where the Postgres migration adds a real row lock.
export function withLock(fn) {
  return fn();
}

export const findBin = (id) => I().bins.find((b) => b.id === id);
export const findMaterial = (id) => I().materials.find((m) => m.id === id || m.code === id);
export const findSupplier = (id) => I().suppliers.find((s) => s.id === id);
export const findLocation = (id) => I().locations.find((l) => l.id === id || l.code === id);
export const findMR = (id) => I().mrs.find((x) => x.id === id || x.number === id);
export const findPR = (id) => I().prs.find((x) => x.id === id || x.number === id);
export const findPO = (id) => I().pos.find((x) => x.id === id || x.number === id);
export const findGRN = (id) => I().grns.find((x) => x.id === id || x.number === id);
export const findIssue = (id) => I().issues.find((x) => x.id === id || x.number === id);

export const locByType = (type) => I().locations.find((l) => l.type === type);
