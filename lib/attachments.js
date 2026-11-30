// Attachment storage + text extraction.
// PDF: local text-layer extraction (Flate streams) and, when AI is on, the original PDF goes to Claude.
// DOCX: mammoth. XLSX: SheetJS. JPG/PNG: stored, sent to Claude vision when AI is on.
// CAD (dwg/dxf/step/iges/…): preserved untouched and flagged for engineering review.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { DATA_DIR, uid } from './store.js';

const ATT_DIR = path.join(DATA_DIR, 'attachments');
fs.mkdirSync(ATT_DIR, { recursive: true });

const CAD = /\.(dwg|dxf|step|stp|igs|iges|sldprt|sldasm|prt|catpart|ipt|iam|x_t|sat)$/i;
const MAX_BYTES = 20 * 1024 * 1024;

export function kindOf(filename, mime = '') {
  const f = filename.toLowerCase();
  if (CAD.test(f)) return 'cad';
  if (f.endsWith('.pdf') || mime === 'application/pdf') return 'pdf';
  if (f.endsWith('.docx')) return 'docx';
  if (/\.(xlsx|xlsm|xls|csv)$/.test(f)) return 'xlsx';
  if (/\.(jpe?g|png)$/.test(f) || /^image\/(jpeg|png)$/.test(mime)) return 'image';
  return 'other';
}

const safeName = (n) => n.replace(/[^\w.\- ()]/g, '_').slice(0, 120) || 'file';

export function storeAttachment(emailId, filename, mimeType, buffer) {
  const id = uid('att_');
  const dir = path.join(ATT_DIR, emailId);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}_${safeName(filename)}`);
  fs.writeFileSync(file, buffer, { mode: 0o600 });
  return { id, filename, mimeType: mimeType || 'application/octet-stream', size: buffer.length, path: path.relative(DATA_DIR, file), kind: kindOf(filename, mimeType), status: 'Stored', extractedText: '', notes: '' };
}

export const absPath = (att) => path.join(DATA_DIR, att.path);

// Returns { text, base64?, status, notes }
export async function extractAttachment(att) {
  const buf = fs.readFileSync(absPath(att));
  if (buf.length > MAX_BYTES) return { text: '', status: 'Too Large', notes: 'File exceeds 20 MB; preserved for manual review.' };
  try {
    switch (att.kind) {
      case 'docx': {
        const { value } = await mammoth.extractRawText({ buffer: buf });
        return { text: value.trim(), status: value.trim() ? 'Text Extracted' : 'No Text', notes: '' };
      }
      case 'xlsx': {
        const wb = XLSX.read(buf, { type: 'buffer' });
        const text = wb.SheetNames.map((n) => `# Sheet: ${n}\n${XLSX.utils.sheet_to_csv(wb.Sheets[n])}`).join('\n\n');
        return { text: text.trim(), status: 'Text Extracted', notes: `${wb.SheetNames.length} sheet(s)` };
      }
      case 'pdf': {
        const text = pdfText(buf);
        return {
          text,
          base64: buf.toString('base64'),
          status: text ? 'Text Extracted' : 'Engineering Review',
          notes: text ? 'Text layer extracted. Drawing geometry is not interpreted – verify dimensions against the original.' : 'No text layer (scanned / vector drawing). Preserved for engineering review.',
        };
      }
      case 'image':
        return { text: '', base64: buf.toString('base64'), status: 'Engineering Review', notes: 'Image drawing/photo – visual review required; AI vision used when enabled.' };
      case 'cad':
        return { text: '', status: 'Engineering Review', notes: 'CAD file preserved in original format. Ordinary text extraction is not sufficient – route to engineering.' };
      default:
        return { text: '', status: 'Unsupported', notes: 'File type not processed; preserved.' };
    }
  } catch (e) {
    return { text: '', status: 'Extraction Failed', notes: String(e.message || e) };
  }
}

// Minimal PDF text-layer reader: inflates content streams and collects Tj/TJ strings.
export function pdfText(buf) {
  const src = buf.toString('latin1');
  const out = [];
  const re = /<<([^]*?)>>\s*stream\r?\n/g;
  let m;
  while ((m = re.exec(src))) {
    const start = m.index + m[0].length;
    const end = src.indexOf('endstream', start);
    if (end < 0) break;
    let data = Buffer.from(src.slice(start, end), 'latin1');
    if (/FlateDecode/.test(m[1])) {
      try { data = zlib.inflateSync(data); } catch { continue; }
    } else if (/Filter/.test(m[1])) continue;
    const s = data.toString('latin1');
    if (!/T[jJ]/.test(s)) continue;
    const parts = [];
    const tre = /\((?:\\.|[^\\)])*\)\s*Tj|\[(.*?)\]\s*TJ|(T\*|Td|TD|')/g;
    let t;
    while ((t = tre.exec(s))) {
      if (t[3]) { parts.push('\n'); continue; }
      const chunk = t[1] !== undefined ? t[1] : t[0];
      const strs = chunk.match(/\((?:\\.|[^\\)])*\)/g) || [];
      parts.push(strs.map((x) => x.slice(1, -1).replace(/\\([()\\])/g, '$1').replace(/\\n/g, '\n')).join(''));
    }
    out.push(parts.join('').replace(/\n{2,}/g, '\n'));
  }
  return out.join('\n').trim();
}
