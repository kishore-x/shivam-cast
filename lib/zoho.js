// Zoho CRM integration (Leads). Uses a Self Client refresh token from .env:
// ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN, ZOHO_DC (in|com|eu|com.au), ZOHO_ORG_ID (for deep links)
// Scope needed when generating the token: ZohoCRM.modules.leads.ALL,ZohoCRM.users.READ
import { db } from './store.js';

let cache = { token: null, exp: 0 };
const dc = () => process.env.ZOHO_DC || 'in';
export const zohoConfigured = () => Boolean(process.env.ZOHO_CLIENT_ID && process.env.ZOHO_CLIENT_SECRET && process.env.ZOHO_REFRESH_TOKEN);

async function token() {
  if (cache.token && cache.exp > Date.now()) return cache.token;
  const q = new URLSearchParams({ refresh_token: process.env.ZOHO_REFRESH_TOKEN, client_id: process.env.ZOHO_CLIENT_ID, client_secret: process.env.ZOHO_CLIENT_SECRET, grant_type: 'refresh_token' });
  const res = await fetch(`https://accounts.zoho.${dc()}/oauth/v2/token?${q}`, { method: 'POST' });
  const j = await res.json();
  if (!j.access_token) throw new Error(`Zoho token error: ${j.error || res.status}`);
  cache = { token: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
  return cache.token;
}

async function zfetch(p, opts = {}) {
  const res = await fetch(`https://www.zohoapis.${dc()}/crm/v8${p}`, { ...opts, headers: { authorization: `Zoho-oauthtoken ${await token()}`, 'content-type': 'application/json', ...(opts.headers || {}) } });
  if (res.status === 204) return { data: [] };
  const j = await res.json();
  if (!res.ok) throw new Error(j.message || j.data?.[0]?.message || `Zoho ${res.status}`);
  return j;
}

export const leadUrl = (id) => (process.env.ZOHO_ORG_ID ? `https://crm.zoho.${dc()}/crm/org${process.env.ZOHO_ORG_ID}/tab/Leads/${id}` : `https://crm.zoho.${dc()}/crm/tab/Leads/${id}`);

function splitName(n) {
  const parts = String(n || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { First_Name: '', Last_Name: 'Unknown' };
  if (parts.length === 1) return { First_Name: '', Last_Name: parts[0] };
  return { First_Name: parts.slice(0, -1).join(' '), Last_Name: parts.at(-1) };
}

export function leadPayload(enq, salesperson) {
  const f = enq.fields;
  const v = (k) => (f[k]?.status === 'Missing' ? '' : f[k]?.value || '');
  const specLines = Object.entries(f)
    .filter(([, x]) => x.status !== 'Missing')
    .map(([k, x]) => `${k.replace(/_/g, ' ')}: ${x.value}${x.status === 'Needs Verification' ? ' (verify)' : ''}`);
  const lead = {
    ...splitName(v('customer_name')),
    Company: v('company_name') || v('email').split('@')[1] || 'Unknown',
    Email: v('email'),
    Phone: v('phone'),
    City: v('city'),
    Country: v('country'),
    Website: v('website'),
    Lead_Source: 'Email',
    Industry: enq.industry?.name,
    Description: `[${enq.id}] ${enq.summary || ''}\n\nMissing: ${enq.missingFields.join(', ') || 'none'}\n\n${specLines.join('\n')}`.slice(0, 32000),
  };
  if (salesperson?.zohoUserId) lead.Owner = { id: salesperson.zohoUserId };
  return lead;
}

export async function findLeadByEmail(email) {
  if (!email) return null;
  const r = await zfetch(`/Leads/search?email=${encodeURIComponent(email)}`);
  return r.data?.[0] || null;
}

export async function createLead(enq, salesperson) {
  const existing = await findLeadByEmail(enq.fields.email?.value);
  if (existing && db.settings.zohoDedupe !== false) return { id: existing.id, url: leadUrl(existing.id), existing: true };
  const r = await zfetch('/Leads', { method: 'POST', body: JSON.stringify({ data: [leadPayload(enq, salesperson)], trigger: ['workflow'] }) });
  const d = r.data?.[0];
  if (d?.status !== 'success') throw new Error(d?.message || 'Lead creation failed');
  return { id: d.details.id, url: leadUrl(d.details.id), existing: false };
}
