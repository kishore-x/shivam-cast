// Small JSON-file datastore. Writes are atomic (tmp file + rename) and debounced.
// Swappable for Postgres later: every module talks to `db` through these helpers.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
const REAL_FILE = path.join(DATA_DIR, 'db.json');
const DEMO_FILE = path.join(DATA_DIR, 'demo-db.json');
let DB_FILE = REAL_FILE;
fs.mkdirSync(DATA_DIR, { recursive: true });

export let db = null;

export function load(seedFn) {
  if (fs.existsSync(DB_FILE)) {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } else {
    db = seedFn();
    saveNow();
  }
  return db;
}

// ---- Demo workspace: a second, throw-away dataset for sales demos. The real data file is never touched while it is active.
let realDb = null;
export const isDemoWorkspace = () => DB_FILE === DEMO_FILE;
export const demoWorkspaceExists = () => fs.existsSync(DEMO_FILE);
// Switch to the demo dataset. Returns true if an existing demo dataset was loaded, false if the caller must build one (adoptDemo).
export function enterDemo({ rebuild = false } = {}) {
  if (isDemoWorkspace()) return true;
  clearTimeout(timer); saveNow();
  realDb = db; DB_FILE = DEMO_FILE;
  if (rebuild && fs.existsSync(DEMO_FILE)) fs.unlinkSync(DEMO_FILE);
  if (fs.existsSync(DEMO_FILE)) { db = JSON.parse(fs.readFileSync(DEMO_FILE, 'utf8')); return true; }
  return false;
}
export function adoptDemo(newDb) { db = newDb; saveNow(); }
export function leaveDemo() {
  if (!isDemoWorkspace()) return;
  clearTimeout(timer); saveNow();
  db = realDb; realDb = null; DB_FILE = REAL_FILE;
}
export const realUsers = () => (realDb || db).users;

let timer = null;
export function save() {
  clearTimeout(timer);
  timer = setTimeout(saveNow, 150);
}
export function saveNow() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, DB_FILE);
}

export const uid = (prefix = '') => prefix + crypto.randomBytes(6).toString('hex');
export const now = () => new Date().toISOString();

export function nextSeq(name) {
  db.counters ||= {};
  db.counters[name] = (db.counters[name] || 0) + 1;
  return db.counters[name];
}

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}
export function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 32);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}
