# Handoff – where the project stands

Read this first when resuming. Run `npm test` before anything else (expect 55 passing).

## What exists

Seven modules in one Node app (`server.js`, no framework, JSON file store in `data/`), one sidebar switch:
Sales/CRM · Design & Costing · Production · Quality · Inventory & Procurement · Dispatch · Payment Tracking & Order Closure.
Each module = `lib/<module>/{model,service,routes,demo}.js` + `public/<module>.js`. Roles are checked on the server in each `routes.js`.
`README.md` describes all of it (modules, configuration, production deployment, security, tests, limitations).

Demo logins (demo mode only): password `shivam123`, e.g. `admin@`, `kavita.shah@`, `alok.bhatt@`, `harish.agarwal@`, `meera.pillai@` … `@shivamcast.demo`.

## Done

- All seven modules end to end, 55 automated tests (`npm test`: Payments, Inventory, Dispatch, Security, Backup/Restore).
- Security: password policy, hashed persistent sessions, lockout, security log, headers/CSP, forced first-login password change, Users & Access page, production mode (empty system, one administrator, refuses demo data).
- Backups: `scripts/backup.mjs` / `restore.mjs`, round trip tested.
- Deployment kit written: `Dockerfile`, `docker-compose.yml` (app + Caddy HTTPS + daily backup), `deploy/Caddyfile`, `deploy/.env.production.example`.
- Dispatch exception resolution, Inventory approval limits screen (and the role chain is now actually enforced), per-material unit conversion, Material Master Excel import, customer-document ZIP.
- Proposal pack for the client (`proposal/`, untracked on purpose): plan, pitch deck, quotation, internal commercial study. Ownership decided: vendor keeps IP, client gets a perpetual licence, escrow/exclusivity optional.

## NOT verified – do these before a real go-live

1. **SSH access to `13.202.252.229`**: `shivam-cast-key.pem` is created, EIP `13.202.252.229` is attached, and `sg-0a4be03bd6c668709` is configured, but port 22 timed out from the current network. Add `shivam-cast-key` to `~/.ssh/authorized_keys` using the old key.
2. **The Docker image and compose stack have never been built or run** (no Docker daemon was available). Build and boot them on `13.202.252.229`, sign in, restart the container, and confirm data survives; confirm Caddy gets a certificate.
3. **A restore drill on the real server** (backup → restore into a spare folder → start the app on it).
4. **Vercel deployment**: `vercel.json` is ready (`outputDirectory: "public"`, rewrites `/api/(.*)` and `/healthz` to `https://13.202.252.229.sslip.io`). Run `vercel --prod` and test end-to-end login.
5. Replace the placeholders in the quotation (vendor name, GSTIN) and re-check the competitor / cloud prices the client may raise.

## Not built (deliberately cut; all listed in the README under Known limitations)

- PostgreSQL storage. The JSON store is single-process; every module reads `store.db`, so the swap is contained, but service code assumes synchronous reads. Needed for heavy concurrent use or multiple servers.
- Supplier quotation comparison; merging documents into one PDF; Dispatch calendar / scheduling-conflict view; the remaining Dispatch reports as dedicated exports; real E-Way Bill portal and accounting integrations (E-Way Bill and invoice numbers are manual by design).
- A browser-automation test suite (screens were checked by hand; the API is covered by tests).
- Open items from the client are in the README ("Open items from the client").

## Things to know

- Restarting the dev server from a shell: `pgrep -f "node server.js"` also matches the shell running it – use `pgrep -f "^node server.js"`.
- Do not run `npm ci --dry-run` here: it emptied `node_modules` once. Reinstall with `npm ci`.
- `data/` and `backups/` are gitignored. To reseed demo data, move `data/` aside and restart.
- The Payments module keeps order value / PO / terms per sales order itself (the sales order has none); the design costing quote is shown as reference only.
- `lib/dispatch/demo.js` exports `clearJobForDispatch`, reused by the Payments demo seed.
- Production mode env: `APP_MODE=production`, first start needs `ADMIN_EMAIL` + `ADMIN_PASSWORD`; optional `TRUST_PROXY=true`, `SESSION_IDLE_HOURS`, `SESSION_MAX_HOURS`.
