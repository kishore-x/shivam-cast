# Shivam Cast – AI Sales Enquiry Automation

Email-to-CRM enquiry automation for an expansion bellows / expansion joint manufacturer.
Monitors the sales Gmail inbox → classifies → extracts customer + technical specs (email and attachments) →
identifies industry → routes to a salesperson → creates a Zoho CRM lead → drafts acknowledgement and
technical-clarification emails → **sends only after explicit human approval**.

## Run

```bash
npm install
cp .env.example .env    # optional – runs fully in demo mode without it
npm start               # http://localhost:4485
```

Demo logins (password `shivam123`): `admin@shivamcast.demo` (administrator), `arjun.rao@shivamcast.demo`,
`neha.shah@shivamcast.demo`, `vikram.desai@shivamcast.demo`, `priya.iyer@shivamcast.demo` (salespeople).

On first start the sample inbox (9 emails: RFQs, a minimal "10 units" enquiry, newsletter, vendor pitch,
an ambiguous message) is replayed through the pipeline. Reset anytime: Settings → Reset demo data.

## Modes

| Piece | Not configured (demo) | Configured |
|---|---|---|
| AI | Conservative rule engine, never invents values | Claude (`claude-opus-5-5`) with JSON-schema outputs; PDFs and images read natively |
| Gmail | Demo inbox + "Simulate incoming email" | OAuth 2.0, history-based sync, Pub/Sub push, threaded replies |
| Zoho CRM | Lead simulated and labelled | Leads API v8, dedupe by email, Owner from salesperson's Zoho user ID |

Turn **Demo mode** off in Settings for production so nothing is silently simulated.

## Layout

- `server.js` – HTTP API, auth (scrypt + HttpOnly session), SSE activity stream, scheduler
- `lib/pipeline.js` – ingest → classify → extract → route → CRM → drafts → approval/send; thread-reply merging
- `lib/ai.js` – Claude calls + rule-engine fallback
- `lib/attachments.js` – PDF/DOCX/XLSX/JPG/PNG extraction; CAD preserved and flagged for engineering review
- `lib/gmail.js`, `lib/zoho.js` – integrations
- `lib/seed.js` – placeholder salespeople, industries, routing rules, templates, required-fields checklist
- `public/` – SPA (vanilla JS)
- `data/db.json` – JSON store (swap for Postgres later; all access goes through `lib/store.js`)

## Guardrails

- AI never sends: every outbound email needs the assigned salesperson or an admin, a review checkbox and `confirm: true` server-side.
- Low classification / industry confidence → manual review queue; no lead or email until a human assigns it.
- Missing fields are marked Missing – no technical defaults are assumed.
- Duplicate Gmail message IDs are skipped; emails before the monitoring start date are ignored unless historical import is on.

## Design & Costing module

Switch modules at the top of the sidebar (**Sales & CRM | Design & Costing**). Logins (password `shivam123`):
`ketan.joshi@shivamcast.demo` (Design Engineer), `mehul.trivedi@shivamcast.demo` (Design Manager), plus admin and the salespeople.

Flow: legacy design PDF → text layer / OCR (tesseract + pdftoppm) → field mapping with page references → engineer verifies
Copy-Paste values → mapped into Engineering Data Entry → deterministic calculations (`lib/design/calc.js`) → Price Sheet →
BOM → approvals → **Ready for Sales Quotation** (workflow A1/A2) or, after a sales order is linked,
**Ready for Procurement / Production Handoff** (workflow B).

- Formulas were rebuilt from the COSTING MASTER workbook screenshots; 16/16 sample values reproduce (Design → Reports).
  Anything not covered is labelled "awaiting validation" until checked against the real .xlsx.
- Sample legacy PDFs: `samples/` (regenerate with `python3 samples/make_samples.py`). `legacy-EJA-14093*.pdf` replicate the real EJAnalysis v8.0 report Shivam Cast shared (same layout and values); the `-scan` versions are image-only to exercise OCR.
- Screenshots are accepted too (PNG/JPG/WEBP, several images = pages of one report). OCR's own text confidence is a quality gate: below 45% nothing is mapped (blurry screen-share captures of the real report score ~33%); 45–70% values are marked Low. Arithmetic checks (O.D. = I.D. + 2h, S3+S4 = S3 + S4, squirm = min(Psc, Psi)…) flag typical OCR digit errors. With an Anthropic API key, AI vision reads what OCR cannot – values stay unverified until an engineer accepts them.
- Extraction check against that report: `node test/extraction-14093.mjs` (text layer 54/54 fields, scan 51/54 – the rest flagged for the engineer).
- Exports: BOM to Excel and print/PDF, Price Sheet to print/PDF.
- Data model and table mapping: `docs/DESIGN-SCHEMA.md`.

## Production & Job Cards module

Third module in the sidebar switch (**Production**). Logins (password `shivam123`): `ramesh.iyer@shivamcast.demo`
(Production Manager), `sunil.verma@…` (Supervisor), `manoj.kumar@…` (Operator), `anita.desai@…` (Quality).

- The job card is a digital copy of Shivam Cast's **JOB CARD - EXPANSION BELLOW** format (header, special
  instructions, SR. / Part details / Process steps / Plan completion / Actual date / Remarks, section A raw materials,
  numbered sections with Accepted / Rework / Rejected conclusions, strike-through for rows that don't apply).
  Printing (`Print job card`, `Print blank`) reproduces that layout.
- Job cards are issued from a Design & Costing project released for production (approved SO, final drawing, QAP and
  BOM); materials and applicable components come from the BOM. Older orders can be imported with confirmed refs.
- Workflow: raw materials → part-wise manufacturing → assembly (blocked until components are complete, or an
  authorised override) → testing (each test explicitly Required / Not Required as per QAP) → finishing → production
  completed → handover to Quality (serial-number-wise unit list).
- Not yet received: job card sections 4–6 and the Inspection Report format – flagged in the app, nothing invented.

## Quality & Inspection module

Fourth module in the sidebar switch (**Quality**). Logins (password `shivam123`): `vikas.rao@shivamcast.demo`
(Quality Manager), `anita.desai@shivamcast.demo` (Inspector), `neelam.joshi@shivamcast.demo` (Management).

- PMI, Dimension and Overlay layouts (`lib/quality/formats.js`) are PLACEHOLDERS modelled on sample reports from another
  company – replace with Shivam Cast's own formats when received; In-Process and Final Testing are new configurable formats. Common fields are pre-filled from Sales / Design / Production records.
- Dimensional measurements are stored per serial number and component; the print paginates automatically
  (3 units per page per component) with page numbers, serial numbers in the header, and an optional serial selection.
- No dimensions, tolerances or acceptance criteria are built in – they are entered from the drawing / QAP. Pass/Fail is
  computed only when a tolerance such as ±0.5 or +1/−0.5 is entered.
- Reports: Draft → Awaiting Review → Approved (four-eyes) → Submitted; approved reports are locked, changes create a
  new revision and the previous one is preserved. Approving a report with failed items needs a recorded disposition.
- MTC register keeps the supplier's original document, verification by someone other than the uploader, one MTC ↔ many jobs.
- Customer document packages: missing / unapproved / unverified documents are listed; submission is recorded, never e-mailed.
- Traceability: Customer → SO → Job Card → Component → Serial No. → Inspection record → Report (Quality Reports → Traceability).
