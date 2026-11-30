// Gmail API integration (OAuth 2.0, history-based sync, Pub/Sub push, threaded send).
// Requires GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI in .env.
// Scopes: gmail.readonly (monitor) + gmail.send (approved replies only).
import crypto from 'node:crypto';
import { db, save } from './store.js';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send', 'openid', 'email'];

export const gmailConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const gmailConnected = () => Boolean(db.settings.gmail?.refreshToken);

export function authUrl() {
  const state = crypto.randomBytes(16).toString('hex');
  db.settings.gmail ||= {};
  db.settings.gmail.oauthState = state;
  save();
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}
const redirectUri = () => process.env.GOOGLE_REDIRECT_URI || `http://localhost:${process.env.PORT || 4485}/api/gmail/callback`;

export async function handleCallback(code, state) {
  if (!state || state !== db.settings.gmail?.oauthState) throw new Error('Invalid OAuth state');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri(), grant_type: 'authorization_code' }),
  });
  const tok = await res.json();
  if (!res.ok) throw new Error(tok.error_description || tok.error || 'Token exchange failed');
  Object.assign(db.settings.gmail, {
    refreshToken: tok.refresh_token,
    accessToken: tok.access_token,
    expiresAt: Date.now() + (tok.expires_in - 60) * 1000,
    oauthState: null,
  });
  const profile = await gget('/profile');
  db.settings.gmail.email = profile.emailAddress;
  db.settings.gmail.historyId = profile.historyId; // start monitoring from "now"
  db.settings.gmail.connectedAt = new Date().toISOString();
  save();
  return profile.emailAddress;
}

export function disconnect() {
  db.settings.gmail = { pushToken: db.settings.gmail?.pushToken };
  save();
}

async function token() {
  const g = db.settings.gmail;
  if (g.accessToken && g.expiresAt > Date.now()) return g.accessToken;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ refresh_token: g.refreshToken, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, grant_type: 'refresh_token' }),
  });
  const tok = await res.json();
  if (!res.ok) throw new Error(`Gmail token refresh failed: ${tok.error || res.status}`);
  g.accessToken = tok.access_token;
  g.expiresAt = Date.now() + (tok.expires_in - 60) * 1000;
  save();
  return g.accessToken;
}

async function gget(p) {
  const res = await fetch(API + p, { headers: { authorization: `Bearer ${await token()}` } });
  const j = await res.json();
  if (!res.ok) { const e = new Error(j.error?.message || `Gmail ${res.status}`); e.status = res.status; throw e; }
  return j;
}
async function gpost(p, body) {
  const res = await fetch(API + p, { method: 'POST', headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error?.message || `Gmail ${res.status}`);
  return j;
}

// Returns list of new Gmail message ids since last sync.
export async function listNewMessageIds() {
  const g = db.settings.gmail;
  const ids = new Set();
  if (g.historyId) {
    try {
      let pageToken;
      do {
        const q = new URLSearchParams({ startHistoryId: g.historyId, historyTypes: 'messageAdded', labelId: 'INBOX' });
        if (pageToken) q.set('pageToken', pageToken);
        const h = await gget(`/history?${q}`);
        for (const rec of h.history || []) for (const ma of rec.messagesAdded || []) ids.add(ma.message.id);
        if (h.historyId) g.historyId = h.historyId;
        pageToken = h.nextPageToken;
      } while (pageToken);
      save();
      return [...ids];
    } catch (e) {
      if (e.status !== 404) throw e; // historyId too old → full window sync below
    }
  }
  const start = db.settings.historicalImport ? db.settings.historicalImportFrom : db.settings.monitoringStartDate;
  const after = Math.floor(new Date(start || Date.now()).getTime() / 1000);
  let pageToken;
  do {
    const q = new URLSearchParams({ q: `in:inbox after:${after} -from:me`, maxResults: '100' });
    if (pageToken) q.set('pageToken', pageToken);
    const r = await gget(`/messages?${q}`);
    for (const m of r.messages || []) ids.add(m.id);
    pageToken = r.nextPageToken;
  } while (pageToken && ids.size < 500);
  const profile = await gget('/profile');
  g.historyId = profile.historyId;
  save();
  return [...ids];
}

const b64url = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

export async function fetchMessage(id) {
  const m = await gget(`/messages/${id}?format=full`);
  const headers = Object.fromEntries((m.payload.headers || []).map((h) => [h.name.toLowerCase(), h.value]));
  const fromRaw = headers.from || '';
  const fm = fromRaw.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>/);
  const from = fm ? { name: fm[1].trim(), email: fm[2].trim().toLowerCase() } : { name: '', email: fromRaw.trim().toLowerCase() };
  let text = '', html = '';
  const attachments = [];
  const walk = (part) => {
    if (part.filename && part.body?.attachmentId) attachments.push({ filename: part.filename, mimeType: part.mimeType, attachmentId: part.body.attachmentId, size: part.body.size });
    else if (part.mimeType === 'text/plain' && part.body?.data) text += b64url(part.body.data).toString('utf8');
    else if (part.mimeType === 'text/html' && part.body?.data) html += b64url(part.body.data).toString('utf8');
    (part.parts || []).forEach(walk);
  };
  walk(m.payload);
  const body = text || html.replace(/<style[^]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  return {
    gmailMessageId: m.id,
    gmailThreadId: m.threadId,
    rfcMessageId: headers['message-id'] || '',
    references: headers.references || '',
    from,
    to: headers.to || '',
    subject: headers.subject || '(no subject)',
    body: body.trim(),
    receivedAt: new Date(Number(m.internalDate)).toISOString(),
    labelIds: m.labelIds || [],
    attachments,
  };
}

export async function fetchAttachment(messageId, attachmentId) {
  const a = await gget(`/messages/${messageId}/attachments/${attachmentId}`);
  return b64url(a.data);
}

// Push notifications via Cloud Pub/Sub (optional; periodic sync remains the fallback).
export async function startWatch() {
  if (!process.env.GMAIL_PUBSUB_TOPIC) throw new Error('GMAIL_PUBSUB_TOPIC not set');
  const r = await gpost('/watch', { topicName: process.env.GMAIL_PUBSUB_TOPIC, labelIds: ['INBOX'], labelFilterBehavior: 'INCLUDE' });
  db.settings.gmail.watchExpiry = new Date(Number(r.expiration)).toISOString();
  save();
  return r;
}

const encodeHeader = (s) => (/[^\x20-\x7e]/.test(s) ? `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=` : s);

// Sends a plain-text reply inside the original thread.
export async function sendReply({ to, subject, body, threadId, inReplyTo, references }) {
  const lines = [
    `From: ${db.settings.gmail.email}`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
  ];
  if (inReplyTo) lines.push(`In-Reply-To: ${inReplyTo}`, `References: ${[references, inReplyTo].filter(Boolean).join(' ')}`);
  const raw = `${lines.join('\r\n')}\r\n\r\n${Buffer.from(body).toString('base64').replace(/(.{76})/g, '$1\r\n')}`;
  const r = await gpost('/messages/send', { raw: Buffer.from(raw).toString('base64url'), threadId });
  return { id: r.id, threadId: r.threadId };
}
