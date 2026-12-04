# Auto-deploy: how a push reaches production

| What changed in the push | What happens | Touches the VM? |
|---|---|---|
| `public/**`, `vercel.json`, `.vercelignore` | Vercel's own GitHub integration deploys it (Vercel skips builds when no frontend file changed - `ignoreCommand` in `vercel.json`) | **No** |
| `server.js`, `lib/**`, `scripts/**`, `Dockerfile`, `docker-compose.yml`, `deploy/**`, `package*.json` | VM deployer (below) | Yes |
| Docs / tests only | nothing | No |

Every push to `main` and every PR also runs `CI` (`npm test`). **The VM only deploys a commit whose `test` check passed.**

## Backend: pull-based deployer on the VM
`/usr/local/bin/shivam-deploy` (copy of `deploy/shivam-deploy.sh`) runs from a systemd timer every ~20 s:
1. `git fetch`; nothing new -> exit. Only frontend/docs changed -> exit, VM untouched.
2. Wait for GitHub's `test` check on that commit (fails -> not deployed).
3. Pre-deploy backup, tag the running image `shivam-cast:rollback`, `git reset --hard <new>`, build, **smoke-test the new image** (`test/image-smoke.mjs`: production boot, static UI, demo workspace with its sample files - the same script CI runs inside the built image), then `up -d`.
4. Health check `/healthz` (must be OK and stay OK 5 s). **Not healthy -> automatic rollback** to the previous image + commit, and that commit is never retried. Failure details: `/var/lib/shivam-deploy/last-failure.log`.

No inbound access is opened and no GitHub secret is needed for the backend. Typical cycle: ~20 s poll + ~20-40 s build + health check.

```bash
journalctl -u shivam-deploy -n 30 --no-pager      # what the deployer did
systemctl list-timers shivam-deploy.timer          # next run
sudo systemctl stop shivam-deploy.timer            # pause auto-deploy (emergency stop)
```
The deployed commit is in `/var/lib/shivam-deploy/deployed`. **Changing `deploy/shivam-deploy.sh` or the unit files does not update the VM by itself** (deliberate): re-install with
`sudo install -m755 deploy/shivam-deploy.sh /usr/local/bin/shivam-deploy && sudo cp deploy/shivam-deploy.{service,timer} /etc/systemd/system/ && sudo systemctl daemon-reload`.

## One-time setup the repository OWNER must do (collaborators cannot)
1. **Connect Vercel to the repo** (no tokens or secrets needed): the repo owner opens GitHub -> Settings -> Applications -> Vercel -> Configure and grants access to `shivam-cast`. Then, from the project folder: `vercel git connect https://github.com/kishore-x/shivam-cast` (or Vercel dashboard -> project -> Settings -> Git -> Connect).
2. **Branch protection on `main`** (Settings -> Branches): require a pull request, require the `test` status check, require review from Code Owners (`.github/CODEOWNERS`), block force pushes. Without this any collaborator push goes straight to production.
3. Settings -> Actions -> General: "Require approval for first-time contributors"; keep default `GITHUB_TOKEN` permissions read-only.

## Be aware
- Anyone who can merge to `main` can change what runs on the server (`Dockerfile`, compose file). That is why branch protection + CODEOWNERS matter on a public repo.
- The image also contains `public/`, so a frontend-only change leaves the VM's own copy of the UI stale until the next backend deploy. Users go through Vercel, so they see the new UI immediately.
