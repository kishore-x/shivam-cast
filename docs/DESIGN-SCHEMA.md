# Design & Costing – data model

The demo stores everything in `data/db.json` under `design` (same JSON store as the Sales module, written atomically).
Each collection maps 1:1 to the relational schema below, so the module can move to PostgreSQL / Supabase without API changes.

| Relational table | Where it lives today | Notes |
|---|---|---|
| users, roles | `db.users` (`role`: admin · design_engineer · design_manager · salesperson) | Permissions in `lib/design/model.js` → `PERMS`, enforced in `lib/design/routes.js` |
| design_projects | `design.projects[]` | `workflow` A1/A2/B, `status`, `statusHistory` |
| project_status_history | `project.statusHistory[]` | from → to, by, at, note |
| customer_inputs / customer_drawings | `project` header fields + `project.documents[type=customer_drawing|customer_spec]` | |
| legacy_pdf_documents | `design.files[kind=legacy_pdf]` + `project.pdfs[]` | original bytes kept under `data/design/files/<project>/` |
| pdf_extraction_jobs | `project.pdfs[]` (`status`, `method` text/ocr, `log`, `pages` = preserved raw text) | |
| pdf_extracted_fields | `project.pdfs[].fields` (value, confidence, page, method, snippet) | |
| engineering_field_definitions | `design.fieldDefs[]` | configurable Copy-Paste fields, PDF labels, mapping target |
| copy-paste values | `project.copyPaste{key}` (value, originalValue, status, confidence, source, history[]) | verified values never overwritten by re-extraction |
| engineering_data_entries / engineering_components | `project.dataEntry` (movements, bellows, balancing, components[]) | `src` records where each value came from |
| component_library | `design.components[]` | shape decides the weight formula |
| engineering_calculations / calculation_revisions | `project.calc` (+ `engine` version) and `project.snapshots[item=engineering]` | |
| material_rates | `design.materialRates[]` | |
| costing_sheets / costing_line_items | `project.costing` (lines, extras, overrides, result) | overrides carry reason, by, at |
| costing rules | `design.costRules[]` | ordered; % of raw material or of running total |
| costing_approvals / engineering_approvals | `project.approvals{extraction,engineering,costing,bom}` + `design.approvalsLog[]` | four-eyes rule, approve/reject/request changes |
| drawings / drawing_revisions / qap_documents / qap_revisions | `project.documents[]` (`type`, `number`, `rev`, `final`, `superseded`, `history`) | same number re-uploaded = new revision |
| bom_headers / bom_line_items / bom_revisions | `project.bom` + `project.snapshots[item=bom]` + `project.bom.corrections[]` | |
| sales_order_links | `project.salesOrderNo`, `salesOrderLinkedAt`; `project.enquiryId`, `leadId` link to the Sales module | |
| audit_logs | `design.audit[]` | every edit, extraction, approval, handoff |

## Calculation provenance
`lib/design/calc.js` holds every formula with the text shown in the UI. `VALIDATION_CASES` reproduce values read from the
COSTING MASTER workbook screenshots (Data Entry, Price Sheet, Bill of Material). Formulas not covered by a case are marked
**awaiting validation** in the app (flange discs, flat/angle flanges, bolts, nut sizes other than M24, BOM ply-length step).
