// Enquiry pipeline: ingest → dedupe → classify → extract → industry → route → CRM → drafts → approval.
import { EventEmitter } from 'node:events';
import { db, save, uid, now, nextSeq, isDemoWorkspace } from './store.js';
import { FIELD_LABEL, LEAD_CATEGORIES } from './fields.js';
import * as ai from './ai.js';
import { storeAttachment, extractAttachment } from './attachments.js';
import * as gmail from './gmail.js';
import * as zoho from './zoho.js';
import * as crm from './crm.js';

export const bus = new EventEmitter();
bus.setMaxListeners(100);

// ---------- logging / timeline / notifications ----------
export function log(event, message, { level = 'info', enquiryId = null, emailId = null, actor = 'AI' } = {}) {
  const entry = { id: uid('log_'), at: now(), level, event, message, enquiryId, emailId, actor };
  db.logs.unshift(entry);
  if (db.logs.length > 5000) db.logs.length = 5000;
  if (enquiryId) {
    const e = db.enquiries.find((x) => x.id === enquiryId);
    e?.timeline.push({ at: entry.at, actor, event, message });
  }
  save();
  bus.emit('log', entry);
  return entry;
}
function notify(salespersonId, enquiryId, message) {
  db.notifications.unshift({ id: uid('ntf_'), salespersonId, enquiryId, message, read: false, at: now() });
  save();
  bus.emit('notify', { salespersonId });
}

const ctx = () => ({
  companyName: db.settings.companyName,
  companyDomain: db.settings.companyDomain,
  industries: db.industries.filter((i) => i.active),
});

// ---------- 1. Ingest ----------
// raw: { gmailMessageId?, gmailThreadId?, rfcMessageId?, references?, from{name,email}, to, subject, body, receivedAt, attachments:[{filename,mimeType,buffer}] }
export function ingestEmail(raw, source = 'gmail') {
  if (raw.gmailMessageId && db.emails.some((e) => e.gmailMessageId === raw.gmailMessageId)) return null; // duplicate guard
  const start = new Date(db.settings.historicalImport ? db.settings.historicalImportFrom || 0 : db.settings.monitoringStartDate || 0);
  if (source === 'gmail' && new Date(raw.receivedAt) < start) return null;
  const id = uid('eml_');
  const email = {
    id,
    source,
    gmailMessageId: raw.gmailMessageId || null,
    gmailThreadId: raw.gmailThreadId || `local-thread-${id}`,
    rfcMessageId: raw.rfcMessageId || `<${id}@shivamcast.local>`,
    references: raw.references || '',
    from: raw.from,
    to: raw.to || db.settings.gmail?.email || db.settings.salesInbox,
    subject: raw.subject || '(no subject)',
    body: raw.body || '',
    receivedAt: raw.receivedAt || now(),
    attachments: (raw.attachments || []).map((a) => storeAttachment(id, a.filename, a.mimeType, a.buffer)),
    classification: null,
    state: 'New',
    enquiryId: null,
    direction: 'inbound',
  };
  db.emails.unshift(email);
  save();
  log('email.detected', `New email detected from ${email.from.email}: "${email.subject}"`, { emailId: id, actor: 'System' });
  return email;
}

// ---------- 2. Process ----------
const running = new Set();
export async function processEmail(emailId, { force = false } = {}) {
  if (running.has(emailId)) return;
  running.add(emailId);
  const email = db.emails.find((e) => e.id === emailId);
  try {
    if (!email || (email.state !== 'New' && !force)) return;
    email.state = 'Processing';
    save();

    // Attachments first – their text feeds classification context and extraction.
    const attInputs = [];
    for (const att of email.attachments) {
      const r = await extractAttachment(att);
      att.status = r.status;
      att.notes = r.notes;
      att.extractedText = (r.text || '').slice(0, 60000);
      attInputs.push({ filename: att.filename, kind: att.kind, mimeType: att.mimeType, text: att.extractedText, base64: r.base64 });
      log('attachment.processed', `${att.filename}: ${r.status}${r.notes ? ' – ' + r.notes : ''}`, { emailId, level: r.status === 'Engineering Review' ? 'warn' : 'info' });
    }

    // Thread continuation: replies on an existing enquiry thread are merged, not turned into new leads.
    const threadEnq = db.enquiries.find((x) => x.threadId === email.gmailThreadId && !['Irrelevant', 'Duplicate'].includes(x.status));
    const cls = await ai.classifyEmail(email, ctx());
    email.classification = cls;
    log('email.classified', `Classified as "${cls.category}" (${pct(cls.confidence)}) – ${cls.reason}`, { emailId, level: cls.confidence < db.settings.thresholds.classification ? 'warn' : 'info' });

    if (threadEnq) {
      await mergeReply(threadEnq, email, attInputs);
      email.state = 'Linked';
      email.enquiryId = threadEnq.id;
      save();
      return;
    }
    if (cls.is_internal || cls.category === 'Spam / Irrelevant' || cls.category === 'Vendor / Supplier Email' || cls.is_automated) {
      email.state = 'Ignored';
      log('email.ignored', `No lead created – ${cls.is_internal ? 'internal email' : cls.category}.`, { emailId });
      save();
      return;
    }
    const confident = cls.confidence >= db.settings.thresholds.classification;
    if (!LEAD_CATEGORIES.includes(cls.category) && confident) {
      email.state = 'Needs Review';
      log('email.review', `"${cls.category}" emails are not auto-converted in v1 – left in inbox for manual review.`, { emailId, level: 'warn' });
      save();
      return;
    }
    await createEnquiry(email, attInputs, { manual: !confident ? 'Low classification confidence' : null });
  } catch (e) {
    if (email) email.state = 'Error';
    log('pipeline.error', `Processing failed: ${e.message}`, { emailId, level: 'error', actor: 'System' });
  } finally {
    running.delete(emailId);
    save();
  }
}

export async function createEnquiry(email, attInputs, { manual = null, actor = 'AI' } = {}) {
  if (!attInputs) attInputs = await Promise.all(email.attachments.map(async (a) => { const r = await extractAttachment(a); return { filename: a.filename, kind: a.kind, mimeType: a.mimeType, text: r.text, base64: r.base64 }; }));
  const d = new Date();
  const id = `SC-ENQ-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}-${String(nextSeq('enquiry')).padStart(4, '0')}`;
  const enq = {
    id,
    emailId: email.id,
    threadId: email.gmailThreadId,
    status: 'Manual Review',
    receivedAt: email.receivedAt,
    createdAt: now(),
    classification: email.classification,
    fields: {},
    industry: null,
    summary: '',
    missingFields: [],
    verifyFields: [],
    attachmentFindings: [],
    assignedTo: null,
    assignment: null,
    assignmentHistory: [],
    crm: { status: 'Not Created' },
    reviewReasons: manual ? [manual] : [],
    communications: [{ id: email.id, direction: 'inbound', at: email.receivedAt, from: email.from.email, to: email.to, subject: email.subject, body: email.body, attachments: email.attachments.map((a) => a.id) }],
    timeline: [],
    possibleDuplicateOf: null,
    engine: null,
  };
  db.enquiries.unshift(enq);
  email.enquiryId = id;
  email.state = 'Converted';
  save();
  log('enquiry.created', `Enquiry ${id} opened from email "${email.subject}"`, { enquiryId: id, emailId: email.id, actor });

  // Extraction
  const ex = await ai.extractEnquiry(email, attInputs, ctx());
  enq.fields = ex.fields;
  enq.summary = ex.summary;
  enq.attachmentFindings = ex.attachment_findings;
  enq.engine = ex.engine;
  for (const f of ex.attachment_findings || []) {
    const att = email.attachments.find((a) => a.filename === f.filename);
    if (att) { att.aiFinding = f.finding; if (f.needs_engineering_review) att.status = 'Engineering Review'; }
  }
  const avail = Object.values(ex.fields).filter((f) => f.status === 'Available').length;
  log('enquiry.extracted', `Customer & enquiry details extracted – ${avail} fields available (engine: ${ex.engine}).`, { enquiryId: id });
  computeMissing(enq);
  if (enq.missingFields.length) log('enquiry.missing', `Missing technical information: ${enq.missingFields.map((k) => FIELD_LABEL[k]).join(', ')}`, { enquiryId: id, level: 'warn' });

  // Industry
  enq.industry = ex.industry;
  const indLow = ex.industry.confidence < db.settings.thresholds.industry || ['Unknown', 'Other'].includes(ex.industry.name);
  log('industry.identified', `Industry: ${ex.industry.name} (${pct(ex.industry.confidence)}) – ${ex.industry.reason}`, { enquiryId: id, level: indLow ? 'warn' : 'info' });
  if (indLow) enq.reviewReasons.push('Industry classification is low-confidence or unknown');

  // Duplicate check: same sender with an open enquiry in the last 14 days
  const dup = db.enquiries.find((x) => x.id !== id && x.fields.email?.value === enq.fields.email?.value && !['Irrelevant', 'Duplicate'].includes(x.status) && Date.now() - new Date(x.createdAt) < 14 * 864e5);
  if (dup) { enq.possibleDuplicateOf = dup.id; log('enquiry.duplicate_suspected', `Possible duplicate of ${dup.id} (same sender within 14 days).`, { enquiryId: id, level: 'warn' }); }

  // Routing
  if (!enq.reviewReasons.length) route(enq);
  else {
    enq.status = 'Manual Review';
    log('enquiry.manual_review', `Sent to manual review: ${enq.reviewReasons.join('; ')}`, { enquiryId: id, level: 'warn' });
  }

  // CRM + drafts only for confidently-routed enquiries; manual-review items wait for a human.
  if (enq.assignedTo) {
    if (db.settings.crmCreateOn === 'auto') await registerCRM(enq);
    await generateDraft(enq, 'acknowledgement');
    if (enq.missingFields.length) await generateDraft(enq, 'clarification');
  }
  save();
  bus.emit('refresh');
  return enq;
}

export function computeMissing(enq) {
  const req = db.requiredFields.filter((r) => r.required).map((r) => r.key);
  enq.missingFields = req.filter((k) => !enq.fields[k] || enq.fields[k].status === 'Missing');
  enq.verifyFields = req.filter((k) => enq.fields[k]?.status === 'Needs Verification');
}

// ---------- 3. Routing ----------
export function route(enq, { actor = 'AI' } = {}) {
  const ind = db.industries.find((i) => i.name === enq.industry?.name);
  const rule = ind && db.routingRules.filter((r) => r.active && r.industryId === ind.id).sort((a, b) => a.priority - b.priority)
    .find((r) => db.salespersons.find((s) => s.id === r.salespersonId && s.active));
  let sp = rule && db.salespersons.find((s) => s.id === rule.salespersonId);
  let reason = sp ? `Routing rule: ${ind.name} → ${sp.name}` : '';
  if (!sp) {
    sp = db.salespersons.find((s) => s.isFallback && s.active);
    reason = sp ? `No active rule for "${enq.industry?.name}" – assigned to fallback salesperson` : '';
  }
  if (!sp) {
    enq.status = 'Manual Review';
    enq.reviewReasons.push('No routing rule or active fallback salesperson');
    log('assignment.unassigned', 'No routing rule / fallback available – placed in unassigned queue.', { enquiryId: enq.id, level: 'warn' });
    return null;
  }
  assign(enq, sp.id, reason, 'auto', actor);
  return sp;
}

export function assign(enq, salespersonId, reason, method = 'manual', actor = 'AI') {
  const sp = db.salespersons.find((s) => s.id === salespersonId);
  const prev = enq.assignedTo;
  enq.assignedTo = salespersonId;
  enq.assignment = { reason, method, at: now(), by: actor };
  enq.assignmentHistory.push({ at: now(), from: prev, to: salespersonId, reason, method, by: actor });
  if (['Manual Review'].includes(enq.status)) enq.status = 'Assigned';
  enq.reviewReasons = [];
  // Re-point pending drafts to the new owner's signature
  for (const d of db.drafts.filter((x) => x.enquiryId === enq.id && x.status === 'Pending Approval')) d.ownerId = salespersonId;
  crm.onOwnerChange(enq.id, salespersonId, actor);
  log(method === 'auto' ? 'assignment.auto' : 'assignment.manual', `${prev ? 'Reassigned' : 'Assigned'} to ${sp.name} – ${reason}`, { enquiryId: enq.id, actor });
  notify(salespersonId, enq.id, `New enquiry ${enq.id} assigned to you (${enq.industry?.name || 'Unknown'})`);
  save();
}

// ---------- 4. CRM ----------
export async function registerCRM(enq, { actor = 'AI' } = {}) {
  const sp = db.salespersons.find((s) => s.id === enq.assignedTo);
  // 1. Built-in CRM – always, for every vertical.
  const { lead, linked } = crm.leadFromEnquiry(enq, actor);
  enq.crm = { status: 'Created', leadId: lead.id, url: `#/crm/${lead.id}`, at: now(), mode: 'internal', linked };
  log('crm.created', linked ? `Linked to existing CRM lead ${lead.id} (same contact, same vertical).` : `CRM lead ${lead.id} created – ${lead.vertical}, owner ${sp?.name || 'unassigned'}.`, { enquiryId: enq.id, actor });
  // 2. Optional mirror to Zoho CRM when configured.
  if (zoho.zohoConfigured() && !isDemoWorkspace()) {
    try {
      const r = await zoho.createLead(enq, sp);
      Object.assign(enq.crm, { zohoLeadId: r.id, zohoUrl: r.url });
      lead.zohoLeadId = r.id;
      log('crm.zoho', r.existing ? `Existing Zoho CRM lead linked (${r.id}).` : `Lead mirrored to Zoho CRM (${r.id}).`, { enquiryId: enq.id, actor });
    } catch (e) {
      enq.crm.zohoError = e.message;
      log('crm.zoho_failed', `Zoho CRM sync failed: ${e.message}`, { enquiryId: enq.id, level: 'error', actor });
    }
  }
  save();
}

// ---------- 5. Drafts ----------
const fill = (tpl, vars) => tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? '');

export async function generateDraft(enq, type, { actor = 'AI' } = {}) {
  const email = db.emails.find((e) => e.id === enq.emailId);
  const tpl = db.templates.find((t) => t.type === type && t.active);
  if (!tpl) return null;
  computeMissing(enq);
  if (type === 'clarification' && !enq.missingFields.length && !enq.verifyFields.length) return null;
  const sp = db.salespersons.find((s) => s.id === enq.assignedTo);
  const name = enq.fields.customer_name?.status !== 'Missing' && enq.fields.customer_name?.value;
  const product = enq.fields.product_name?.value || enq.fields.product_category?.value || 'expansion joints';
  const vars = {
    customer_name: name || 'Sir/Madam',
    company_name: enq.fields.company_name?.value || '',
    product,
    enquiry_id: enq.id,
    original_subject: email.subject.replace(/^(re|fw|fwd):\s*/i, ''),
    missing_list: enq.missingFields.map((k, i) => `${i + 1}. ${FIELD_LABEL[k]}`).join('\n'),
    verify_list: enq.verifyFields.length ? `\nPlease also confirm the following details we have noted:\n${enq.verifyFields.map((k) => `- ${FIELD_LABEL[k]}: ${enq.fields[k].value}`).join('\n')}\n` : '',
    salesperson_name: sp?.name || 'Sales Team',
    salesperson_phone: sp?.phone || '',
    salesperson_designation: sp?.designation || '',
    company: db.settings.companyName,
  };
  const filled = { subject: fill(tpl.subject, vars), body: fill(tpl.body, vars) };
  const out = await ai.personaliseDraft({ type, templateFilled: filled, email, enquiry: enq, ctx: ctx() });
  // Supersede earlier pending draft of same type
  for (const d of db.drafts.filter((x) => x.enquiryId === enq.id && x.type === type && x.status === 'Pending Approval')) d.status = 'Superseded';
  const draft = {
    id: uid('drf_'),
    enquiryId: enq.id,
    type,
    to: email.from.email,
    subject: out.subject.startsWith('Re:') ? out.subject : `Re: ${out.subject}`,
    body: out.body,
    status: 'Pending Approval',
    threadId: email.gmailThreadId,
    inReplyTo: email.rfcMessageId,
    references: email.references,
    createdAt: now(),
    createdBy: actor,
    ownerId: enq.assignedTo,
    history: [{ at: now(), by: actor, action: 'drafted' }],
  };
  db.drafts.unshift(draft);
  log(type === 'clarification' ? 'draft.clarification' : 'draft.acknowledgement', `${type === 'clarification' ? 'Technical clarification' : 'Acknowledgement'} email drafted – approval requested.`, { enquiryId: enq.id, actor });
  if (enq.assignedTo) notify(enq.assignedTo, enq.id, `${type === 'clarification' ? 'Clarification' : 'Acknowledgement'} draft for ${enq.id} awaits your approval`);
  save();
  return draft;
}

// Human-approved send. `user` must be admin or the enquiry owner (checked by caller too).
export async function sendDraft(draftId, user, edits = {}) {
  const d = db.drafts.find((x) => x.id === draftId);
  if (!d || d.status !== 'Pending Approval') throw new Error('Draft is not pending approval');
  const enq = db.enquiries.find((e) => e.id === d.enquiryId);
  if (edits.subject != null) d.subject = edits.subject;
  if (edits.body != null) d.body = edits.body;
  if (edits.to != null) d.to = edits.to;
  d.approvedBy = user.name;
  d.approvedAt = now();
  d.history.push({ at: now(), by: user.name, action: 'approved' });
  log('draft.approved', `${user.name} approved the ${d.type} email to ${d.to}.`, { enquiryId: enq.id, actor: user.name });
  try {
    let res;
    if (gmail.gmailConnected()) {
      res = await gmail.sendReply({ to: d.to, subject: d.subject, body: d.body, threadId: d.threadId?.startsWith('local-') ? undefined : d.threadId, inReplyTo: d.inReplyTo, references: d.references });
      d.mode = 'gmail';
    } else if (db.settings.demoMode) {
      res = { id: uid('demo_sent_'), threadId: d.threadId };
      d.mode = 'simulated';
    } else throw new Error('Gmail is not connected');
    d.status = 'Sent';
    d.sentAt = now();
    d.gmailMessageId = res.id;
    enq.communications.push({ id: res.id, direction: 'outbound', at: d.sentAt, from: db.settings.gmail?.email || db.settings.salesInbox, to: d.to, subject: d.subject, body: d.body, type: d.type, approvedBy: user.name, mode: d.mode });
    if (d.type === 'clarification') enq.status = 'Awaiting Customer';
    else if (!['Awaiting Customer'].includes(enq.status)) enq.status = 'Acknowledged';
    crm.onEmailSent(enq.id, d, user.name);
    log('email.sent', `${d.type === 'clarification' ? 'Clarification' : 'Acknowledgement'} sent to ${d.to}${d.mode === 'simulated' ? ' (demo – not actually delivered)' : ' via Gmail'}.`, { enquiryId: enq.id, actor: user.name });
  } catch (e) {
    d.status = 'Pending Approval';
    d.lastError = e.message;
    log('email.send_failed', `Send failed: ${e.message}`, { enquiryId: enq.id, level: 'error', actor: user.name });
    save();
    throw e;
  }
  save();
  bus.emit('refresh');
  return d;
}

// Customer replied on the thread → merge newly provided specs.
async function mergeReply(enq, email, attInputs) {
  enq.communications.push({ id: email.id, direction: 'inbound', at: email.receivedAt, from: email.from.email, to: email.to, subject: email.subject, body: email.body, attachments: email.attachments.map((a) => a.id) });
  const ex = await ai.extractEnquiry(email, attInputs, ctx());
  const updated = [];
  for (const [k, f] of Object.entries(ex.fields)) {
    if (f.status === 'Missing' || k === 'enquiry_subject') continue;
    if (!enq.fields[k] || enq.fields[k].status !== 'Available' || f.status === 'Available') {
      if (enq.fields[k]?.value !== f.value) { enq.fields[k] = { ...f, updatedFrom: email.id }; updated.push(FIELD_LABEL[k]); }
    }
  }
  computeMissing(enq);
  log('enquiry.reply_merged', `Customer reply received – updated: ${updated.join(', ') || 'no new technical fields'}. Still missing: ${enq.missingFields.map((k) => FIELD_LABEL[k]).join(', ') || 'none'}.`, { enquiryId: enq.id, emailId: email.id });
  if (enq.status === 'Awaiting Customer') enq.status = 'Assigned';
  if (enq.assignedTo) notify(enq.assignedTo, enq.id, `Customer replied on ${enq.id}`);
  save();
  bus.emit('refresh');
}

// ---------- Gmail sync ----------
let syncing = false;
export async function syncGmail(trigger = 'schedule') {
  if (!gmail.gmailConnected() || syncing) return { skipped: true };
  syncing = true;
  let count = 0;
  try {
    const ids = await gmail.listNewMessageIds();
    for (const mid of ids) {
      if (db.emails.some((e) => e.gmailMessageId === mid)) continue;
      const m = await gmail.fetchMessage(mid);
      if (m.labelIds.includes('SENT') || m.from.email === db.settings.gmail.email) continue;
      const atts = [];
      for (const a of m.attachments) atts.push({ filename: a.filename, mimeType: a.mimeType, buffer: await gmail.fetchAttachment(mid, a.attachmentId) });
      const email = ingestEmail({ ...m, attachments: atts }, 'gmail');
      if (email) { count++; await processEmail(email.id); }
    }
    db.settings.gmail.lastSyncAt = now();
    if (count || trigger !== 'schedule') log('gmail.sync', `Gmail sync (${trigger}) – ${count} new email(s).`, { actor: 'System' });
  } catch (e) {
    log('gmail.sync_failed', `Gmail sync failed: ${e.message}`, { level: 'error', actor: 'System' });
  } finally {
    syncing = false;
    save();
  }
  return { count };
}

const pct = (n) => `${Math.round((n || 0) * 100)}%`;
