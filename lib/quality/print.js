// Printable reports. The PMI / Dimensional / Overlay layouts follow the supplied formats: titled cards with
// label–value rows, then the data table. Dimensional reports are multi-page: one page per component per group of
// serial numbers (default 3 measurement columns as on the supplied format → one serial per table block, several
// blocks per page), with page numbers and the serial numbers covered in the page header.
import * as S from './service.js';
import { FORMATS } from './formats.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const dmy = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : iso || '');

const CSS = `
@page { size: A4; margin: 12mm 10mm; }
* { box-sizing: border-box; }
body { font-family: Inter, "Segoe UI", Arial, sans-serif; color: #111; font-size: 11.5px; margin: 0; }
.page { page-break-after: always; padding: 6mm 4mm; min-height: 270mm; position: relative; }
.page:last-child { page-break-after: auto; }
.hd { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #1d3a63; padding-bottom: 8px; margin-bottom: 12px; }
.hd img { height: 34px; } .hd .co { font-weight: 700; font-size: 14px; } .hd .co small { display: block; font-weight: 400; color: #555; font-size: 10px; }
.hd .rt { text-align: right; font-size: 10.5px; color: #333; }
h1 { font-size: 21px; margin: 4px 0 2px; letter-spacing: -0.01em; } .sub { color: #555; margin-bottom: 10px; }
.badge { display: inline-block; font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 3px; margin-left: 6px; vertical-align: 3px; }
.b-ok { background: #e9f7ef; color: #14804a; } .b-draft { background: #fff6e5; color: #946200; } .b-bad { background: #fdeeee; color: #c42b2b; }
.card { border: 1px solid #dfe3ea; border-radius: 6px; padding: 10px 14px 6px; margin-bottom: 12px; break-inside: avoid; }
.card h2 { font-size: 13px; margin: 0 0 8px; }
.kv { width: 100%; border-collapse: collapse; } .kv td { padding: 5px 0; border-bottom: 1px solid #edf0f4; vertical-align: top; }
.kv tr:last-child td { border-bottom: none; } .kv td.l { color: #5a6578; width: 36%; padding-right: 10px; } .kv td.v { font-weight: 500; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } .two .card { margin-bottom: 0; }
.kv2 { display: grid; grid-template-columns: 1fr 1fr; column-gap: 28px; } .kv2 table { width: 100%; border-collapse: collapse; }
table.t { width: 100%; border-collapse: collapse; margin: 4px 0 10px; font-size: 11px; }
table.t th { background: #f3f5f8; text-align: left; padding: 6px 7px; border: 1px solid #dfe3ea; font-size: 10.5px; }
table.t td { padding: 6px 7px; border: 1px solid #dfe3ea; } table.t td.n { text-align: right; font-variant-numeric: tabular-nums; }
.pass { color: #14804a; font-weight: 600; } .fail { color: #c42b2b; font-weight: 700; } .na { color: #888; text-decoration: line-through; } .nr { color: #888; font-style: italic; }
.sn { background: #1d3a63; color: #fff; padding: 4px 10px; font-weight: 700; border-radius: 4px 4px 0 0; display: flex; justify-content: space-between; font-size: 12px; }
.blk { margin-bottom: 12px; break-inside: avoid; } .blk table.t { margin-top: 0; }
.sig { display: flex; justify-content: space-between; margin-top: 26px; } .sig div { width: 28%; border-top: 1px solid #111; padding-top: 4px; font-size: 10.5px; }
.ft { position: absolute; bottom: 4mm; left: 4mm; right: 4mm; display: flex; justify-content: space-between; font-size: 9.5px; color: #666; border-top: 1px solid #dfe3ea; padding-top: 4px; }
.draft-mark { position: fixed; top: 42%; left: 12%; font-size: 70px; font-weight: 800; color: rgba(196,43,43,.10); transform: rotate(-24deg); pointer-events: none; z-index: 0; }
.rev { font-size: 10px; color: #555; }
button.pr { float: right; padding: 6px 14px; margin: 8px; }
@media print { button.pr, .banner { display: none; } }
.banner { background: #fff6e5; border: 1px solid #f0dca0; padding: 8px 12px; margin: 8px; border-radius: 5px; font-size: 12px; }
`;

const header = (r, title, page, pages, extra = '') => `<div class="hd"><div style="display:flex;align-items:center;gap:10px"><img src="/logo.png" alt=""><div class="co">Shivam Cast Products<small>Manufacturers &amp; Engineers</small></div></div><div class="rt"><strong>${esc(title)}</strong><br>${esc(r.number)} · Rev ${r.rev} · Job ${esc(r.jobId)} · SO ${esc(r.soNo)}${extra ? `<br>${extra}` : ''}</div></div>`;
const footer = (r, page, pages) => `<div class="ft"><span>${esc(r.status === 'Approved' || r.status === 'Ready for Submission' || r.status === 'Submitted' ? `Approved by ${r.approvedBy} · ${dmy(r.approvedAt?.slice(0, 10))}` : `DRAFT – status: ${r.status}`)}</span><span>Page ${page} of ${pages}</span></div>`;
const approved = (r) => ['Approved', 'Ready for Submission', 'Submitted'].includes(r.status);

function kvTable(rows) { return `<table class="kv">${rows.map(([l, v]) => `<tr><td class="l">${esc(l)}</td><td class="v">${esc(v)}</td></tr>`).join('')}</table>`; }
const val = (r, f) => (f.key.match(/date|Date|calibrationDue/) ? dmy(r.fields[f.key]) : r.fields[f.key]);
function sectionHtml(r, sec) {
  if (sec.layout === 'kv') return `<div class="card"><h2>${esc(sec.title)}</h2>${kvTable(sec.fields.map((f) => [f.label, val(r, f)]))}</div>`;
  if (sec.layout === 'kv2') { const half = Math.ceil(sec.fields.length / 2); return `<div class="card"><h2>${esc(sec.title)}</h2><div class="kv2">${kvTable(sec.fields.slice(0, half).map((f) => [f.label, val(r, f)]))}${kvTable(sec.fields.slice(half).map((f) => [f.label, val(r, f)]))}</div></div>`; }
  if (sec.layout === 'table') {
    const rows = r.rows[sec.key] || [];
    return `<div class="card"><h2>${esc(sec.title)}</h2><table class="t"><thead><tr>${sec.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((row) => { const nr = row.applicability === 'Not Required' || row.status === 'Not Required'; return `<tr>${sec.columns.map((c) => { let v = row[c.key] ?? ''; const cls = c.key === 'result' || c.key === 'status' ? (v === 'Passed' ? 'pass' : v === 'Failed' ? 'fail' : v === 'Not Required' ? 'nr' : '') : nr && c.key === 'test' ? 'na' : ''; return `<td class="${c.num ? 'n' : ''} ${cls}">${esc(v)}${nr && c.key === 'remarks' && row.naReason ? ` (${esc(row.naReason)})` : ''}</td>`; }).join('')}</tr>`; }).join('') : `<tr><td colspan="${sec.columns.length}" style="color:#888">No entries</td></tr>`}</tbody></table></div>`;
  }
  if (sec.layout === 'file') return `<div class="card"><h2>${esc(sec.title)}</h2><div style="color:#666;padding-bottom:8px">${r.files.drawing ? `Annotated drawing attached (${esc(S.getFile(r.files.drawing)?.name || '')})` : 'No document uploaded yet.'}</div></div>`;
  return '';
}

function resultBadge(r) { return approved(r) ? '<span class="badge b-ok">Approved</span>' : r.status === 'Rejected' || r.status === 'Rework Required' ? `<span class="badge b-bad">${esc(r.status)}</span>` : `<span class="badge b-draft">${esc(r.status)}</span>`; }
function sign(r) { return `<div class="sig"><div>Inspected by<br><strong>${esc(r.fields.inspectedBy || r.fields.inspectorName || r.fields.inspector || r.createdBy)}</strong></div><div>Reviewed by<br><strong>${esc(r.reviewedBy || '')}</strong></div><div>Approved by<br><strong>${esc(r.approvedBy || '')}</strong>${r.approvedAt ? `<br>${dmy(r.approvedAt.slice(0, 10))}` : ''}</div></div>`; }

function simpleReport(r) {
  const fmt = FORMATS[r.type];
  const top = fmt.sections.filter((s) => s.half);
  const rest = fmt.sections.filter((s) => !s.half);
  const pairs = [];
  for (let i = 0; i < top.length; i += 2) pairs.push(top.slice(i, i + 2));
  const body = `${pairs.map((p) => `<div class="two" style="margin-bottom:12px">${p.map((s) => sectionHtml(r, s)).join('')}</div>`).join('')}${rest.map((s) => sectionHtml(r, s)).join('')}`;
  return [`<div class="page">${header(r, fmt.label)}<h1>${esc(r.number)}${resultBadge(r)}</h1><div class="sub">${esc(dmy(r.fields.date || r.fields.reportDate || r.fields.inspectionDate || r.fields.testingDate))}${r.type === 'inprocess' ? ` · Result: <strong>${esc(r.result)}</strong>` : ''}</div>${body}${sign(r)}PAGEFOOT</div>`];
}

// Dimensional: for each component (page group) → serial blocks. 4 blocks per page keeps tables intact.
function dimensionalReport(r, serials) {
  const fmt = FORMATS.dimensional;
  const info = fmt.sections.filter((s) => s.key !== 'machining');
  const first = `<div class="two" style="margin-bottom:12px">${info.map((s) => sectionHtml(r, s)).join('')}</div><div class="two" style="margin-bottom:12px">${sectionHtml(r, fmt.sections.find((x) => x.key === 'machining'))}</div>`;
  const pages = [];
  const perPage = 3;
  const sns = serials.length ? serials : r.serials;
  const comps = r.plan.filter((p) => p.characteristics.length);
  let firstPage = true;
  for (const comp of comps) {
    for (let i = 0; i < sns.length; i += perPage) {
      const group = sns.slice(i, i + perPage);
      const blocks = group.map((sn) => {
        const rows = comp.characteristics.map((c, idx) => {
          const m = r.measurements[sn]?.[comp.component]?.[idx] || {};
          const cls = m.status === 'Pass' ? 'pass' : m.status === 'Fail' ? 'fail' : '';
          return `<tr><td>${idx + 1}</td><td>${esc(c.characteristic)}</td><td class="n">${esc(c.nominal)}</td><td>${esc(c.tolerance)}</td><td class="n">${esc(m.m1 || '')}</td><td class="n">${esc(m.m2 || '')}</td><td class="n">${esc(m.m3 || '')}</td><td class="${cls}">${esc(m.status || '')}</td><td>${esc(m.remarks || '')}</td></tr>`;
        }).join('');
        return `<div class="blk"><div class="sn"><span>Serial No. ${esc(sn)}</span><span>${esc(comp.component)}</span></div><table class="t"><thead><tr>${fmt.measureColumns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
      }).join('');
      pages.push(`<div class="page">${header(r, fmt.label, 0, 0, `Component: <strong>${esc(comp.component)}</strong> · Serial Nos. ${esc(group.join(', '))}`)}
        ${firstPage ? `<h1>${esc(r.number)}${resultBadge(r)}</h1><div class="sub">${esc(dmy(r.fields.inspectionDate))}</div>${first}` : `<div class="sub" style="margin-top:2px">${esc(r.number)} (continued) – ${esc(r.fields.description)} · Drg ${esc(r.fields.drawingNumber)} rev ${esc(r.fields.drawingRev)}</div>`}
        <div class="card" style="padding-bottom:10px"><h2>Dimension Inspection Table – ${esc(comp.component)}</h2>${blocks}</div>${i + perPage >= sns.length && comp === comps.at(-1) ? sign(r) : ''}PAGEFOOT</div>`);
      firstPage = false;
    }
  }
  if (!pages.length) pages.push(`<div class="page">${header(r, fmt.label)}<h1>${esc(r.number)}${resultBadge(r)}</h1>${first}<div class="card"><h2>Dimension Inspection Table</h2>No characteristics defined.</div>PAGEFOOT</div>`);
  return pages;
}

export function printReport(res, r, { serials, preview }) {
  const pages = r.type === 'dimensional' ? dimensionalReport(r, serials || []) : simpleReport(r);
  const total = pages.length;
  const html = pages.map((p, i) => p.replace('PAGEFOOT', footer(r, i + 1, total))).join('');
  const warn = !approved(r) ? `<div class="banner">⚠ <strong>Draft preview</strong> – status “${esc(r.status)}”. Only approved records go into the customer report.</div>` : '';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(r.number)} rev ${r.rev}</title><style>${CSS}</style></head><body><button class="pr" onclick="print()">Print / Save as PDF</button>${warn}${!approved(r) ? '<div class="draft-mark">DRAFT</div>' : ''}${html}</body></html>`);
}

export function printPackage(res, p, v) {
  const covers = `<div class="page"><div class="hd"><div style="display:flex;align-items:center;gap:10px"><img src="/logo.png" alt=""><div class="co">Shivam Cast Products<small>Manufacturers &amp; Engineers</small></div></div><div class="rt"><strong>Quality Document Package</strong><br>${esc(p.number)}</div></div>
    <h1>${esc(p.number)} <span class="badge ${p.status === 'Submitted to Customer' || p.status === 'Approved for Submission' ? 'b-ok' : 'b-draft'}">${esc(p.status)}</span></h1><div class="sub">Customer ${esc(p.customer)} · Sales Order ${esc(p.soNo)} · Job Card ${esc(p.jobId)}</div>
    <div class="card"><h2>Package contents</h2><table class="t"><thead><tr><th>#</th><th>Document</th><th>Number</th><th>Rev</th><th>Status</th></tr></thead><tbody>
    ${v.reports.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(FORMATS[r.type].label)}</td><td>${esc(r.number)}</td><td>${r.rev}</td><td>${esc(r.status)}</td></tr>`).join('')}
    ${v.mtcs.map((m, i) => `<tr><td>${v.reports.length + i + 1}</td><td>Supplier Material Test Certificate (${esc(m.supplier)})</td><td>${esc(m.certNo)}</td><td>–</td><td>${esc(m.status)} · Heat ${esc(m.heat)}</td></tr>`).join('')}
    ${p.other.map((o, i) => `<tr><td>${v.reports.length + v.mtcs.length + i + 1}</td><td>${esc(o.name)}</td><td>–</td><td>–</td><td>Supporting document</td></tr>`).join('')}</tbody></table></div>
    <div class="card"><h2>Submission</h2>${kvTable([['Prepared by', p.preparedBy], ['Approved by', p.approvedBy || '—'], ['Submitted on', p.submission ? dmy(p.submission.date) : '—'], ['Recipient / contact', p.submission?.recipient || '—'], ['Email reference', p.submission?.emailRef || '—'], ['Remarks', p.submission?.remarks || '—']])}</div>
    ${v.missing.length ? `<div class="card"><h2 style="color:#c42b2b">Missing documents</h2>${v.missing.map((m) => `<div>• ${esc(m)}</div>`).join('')}</div>` : ''}
    <p style="color:#666;font-size:10px">Supplier MTCs are the original supplier documents, included unaltered in the ZIP / as attachments.</p></div>`;
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.number)}</title><style>${CSS}</style></head><body><button class="pr" onclick="print()">Print / Save as PDF</button>${covers}</body></html>`);
}
