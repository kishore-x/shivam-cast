// Extraction check against the real legacy report (job 14093) – expected values read from the PDF Shivam Cast shared.
// Run: node test/extraction-14093.mjs
process.env.DATA_DIR ||= new URL('../data', import.meta.url).pathname;
const { extractPdf } = await import('../lib/design/pdf.js');
const { DEFAULT_FIELD_DEFS } = await import('../lib/design/model.js');

import { EXPECTED } from './expected-14093.mjs';

for (const file of process.argv.slice(2).length ? process.argv.slice(2) : ['samples/legacy-EJA-14093.pdf', 'samples/legacy-EJA-14093-scan.pdf']) {
  const r = await extractPdf(new URL('../' + file, import.meta.url).pathname, DEFAULT_FIELD_DEFS);
  let ok = 0, bad = [];
  for (const [k, exp] of Object.entries(EXPECTED)) {
    const f = r.fields[k];
    const got = f?.value ?? '';
    const pass = exp === null ? !got : typeof exp === 'number' ? Math.abs(Number(got) - exp) < 1e-6 && got !== '' : String(got).toLowerCase() === exp.toLowerCase();
    if (pass) ok++; else bad.push(`${k}: expected ${exp} got "${got}" ${f?.note || ''}`);
  }
  console.log(`\n${file} [${r.method}] ${ok}/${Object.keys(EXPECTED).length} correct · checks: ${r.checks.map((c) => `${c.ok ? '✓' : '✗'} ${c.name}`).join('; ')}`);
  bad.forEach((b) => console.log('  ✗', b));
}
