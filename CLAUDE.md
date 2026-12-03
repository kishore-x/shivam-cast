# CLAUDE.md

## Project Overview
Shivam Cast Operations Platform (ERP) — a zero-framework Node.js (20+) application with a JSON file store (`data/`) and static frontend (`public/`).
Seven modules in one app: Sales/CRM, Design & Costing, Production, Quality, Inventory & Procurement, Dispatch, Payment Tracking & Order Closure.

## How to Run & Test
- `npm start` — starts the server on `http://localhost:4485` in demo mode.
- `npm test` — runs `node --test test/*.test.mjs` (55 tests; each starts its own server and throwaway data folder).

## Architecture & Per-Module Pattern
- Entry point: `server.js`
- Static frontend: `public/` (hash-based SPA routing)
- Each module follows: `lib/<module>/{model,service,routes,demo}.js` + `public/<module>.js`
- Role-based access control is enforced on the server in each `routes.js`.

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
- **Security Group**: `sg-0a4be03bd6c668709` (port 22 restricted to `157.50.0.87/32`; ports 80 & 443 open to `0.0.0.0/0`; port 4485 closed)
- **Key Pair**: `shivam-cast-key` (`shivam-cast-key.pem` locally, `chmod 400`)
- **Verified**: `npm test` (55/55 passing); EC2 instance running & 2/2 status checks passed; `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `vercel.json` updated.
- **Not yet verified**: SSH access to VM (port 22 timed out from current network); Docker build/run on VM; Caddy HTTPS cert; restore drill on VM; Vercel deployment & end-to-end login.

## Next Steps
1. Add `shivam-cast-key.pem` public key to `~/.ssh/authorized_keys` on `13.202.252.229` using the old key, then verify `ssh -i shivam-cast-key.pem ec2-user@13.202.252.229 'echo ok'`.
2. Deploy Docker Compose stack on VM (`/opt/shivam-cast`), create `.env.production`, verify `/healthz`, Caddy HTTPS, restart persistence, and backup/restore drill.
3. Deploy `public/` to Vercel (`vercel --prod`) and test end-to-end login through the Vercel URL.
