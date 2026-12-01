// Security for go-live: password policy, sessions that survive restarts, login lockout, response headers.
// No new dependency. Sessions are stored as SHA-256 hashes of the cookie value, so a copy of the data
// folder does not hand out live sessions.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './store.js';

export const IS_PRODUCTION = process.env.APP_MODE === 'production';
export const COOKIE_SECURE = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : IS_PRODUCTION;
export const TRUST_PROXY = process.env.TRUST_PROXY === 'true';
const IDLE_MS = Number(process.env.SESSION_IDLE_HOURS || 8) * 3600e3;
const ABSOLUTE_MS = Number(process.env.SESSION_MAX_HOURS || 12) * 3600e3;

// ---------- password policy ----------
const COMMON = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'welcome123', 'admin123', 'shivam123', 'shivamcast', 'letmein123', 'changeme', 'iloveyou']);
export function passwordProblem(pw, user = {}) {
  const p = String(pw || '');
  if (p.length < 10) return 'Use at least 10 characters';
  if (p.length > 200) return 'Password is too long';
  if (COMMON.has(p.toLowerCase())) return 'That password is too common – choose another';
  const local = String(user.email || '').split('@')[0].toLowerCase();
  if (local && local.length >= 4 && p.toLowerCase().includes(local)) return 'Don\'t use your email name in the password';
  if (!/[a-zA-Z]/.test(p) || !/[0-9]/.test(p)) return 'Use both letters and numbers';
  return null;
}

// ---------- sessions ----------
const FILE = path.join(DATA_DIR, 'sessions.json');
const sessions = new Map(); // sha256(sid) -> { userId, created, seen, ip }
const hash = (sid) => crypto.createHash('sha256').update(String(sid)).digest('hex');
try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(FILE, 'utf8')))) sessions.set(k, v); } catch { /* no saved sessions */ }
let t = null;
function persist() {
  clearTimeout(t);
  t = setTimeout(() => {
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(sessions)), { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  }, 200);
}
const alive = (s, now = Date.now()) => s && now - s.created < ABSOLUTE_MS && now - s.seen < IDLE_MS;
export function createSession(userId, ip) {
  const sid = crypto.randomBytes(32).toString('base64url');
  sessions.set(hash(sid), { userId, created: Date.now(), seen: Date.now(), ip: ip || '' });
  persist();
  return sid;
}
export function sessionUser(sid) {
  if (!sid) return null;
  const k = hash(sid), s = sessions.get(k);
  if (!alive(s)) { if (s) { sessions.delete(k); persist(); } return null; }
  if (Date.now() - s.seen > 60e3) { s.seen = Date.now(); persist(); } // touch at most once a minute
  return s.userId;
}
export function destroySession(sid) { if (sessions.delete(hash(sid))) persist(); }
export function destroyUserSessions(userId, exceptSid = null) {
  const keep = exceptSid ? hash(exceptSid) : null;
  let n = 0;
  for (const [k, s] of sessions) if (s.userId === userId && k !== keep) { sessions.delete(k); n++; }
  if (n) persist();
  return n;
}
export function activeSessionCount(userId) { let n = 0; for (const s of sessions.values()) if (s.userId === userId && alive(s)) n++; return n; }
setInterval(() => { let n = 0; for (const [k, s] of sessions) if (!alive(s)) { sessions.delete(k); n++; } if (n) persist(); }, 10 * 60e3).unref();
export const cookieFor = (sid) => `sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(ABSOLUTE_MS / 1000)}${COOKIE_SECURE ? '; Secure' : ''}`;
export const clearCookie = () => `sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${COOKIE_SECURE ? '; Secure' : ''}`;

// ---------- login lockout ----------
// 5 failures for one account (from any address) or 20 from one address within 15 minutes → locked 15 minutes.
const WINDOW = 15 * 60e3, PER_ACCOUNT = 5, PER_IP = 20;
const fails = new Map(); // key -> [timestamps]
const recent = (k) => (fails.get(k) || []).filter((x) => Date.now() - x < WINDOW);
export function loginLocked(email, ip) {
  const a = recent(`a:${String(email).toLowerCase()}`), b = recent(`i:${ip}`);
  if (a.length >= PER_ACCOUNT || b.length >= PER_IP) {
    const until = Math.max(...[...a, ...b]) + WINDOW;
    return Math.ceil((until - Date.now()) / 60e3);
  }
  return 0;
}
export function loginFailed(email, ip) { for (const k of [`a:${String(email).toLowerCase()}`, `i:${ip}`]) fails.set(k, [...recent(k), Date.now()]); }
export function loginSucceeded(email) { fails.delete(`a:${String(email).toLowerCase()}`); }
setInterval(() => { for (const k of fails.keys()) if (!recent(k).length) fails.delete(k); }, WINDOW).unref();

export function clientIp(req) {
  if (TRUST_PROXY && req.headers['x-forwarded-for']) return String(req.headers['x-forwarded-for']).split(',')[0].trim();
  return req.socket.remoteAddress || '';
}

// ---------- response headers ----------
// 'unsafe-inline' for styles/scripts because the SPA builds inline style attributes and the print pages
// use an inline print() button; everything is still restricted to this origin.
const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
export function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', CSP);
  if (COOKIE_SECURE) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
}
