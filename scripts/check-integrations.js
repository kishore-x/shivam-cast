// Read-only integration check: `npm run check`
// Claude: classifies + extracts one sample email (small token cost). Zoho: fetches a token and reads 1 lead.
// Gmail: reads the profile of the mailbox connected via Settings → Connect Gmail. Nothing is created or sent.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && m[2] && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
process.chdir(ROOT);
const store = await import('../lib/store.js');
const { seedDb } = await import('../lib/seed.js');
store.load(seedDb);
const ai = await import('../lib/ai.js');
const gmail = await import('../lib/gmail.js');
const zoho = await import('../lib/zoho.js');

const ok = (n, m) => console.log(`✅ ${n}: ${m}`);
const skip = (n, m) => console.log(`⏭️  ${n}: ${m}`);
const bad = (n, e) => { console.log(`❌ ${n}: ${e.message || e}`); process.exitCode = 1; };

// Claude
if (!ai.aiEnabled()) skip('Claude', 'ANTHROPIC_API_KEY not set – rule engine in use');
else try {
  const db = store.db;
  const ctx = { companyName: db.settings.companyName, companyDomain: db.settings.companyDomain, industries: db.industries };
  const email = { from: { name: 'S. Menon', email: 'procurement@keralapowergen.example' }, to: 'sales', subject: 'Expansion joint enquiry', receivedAt: new Date().toISOString(), body: 'Hello,\n\nWe require an expansion joint for our power plant. Please share your quotation for 10 units.\n\nRegards,\nS. Menon\nKerala PowerGen Pvt Ltd\nKochi, India' };
  const c = await ai.classifyEmail(email, ctx);
  ok('Claude classify', `${c.category} (${Math.round(c.confidence * 100)}%) – ${c.reason}`);
  const x = await ai.extractEnquiry(email, [], ctx);
  const missing = Object.entries(x.fields).filter(([, f]) => f.status === 'Missing').length;
  ok('Claude extract', `industry ${x.industry.name} (${Math.round(x.industry.confidence * 100)}%), qty "${x.fields.quantity.value}", ${missing} fields missing`);
} catch (e) { bad('Claude', e); }

// Zoho
if (!zoho.zohoConfigured()) skip('Zoho CRM', 'ZOHO_CLIENT_ID / SECRET / REFRESH_TOKEN not set');
else try {
  const lead = await zoho.findLeadByEmail('connection-check@example.invalid');
  ok('Zoho CRM', `token OK, Leads search OK (${lead ? 'unexpected match' : 'no match, as expected'}) – dc zoho.${process.env.ZOHO_DC || 'in'}`);
} catch (e) { bad('Zoho CRM', e); }

// Gmail
if (!gmail.gmailConfigured()) skip('Gmail', 'GOOGLE_CLIENT_ID / SECRET not set');
else if (!gmail.gmailConnected()) skip('Gmail', 'OAuth credentials present – now click Settings → Connect Gmail account in the app');
else try {
  const ids = await gmail.listNewMessageIds();
  ok('Gmail', `${store.db.settings.gmail.email} reachable, ${ids.length} new message id(s) since last sync`);
} catch (e) { bad('Gmail', e); }
store.saveNow();
