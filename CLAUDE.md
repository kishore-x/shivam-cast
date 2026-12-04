# CLAUDE.md

## Project Overview
Shivam Cast Operations Platform (ERP) — a zero-framework Node.js (20+) application with a JSON file store (`data/`) and static frontend (`public/`).
Seven modules in one app: Sales/CRM, Design & Costing, Production, Quality, Inventory & Procurement, Dispatch, Payment Tracking & Order Closure.

## How to Run & Test
- `npm start` — starts the server on `http://localhost:4485` in demo mode.
- `npm test` — runs `node --test test/*.test.mjs` (64 tests; each starts its own server and throwaway data folder).

## Architecture & Per-Module Pattern
- Entry point: `server.js`
- Static frontend: `public/` (hash-based SPA routing)
- Each module follows: `lib/<module>/{model,service,routes,demo}.js` + `public/<module>.js`
- Role-based access control is enforced on the server in each `routes.js`.

## Demo workspace (admin feature)
Settings -> "Demo workspace" switch (`POST /api/demo/workspace {on, rebuild}`, admin only). Fills all 7 modules with sample data for sales demos using a SEPARATE dataset (`data/demo-db.json`); the real `db.json` is never read or written while it is on. Global switch: everyone sees the demo and a banner until it is switched off; a restart returns to real data. Demo staff accounts get unusable passwords (the admin enters as themselves); account/users/gmail/settings writes are blocked inside it; Zoho is never called from it. Code: `lib/store.js` (`enterDemo/adoptDemo/leaveDemo`), `setDemoWorkspace` in `server.js`, test `test/demo-workspace.test.mjs`.

## Latency tracker (admin only)
`lib/latency.js`, hooked in `server.js` (`LAT.track` on every `/api` request) and `public/app.js` (`api()` / `router()`). Adds `x-db-ms` + `Server-Timing` to API responses (handler time); the browser sends `x-call/x-region/x-sent`, then attaches its measured round trip to its NEXT request as `x-prev="id:ms"` and page render times as `x-page` (no extra requests). Rows live in memory (cap 20k calls / 5k pages, pruned every 500) and are appended in batches to `data/latency.ndjson` - NOT in `db.json`. Stores only the normalised route (`GET dispatch/requests/:id`), never params/bodies/ids. Admin screen `#/latency` (auto-refresh 15 s) + `GET /api/latency/csv?type=calls|pages`; admin-only on the server. Overhead measured at about 5 microseconds per call (`test/latency.test.mjs`). Env: `LATENCY_MAX_CALLS`, `LATENCY_MAX_PAGES`.

## CI / auto-deploy (see `deploy/DEPLOY.md`)
- `.github/workflows/ci.yml`: `npm test` on every push/PR. Frontend: Vercel's GitHub integration (no secrets); `ignoreCommand` in `vercel.json` skips builds unless public/** changed. Until the repo owner grants the Vercel GitHub app access to the repo, deploy the frontend by hand with `vercel deploy --prod`. Backend: `deploy/shivam-deploy.sh` installed on the VM as `/usr/local/bin/shivam-deploy` + systemd timer (20 s poll): deploys only when backend files changed AND the `test` check passed; backup, build, health check, **automatic rollback**. State in `/var/lib/shivam-deploy/`; logs `journalctl -u shivam-deploy`.
- `test/image-smoke.mjs` tests the BUILT IMAGE (production boot, static UI, demo workspace + sample PDFs). CI runs it inside the freshly built Docker image and the VM deployer runs it on the new image before swapping the container. Lesson: `npm test` runs from the repo and cannot see files missing from the image (the demo workspace once failed live for lack of `samples/`). Anything the app reads at runtime must be COPY'd in the Dockerfile and not excluded by `.dockerignore`.
- Editing the deploy script/units needs a manual re-install on the VM (command in `deploy/DEPLOY.md`).
- Owner-only still to do: let the Vercel GitHub app access the repo (then `vercel git connect`), branch protection on main (require PR + `test` check + code owners).

## Rules
- **Route guard**: Use `&& !r1` when guarding sub-action routes in `routes.js`.
- **Process check**: Use `pgrep -f "^node server.js"` (not `pgrep -f "node server.js"`, which matches the shell).
- **npm ci**: Never run `npm ci --dry-run` (it emptied `node_modules` once). Reinstall with `npm ci`.
- **AWS**: Use ONLY profile `acct1` (account `704932818996`), region `ap-south-1` (Mumbai). Never use `acct2`.
- **Secrets**: Never commit `*.pem`, `.env*`, `data/`, or `backups/`.

## Deployment State
- **EC2 Instance**: `i-00e071955206c0da3` (`t3.small`, Amazon Linux 2023, `ami-0aa274f398ee3f123`, `Name=shivam-cast-prod`)
- **Elastic IP**: `13.202.252.229` (`eipalloc-0001fa353f892b760`)
- **Hostname**: `13.202.252.229.sslip.io`
- **Security Group**: `sg-0a4be03bd6c668709` (port 22 restricted to `157.50.0.87/32` and `157.50.6.243/32`; ports 80 & 443 open to `0.0.0.0/0`; port 4485 closed)
- **Key Pair**: `shivam-cast-key` (`shivam-cast-key.pem` locally, `chmod 400`)
- **Vercel URL**: `https://shivam-cast.vercel.app`
- **Verified**: `npm test` (55/55 passing); EC2 instance running & 2/2 status checks passed; SSH access via `shivam-cast-key.pem`; Docker Compose stack (`app`, `caddy`, `backup`) built and running on VM; Caddy HTTPS cert valid for `13.202.252.229.sslip.io`; `/healthz` returns `{"ok":true,"mode":"production"}` both directly and via Vercel; stack restart verified; backup & restore drill passed (`/tmp/restore-test` booted on port 4486 and answered `/healthz`); end-to-end `/api/login` via `https://shivam-cast.vercel.app` returned `200`, `Set-Cookie` (`HttpOnly; SameSite=Lax; Secure`), and `mustChangePassword: true`.
- **Not yet verified**: None for deployment; open items from the client remain in `README.md`.

- **Fixed 2026-12-04**: daily backup container was failing (root-owned `/backups` volume vs non-root `node` user) and Caddy/backup healthchecks were wrong. `/backups` now owned by `node` in the image; volume `shivam-cast_shivam-backups` chowned to 1000 on the VM; Caddy checks the admin API; backup healthcheck disabled. All 3 containers verified healthy and a backup written. Docker is enabled at boot and containers use `restart: unless-stopped`.
- **Redeploy**: `ssh -i shivam-cast-key.pem ec2-user@13.202.252.229`, then `cd /opt/shivam-cast && git pull && DOCKER_BUILDKIT=0 docker compose --env-file .env.production up -d --build`.

## Next Steps
1. Sign in at `https://shivam-cast.vercel.app` with `admin@cfai.com` (password in `/opt/shivam-cast/.env.production` on the VM) and change the temporary password.
2. Delete the old EC2 key pair `mumbai-test-20261128` once no longer needed.
3. Address client open items in `README.md` before final go-live.

