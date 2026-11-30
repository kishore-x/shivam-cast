// Printable Delivery Challan and Packing List. Same pattern as lib/quality/print.js and
// lib/production/routes.js sendPrint: plain HTML with a print button, browser "Print → Save as PDF".
import * as M from './model.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const dmy = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : iso || '—');

const CSS = `
@page { size: A4; margin: 14mm 12mm; }
* { box-sizing: border-box; }
body { font-family: Inter, "Segoe UI", Arial, sans-serif; color: #111; font-size: 12px; margin: 0; }
.hd { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #1d3a63; padding-bottom: 8px; margin-bottom: 14px; }
.hd .co { font-weight: 700; font-size: 15px; } .hd .co small { display: block; font-weight: 400; color: #555; font-size: 10.5px; }
.hd .rt { text-align: right; font-size: 11px; color: #333; }
h1 { font-size: 20px; margin: 0 0 10px; }
.kv2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 14px; }
.card { border: 1px solid #dfe3ea; border-radius: 6px; padding: 10px 14px; }
.card h3 { font-size: 11.5px; text-transform: uppercase; letter-spacing: .04em; color: #5a6578; margin: 0 0 6px; }
table.t { width: 100%; border-collapse: collapse; margin: 6px 0 14px; }
table.t th { background: #f3f5f8; text-align: left; padding: 7px 8px; border: 1px solid #dfe3ea; font-size: 11px; }
table.t td { padding: 7px 8px; border: 1px solid #dfe3ea; font-size: 11.5px; } table.t td.n { text-align: right; }
.sig { display: flex; justify-content: space-between; margin-top: 40px; } .sig div { width: 28%; border-top: 1px solid #111; padding-top: 4px; font-size: 10.5px; }
.badge { display: inline-block; font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 3px; margin-left: 6px; }
.b-bad { background: #fdeeee; color: #c42b2b; }
button.pr { float: right; padding: 6px 14px; margin: 8px; }
@media print { button.pr { display: none; } }
`;

const header = (title, order) => `<div class="hd"><div><div class="co">Shivam Cast Products<small>Manufacturers &amp; Engineers</small></div></div><div class="rt"><strong>${esc(title)}</strong><br>Order ${esc(order.number)} · SO ${esc(order.soNo)}</div></div>`;

export function printChallan(res, order) {
  if (!order.challan) { res.writeHead(404, { 'content-type': 'text/html' }); return res.end('<p>No delivery challan generated yet.</p>'); }
  const c = order.challan;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Delivery Challan ${esc(c.number)}</title><style>${CSS}</style></head><body>
  <button class="pr" onclick="print()">Print / Save as PDF</button>
  ${header('Delivery Challan', order)}
  ${c.cancelled ? '<span class="badge b-bad">CANCELLED</span>' : ''}
  <h1>Challan No. ${esc(c.number)} <span style="font-weight:400;font-size:13px;color:#555">dated ${dmy(c.date)}</span></h1>
  <div class="kv2">
    <div class="card"><h3>Customer</h3><div>${esc(order.customer)}</div><div style="margin-top:4px">${esc(order.deliveryAddress || '')}</div></div>
    <div class="card"><h3>Transport</h3><div>Transporter: ${esc(order.transporterName || '—')}</div><div>Vehicle: ${esc(order.vehicleNumber || '—')}</div><div>LR / Consignment: ${esc(order.lrNumber || '—')}</div><div>Destination: ${esc(order.destination || '—')}</div></div>
  </div>
  <table class="t"><thead><tr><th>Sl.</th><th>Product Description</th><th>Sales Order</th><th class="n">Quantity</th></tr></thead><tbody>
  <tr><td>1</td><td>${esc(order.product)}</td><td>${esc(order.soNo)}</td><td class="n">${order.quantity}</td></tr>
  </tbody></table>
  <div class="card"><h3>Reason for transportation</h3><div>${esc(c.reasonForTransportation)}</div></div>
  <div class="sig"><div>Prepared by<br>${esc(c.preparedBy)}</div><div>Authorized Signatory</div><div>Received by (customer)</div></div>
  </body></html>`;
  res.writeHead(200, { 'content-type': 'text/html' }); res.end(html);
}

export function printPackingList(res, rec) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Packing List ${esc(rec.number)}</title><style>${CSS}</style></head><body>
  <button class="pr" onclick="print()">Print / Save as PDF</button>
  <div class="hd"><div><div class="co">Shivam Cast Products<small>Manufacturers &amp; Engineers</small></div></div><div class="rt"><strong>Packing List</strong><br>${esc(rec.number)} · SO ${esc(rec.soNo)}</div></div>
  <h1>Packing List</h1>
  <div class="kv2">
    <div class="card"><h3>Customer</h3><div>${esc(rec.customer)}</div></div>
    <div class="card"><h3>Details</h3><div>Job Card: ${esc(rec.jobId)}</div><div>Packing Date: ${dmy(rec.packingDate)}</div><div>Packed quantity: ${rec.packedQty}</div></div>
  </div>
  <table class="t"><thead><tr><th>Package No.</th><th>Type</th><th class="n">Count</th><th>Dimensions</th><th class="n">Gross Wt.</th><th class="n">Net Wt.</th><th>Serial Nos.</th><th>Remarks</th></tr></thead><tbody>
  ${rec.packages.map((p) => `<tr><td>${esc(p.packageId)}</td><td>${esc(p.type)}</td><td class="n">${p.count}</td><td>${esc(p.dimensions || '—')}</td><td class="n">${p.grossWeight}</td><td class="n">${p.netWeight}</td><td>${esc(p.serialNos || '—')}</td><td>${esc(p.remarks || '')}</td></tr>`).join('')}
  </tbody></table>
  <div class="sig"><div>Packed by<br>${esc(rec.packedBy)}</div><div>Verified by<br>${esc(rec.verifiedBy || '—')}</div><div>Dispatch Manager</div></div>
  </body></html>`;
  res.writeHead(200, { 'content-type': 'text/html' }); res.end(html);
}
