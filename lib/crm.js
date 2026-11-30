// Built-in CRM: one shared pipeline for all verticals and all salespeople.
// Accounts (companies) → Contacts (people) → Leads/opportunities → Activities (notes, calls, meetings, tasks, emails).
// Every routed enquiry lands here automatically; Zoho CRM sync stays optional on top of this.
import { db, save, uid, now, nextSeq } from './store.js';

export const STAGES = ['New', 'Contacted', 'Requirement Clarification', 'Quotation Sent', 'Negotiation', 'Won', 'Lost'];
export const OPEN_STAGES = STAGES.slice(0, 5);
export const ACTIVITY_TYPES = ['note', 'call', 'meeting', 'task', 'email', 'stage', 'system'];

export function ensure() {
  db.crm ||= { leads: [], accounts: [], contacts: [], activities: [] };
  return db.crm;
}

const norm = (s) => String(s || '').toLowerCase().replace(/\b(pvt|private|ltd|limited|llc|llp|inc|the)\b|[^a-z0-9]/g, '');
const domainOf = (email) => {
  const d = String(email || '').split('@')[1] || '';
  return /gmail|yahoo|outlook|hotmail|rediff|icloud|live\./.test(d) ? '' : d.toLowerCase();
};

export function upsertAccount({ name, domain, city, country, website, phone, vertical }) {
  const c = ensure();
  let a = c.accounts.find((x) => (domain && x.domain === domain) || (name && norm(x.name) === norm(name)));
  if (!a) {
    a = { id: `AC-${String(nextSeq('account')).padStart(4, '0')}`, name: name || domain || 'Unknown company', domain: domain || '', city: city || '', country: country || '', website: website || '', phone: phone || '', vertical: vertical || '', createdAt: now() };
    c.accounts.push(a);
  } else {
    for (const [k, v] of Object.entries({ city, country, website, phone, vertical })) if (v && !a[k]) a[k] = v;
  }
  return a;
}

export function upsertContact({ name, email, phone, designation, accountId }) {
  const c = ensure();
  let p = email && c.contacts.find((x) => x.email === email.toLowerCase());
  if (!p) {
    p = { id: `CT-${String(nextSeq('contact')).padStart(4, '0')}`, name: name || email || 'Unknown', email: (email || '').toLowerCase(), phone: phone || '', designation: designation || '', accountId, createdAt: now() };
    c.contacts.push(p);
  } else {
    if (phone && !p.phone) p.phone = phone;
    if (name && (!p.name || p.name === p.email)) p.name = name;
    if (!p.accountId) p.accountId = accountId;
  }
  return p;
}

export function addActivity(leadId, { type = 'note', text, dueAt = null, by = 'System', done = null }) {
  const c = ensure();
  const a = { id: uid('act_'), leadId, type, text, dueAt, done: type === 'task' ? !!done : null, by, at: now() };
  c.activities.unshift(a);
  const lead = c.leads.find((l) => l.id === leadId);
  if (lead) lead.updatedAt = a.at;
  save();
  return a;
}

export function setStage(lead, stage, by, reason) {
  if (!STAGES.includes(stage) || lead.stage === stage) return;
  const from = lead.stage;
  lead.stage = stage;
  lead.stageChangedAt = now();
  if (stage === 'Lost') lead.lostReason = reason || lead.lostReason || '';
  if (stage === 'Won' || stage === 'Lost') lead.closedAt = now();
  addActivity(lead.id, { type: 'stage', text: `Stage: ${from} → ${stage}${reason ? ` (${reason})` : ''}`, by });
}

// Create (or link) a lead from a routed enquiry. Same contact + same vertical + open lead → link instead of duplicating.
export function leadFromEnquiry(enq, actor = 'AI') {
  const c = ensure();
  const f = enq.fields;
  const v = (k) => (f[k] && f[k].status !== 'Missing' ? f[k].value : '');
  const email = v('email');
  const account = upsertAccount({ name: v('company_name'), domain: domainOf(email), city: v('city'), country: v('country'), website: v('website'), vertical: enq.industry?.name });
  const contact = upsertContact({ name: v('customer_name'), email, phone: v('phone'), accountId: account.id });
  const existing = c.leads.find((l) => l.contactId === contact.id && l.vertical === enq.industry?.name && OPEN_STAGES.includes(l.stage));
  if (existing) {
    if (!existing.enquiryIds.includes(enq.id)) existing.enquiryIds.push(enq.id);
    addActivity(existing.id, { type: 'system', text: `New enquiry ${enq.id} linked to this lead.`, by: actor });
    return { lead: existing, linked: true };
  }
  const qty = v('quantity');
  const lead = {
    id: `LD-${String(nextSeq('lead')).padStart(4, '0')}`,
    title: `${v('product_name') || v('product_category') || 'Expansion joints'}${qty ? ` – ${qty}` : ''}`,
    accountId: account.id,
    contactId: contact.id,
    vertical: enq.industry?.name || 'Unknown',
    ownerId: enq.assignedTo || null,
    stage: 'New',
    source: 'Email enquiry',
    value: null,
    expectedClose: null,
    enquiryIds: [enq.id],
    createdAt: now(),
    updatedAt: now(),
    stageChangedAt: now(),
  };
  c.leads.unshift(lead);
  addActivity(lead.id, { type: 'system', text: `Lead created automatically from enquiry ${enq.id} (${lead.vertical}).`, by: actor });
  save();
  return { lead, linked: false };
}

export const leadForEnquiry = (enqId) => ensure().leads.find((l) => l.enquiryIds.includes(enqId));

// Hooks called by the enquiry pipeline so the CRM stays in step without manual updates.
export function onOwnerChange(enqId, ownerId, by) {
  const lead = leadForEnquiry(enqId);
  if (!lead || lead.ownerId === ownerId) return;
  lead.ownerId = ownerId;
  const name = db.salespersons.find((s) => s.id === ownerId)?.name;
  addActivity(lead.id, { type: 'system', text: `Owner changed to ${name}.`, by });
}
export function onEmailSent(enqId, draft, by) {
  const lead = leadForEnquiry(enqId);
  if (!lead) return;
  addActivity(lead.id, { type: 'email', text: `${draft.type === 'clarification' ? 'Technical clarification' : 'Acknowledgement'} sent to ${draft.to}: "${draft.subject}"`, by });
  if (draft.type === 'clarification' && ['New', 'Contacted'].includes(lead.stage)) setStage(lead, 'Requirement Clarification', by);
  else if (lead.stage === 'New') setStage(lead, 'Contacted', by);
}
export function onEnquiryClosed(enqId, status, by) {
  const lead = leadForEnquiry(enqId);
  if (!lead || !OPEN_STAGES.includes(lead.stage)) return;
  if (lead.enquiryIds.length === 1) setStage(lead, 'Lost', by, status === 'Duplicate' ? 'Duplicate enquiry' : 'Marked irrelevant');
}

// ---------- views ----------
export function leadView(l) {
  const c = ensure();
  const acc = c.accounts.find((a) => a.id === l.accountId);
  const con = c.contacts.find((p) => p.id === l.contactId);
  const owner = db.salespersons.find((s) => s.id === l.ownerId);
  const acts = c.activities.filter((a) => a.leadId === l.id);
  const openTasks = acts.filter((a) => a.type === 'task' && !a.done);
  const nextTask = openTasks.filter((a) => a.dueAt).sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
  return { ...l, account: acc?.name || '', accountCity: acc?.city || '', contact: con?.name || '', contactEmail: con?.email || '', owner: owner?.name || null, openTasks: openTasks.length, nextTask: nextTask ? { text: nextTask.text, dueAt: nextTask.dueAt } : null, lastActivityAt: acts[0]?.at || l.createdAt };
}

export function summary() {
  const c = ensure();
  const byStage = STAGES.map((s) => {
    const ls = c.leads.filter((l) => l.stage === s);
    return { stage: s, count: ls.length, value: ls.reduce((n, l) => n + (Number(l.value) || 0), 0) };
  });
  const verticals = db.industries.map((i) => i.name);
  const byVertical = verticals.map((v) => {
    const ls = c.leads.filter((l) => l.vertical === v);
    return { vertical: v, open: ls.filter((l) => OPEN_STAGES.includes(l.stage)).length, won: ls.filter((l) => l.stage === 'Won').length, value: ls.filter((l) => OPEN_STAGES.includes(l.stage)).reduce((n, l) => n + (Number(l.value) || 0), 0) };
  });
  const today = new Date().toISOString().slice(0, 10);
  const tasks = c.activities.filter((a) => a.type === 'task' && !a.done);
  return {
    byStage,
    byVertical,
    openLeads: c.leads.filter((l) => OPEN_STAGES.includes(l.stage)).length,
    openValue: byStage.filter((s) => OPEN_STAGES.includes(s.stage)).reduce((n, s) => n + s.value, 0),
    won: c.leads.filter((l) => l.stage === 'Won').length,
    lost: c.leads.filter((l) => l.stage === 'Lost').length,
    accounts: c.accounts.length,
    contacts: c.contacts.length,
    tasksOpen: tasks.length,
    tasksOverdue: tasks.filter((t) => t.dueAt && t.dueAt.slice(0, 10) < today).length,
  };
}
