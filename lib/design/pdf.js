// Legacy design-PDF extraction: native text layer → OCR fallback (pdftoppm + tesseract) → rule-based field
// mapping with page/snippet references → optional AI pass (Claude) only for fields the rules could not find.
// The AI never overrides a rule-matched value; disagreements are surfaced for the engineer.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Anthropic from '@anthropic-ai/sdk';
import { aiEnabled } from '../ai.js';
import { DATA_DIR, uid } from '../store.js';

const run = promisify(execFile);
const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';

// ---- 1. Native text layer ----
// Report writers place every label and value as a separate positioned text run. We rebuild visual lines from the
// text matrix (Tm / Td / TD / T* / TL / Tf) so "Inside Diameter" and "610.000 mm" end up on the same line, as on paper.
function unesc(str) {
  return str.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, c) => ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' })[c] ?? String.fromCharCode(parseInt(c, 8)));
}
function streamLines(s) {
  const runs = [];
  let tm = [1, 0, 0, 1, 0, 0], ls = [0, 0], adv = 0, leading = 12, size = 10; // ls = line start offset, adv = advance on the line
  const ops = [];
  const tok = /\((?:\\.|[^\\)])*\)|\[(?:\((?:\\.|[^\\)])*\)|[^\]])*\]|[-+]?\d*\.?\d+|\/[^\s/[\]()<>]+|[A-Za-z'"*]+/g;
  let t;
  const emit = (str) => { if (str) { runs.push({ x: tm[4] + ls[0] + adv, y: tm[5] + ls[1], str, size }); adv += str.length * size * 0.5; } };
  const newline = () => { ls = [ls[0], ls[1] - leading]; adv = 0; };
  while ((t = tok.exec(s))) {
    const v = t[0];
    if (/^[-+]?\d*\.?\d+$/.test(v) || v[0] === '/' || v[0] === '(' || v[0] === '[') { ops.push(v); continue; }
    const nums = () => ops.filter((o) => /^[-+]?\d*\.?\d+$/.test(o)).map(Number);
    switch (v) {
      case 'BT': tm = [1, 0, 0, 1, 0, 0]; ls = [0, 0]; adv = 0; break;
      case 'Tf': { const n = nums(); if (n.length) size = Math.abs(n.at(-1)) || size; break; }
      case 'TL': { const n = nums(); if (n.length) leading = n.at(-1); break; }
      case 'Tm': { const n = nums().slice(-6); if (n.length === 6) { tm = n; ls = [0, 0]; adv = 0; } break; }
      case 'Td': case 'TD': { const n = nums().slice(-2); if (n.length === 2) { ls = [ls[0] + n[0], ls[1] + n[1]]; adv = 0; if (v === 'TD') leading = -n[1]; } break; }
      case 'T*': newline(); break;
      case 'Tj': case "'": case '"': { const str = ops.filter((o) => o[0] === '(').map((o) => unesc(o.slice(1, -1))).join(''); if (v !== 'Tj') newline(); emit(str); break; }
      case 'TJ': { const arr = ops.filter((o) => o[0] === '[').at(-1) || ''; emit((arr.match(/\((?:\\.|[^\\)])*\)/g) || []).map((x) => unesc(x.slice(1, -1))).join('')); break; }
      default: break;
    }
    ops.length = 0;
  }
  // group runs into visual lines (same baseline within 2pt), left → right, with column gaps kept as wide spaces
  runs.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const r of runs) {
    const line = lines.find((l) => Math.abs(l.y - r.y) <= 2);
    if (line) line.runs.push(r); else lines.push({ y: r.y, runs: [r] });
  }
  return lines.sort((a, b) => b.y - a.y).map((l) => {
    l.runs.sort((a, b) => a.x - b.x);
    let out = '', end = null;
    for (const r of l.runs) {
      if (end != null) out += r.x - end > r.size * 1.2 ? '   ' : ' ';
      out += r.str;
      end = r.x + r.str.length * r.size * 0.5;
    }
    return out.replace(/[ \t]+$/, '');
  });
}

export function textPages(buf) {
  const src = buf.toString('latin1');
  const pages = [];
  const re = /<<([^]*?)>>\s*stream\r?\n/g;
  let m;
  while ((m = re.exec(src))) {
    const start = m.index + m[0].length;
    const end = src.indexOf('endstream', start);
    if (end < 0) break;
    let data = Buffer.from(src.slice(start, end), 'latin1');
    if (/FlateDecode/.test(m[1])) { try { data = zlib.inflateSync(data); } catch { continue; } } else if (/Filter/.test(m[1])) continue;
    const s = data.toString('latin1');
    if (!/T[jJ]/.test(s)) continue;
    const text = streamLines(s).join('\n').trim();
    if (text) pages.push(text);
  }
  return pages;
}

// ---- 2. OCR fallback ----
export async function ocrAvailable() {
  try { await run('tesseract', ['--version']); await run('pdftoppm', ['-v']); return true; } catch { return false; }
}
export async function ocrPages(file) {
  const tmp = path.join(DATA_DIR, 'design', 'tmp', uid('ocr_'));
  fs.mkdirSync(tmp, { recursive: true });
  try {
    await run('pdftoppm', ['-r', '300', '-gray', '-png', file, path.join(tmp, 'p')], { timeout: 180000 });
    const imgs = fs.readdirSync(tmp).filter((f) => f.endsWith('.png')).sort();
    const pages = [];
    for (const img of imgs) {
      const { stdout } = await run('tesseract', [path.join(tmp, img), 'stdout', '--psm', '4'], { timeout: 120000, maxBuffer: 20e6 });
      pages.push(stdout.trim());
    }
    return pages;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- 3. Rule-based field mapping ----
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\ /g, '\\s+').replace(/ /g, '\\s+');
const NUM = '(-?\\d[\\d,]*\\.?\\d*)';
// Between a label and its value the legacy report may print a unit (", Kg/mm"), dotted leaders, a stress code "(S1)"
// or a colon. Anything except a digit, '#', or a line break is skipped (max 90 chars).
// greedy: also skips a stray digit glued to dot leaders by OCR ("......2 1,679 kg") when a real number follows
const GAP = "(?:[^\\n\\d#(]|\\([^)\\n]{0,16}\\)|\\.\\d(?=\\s+\\d)){0,90}";
const ERRVAL = '(#(?:VALUE|DIV\\/0|N\\/A|REF|NUM|NAME)!?)';
// Other labels printed on the legacy report – used to cut text values where two columns ran together.
const STOP_LABELS = ['Date', 'Job/Quote', 'Item No', 'Designed by', 'Design No', 'Design Stress', 'Mod. of Elasticity', 'Weld Joint Efficiency', 'ROOT RING', 'Cross-Sectional Area', 'Pre-Extension', 'Pre-Compression', 'Lateral Preset', 'Angular Preset', 'Height of convolution', 'Pitch of convolution', 'Bellows Convoluted Length', 'Refer', 'Tag', 'Version', 'Rev', 'Page', 'Analysis', 'Universal Live Length', 'Material', 'Design Temperature'];
function cutAtLabel(v, labels) {
  let cut = v.length;
  for (const l of labels) {
    const m = new RegExp(`\\s${escRe(l)}\\b`, 'i').exec(v);
    if (m && m.index > 0 && m.index < cut) cut = m.index;
  }
  return v.slice(0, cut).replace(/[:\s]+$/, '').trim();
}
const labelRe = (label) => (label.startsWith('re:') ? label.slice(3) : escRe(label));

// Fuzzy label matching for OCR text (letters only, Levenshtein ratio)
const letters = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
function ratio(a, b) {
  if (!a || !b) return 0;
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
}

function sectionScope(text, section) {
  const i = text.search(new RegExp(escRe(section), 'i'));
  if (i < 0) return null;
  const rest = text.slice(i + section.length);
  const nextHdr = rest.search(/\n\s*(ANALYSIS CONDITION|STRESS LEVELS|BELLOWS CONSTANTS|BELLOWS PROPERTIES|COLLAR PROPERTIES)/);
  return nextHdr > 0 ? rest.slice(0, nextHdr) : rest;
}

function fuzzyIndex(pages, defs) {
  const numDefs = defs.filter((d) => d.active && d.group === 'legacy' && d.type === 'number' && d.pdfLabels?.length);
  const out = [];
  pages.forEach((text, pi) => {
    for (const line of text.split('\n')) {
      for (const seg of line.split(/\s{3,}|(?<=\d\s?(?:mm|%|cm|degree|cycles)?)\s(?=[A-Z])/)) {
        const mm = seg.match(/^(.*?[A-Za-z][^\d#]*?)\s*(-?\d[\d,]*\.?\d*)/);
        if (!mm) continue;
        const lab = letters(mm[1].replace(/\([^)]*\)/g, ''));
        let best = null;
        for (const d of numDefs) for (const l of d.pdfLabels.filter((x) => !x.startsWith('re:'))) {
          const r = ratio(lab, letters(l));
          if (!best || r > best.r) best = { key: d.key, r };
        }
        if (best && best.r >= 0.72) out.push({ key: best.key, value: mm[2].replace(/,/g, ''), page: pi + 1, snippet: line.trim().slice(0, 140), fuzzy: best.r });
      }
    }
  });
  return out;
}

export function mapFields(pages, defs, method) {
  const results = {};
  if (method === 'ocr') pages = pages.map((t) => t.replace(/(\d),\s+(\d{2,3}\b)/g, '$1,$2')); // OCR splits "19, 76,762"
  const fz = method === 'ocr' ? fuzzyIndex(pages, defs) : [];
  const allLabels = defs.flatMap((d) => (d.pdfLabels || []).filter((l) => !l.startsWith('re:')));
  for (const def of defs.filter((d) => d.active && d.group === 'legacy' && d.pdfLabels?.length)) {
    const hits = [];
    let errHit = null;
    pages.forEach((text, pi) => {
      const scope = def.section ? sectionScope(text, def.section) : text;
      if (scope == null) return;
      for (const label of def.pdfLabels) {
        const re = def.type === 'number'
          ? new RegExp(`(?:^|\\n|\\s)${labelRe(label)}${GAP}(?:${NUM}(?!\\.?\\s+\\d[\\d,]*(?:\\.\\d+)?\\s*(?:kg|mm|cycles|%|degree))(?!\\.(?:\\s|$))|${ERRVAL})`, 'gi')
          : new RegExp(`(?:^|\\n|\\s)${labelRe(label)}\\s*[:.]?\\s+([^\\n]+?)\\s*(?=\\n|$)`, 'gi');
        let m;
        while ((m = re.exec(scope))) {
          const lineStart = scope.lastIndexOf('\n', m.index + 1) + 1;
          const lineEndI = scope.indexOf('\n', m.index + 1);
          const line = scope.slice(lineStart, lineEndI < 0 ? undefined : lineEndI);
          if (line.trim() && line.trim() === line.trim().toUpperCase() && /[A-Z]{4}/.test(line) && !/\d/.test(line)) continue; // section header
          if (def.type === 'number' && m[2]) { errHit ||= { value: m[2], page: pi + 1, snippet: line.trim().slice(0, 140) }; continue; }
          let v = m[1].trim();
          if (def.type === 'number') v = v.replace(/,/g, '');
          else v = cutAtLabel(v.replace(/\s{3,}.*$/, ''), [...STOP_LABELS, ...allLabels.filter((l) => l !== label)]).replace(/\s+/g, ' ');
          if (v === '' || v === '-' || v === '.') continue;
          hits.push({ value: v, page: pi + 1, snippet: line.trim().slice(0, 140) });
        }
        if (hits.length) break;
      }
    });
    // OCR only: fuzzy label match when the exact label was mangled by recognition
    if (!hits.length && method === 'ocr' && def.type === 'number') hits.push(...fz.filter((h) => h.key === def.key));
    if (!hits.length) {
      results[def.key] = errHit
        ? { value: '', status: 'missing', confidence: null, source: { page: errHit.page, method, snippet: errHit.snippet }, note: `Legacy report prints ${errHit.value} – no usable value; enter manually or confirm N/A` }
        : { value: '', status: 'missing', confidence: null, source: null };
      continue;
    }
    const distinct = [...new Set(hits.map((h) => (def.type === 'number' ? String(Number(h.value)) : h.value.toLowerCase())))];
    let confidence = method === 'text' ? 'High' : 'Medium';
    if (distinct.length > 1 || hits[0].fuzzy) confidence = 'Low';
    if (method === 'ocr' && def.type === 'number' && !/^-?\d+(\.\d+)?$/.test(hits[0].value)) confidence = 'Low';
    const value = def.type === 'number' ? String(Number(hits[0].value)) : hits[0].value;
    results[def.key] = {
      value,
      status: 'extracted',
      confidence,
      source: { page: hits[0].page, method, snippet: hits[0].snippet },
      note: distinct.length > 1 ? `Conflicting values found: ${distinct.join(' / ')}` : hits[0].fuzzy ? `OCR label matched approximately (${Math.round(hits[0].fuzzy * 100)}%) – check against the PDF` : '',
    };
  }
  return results;
}

// ---- Deterministic consistency checks on extracted values (no AI) ----
export function crossChecks(fields) {
  const n = (k) => (fields[k]?.value !== '' && fields[k]?.value != null ? Number(fields[k].value) : null);
  const out = [];
  const near = (name, a, b, tol, detail, keys) => { if (a == null || b == null) return; out.push({ name, ok: Math.abs(a - b) <= tol, detail: `${detail}: ${+a.toFixed(3)} vs ${+b.toFixed(3)}`, fields: keys }); };
  const cmp = (name, ok, detail, keys) => { if (keys.every((k) => n(k) != null)) out.push({ name, ok: ok(), detail, fields: keys }); };
  near('Outside diameter = I.D. + 2 × convolution height', n('bellows_od'), n('bellows_id') != null && n('conv_height') != null ? n('bellows_id') + 2 * n('conv_height') : null, 1.0, 'O.D. vs I.D. + 2h', ['bellows_od', 'bellows_id', 'conv_height']);
  near('Convoluted length = convolutions × pitch', n('active_length'), n('convolutions') != null && n('pitch') != null ? n('convolutions') * n('pitch') : null, 0.5, 'length vs n × q', ['active_length', 'convolutions', 'pitch']);
  near('Combined S3+S4 = S3 + S4', n('stress_s34'), n('stress_s3') != null && n('stress_s4') != null ? n('stress_s3') + n('stress_s4') : null, 3, 'S3+S4 vs sum', ['stress_s34', 'stress_s3', 'stress_s4']);
  near('Squirm pressure limit = lower of Psc and Psi', n('max_pressure_squirm'), n('psc') != null && n('psi') != null ? Math.min(n('psc'), n('psi')) : null, 0.02, 'limit vs min(Psc, Psi)', ['max_pressure_squirm', 'psc', 'psi']);
  cmp('Design pressure ≤ squirm pressure limit', () => n('design_pressure') <= n('max_pressure_squirm'), `${n('design_pressure')} vs ${n('max_pressure_squirm')} kg/sq.cm`, ['design_pressure', 'max_pressure_squirm']);
  cmp('EJMA cycle life ≥ required cycles', () => n('cycle_life') >= n('cycle_life_allow'), `${n('cycle_life')} vs ${n('cycle_life_allow')} required`, ['cycle_life', 'cycle_life_allow']);
  cmp('Equivalent axial movement per convolution within allowable', () => n('eq_axial_movement') <= n('eq_axial_allow'), `${n('eq_axial_movement')} mm vs ${n('eq_axial_allow')} mm allowable`, ['eq_axial_movement', 'eq_axial_allow']);
  cmp('S1 tangent circumferential stress ≤ design stress', () => n('stress_s1') <= n('design_stress'), `${n('stress_s1')} vs ${n('design_stress')} kg/sq.cm`, ['stress_s1', 'design_stress']);
  cmp('S2 bellows circumferential stress ≤ design stress', () => n('stress_s2') <= n('design_stress'), `${n('stress_s2')} vs ${n('design_stress')} kg/sq.cm`, ['stress_s2', 'design_stress']);
  return out;
}

// A failed check means at least one of its values is probably mis-read: force those fields to Low confidence so the
// engineer must look at them before the extraction can be approved. (Design-limit checks are flagged, not downgraded.)
const ARITHMETIC = ['Outside diameter = I.D. + 2 × convolution height', 'Convoluted length = convolutions × pitch', 'Combined S3+S4 = S3 + S4', 'Squirm pressure limit = lower of Psc and Psi'];
function applyChecks(fields, checks) {
  for (const c of checks.filter((x) => !x.ok && ARITHMETIC.includes(x.name))) {
    for (const k of c.fields) {
      const f = fields[k];
      if (!f || f.status !== 'extracted') continue;
      f.confidence = 'Low';
      f.note = [f.note, `Fails check “${c.name}” (${c.detail}) – one of these values is probably mis-read`].filter(Boolean).join(' · ');
    }
  }
}

// ---- 4. Optional AI pass for fields the rules missed (structured JSON, schema-validated) ----
async function aiFill(pages, defs, missingKeys, images = []) {
  if (!aiEnabled() || !missingKeys.length) return {};
  const wanted = defs.filter((d) => missingKeys.includes(d.key));
  const schema = {
    type: 'object', additionalProperties: false, required: ['fields'],
    properties: { fields: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'value', 'page', 'quote'], properties: { key: { type: 'string', enum: wanted.map((d) => d.key) }, value: { type: 'string' }, page: { type: 'integer' }, quote: { type: 'string' } } } } },
  };
  const client = new Anthropic({ maxRetries: 2 });
  const res = await client.beta.messages.create({
    model: MODEL, max_tokens: 4000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    system: 'You read text extracted from a metallic expansion-bellows design report. Return ONLY fields whose value is literally present in the text, with the exact quote you read it from. Never infer, calculate or assume values. Omit any field you cannot find.',
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: [
      ...images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.mime, data: im.b64 } })),
      { type: 'text', text: `FIELDS:\n${wanted.map((d) => `${d.key}: ${d.label}${d.unit ? ` (${d.unit})` : ''}`).join('\n')}\n\n${images.length ? `The ${images.length} image(s) above are screenshots of the report, page order as given. Read values exactly as printed; skip any you cannot read with certainty.\n\nOCR TEXT (may contain errors):\n` : 'DOCUMENT TEXT:\n'}${pages.map((p, i) => `--- page ${i + 1} ---\n${p}`).join('\n')}` },
    ] }],
  });
  if (res.stop_reason !== 'end_turn') return {};
  const out = {};
  const all = pages.join('\n');
  for (const f of JSON.parse(res.content.filter((b) => b.type === 'text').map((b) => b.text).join('')).fields) {
    if (!images.length && !all.includes(f.quote.trim().slice(0, 20))) continue; // text mode: quote must exist in the source text
    out[f.key] = { value: f.value, status: 'extracted', confidence: images.length ? 'Medium' : 'Low', source: { page: f.page, method: images.length ? 'ai-vision' : 'ai', snippet: f.quote.slice(0, 140) }, note: images.length ? 'Read from screenshot by AI – verify' : 'Found by AI – verify against the PDF' };
  }
  return out;
}

// ---- Orchestrator ----
export async function extractPdf(file, defs) {
  const buf = fs.readFileSync(file);
  let method = 'text';
  let pages = textPages(buf);
  const textChars = pages.join('').replace(/\s/g, '').length;
  const log = [`Native text layer: ${pages.length} page(s), ${textChars} characters`];
  if (textChars < 80) {
    if (await ocrAvailable()) {
      method = 'ocr';
      pages = await ocrPages(file);
      log.push(`Text layer empty/insufficient → OCR (tesseract): ${pages.length} page(s), ${pages.join('').length} characters`);
    } else {
      log.push('Text layer empty and OCR engine not installed – manual entry required');
    }
  }
  const fields = mapFields(pages, defs, method);
  const checks = crossChecks(fields);
  applyChecks(fields, checks);
  if (checks.length) log.push(`Consistency checks: ${checks.filter((c) => c.ok).length}/${checks.length} pass`);
  const missing = Object.entries(fields).filter(([, f]) => f.status === 'missing').map(([k]) => k);
  let ai = {};
  try { ai = await aiFill(pages, defs, missing); if (Object.keys(ai).length) log.push(`AI assist filled ${Object.keys(ai).length} field(s) for verification`); } catch (e) { log.push(`AI assist skipped: ${e.message}`); }
  Object.assign(fields, ai);
  const found = Object.values(fields).filter((f) => f.status !== 'missing').length;
  log.push(`Mapped ${found} of ${Object.keys(fields).length} legacy fields; ${Object.keys(fields).length - found} marked Missing`);
  return { method, pages, fields, log, checks };
}


// ---- Screenshots / images of the legacy report ----
function imageWidth(buf) {
  if (buf.slice(1, 4).toString() === 'PNG') return buf.readUInt32BE(16);
  if (buf[0] === 0xff && buf[1] === 0xd8) { // JPEG: walk segments to SOFn
    let i = 2;
    while (i < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return buf.readUInt16BE(i + 7);
      i += 2 + len;
    }
  }
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') {
    const fmt = buf.slice(12, 16).toString();
    if (fmt === 'VP8X') return 1 + buf.readUIntLE(24, 3);
    if (fmt === 'VP8 ') return buf.readUInt16LE(26) & 0x3fff;
    if (fmt === 'VP8L') return 1 + (((buf[22] & 0x3f) << 8) | buf[21]);
  }
  return null;
}

// OCR one image → { text (lines rebuilt from tesseract TSV), meanConf }
async function ocrImage(file) {
  const { stdout } = await run('tesseract', [file, 'stdout', '--psm', '4', 'tsv'], { timeout: 180000, maxBuffer: 30e6 });
  const rows = stdout.split('\n').slice(1).map((l) => l.split('\t')).filter((c) => c.length >= 12 && c[11] !== undefined && c[11].trim() !== '' && Number(c[10]) >= 0);
  const lines = new Map();
  let sum = 0;
  for (const c of rows) {
    const key = `${c[2]}-${c[3]}-${c[4]}`; // block-paragraph-line
    if (!lines.has(key)) lines.set(key, []);
    lines.get(key).push({ left: Number(c[6]), text: c[11] });
    sum += Number(c[10]);
  }
  const text = [...lines.values()].map((ws) => ws.sort((a, b) => a.left - b.left).map((w) => w.text).join(' ')).join('\n');
  return { text, meanConf: rows.length ? sum / rows.length : 0, words: rows.length };
}

export const QUALITY = { good: 70, poor: 45 };

export async function extractImages(files, defs) {
  // files: [{ path, filename, mime }] in page order
  const log = [];
  const pages = [];
  const quality = [];
  const ocrOk = await ocrAvailable().catch(() => false);
  const tmp = path.join(DATA_DIR, 'design', 'tmp', uid('img_'));
  fs.mkdirSync(tmp, { recursive: true });
  try {
    for (const [i, f] of files.entries()) {
      const buf = fs.readFileSync(f.path);
      const width = imageWidth(buf);
      let src = f.path, upscaled = false;
      if (width && width < 1200) {
        const out = path.join(tmp, `p${i}.png`);
        try { await run('python3', [path.resolve('lib/design/preprocess.py'), f.path, out, String(Math.min(3, Math.ceil(2000 / width)))], { timeout: 60000 }); src = out; upscaled = true; } catch { /* OCR the original */ }
      }
      let r = { text: '', meanConf: 0, words: 0 };
      if (ocrOk) r = await ocrImage(src);
      const verdict = !ocrOk ? 'No OCR engine' : r.meanConf >= QUALITY.good ? 'Good' : r.meanConf >= QUALITY.poor ? 'Poor' : 'Unreadable';
      quality.push({ page: i + 1, filename: f.filename, width, upscaled, meanConf: Math.round(r.meanConf), words: r.words, verdict });
      log.push(`Page ${i + 1} (${f.filename}): ${width ? `${width} px wide` : 'size unknown'}${upscaled ? ', upscaled for OCR' : ''} · OCR text confidence ${Math.round(r.meanConf)}% → ${verdict}`);
      pages.push(verdict === 'Unreadable' ? '' : r.text); // never map values from unreadable OCR noise
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const fields = mapFields(pages, defs, 'ocr');
  if (quality.some((q) => q.verdict === 'Poor')) for (const f of Object.values(fields)) if (f.status === 'extracted') { f.confidence = 'Low'; f.note = [f.note, 'Poor screenshot quality – verify'].filter(Boolean).join(' · '); }
  // AI vision reads screenshots far better than OCR; used when an API key is configured. Values stay unverified.
  const missing = Object.entries(fields).filter(([, f]) => f.status === 'missing').map(([k]) => k);
  if (aiEnabled() && missing.length) {
    try {
      const images = files.map((f) => ({ mime: f.mime || 'image/png', b64: fs.readFileSync(f.path).toString('base64') }));
      const ai = await aiFill(pages, defs, missing, images);
      Object.assign(fields, ai);
      log.push(`AI vision read ${Object.keys(ai).length} field(s) the OCR could not – all marked for verification`);
    } catch (e) { log.push(`AI vision skipped: ${e.message}`); }
  } else if (quality.some((q) => q.verdict !== 'Good')) {
    log.push('AI vision is off (no ANTHROPIC_API_KEY) – fields OCR could not read are left Missing for manual entry');
  }
  const checks = crossChecks(fields);
  applyChecks(fields, checks);
  if (checks.length) log.push(`Consistency checks: ${checks.filter((c) => c.ok).length}/${checks.length} pass`);
  const found = Object.values(fields).filter((f) => f.status !== 'missing').length;
  log.push(`Mapped ${found} of ${Object.keys(fields).length} legacy fields; ${Object.keys(fields).length - found} marked Missing`);
  return { method: aiEnabled() ? 'ocr+vision' : 'ocr', pages, fields, log, checks, quality };
}
