# Handoff – where the project stands

Last updated 2026-12-02. Read this first when resuming. Run `npm test` before anything else (expect 50 passing).

## What exists

Seven modules in one Node app (`server.js`, no framework, JSON file store in `data/`), one sidebar switch:
Sales/CRM · Design & Costing · Production · Quality · Inventory & Procurement · Dispatch · Payment Tracking & Order Closure.
Each module = `lib/<module>/{model,service,routes,demo}.js` + `public/<module>.js`. Roles are checked on the server in each `routes.js`.

Demo logins (demo mode only): password `shivam123`, e.g. `admin@`, `kavita.shah@`, `alok.bhatt@`, `harish.agarwal@`, `meera.pillai@` … `@shivamcast.demo`.

## Done and committed (last commit: `58374a0`)

- All seven modules working end to end; `npm test` = Payments, Inventory, Dispatch suites (38) using a real server on a free port with a throwaway data folder (`test/helpers.mjs`).
- Finished-goods stock is a real Inventory ledger (`FG-<job>` materials); Dispatch reserves on request and issues once at shipment.
- Customer document package ZIP, Material Master Excel import, Payment module (19 reports, CSV + print/PDF).

## Done but NOT committed (working tree) – commit this first

Security hardening, all 50 tests pass (12 of them new, `test/security.test.mjs`):
`lib/security.js` (password policy, sessions stored hashed in `data/sessions.json`, 5-fail lockout, headers/CSP, `Secure` cookie in production), `server.js` (login/logout/`/healthz`/`/api/account/password`, `/api/users` admin API: create, role change, disable, reset, security log, last-admin protection), `lib/seed.js` (`seedProductionDb`), `lib/production/routes.js` (password policy on its user creation), `public/app.js` (demo-aware login, forced password change screen, **Users & Access** page).

Suggested commit message: "Add go-live security: password policy, persistent sessions, lockout, production mode, user administration".

`proposal/` (client pack, 5 files) is deliberately untracked – decide whether it belongs in this repo or somewhere private.

## Production mode (new)

`APP_MODE=production`, first start needs `ADMIN_EMAIL` + `ADMIN_PASSWORD` (policy-checked); builds an empty system with one administrator who must change the password at first sign-in; refuses a data folder containing demo data; demo reset disabled; generic error messages. Optional: `COMPANY_NAME`, `COMPANY_DOMAIN`, `SALES_INBOX`, `TRUST_PROXY=true` (behind a reverse proxy), `COOKIE_SECURE`, `SESSION_IDLE_HOURS`, `SESSION_MAX_HOURS`.

## Not done (in order I would do them)

1. **PostgreSQL storage + backups.** The JSON store (`lib/store.js`) is single-process and fine for a pilot, not for concurrent multi-user production. Every module already talks to `store.db`, so the swap is contained, but all service code assumes synchronous reads – plan carefully (e.g. keep the in-memory document model and persist it to a Postgres table; add nightly backup + restore script and a restore test).
2. **Deployment kit:** Dockerfile, compose with HTTPS reverse proxy (Caddy), `.env.production.example`, health check wiring, a step-by-step guide. `/healthz` already exists.
3. **README rewrite:** still describes four modules and "demo only". Needs all seven modules, production mode, tests, current known limitations. `docs/` has no Inventory/Dispatch/Payments notes.
4. **Gaps from the review** (real, deliberately cut): unit-of-measure conversion, supplier quotation comparison, approval-limit settings screen (limits exist in `lib/inventory/model.js` `DEFAULT_SETTINGS`, no UI), a delivery-exception resolution workflow in Dispatch, scheduling-conflict/calendar view, merging documents into one PDF, 7 of the 18 Dispatch reports + Excel export on them.
5. **Still manual by design:** E-Way Bill (no government portal), invoice numbers (never generated here), no email/WhatsApp is ever sent automatically.
6. Open items from the client are listed in `README.md` ("Open items from the client") – report formats, job-card sections 4–6, costing workbook.

## Things to know

- Restarting the dev server from a shell: `pgrep -f "node server.js"` also matches the shell running it – use `pgrep -f "^node server.js"`.
- `data/` is gitignored. To reseed demo data, move it aside (`mv data data.bak`) and restart.
- The Payments module keeps order value / PO / terms per sales order itself (the sales order has none); the design costing quote is shown as reference only.
- `lib/dispatch/demo.js` exports `clearJobForDispatch`, reused by the Payments demo seed.
