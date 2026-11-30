// AI layer: email classification, enquiry extraction, industry identification, draft personalisation.
// Uses Claude (official SDK) when ANTHROPIC_API_KEY / an `ant` profile is configured; otherwise
// falls back to a transparent rule-based engine so the system runs in demo mode.
// The rule engine never invents values: anything it cannot match is "Missing".
import Anthropic from '@anthropic-ai/sdk';
import { ALL_FIELDS, EMAIL_CATEGORIES, SOURCES, EXTRACTION_STATUS, missingField } from './fields.js';

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
let client = null;
export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) && process.env.AI_MODE !== 'rules';
}
function getClient() {
  if (!client) client = new Anthropic({ maxRetries: 3 });
  return client;
}
export const aiInfo = () => ({ enabled: aiEnabled(), model: aiEnabled() ? MODEL : 'rule-engine (demo)' });

// ---------- Claude call with JSON-schema structured output ----------
async function callJSON({ system, content, schema, effort = 'medium', maxTokens = 16000 }) {
  const res = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    output_config: { effort, format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content }],
  });
  if (res.stop_reason === 'refusal') throw new Error('AI declined to process this email (refusal)');
  if (res.stop_reason === 'max_tokens') throw new Error('AI response truncated (max_tokens)');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return JSON.parse(text);
}

const emailText = (email) =>
  `From: ${email.from.name || ''} <${email.from.email}>\nTo: ${email.to || ''}\nSubject: ${email.subject}\nReceived: ${email.receivedAt}\n\n${email.body}`;

// ---------- 1. Classification ----------
const classifySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['category', 'confidence', 'reason', 'is_automated', 'is_internal'],
  properties: {
    category: { type: 'string', enum: EMAIL_CATEGORIES },
    confidence: { type: 'number' },
    reason: { type: 'string' },
    is_automated: { type: 'boolean' },
    is_internal: { type: 'boolean' },
  },
};

export async function classifyEmail(email, ctx) {
  if (!aiEnabled()) return ruleClassify(email, ctx);
  const system = `You triage the sales inbox of ${ctx.companyName}, a manufacturer of metallic expansion bellows and piping expansion joints.
Classify each email into exactly one category. Confidence is 0-1 and must reflect real uncertainty: use below 0.6 when the email is ambiguous.
"New Customer Enquiry" = a prospective or existing customer asking about a new requirement. "Quotation Request" = an explicit RFQ / price request.
Newsletters, marketing, job applications, cold sales pitches TO ${ctx.companyName} are "Spam / Irrelevant" or "Vendor / Supplier Email".
is_internal is true when the sender domain is ${ctx.companyDomain || '(not configured)'}.`;
  const out = await callJSON({ system, content: emailText(email), schema: classifySchema, effort: 'low', maxTokens: 2000 });
  return { ...out, confidence: clamp(out.confidence), engine: MODEL };
}

// ---------- 2. Extraction + industry ----------
const fieldSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['value', 'source', 'confidence', 'status'],
  properties: {
    value: { type: 'string' },
    source: { type: 'string', enum: SOURCES },
    confidence: { type: 'number' },
    status: { type: 'string', enum: EXTRACTION_STATUS },
  },
};

function extractSchema(industryNames) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['fields', 'industry', 'summary', 'attachment_findings'],
    properties: {
      fields: {
        type: 'object',
        additionalProperties: false,
        required: ALL_FIELDS.map((f) => f.key),
        properties: Object.fromEntries(ALL_FIELDS.map((f) => [f.key, fieldSchema])),
      },
      industry: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'reason', 'confidence'],
        properties: { name: { type: 'string', enum: industryNames }, reason: { type: 'string' }, confidence: { type: 'number' } },
      },
      summary: { type: 'string' },
      attachment_findings: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['filename', 'finding', 'needs_engineering_review'],
          properties: { filename: { type: 'string' }, finding: { type: 'string' }, needs_engineering_review: { type: 'boolean' } },
        },
      },
    },
  };
}

export async function extractEnquiry(email, attachments, ctx) {
  const industryNames = ctx.industries.map((i) => i.name);
  if (!industryNames.includes('Unknown')) industryNames.push('Unknown');
  if (!aiEnabled()) return ruleExtract(email, attachments, ctx);

  const system = `You are the enquiry-analysis engine for ${ctx.companyName}, a manufacturer of metallic expansion bellows and piping expansion joints.
Extract structured data from a customer enquiry email and its attachments.
STRICT RULES:
- Never invent or assume values. Never apply technical defaults. If a field is not stated, value "" / source "not_found" / status "Missing" / confidence 0.
- Use "Needs Verification" when a value is implied, ambiguous, unit-less, partially legible, or conflicting between sources.
- source: "email_body", "email_signature" (contact details from a signature), or "attachment".
- Keep values verbatim with units (e.g. "DN 600", "10 bar(g)", "450 °C").
- drawing_availability: "Drawing attached" only if a drawing file is actually attached or referenced as attached.
- Industry must be one of the configured categories. Base it on email content, company, application and project context; explain the reason in one sentence; confidence 0-1. Use "Unknown" with low confidence when unsupported.
- For CAD files or drawings you cannot read, set needs_engineering_review true and say so; do not guess dimensions.
Configured industries:\n${ctx.industries.map((i) => `- ${i.name}: ${i.description || ''}`).join('\n')}`;

  const content = [];
  for (const a of attachments) {
    if (a.kind === 'pdf' && a.base64) content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: a.base64 }, title: a.filename });
    else if (a.kind === 'image' && a.base64) content.push({ type: 'image', source: { type: 'base64', media_type: a.mimeType, data: a.base64 } });
  }
  const attText = attachments
    .map((a) => `--- Attachment: ${a.filename} (${a.kind}) ---\n${a.text ? a.text.slice(0, 40000) : a.kind === 'cad' ? '[CAD file – not machine-readable; preserved for engineering review]' : a.base64 ? '[provided above as a document/image]' : '[no readable text]'}`)
    .join('\n\n');
  content.push({ type: 'text', text: `EMAIL:\n${emailText(email)}\n\nATTACHMENTS:\n${attText || '(none)'}` });

  const out = await callJSON({ system, content, schema: extractSchema(industryNames), effort: 'medium' });
  for (const k of Object.keys(out.fields)) {
    const f = out.fields[k];
    f.confidence = clamp(f.confidence);
    if (!f.value) Object.assign(f, missingField());
  }
  out.industry.confidence = clamp(out.industry.confidence);
  out.engine = MODEL;
  return out;
}

// ---------- 3. Draft personalisation ----------
const draftSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['subject', 'body'],
  properties: { subject: { type: 'string' }, body: { type: 'string' } },
};

export async function personaliseDraft({ type, templateFilled, email, enquiry, ctx }) {
  if (!aiEnabled()) return templateFilled;
  const system = `You write customer emails for the sales team of ${ctx.companyName} (expansion bellows / expansion joints).
Start from the approved template and personalise it lightly using the original email context. Keep it professional, concise, plain text.
Do NOT promise prices, delivery dates, technical suitability or anything not in the template. Do NOT add technical questions beyond the provided list.
Keep the template's sign-off. Return subject and body.`;
  const text = `TYPE: ${type}\n\nTEMPLATE (already filled):\nSubject: ${templateFilled.subject}\n\n${templateFilled.body}\n\nORIGINAL CUSTOMER EMAIL:\n${emailText(email)}\n\nENQUIRY SUMMARY: ${enquiry.summary || ''}`;
  try {
    return await callJSON({ system, content: text, schema: draftSchema, effort: 'low', maxTokens: 4000 });
  } catch {
    return templateFilled;
  }
}

// =====================================================================
// Rule engine (demo mode). Deterministic, conservative, explainable.
// =====================================================================
const clamp = (n) => Math.max(0, Math.min(1, Number(n) || 0));
const has = (t, re) => re.test(t);

function ruleClassify(email, ctx) {
  const t = `${email.subject}\n${email.body}`.toLowerCase();
  const domain = (email.from.email.split('@')[1] || '').toLowerCase();
  const isInternal = !!ctx.companyDomain && domain === ctx.companyDomain.toLowerCase();
  const isAutomated = has(t, /unsubscribe|newsletter|no-?reply|view in browser|webinar/) || /no-?reply|mailer|newsletter/.test(email.from.email);
  const product = has(t, /bellow|expansion joint|compensator|expansion bellows|metallic joint/);
  let category = 'Other', confidence = 0.45, reason = 'No strong signals found.';
  if (isInternal) { category = 'Other'; confidence = 0.9; reason = 'Sender is an internal company address.'; }
  else if (isAutomated && !has(t, /rfq|enquiry|inquiry|quotation/)) { category = 'Spam / Irrelevant'; confidence = 0.9; reason = 'Automated / newsletter-style content with unsubscribe markers.'; }
  else if (has(t, /we (are|have) (a )?(leading )?(supplier|manufacturer|vendor)s? of|our (product )?catalog|we offer|introduce our company|dealer of/) && !has(t, /we require|please quote|our requirement/)) { category = 'Vendor / Supplier Email'; confidence = 0.8; reason = 'Sender is pitching their own products/services.'; }
  else if (has(t, /purchase order|\bpo\b(?: no| number|#)|dispatch|invoice|payment/)) { category = 'Order-related Communication'; confidence = 0.75; reason = 'Mentions purchase order / dispatch / invoice.'; }
  else if (has(t, /^re:/i) && has(t, /as requested|please find|details below|clarification/)) { category = 'Technical Clarification'; confidence = 0.7; reason = 'Reply thread providing requested details.'; }
  else if (product && has(t, /rfq|quote|quotation|price|offer|budgetary/)) { category = 'Quotation Request'; confidence = 0.86; reason = 'Product mentioned together with an explicit quotation request.'; }
  else if (product && has(t, /enquiry|inquiry|require|requirement|need|interested|looking for/)) { category = 'New Customer Enquiry'; confidence = 0.82; reason = 'Product requirement described by an external sender.'; }
  else if (product) { category = 'New Customer Enquiry'; confidence = 0.55; reason = 'Product mentioned but intent is unclear.'; }
  else if (has(t, /follow ?up|any update|status of/)) { category = 'Existing Customer Follow-up'; confidence = 0.6; reason = 'Follow-up language without a new requirement.'; }
  return { category, confidence, reason, is_automated: isAutomated, is_internal: isInternal, engine: 'rules' };
}

function pick(text, re, group = 1) {
  const m = text.match(re);
  return m ? (m[group] || m[0]).trim().replace(/[.,;]+$/, '') : '';
}
function setF(fields, key, value, source, confidence, status = 'Available') {
  if (!value) return;
  fields[key] = { value, source, confidence, status };
}

function csvRow(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}

function ruleExtract(email, attachments, ctx) {
  const body = email.body || '';
  const attText = attachments.map((a) => a.text || '').join('\n');
  const fields = Object.fromEntries(ALL_FIELDS.map((f) => [f.key, missingField()]));

  // Signature = last ~12 lines of body
  const lines = body.trim().split(/\r?\n/);
  const sig = lines.slice(-12).join('\n');

  setF(fields, 'email', email.from.email, 'email_body', 0.99);
  const name = email.from.name || pick(sig, /(?:regards|thanks|sincerely)[,!]?\s*\n+\s*([A-Z][a-zA-Z.]+(?: [A-Z][a-zA-Z.]+){0,3})/i);
  setF(fields, 'customer_name', name, email.from.name ? 'email_body' : 'email_signature', email.from.name ? 0.9 : 0.7);
  const phone = pick(sig + '\n' + body, /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?)\d{3,5}[\s-]?\d{3,5}/);
  if (phone.replace(/\D/g, '').length >= 10) setF(fields, 'phone', phone, 'email_signature', 0.8);
  const website = pick(sig, /\b((?:https?:\/\/)?(?:www\.)[a-z0-9-]+(?:\.[a-z]{2,})+)\b/i);
  setF(fields, 'website', website, 'email_signature', 0.85);
  // Company: a signature line containing Ltd / Limited / Pvt / Inc / LLC / Corporation etc.
  // Company: prefer a signature line with a legal suffix; else an organisation-like line that isn't a job title.
  const sigLines = sig.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const TITLE = /^(?:er\.?\s+)?(?:sr\.?|senior|chief|asst\.?|assistant|deputy)?\s*(?:manager|engineer|executive engineer|head|director|officer|superintendent|dgm|agm|gm|lead|technical superintendent|procurement|purchase)\b/i;
  const company = sigLines.find((l) => /\b(?:Ltd|Limited|Pvt|Private|Inc|LLC|LLP|Corporation|Corp|GmbH|Plc)\b/.test(l))
    || sigLines.find((l) => /\b(?:Industries|Engineers|Projects|Group|Board|Authority|Corporation|Municipal|Department|Division|Works)\b/.test(l) && !TITLE.test(l)) || '';
  if (company) setF(fields, 'company_name', company, 'email_signature', 0.8);
  else {
    const domain = email.from.email.split('@')[1] || '';
    if (domain && !/gmail|yahoo|outlook|hotmail|rediff/.test(domain)) setF(fields, 'company_name', domain.split('.')[0].toUpperCase(), 'email_body', 0.4, 'Needs Verification');
  }
  const cities = ['Mumbai', 'Pune', 'Kochi', 'Coimbatore', 'Vizag', 'Indore', 'Lucknow', 'Kanpur', 'Delhi', 'New Delhi', 'Chennai', 'Kolkata', 'Bengaluru', 'Bangalore', 'Hyderabad', 'Ahmedabad', 'Vadodara', 'Surat', 'Jamnagar', 'Nagpur', 'Raipur', 'Bhubaneswar', 'Visakhapatnam', 'Dubai', 'Abu Dhabi', 'Doha', 'Riyadh', 'Muscat', 'Singapore', 'Dhaka', 'Colombo'];
  const city = cities.find((c) => new RegExp(`\\b${c}\\b`, 'i').test(sig) || new RegExp(`\\b${c}\\b`, 'i').test(body));
  setF(fields, 'city', city, new RegExp(city || '^$', 'i').test(sig) ? 'email_signature' : 'email_body', 0.7);
  const countries = { India: /\bindia\b|\+91/i, UAE: /\buae\b|united arab emirates|dubai|abu dhabi|\+971/i, Qatar: /qatar|doha|\+974/i, 'Saudi Arabia': /saudi|riyadh|\+966/i, Oman: /oman|muscat|\+968/i, Singapore: /singapore|\+65/i, Bangladesh: /bangladesh|dhaka/i };
  const country = Object.keys(countries).find((c) => countries[c].test(body + email.from.email));
  if (country) setF(fields, 'country', country, 'email_signature', 0.65, /\+\d/.test(body) || /india|uae|qatar|oman|saudi|singapore|bangladesh/i.test(body) ? 'Available' : 'Needs Verification');
  else if (/\.in$/.test(email.from.email)) setF(fields, 'country', 'India', 'email_body', 0.5, 'Needs Verification');

  setF(fields, 'enquiry_subject', email.subject.replace(/^(re|fw|fwd):\s*/i, ''), 'email_body', 0.95);

  // Product
  const both = `${body}\n${attText}`;
  const srcOf = (re) => (re.test(body) ? 'email_body' : 'attachment');
  if (/bellow|expansion joint|compensator/i.test(both)) {
    const isFabric = /fabric|non[- ]metallic/i.test(both);
    setF(fields, 'product_category', isFabric ? 'Fabric / Non-metallic Expansion Joint' : 'Metallic Expansion Joint / Bellows', srcOf(/bellow|expansion joint|compensator/i), 0.85);
    const pn = pick(both, /((?:(?:metallic|refractory[- ]lined|universal|single|double|hinged|gimbal|tied|pressure[- ]balanced|lateral|axial|angular|rectangular|fabric|PTFE[- ]lined|SS\s?316L|SS\s?304|SS\s?321)\s+(?:\/\s*)?)*(?:expansion (?:joints?|bellows)|bellows|compensators?))/i);
    const title = pn.replace(/\s+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bSs\b/g, 'SS').replace(/\bPtfe\b/g, 'PTFE');
    setF(fields, 'product_name', title, srcOf(/expansion|bellow|compensator/i), 0.75);
  }
  const qty = pick(both, /(\d+)\s*(?:nos?\.?|numbers|units|pcs|pieces|sets)\b/i) || pick(both, /quantity\s*[:\-–]?\s*(\d+)/i) || pick(both, /\bfor\s+(\d+)\s+(?:expansion|bellow)/i);
  if (qty) setF(fields, 'quantity', `${qty} Nos`, srcOf(new RegExp(`${qty}\\s*(?:nos|units|pcs|pieces|sets|numbers)|quantity`, 'i')), 0.85);
  const app = pick(both, /(?:application|service|used (?:in|for)|for (?:our|the))\s*[:\-–]?\s*([^\n.]{4,80})/i);
  setF(fields, 'application', app, srcOf(/application|service|used (?:in|for)/i), 0.6, 'Needs Verification');
  const proj = pick(both, /project\s*(?:name)?\s*[:\-–]\s*([^\n]{3,80})/i);
  setF(fields, 'project_name', proj, srcOf(/project\s*(?:name)?\s*[:\-–]/i), 0.75);
  const del = pick(both, /(?:delivery|deliver(?:ed)? (?:to|at)|site)\s*(?:location|address|place)?\s*[:\-–]\s*([^\n]{3,80})/i);
  setF(fields, 'delivery_location', del, srcOf(/delivery|site/i), 0.7);
  const dd = pick(both, /(?:required|delivery)\s*(?:by|date|schedule|period)\s*[:\-–]?\s*([^\n.]{3,40}(?:weeks?|days?|20\d\d|months?))/i);
  setF(fields, 'required_delivery_date', dd, srcOf(/required|delivery/i), 0.65, 'Needs Verification');

  // Technical specs
  const spec = (key, re, conf = 0.8, status = 'Available') => {
    const v = pick(both, re);
    if (v) setF(fields, key, v, srcOf(re), conf, status);
  };
  spec('joint_type', /\b((?:single|double|universal|hinged|gimbal|tied|pressure[- ]balanced|axial|lateral|angular|in[- ]line|externally pressurised|rectangular|fabric)\s+(?:type\s+)?(?:bellows?|expansion joints?|compensators?))/i);
  spec('nominal_diameter', /\b((?:DN|NB|NPS)\s*\d{2,4}(?:\s*mm)?|\d{2,4}\s*(?:NB|mm\s*NB|mm\s*(?:dia|diameter|ID|OD))|\d{1,2}(?:\.\d)?\s*(?:"|inch(?:es)?)\s*(?:NB|dia)?)/i, 0.85);
  spec('overall_length', /(?:overall length|OAL|face[- ]to[- ]face|length)\s*[:\-–=]?\s*(\d{2,5}\s*mm)/i, 0.8);
  spec('pressure_rating', /(?:design pressure|pressure|PN|rating|class)\s*[:\-–=]?\s*((?:PN\s*)?\d+(?:\.\d+)?\s*(?:bar\s*\(?g?\)?|bar|kg\/cm2|kg\/cm²|psi|mpa|#)|class\s*\d{3,4}|PN\s*\d+)/i, 0.8);
  spec('temperature', /(?:design temperature|operating temperature|temperature|temp\.?)\s*[:\-–=]?\s*(-?\d+(?:\.\d+)?\s*(?:°\s*C|deg\s*C|°C|C\b|°F))/i, 0.8);
  spec('material_grade', /\b(?:material|moc|flange material|pipe material)\s*(?:grade)?\s*[:\-–=]?\s*((?:SS|ASTM[ \t]*A)[ \t]*\d{3}[A-Z]?(?:[ \t]*[A-Z]{1,3}\b)?|IS\s*2062[^\n,]*|carbon steel|CS\b[^\n,]{0,20}|inconel\s*\d{3}|incoloy\s*\d{3})/i, 0.75);
  spec('bellows_material', /bellows?\s*(?:material|moc)\s*[:\-–=]?\s*([^\n,;]{3,40})/i, 0.8);
  {
    const m = both.match(/(\d+)\s*(?:ply|plies)\b|(?:plies|ply)\s*[:\-–=]?\s*(\d+)/i);
    if (m) setF(fields, 'number_of_plies', `${m[1] || m[2]} ply`, srcOf(/ply|plies/i), 0.8);
  }
  {
    const m = both.match(/(?:movement|axial|lateral|angular)[^\n]{0,80}(?:mm|°|deg)/i);
    if (m) setF(fields, 'movement_requirements', m[0].trim(), srcOf(/movement|axial|lateral|angular/i), 0.7, 'Needs Verification');
  }
  spec('end_connection', /\b(flanged(?:[ \t]+ends?)?|(?:fixed|loose|rotating|swivel)[ \t]+flanges?|weld(?:ing)?[- ]ends?|butt[- ]weld(?:ed)?(?:[ \t]+ends?)?|plain[ \t]+ends?|van[ \t]?stone)\b/i, 0.75);
  spec('operating_conditions', /((?:medium|fluid|media|service)\s*[:\-–=]\s*[^\n]{3,60})/i, 0.7, 'Needs Verification');
  spec('applicable_standards', /\b((?:EJMA|ASME\s*(?:B31\.\d|Sec(?:tion)?\.?\s*VIII[^\n,]*)|IS\s*\d{3,5}|EN\s*14917|API\s*\d+)(?:[^\n]{0,30})?)/i, 0.85);
  const drawingFile = attachments.find((a) => /\.(pdf|dwg|dxf|step|stp|jpg|jpeg|png)$/i.test(a.filename) && /drg|drawing|dwg|ga\b|sketch/i.test(a.filename));
  if (drawingFile) setF(fields, 'drawing_availability', `Drawing attached (${drawingFile.filename})`, 'attachment', 0.9);
  else if (/drawing (?:attached|enclosed)|attached (?:the )?drawing/i.test(body)) setF(fields, 'drawing_availability', 'Mentioned as attached – verify', 'email_body', 0.5, 'Needs Verification');

  // Tabular datasheets (XLSX/CSV): map header columns to spec fields, first data row wins.
  const COLS = [[/^(size|nb|dn|nominal)/i, 'nominal_diameter'], [/^(qty|quantity)/i, 'quantity'], [/pressure/i, 'pressure_rating'], [/temp/i, 'temperature'], [/material|moc/i, 'material_grade'], [/overall length|oal|length/i, 'overall_length'], [/movement/i, 'movement_requirements'], [/end conn/i, 'end_connection'], [/ply|plies/i, 'number_of_plies'], [/type/i, 'joint_type']];
  for (const a of attachments.filter((x) => x.kind === 'xlsx' && x.text)) {
    const rows = a.text.split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map(csvRow);
    const hi = rows.findIndex((r) => r.filter((c) => COLS.some(([re]) => re.test(c))).length >= 3);
    if (hi < 0) continue;
    const head = rows[hi], data = rows.slice(hi + 1).filter((r) => r.some(Boolean));
    head.forEach((h, ci) => {
      const key = COLS.find(([re]) => re.test(h.trim()))?.[1];
      if (!key || fields[key].status === 'Available') return;
      const vals = [...new Set(data.map((r) => (r[ci] || '').trim()).filter(Boolean))];
      if (!vals.length) return;
      if (key === 'quantity') {
        const total = data.reduce((n, r) => n + (Number(r[ci]) || 0), 0);
        if (total) setF(fields, key, `${total} Nos (per datasheet)`, 'attachment', 0.8);
      } else setF(fields, key, vals.join(' / '), 'attachment', vals.length > 1 ? 0.6 : 0.8, vals.length > 1 ? 'Needs Verification' : 'Available');
    });
  }

  // Industry by weighted keywords
  let best = { name: 'Unknown', score: 0, hits: [] };
  for (const ind of ctx.industries) {
    if (!ind.active) continue;
    const hits = (ind.keywords || []).filter((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(both + ' ' + email.subject));
    if (hits.length > best.score) best = { name: ind.name, score: hits.length, hits };
  }
  const industry = best.score
    ? { name: best.name, reason: `Matched industry keywords: ${best.hits.slice(0, 4).join(', ')}.`, confidence: clamp(0.5 + best.score * 0.14) }
    : { name: 'Unknown', reason: 'No industry-specific keywords, company or application context found.', confidence: 0.2 };

  const attachment_findings = attachments.map((a) => ({
    filename: a.filename,
    finding: a.kind === 'cad' ? 'CAD file preserved; requires engineering review (not machine-readable).' : a.text ? `Readable text extracted (${a.text.length} chars).` : a.kind === 'image' ? 'Image stored; visual drawing review needed (enable AI vision or review manually).' : 'No readable text.',
    needs_engineering_review: a.kind === 'cad' || a.kind === 'image' || (a.kind === 'pdf' && !a.text),
  }));
  const p = fields.product_name.value || 'expansion joint';
  const summary = `${fields.company_name.value || fields.customer_name.value || email.from.email} enquired about ${fields.quantity.value ? fields.quantity.value + ' x ' : ''}${p}${industry.name !== 'Unknown' ? ` (${industry.name})` : ''}.`;
  return { fields, industry, summary, attachment_findings, engine: 'rules' };
}
