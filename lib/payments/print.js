// Print-friendly statements, reports and order summaries (browser Print → Save as PDF), same pattern
// as the other modules' print pages. No new dependency.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const inr = (n) => (n === '' || n == null ? '' : `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const CSS = `
@page { size: A4 landscape; margin: 12mm; }
* { box-sizing: border-box; } body { font-family: Inter, "Segoe UI", Arial, sans-serif; color: #111; font-size: 11px; margin: 0; padding: 8mm; }
.hd { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #1d3a63; padding-bottom: 8px; margin-bottom: 12px; }
.co { font-weight: 700; font-size: 15px; } .co small { display: block; font-weight: 400; color: #555; font-size: 10px; }
h1 { font-size: 18px; margin: 0 0 4px; } .meta { color: #555; font-size: 10.5px; }
table { width: 100%; border-collapse: collapse; margin-top: 8px; } th { background: #f3f5f8; text-align: left; padding: 6px; border: 1px solid #dfe3ea; font-size: 10px; }
td { padding: 5px 6px; border: 1px solid #dfe3ea; vertical-align: top; } td.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
tr.tot td { font-weight: 700; background: #f8f9fb; } .ok { color: #14804a; font-weight: 600; } .no { color: #b3261e; font-weight: 600; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 10px 0; } .box { border: 1px solid #dfe3ea; border-radius: 6px; padding: 8px 10px; } .box b { display: block; font-size: 13px; }
button.pr { float: right; padding: 6px 14px; } @media print { button.pr { display: none; } }
`;
const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body><button class="pr" onclick="print()">Print / Save as PDF</button>${body}</body></html>`;
const head = (title, sub) => `<div class="hd"><div class="co">Shivam Cast Products<small>Receivables &amp; Order Closure</small></div><div style="text-align:right"><h1>${esc(title)}</h1><div class="meta">${esc(sub)}</div></div></div>`;

export function printReport(res, title, rep, f = {}) {
  const sub = [f.from && `from ${f.from}`, f.to && `to ${f.to}`, `printed ${new Date().toISOString().slice(0, 10)}`].filter(Boolean).join(' · ');
  const totalCols = rep.columns.filter((c) => c.money);
  const isStatement = !!rep.meta;
  const rows = rep.rows.map((r) => `<tr class="${/^(Total|Opening balance|Closing balance)$/.test(r.customer || r.type || '') ? 'tot' : ''}">${rep.columns.map((c) => `<td class="${c.money ? 'n' : ''}">${esc(c.money ? inr(r[c.key]) : r[c.key])}</td>`).join('')}</tr>`).join('');
  const foot = !isStatement && totalCols.length && !rep.rows.some((r) => r.customer === 'Total') ? `<tr class="tot">${rep.columns.map((c, i) => `<td class="${c.money ? 'n' : ''}">${c.money ? inr(rep.rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0)) : i === 0 ? `Total (${rep.rows.length})` : ''}</td>`).join('')}</tr>` : '';
  const cust = isStatement ? `<div class="meta" style="margin-bottom:6px">${esc(rep.meta.customer.name)}${rep.meta.customer.gstin ? ` · GSTIN ${esc(rep.meta.customer.gstin)}` : ''}${rep.meta.customer.billingAddress ? ` · ${esc(rep.meta.customer.billingAddress)}` : ''}</div>` : '';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page(title, `${head(title, sub)}${cust}<table><thead><tr>${rep.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${rep.columns.length}">No records.</td></tr>`}${foot}</tbody></table>`));
}

export function printOrderSummary(res, l) {
  const so = l.so, fz = l.finance;
  const chk = l.checklist.map((c) => `<tr><td>${esc(c.label)}</td><td class="${c.ok ? 'ok' : 'no'}">${c.ok ? 'Done' : 'Pending'}</td><td>${esc(c.detail)}</td></tr>`).join('');
  const inv = fz.invoices.map((i) => `<tr><td>${esc(i.number || i.ref)}</td><td>${esc(i.invoiceDate || '')}</td><td>${esc(i.status)}</td><td class="n">${inr(i.total)}</td><td class="n">${inr(i.allocated)}</td><td class="n">${inr(i.credits)}</td><td class="n">${inr(i.outstanding)}</td></tr>`).join('');
  const exc = l.closure?.exceptions?.length ? `<h3>Approved closure exceptions</h3><table><tr><th>Item</th><th>Reason</th></tr>${l.closure.exceptions.map((e) => `<tr><td>${esc(e.label)}</td><td>${esc(e.reason)}</td></tr>`).join('')}</table>` : '';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page(`Order summary SO ${so.soNo}`, `${head(`Order Summary – SO ${so.soNo}`, `${so.customer} · status ${l.status}`)}
  <div class="grid"><div class="box">Order value<b>${so.orderValue ? inr(so.orderValue) : 'not recorded'}</b></div><div class="box">Invoiced / Received<b>${inr(fz.invoiced)} / ${inr(fz.received)}</b></div><div class="box">Outstanding<b>${inr(fz.outstanding)}</b></div>
  <div class="box">Ordered / Made<b>${l.production.orderedQty} / ${l.production.manufacturedQty}</b></div><div class="box">Dispatched / Delivered<b>${l.dispatch.dispatched} / ${l.dispatch.delivered}</b></div><div class="box">Closed<b>${l.closure && /Closed/.test(l.closure.status) ? `${esc(l.closure.approvedAt.slice(0, 10))} by ${esc(l.closure.approvedBy)}` : '—'}</b></div></div>
  <h3>Closure checklist</h3><table><tr><th>Requirement</th><th>Status</th><th>Detail</th></tr>${chk}</table>
  <h3>Invoices</h3><table><tr><th>Invoice</th><th>Date</th><th>Status</th><th>Amount</th><th>Received</th><th>Credits</th><th>Outstanding</th></tr>${inv || '<tr><td colspan="7">No invoices.</td></tr>'}</table>${exc}`));
}
