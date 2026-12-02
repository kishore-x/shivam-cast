# Shivam Cast Operations Platform

A modular operations system for **Shivam Cast Products**, a manufacturer of metallic expansion bellows and piping
expansion joints. It follows an order from the first customer email to the money in the bank:

```
Sales enquiry ─► Design & Costing ─► Production / Job Card ─► Quality & Inspection ─► Dispatch ─► Payments & Order Closure
  (email → CRM)    (legacy PDF → cost → BOM)   (part-wise manufacturing)    (serial-wise reports, MTCs)   (packing, challan,    (invoices, receipts,
                                                      ▲                                                    delivery)             ageing, closure)
                                                 Inventory & Procurement (material requests → PO → GRN → inspection → issue)
```

One Node.js application, seven modules in one sidebar switch, one shared data store. It runs completely offline in
**demo mode** (no accounts or keys needed) and switches on Gmail, Zoho CRM and Claude when credentials are added.
A separate **production mode** starts empty, with one administrator, and refuses to run on demo data.

> **Status:** all seven modules are built and covered by 55 automated tests. The data store is a JSON file, which suits a
> single-site team; see [Known limitations](#known-limitations) before a go-live. Anything not confirmed by Shivam Cast
> is labelled "awaiting validation" or "placeholder" in the app.

---

## Contents

1. [Quick start](#quick-start)
2. [Demo logins](#demo-logins)
3. [Modules](#modules)
4. [Configuration](#configuration)
5. [Production deployment](#production-deployment)
6. [Architecture](#architecture)
7. [Roles and permissions](#roles-and-permissions)
8. [Security](#security)
9. [Business rules built in](#business-rules-built-in)
10. [Testing](#testing)
11. [Open items from the client](#open-items-from-the-client)
12. [Known limitations](#known-limitations)

---

## Quick start

**Requirements:** Node.js 20 or newer. Optional, for scanned-PDF / screenshot reading: `tesseract` and `pdftoppm`
(poppler), and Python 3 with OpenCV or Pillow for image enlargement (`brew install tesseract poppler` on macOS).

```bash
git clone https://github.com/kishore-x/shivam-cast.git
cd shivam-cast
npm install
cp .env.example .env     # optional – everything works without keys
npm start                # http://localhost:4485  (demo mode)
npm test                 # 55 tests; each starts its own server and throwaway data folder
```

On the first start the sample data is created across **all seven modules**: a demo inbox (9 emails) is run through the
enquiry pipeline, and design projects, job cards, quality records, stock, purchase orders, dispatches, invoices and
payments are seeded from it – including one order taken all the way to "ready for closure". To start again from
scratch, stop the server and move `data/` aside, or use **Settings → Reset demo data** as an administrator.

## Demo logins

Demo mode only. Password for every demo user: **`shivam123`**. All addresses end in `@shivamcast.demo`.

| Module | Login | Role |
|---|---|---|
| All | `admin` | Administrator |
| Sales & CRM | `arjun.rao`, `vikram.desai`, `rakesh.menon`, `priya.iyer`, `neha.shah`, `imran.shaikh`, `kavya.reddy` | Salesperson – one per industry vertical |
| Design & Costing | `ketan.joshi`, `pooja.nair` / `mehul.trivedi` | Design Engineer / Design Manager |
| Production | `ramesh.iyer` / `sunil.verma` / `manoj.kumar` | Production Manager / Supervisor / Operator |
| Quality | `vikas.rao` / `anita.desai` / `neelam.joshi` | Quality Manager / Inspector / Management (read-only) |
| Inventory | `kavita.shah` / `rohan.mehta` / `suresh.patil` | Inventory Manager / Purchase Executive / Purchase Manager |
| Dispatch | `alok.bhatt` / `reena.kulkarni` / `faisal.khan` | Dispatch Manager / Executive / Packing Supervisor |
| Payments | `deepa.menon` / `harish.agarwal` / `sanjay.kapoor` / `meera.pillai` | Accounts Executive / Accounts Manager / Sales Manager / Closure Approver |

All names, companies, heat numbers, invoice numbers and amounts in the demo data are fictional, except the structure of
the sample documents described in [Modules](#modules). Demo accounts do not exist in production mode.

---

## Modules

Switch modules with the control at the top of the sidebar: **Sales, Design, Production, Quality, Inventory, Dispatch, Payments**.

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

### 5. Inventory & Procurement

Raw material from request to the shop floor, with a ledger you can reconcile.

- **Material Master** with batch / heat tracking policy, reorder points, per-material **unit conversions** (receive in
  sheets, stock in kg) and **bulk Excel import** (template provided; every row is checked and nothing is saved unless
  the whole file is clean). Suppliers.
- **Material Request → Purchase Requisition → Purchase Order**, each with an approval chain. The approver can never be the
  person who raised it, and **Approval Limits** (admin screen) decide which roles may approve which PO value band.
- **Goods Receipt** against a PO (partial receipts, several GRNs per PO) lands in **Quarantine**; **incoming inspection**
  moves each quantity to Available, Rejected or Hold. A PO never changes stock; only accepted quantity is issuable.
- **Reserve and issue** against a job card by batch and heat number (FIFO unless chosen), **returns** go back to quarantine
  and are re-inspected, scrap, stock transfers, and **adjustments** that need approval. Stock can never go negative.
- **Weighted-average valuation** over accepted stock; an append-only **stock ledger** whose per-bin balance always equals
  the sum of its entries; audit log; reports.
- **Finished goods** are a real ledger too (`FG-<job>`): Dispatch reserves against it and issues from it, never editing a balance.

### 6. Dispatch Management

Finished products from quality clearance to confirmed delivery.

- **Readiness** is read live from Production and Quality (nothing duplicated): only quantity that is manufactured and
  quality-cleared, minus what is already reserved or shipped, can be requested. Partial dispatch is supported.
- **Dispatch request → approval → packing (verified by a second person) → dispatch order** with planning, transporter and vehicle.
  A request reserves finished goods immediately, so two people can never claim the same units.
- **Delivery challan** and **packing list** (print / save as PDF). **E-Way Bill** is a manual record only – the system never
  claims a government portal integration.
- Goods cannot leave before the order is approved and a challan exists; stock is deducted **once**, at shipment.
- **Shipment tracking** (manual status timeline), **delivery confirmation** with delivered / damaged / short quantities. A
  discrepancy stays an open *Delivery Exception* until a manager records a **resolution** (replacement, credit, accepted,
  balance later, written off).
- **Customer document package**: choose approved Quality documents, the challan, packing list and MTC, approve, download as a
  ZIP, and record the submission.
- Transporters, history, reports, audit log.

### 7. Payment Tracking & Order Closure

Receivables and the formal end of a sales order. Not an accounting system: no ledger, bank reconciliation or GST filing.

- **Sales orders and customers are not copied.** An order is read from Design / Production, a customer from the CRM account.
  What nothing else holds – the order's confirmed value, customer PO and payment terms; the customer's GSTIN, billing address
  and credit terms – is recorded here. (The design costing quote is shown as a reference, never used as the order value.)
- **Invoice records** (manual, or from an uploaded PDF whose text is *suggested*, never applied). A record is "Issued" only when
  it carries the real invoice number and date from your billing system – nothing is numbered or issued here. Issued invoices are
  never edited: cancel with a reason, or raise a credit note / debit adjustment.
- **Payments**: recorded, then **verified by a different person** before they count. One payment can be split across invoices,
  several can pay one invoice, advances stay unallocated until someone applies them, duplicate references need a manager's
  reason, reversal restores every invoice it paid.
- **Outstanding is derived, never stored:** invoice + approved debits − approved credits − allocations of verified payments.
- **Receivables**, configurable **ageing** buckets, customer accounts with statements (Excel / CSV and print / PDF), payment
  **follow-ups** with promised dates and in-app reminders (nothing is sent to customers), credit notes and adjustments.
- **Order closure**: a checklist derived from Production, Quality, Dispatch and the records here. Production, quality, dispatch
  and delivery can never be waived; invoicing, payment, documents and disputes can, with a recorded reason and a Closure
  Approver's approval. Closed orders are read-only until reopened. Paying an invoice never closes an order.
- 19 reports with CSV and print / PDF; a neutral JSON export for a future accounting system.

---

## Configuration

| Variable | Purpose |
|---|---|
| `PORT` | Port (default 4485) |
| `DATA_DIR` | Where the database and uploaded files are kept (default `./data`) |
| `APP_MODE=production` | Production mode – see [Production deployment](#production-deployment) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | First production start only: the first administrator |
| `COMPANY_NAME`, `COMPANY_DOMAIN`, `SALES_INBOX` | Optional company details for a production first start |
| `TRUST_PROXY=true` | Behind a reverse proxy: take the client address from `X-Forwarded-For` |
| `COOKIE_SECURE` | Force the `Secure` cookie flag (default: on in production) |
| `SESSION_IDLE_HOURS`, `SESSION_MAX_HOURS` | Sign-out after inactivity (default 8) / absolute limit (default 12) |
| `BACKUP_DIR`, `BACKUP_KEEP` | Where `scripts/backup.mjs` writes, and how many backups it keeps (default 30) |
| `ANTHROPIC_API_KEY` | Enables Claude for classification, extraction, drafting and screenshot vision. Without it a conservative rule engine is used |
| `CLAUDE_MODEL` | Model override |
| `AI_MODE=rules` | Force the rule engine even if a key is set |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Gmail OAuth 2.0 (scopes: `gmail.readonly`, `gmail.send`) |
| `GMAIL_PUBSUB_TOPIC` | Optional Gmail push notifications (Pub/Sub) |
| `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`, `ZOHO_DC`, `ZOHO_ORG_ID` | Zoho CRM Leads API (Self Client) |

| Piece | Not configured | Configured |
|---|---|---|
| AI | Rule engine, never invents values | Claude with schema-validated JSON output |
| Gmail | Demo inbox + "Simulate incoming email" | Live mailbox, threaded replies after approval |
| Zoho CRM | Built-in CRM only | Leads mirrored to Zoho, owner mapped per salesperson |

## Production deployment

```bash
cp deploy/.env.production.example .env      # set DOMAIN, ADMIN_EMAIL, ADMIN_PASSWORD, integrations
docker compose up -d --build                # app + Caddy (automatic HTTPS) + daily backups into ./backups
```

1. Point a DNS record for `DOMAIN` at the server and open ports 80 and 443.
2. Sign in as `ADMIN_EMAIL` – you are made to choose a new password immediately. Then remove `ADMIN_PASSWORD` from `.env`.
3. Add everyone under **Users & Access**: each gets a temporary password and must change it at first sign-in.
4. In production mode there is no demo data, no demo account and no demo reset; the server refuses to start on a data folder that contains demo data.
5. **Backups:** the compose stack writes a verified, owner-only archive daily and keeps 30. By hand: `node scripts/backup.mjs`.
   **Restore** (stop the app first): `node scripts/restore.mjs backups/<file>.tar.gz --yes` – the current data is moved aside, never deleted. Copy backups off the server.
6. Health check: `GET /healthz`.

> The Dockerfile and compose stack were written but **not built or started** in the environment where this was developed
> (no container runtime was available). Run a trial deployment on a test server first. Without Docker: `APP_MODE=production
> ADMIN_EMAIL=… ADMIN_PASSWORD=… TRUST_PROXY=true node server.js` behind any TLS-terminating reverse proxy.

## Architecture

Zero-framework Node.js (ES modules) with a vanilla-JS single-page front end. Dependencies: `@anthropic-ai/sdk`, `mammoth`
(DOCX), `xlsx` (Excel). No build step.

```
server.js                 HTTP server, auth, security headers, SSE stream, scheduler, module routing
lib/store.js              JSON document store (atomic writes) – the only place that touches the file system DB
lib/security.js           password policy, hashed persistent sessions, lockout, headers
lib/pipeline.js …         Sales: ingest → classify → extract → route → CRM → drafts → approval
lib/design|production|quality|inventory|dispatch|payments/
                          model.js (roles, enums) · service.js (business rules) · routes.js (API) · demo.js (seed)
public/                   app.js (shell, router, Sales UI, Users & Access) + one file per module, app.css
scripts/                  backup.mjs, restore.mjs, check-integrations.js
test/                     *.test.mjs (node:test) + helpers.mjs; extraction check against the legacy report
deploy/, Dockerfile, docker-compose.yml     production kit
```

Each module registers its routes under `/api/<module>/…`. Records link across modules by key: enquiry → CRM lead → design
project → sales order → job card → quality workspace → dispatch order → invoice → closure. **Modules read each other and
never write into each other's records**; the only cross-module writes go through the owning module's own functions
(for example Dispatch issuing finished goods through Inventory's ledger). Every collection maps to a relational table, so
moving to PostgreSQL does not change the API.

## Roles and permissions

Enforced on the server in each module's `routes.js` (the UI only hides buttons). Roles: Administrator, Salesperson, Design
Engineer / Manager, Production Manager / Supervisor / Operator, Quality Inspector / Manager, Management, Inventory Manager,
Purchase Executive / Manager, Dispatch Manager / Executive, Packing Supervisor, Accounts Executive / Manager, Sales Manager,
Closure Approver. Each module's permission matrix is in its `model.js`.

**Four-eyes rule** wherever it matters: the approver / verifier is never the person who raised or recorded it – PR, PO, stock
adjustment, dispatch request, packing verification, payment verification, credit note, order closure, MTC verification,
quality approvals. Salespeople see only their own customers' financial records.

## Security

- Passwords: at least 10 characters with letters and numbers, not on a common-password list, not containing the email name.
  Every route that creates or changes an account applies the same policy. Stored with scrypt.
- New and reset passwords are temporary; the person must choose their own at first sign-in, and nothing else works until they do.
- Sessions are `HttpOnly`, `SameSite=Lax`, `Secure` in production, expire after inactivity and absolutely, survive a restart,
  and are stored only as hashes. Changing a password, disabling a user or resetting a password signs the other sessions out.
- Five failed sign-ins for one account (or 20 from one address) lock sign-in for 15 minutes; wrong user and wrong password
  give the same answer. Sign-ins, failures, lockouts and account changes are in the security log (Users & Access).
- Security headers including a same-origin content-security policy; production error messages never expose internals.
- The only administrator cannot be demoted, disabled or locked out by another change.

## Business rules built in

- AI never sends an external e-mail; every outbound message needs an explicit human approval.
- Missing information is marked **Missing** – no technical defaults, dimensions, tolerances or test values are assumed.
- Extracted values must be verified by an engineer; re-processing never overwrites verified values.
- Approved data is locked; changes create a new revision and previous revisions are preserved.
- Planned and actual dates are stored separately; nothing is completed automatically because a date has passed.
- Tests and activities that are not applicable are explicitly **Not Required** (never silently skipped).
- Supplier MTCs are original documents; the system never fabricates a certificate.
- Stock moves only through the ledger; a purchase order never changes stock; rejected, held and quarantined material is never issuable.
- Finished goods are reserved when dispatch is requested and issued once at shipment; nothing is dispatched that is not made and quality-cleared.
- Issued invoices are never edited; only verified payments reduce outstanding; no invoice number is ever generated here.
- An order is closed only by an approver, never because it was paid, and production, quality and delivery cannot be waived.
- Everything important is written to an audit log with user and timestamp.

## Testing

```bash
npm test                            # 55 tests: Payments, Inventory, Dispatch, Security, Backup/Restore
node test/extraction-14093.mjs      # legacy-report extraction: text layer 54/54, scanned 51/54 (rest flagged)
npm run check                       # live integration check (only for configured services)
```

The suites drive the real HTTP API against a fresh server and data folder, including role checks, concurrent dispatch
requests, the ledger reconciling, approval limits, lockout, and production mode refusing demo data. The calculation engine
carries its own validation cases (Design → Reports). There is no browser-automation suite; screens were checked by hand.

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

- **Storage:** a JSON file store inside one process. Fine for one site and a small team; move to PostgreSQL before heavy
  concurrent use or multiple servers. Backups and restore are provided and tested.
- **Not tested in a container:** the Docker image and compose stack have not been built here – trial them first.
- **E-Way Bill** is recorded by hand; there is no government portal integration. **No invoice is generated** by the system –
  invoices are recorded from the billing system. **No accounting integration** beyond a neutral JSON export.
- **Dispatch:** documents are not merged into one PDF (they download as a ZIP); no calendar view or scheduling-conflict
  detection; some of the specified reports are covered by on-screen views rather than dedicated exports.
- **Inventory:** no supplier quotation comparison; no multi-warehouse bin addressing beyond a location per bin.
- **Payments:** reminders are in-app only; reading invoice PDFs needs a text layer (scans are not read).
- OCR quality depends on the image; the arithmetic checks catch many but not all misreads, which is why every extracted
  value needs an engineer's verification. AI vision for screenshots and MTC reading is implemented but untested against a live key.
- Out of scope by design: accounting / general ledger, bank reconciliation, GST filing, payroll, GPS tracking.

## Repository notes

The `samples/` folder contains sample documents used by the demo and tests, including screenshots and replicas of the
legacy design report supplied by Shivam Cast. This repository may be public: review `samples/` and the demo data before
sharing it more widely. The demo password is public by design and only exists in demo mode.
