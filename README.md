# Shivam Cast Operations Platform

A modular operations system for **Shivam Cast Products**, a manufacturer of metallic expansion bellows and piping
expansion joints. It follows an order from the first customer email to the documents handed to the customer:

```
Sales enquiry ─► Design & Costing ─► Production / Job Card ─► Quality & Inspection ─► Customer documents
   (email → CRM)   (legacy PDF → cost → BOM)   (part-wise manufacturing)   (serial-wise reports, MTCs)
```

One Node.js application, four modules in one sidebar switch, one shared data store. It runs completely offline in
**demo mode** (no accounts or keys needed) and switches on Gmail, Zoho CRM and Claude when credentials are added.

> **Status:** working pilot / demo. It is not a hardened production system – see [Known limitations](#known-limitations).
> Anything that was not confirmed by Shivam Cast is labelled "awaiting validation" or "placeholder" in the app.

---

## Contents

1. [Quick start](#quick-start)
2. [Demo logins](#demo-logins)
3. [Modules](#modules)
4. [Configuration](#configuration)
5. [Architecture](#architecture)
6. [Roles and permissions](#roles-and-permissions)
7. [Business rules built in](#business-rules-built-in)
8. [Testing](#testing)
9. [Open items from the client](#open-items-from-the-client)
10. [Known limitations](#known-limitations)

---

## Quick start

**Requirements:** Node.js 20 or newer. Optional, for scanned-PDF / screenshot reading: `tesseract` and `pdftoppm`
(poppler), and Python 3 with OpenCV or Pillow for image enlargement (`brew install tesseract poppler` on macOS).

```bash
git clone https://github.com/kishore-x/shivam-cast.git
cd shivam-cast
npm install
cp .env.example .env     # optional – everything works without keys
npm start                # http://localhost:4485
```

On the first start the sample data is created: a demo inbox (9 emails) is run through the enquiry pipeline, design
projects, job cards and quality records are seeded from it. To start again from scratch, stop the server and delete
`data/db.json` and the `data/` sub-folders, or use **Settings → Reset demo data** as an administrator.

`npm run check` tests whichever integrations have credentials in `.env` (read-only – it creates and sends nothing).

## Demo logins

Password for every demo user: **`shivam123`**. All addresses end in `@shivamcast.demo`.

| Module | Login | Role |
|---|---|---|
| All | `admin` | Administrator |
| Sales & CRM | `arjun.rao`, `vikram.desai`, `rakesh.menon`, `priya.iyer`, `neha.shah`, `imran.shaikh`, `kavya.reddy` | Salesperson – one per industry vertical |
| Design & Costing | `ketan.joshi`, `pooja.nair` | Design Engineer |
| | `mehul.trivedi` | Design Manager |
| Production | `ramesh.iyer` | Production Manager |
| | `sunil.verma` | Production Supervisor |
| | `manoj.kumar` | Production Operator |
| Quality | `vikas.rao` | Quality Manager |
| | `anita.desai` | Quality Inspector |
| | `neelam.joshi` | Management (read-only) |

Change or remove these before any real use. All names, companies, heat numbers and measurements in the demo data are
fictional, except the structure of the sample documents described in [Modules](#modules).

---

## Modules

Switch modules with the **Sales | Design | Production | Quality** control at the top of the sidebar.

### 1. Sales enquiry automation and CRM

Email-to-CRM automation for the sales inbox.

- **Mailbox:** Gmail API with OAuth 2.0, history-based sync, optional Pub/Sub push, periodic sync as fallback;
  duplicate messages are skipped; mail before a configured start date is ignored unless historical import is on.
- **AI analysis:** classifies each email (new enquiry, quotation request, follow-up, vendor, spam…), extracts customer
  and technical fields with source, confidence and status (Available / Missing / Needs Verification), and identifies the
  industry vertical. Spam, newsletters, vendor pitches and internal mail never become leads. Low confidence goes to a
  manual-review queue.
- **Attachments:** PDF, DOCX, XLSX, JPG, PNG are stored and read; CAD files are preserved and flagged for engineering.
- **Routing:** seven industry verticals (Power & Energy, Oil & Gas, Steel & Cement, Chemical & Process, HVAC & Building
  Services, Marine & Shipbuilding, Water & Wastewater), each mapped to one salesperson. Rules, fallback person and
  unassigned queue are configurable. Nothing about people or verticals is hard-coded.
- **CRM:** built-in CRM (pipeline board, accounts, contacts, leads, follow-ups, activity log) – every routed enquiry
  creates or links a lead. Zoho CRM sync is an optional mirror.
- **Replies:** acknowledgement and technical-clarification drafts (the list of missing details comes from a configurable
  checklist). **Nothing is sent without a person's explicit approval.**
- **Also:** dashboard, in-app notifications, assignment history, automation log, email templates, mock-up "simulate
  incoming email", system architecture page.

### 2. Design & Costing

Replaces the Copy-Paste → Data Entry → Price Sheet → BOM spreadsheet workflow.

- **Legacy design PDF intake:** the output of the company's existing design software (EJAnalysis-style EJMA report) is
  read from its text layer; scanned PDFs go through OCR (tesseract). PNG/JPG/WEBP screenshots are accepted too.
  Fields are mapped with page and source-line references and a High / Medium / Low confidence; values never silently
  replace anything an engineer already verified. OCR text confidence is a quality gate (below 45% nothing is mapped).
  Deterministic arithmetic checks flag likely misreads (e.g. O.D. = I.D. + 2h, S3+S4 = S3 + S4). With an Anthropic API
  key, AI vision can read what OCR cannot – results stay unverified until an engineer accepts them.
- **Copy-Paste Data:** configurable field list; fields that the legacy software does not produce (tangent, extra one
  side, collar thickness, liner quantity, …) are manual. Full edit history.
- **Engineering Data Entry:** the sheet layout – input cells and calculated cells are visually distinct. Calculations
  are deterministic (`lib/design/calc.js`), with the formula text shown for every number.
- **Price Sheet:** material cost from calculated weights × rates, then a configurable build-up (labour, consumables,
  marketing, overhead, profit, packing, freight, tax…). Overrides need a reason and a Design Manager.
- **BOM, drawings and QAP:** BOM generation with corrections and revisions, Excel export and print; drawing/QAP records
  with revisions and approvals.
- **Approvals:** extraction, engineering data, costing, BOM, drawings, QAP – approver must differ from the submitter;
  approved data is locked; changes create a new revision.
- **Two workflows:** *A* (enquiry stage) ends at **Ready for Sales Quotation** and updates the CRM lead; *B* (after a
  sales order) ends at **Ready for Procurement / Production Handoff**. No quotation or purchasing is done here.
- **Validation:** formulas were rebuilt from screenshots of the company's COSTING MASTER workbook. 16 of 16 sample values
  reproduce (Design → Reports). Formulas not covered by a sample are labelled **awaiting validation**.

Data model and table mapping: [`docs/DESIGN-SCHEMA.md`](docs/DESIGN-SCHEMA.md).

### 3. Production & Job Cards

- **Job card format:** a digital copy of the company's *JOB CARD - EXPANSION BELLOW* sheet – header block, special
  instructions, SR. / Part details / Process steps / Plan completion / Actual date / Remarks, raw-material section A,
  numbered sections each closed by *Conclusion: Accepted / Rework / Rejected*, strike-through for rows that do not apply.
  **Print job card** and **Print blank** reproduce that layout.
- **Issue:** from a design project released for production (confirmed sales order, approved final drawing, QAP and BOM).
  Raw materials and applicable components come from the BOM. Older orders can be imported with confirmed references.
- **Flow:** raw materials → part-wise manufacturing (bellow, collar, weld end, lug…) → assembly → testing → finishing →
  production completed → handover to Quality with serial numbers.
- **Rules:** planned and actual dates are separate; a late step is flagged *Delayed* but never completed automatically;
  assembly is blocked until components are complete unless a Production Manager records an override with a reason; every
  test must be explicitly *Required* or *Not Required* (as per QAP); operators update only sections assigned to them;
  every change is kept in the job history.
- **Also:** dashboard, raw material planning, assembly overview, day/week production calendar, nine reports with CSV
  export, process-route configuration (components, steps, order, QC / approval flags, product routes).

### 4. Quality & Inspection

- **Reports:** Dimensional, PMI, Overlay (layouts are **placeholders** – see [open items](#open-items-from-the-client)),
  plus configurable In-Process Inspection and Final Testing reports. Job, customer, drawing, QAP, quantity and material
  are pre-filled from the other modules.
- **Serial-number-wise measurements:** every unit has its own record per component. Tolerance-based Pass/Fail is
  computed only when a tolerance is entered – **no dimensions, tolerances or acceptance criteria are built in**.
- **Multi-page print:** one PDF per report with automatic pagination, page numbers, serial numbers per page, optional
  selection of serial numbers.
- **Approval:** Draft → Awaiting Review → Approved → Submitted, reviewer ≠ inspector; approved reports are locked and
  changes create a new revision that keeps the old one; approving a report with failed items needs a recorded
  disposition; *Not Required* is distinct from Passed and Failed.
- **MTC register:** supplier certificates are stored as the original files, verified by someone other than the uploader,
  searchable, linkable to several jobs. Certificates are never generated by the system; PDF text suggestions need
  confirmation.
- **Customer document packages:** pick approved reports and verified MTCs for an order, see what is missing, approve
  internally, record the submission (no e-mail is sent automatically).
- **Traceability:** Customer → Sales Order → Job Card → Component → Serial No. → Inspection record → Report, plus
  registers (failed, rework, MTC availability, submissions) with CSV export.

---

## Configuration

All settings are optional; without them the system runs in demo mode. Copy `.env.example` to `.env`.

| Variable | Purpose |
|---|---|
| `PORT` | Port (default 4485) |
| `DATA_DIR` | Where the database and uploaded files are kept (default `./data`) |
| `ANTHROPIC_API_KEY` | Enables Claude for classification, extraction, drafting and screenshot vision. Without it a conservative rule engine is used |
| `CLAUDE_MODEL` | Model override (default `claude-opus-5-5`) |
| `AI_MODE=rules` | Force the rule engine even if a key is set |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Gmail OAuth 2.0 (scopes: `gmail.readonly`, `gmail.send`) |
| `GMAIL_PUBSUB_TOPIC` | Optional Gmail push notifications (Pub/Sub) |
| `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`, `ZOHO_DC`, `ZOHO_ORG_ID` | Zoho CRM Leads API (Self Client, scope `ZohoCRM.modules.leads.ALL`) |

| Piece | Not configured (demo) | Configured |
|---|---|---|
| AI | Rule engine, never invents values | Claude with schema-validated JSON output |
| Gmail | Demo inbox + "Simulate incoming email" | Live mailbox, threaded replies after approval |
| Zoho CRM | Built-in CRM only | Leads mirrored to Zoho, owner mapped per salesperson |

Turn **Demo mode** off in Settings for production so nothing is silently simulated.

## Architecture

Zero-framework Node.js (ES modules) with a vanilla-JS single-page front end. Dependencies: `@anthropic-ai/sdk`,
`mammoth` (DOCX), `xlsx` (Excel). No build step.

```
server.js                 HTTP server, auth (scrypt + HttpOnly session), SSE stream, scheduler, module routing
lib/store.js              JSON document store (atomic writes) – the only place that touches the file system DB
lib/pipeline.js …         Sales: ingest → classify → extract → route → CRM → drafts → approval
lib/ai.js, gmail.js, zoho.js, attachments.js, crm.js, seed.js
lib/design/               calc.js (deterministic engine + validation cases), pdf.js (text/OCR/vision extraction),
                          model.js, service.js, routes.js, demo.js
lib/production/           service.js (job card model, rules, handover), routes.js (API + print), demo.js
lib/quality/              formats.js (report formats), service.js, routes.js, print.js, demo.js
public/                   app.js (shell, router, Sales UI), design.js, production.js, quality.js, app.css
samples/                  sample legacy PDFs/screenshots (+ make_samples.py), used by demos and tests
test/                     extraction check against the legacy report
docs/DESIGN-SCHEMA.md     table-by-table mapping to a relational schema
```

Each module registers its routes under `/api/<module>/…` and its pages in the SPA. Records link across modules:
enquiry → CRM lead → design project → job card → quality workspace. The store keeps documents in `data/db.json`; every
collection maps to a relational table (see the schema doc), so moving to PostgreSQL does not change the API.

## Roles and permissions

Permissions are enforced on the server in each module's `routes.js` (the UI only hides buttons).

| Area | Who can do what |
|---|---|
| Sales | Admin configures routing, people, templates; salespeople act on their own enquiries; only the owner or an admin approves a customer email |
| Design | Engineers prepare data and costing; **Design Manager** approves, overrides rates, hands off; Sales users are read-only |
| Production | **Production Manager** issues cards, assigns, overrides, completes; Supervisor plans and updates; Operator updates assigned sections only |
| Quality | Inspector enters and submits; **Quality Manager** reviews, verifies MTCs, approves packages; Management is read-only |

Four-eyes rule everywhere it matters: the approver / verifier must be a different person from the submitter / uploader.

## Business rules built in

- AI never sends an external e-mail; every outbound message needs an explicit human approval.
- Missing information is marked **Missing** – no technical defaults, dimensions, tolerances or test values are assumed.
- Extracted values must be verified by an engineer; re-processing never overwrites verified values.
- Approved data is locked; changes create a new revision and previous revisions are preserved.
- Planned and actual dates are stored separately; nothing is completed automatically because a date has passed.
- Tests and activities that are not applicable are explicitly **Not Required** (never silently skipped).
- Supplier MTCs are original documents; the system never fabricates a certificate.
- Everything important is written to an audit log with user and timestamp.

## Testing

```bash
node test/extraction-14093.mjs      # legacy-report extraction: text layer 54/54, scanned 51/54 (rest flagged)
npm run check                       # live integration check (only for configured services)
```

The calculation engine carries its own validation cases (`lib/design/calc.js` → `VALIDATION_CASES`, shown in
Design → Reports). There is no automated UI test suite yet.

## Open items from the client

Items that were **not** provided, and are therefore placeholders or left empty instead of invented:

- **Quality report formats.** The PMI, Dimension and Overlay layouts in `lib/quality/formats.js` follow sample reports
  that belong to another company. Replace them with Shivam Cast's own formats (one file).
- **Job card sections 4, 5 and 6** were not visible in the shared screenshots – add them in Production → Process
  Configuration once confirmed.
- **Inspection Report format** (serial-wise dimensions per component) – the handover lists units and components without
  dimensions until it is supplied.
- **Costing workbook:** the original `.xlsx` for formula validation; formulas for flanges, flat/angle flanges, bolts,
  nut sizes other than M24 and the BOM ply-length step are marked *awaiting validation*. Material rates other than the
  sample ones are placeholders. Tax treatment and profit method are configurable but unconfirmed.
- **Original legacy-software PDF.** Blurry screen-share captures cannot be read; direct screenshots or the PDF can.

## Known limitations

- Single process with a JSON file store: fine for a pilot, not for concurrent multi-user production use. Move to
  PostgreSQL before real deployment.
- Sessions are held in memory (lost on restart); no HTTPS, rate limiting or password policy beyond the basics.
  Run it behind a reverse proxy with TLS if exposed.
- Demo users and passwords are public – replace them.
- OCR quality depends on the image; the arithmetic checks catch many but not all misreads, which is why every extracted
  value needs an engineer's verification.
- Out of scope by design: inventory, purchasing, dispatch, invoicing, accounting, quotation generation.
- AI vision for screenshots and AI-assisted MTC reading are implemented but untested against a live API key.

## Repository notes

The `samples/` folder contains sample documents used by the demo and tests, including screenshots and replicas of the
legacy design report supplied by Shivam Cast. Review them before sharing the repository more widely.
