#!/usr/bin/env bash
# Pull-based backend deploy for the VM. Runs every ~20 s from a systemd timer (see deploy/shivam-deploy.timer).
#  - Looks at origin/main. If no BACKEND file changed since the last deploy (frontend/docs only) it does nothing at all.
#  - Deploys only commits whose GitHub "test" check passed.
#  - Backup -> build -> restart -> health check. If the new version is not healthy it rolls back to the previous
#    image + commit automatically and refuses to retry that commit.
# Installed to /usr/local/bin/shivam-deploy (a copy, so a deploy can never rewrite the script that is running).
set -uo pipefail
APP_DIR=${APP_DIR:-/opt/shivam-cast}
BRANCH=${BRANCH:-main}
REPO=${REPO:-kishore-x/shivam-cast}
STATE=${STATE_DIR:-/var/lib/shivam-deploy}
ENV_FILE=${ENV_FILE:-.env.production}
HEALTH_URL=${HEALTH_URL:-http://127.0.0.1:4485/healthz}
HEALTH_TIMEOUT=${HEALTH_TIMEOUT:-60}
REQUIRE_CI=${REQUIRE_CI:-true}
CI_CHECK=${CI_CHECK:-test}
CI_WAIT=${CI_WAIT:-600}
IMAGE=${IMAGE:-shivam-cast}
BACKEND_PATHS=(server.js lib scripts Dockerfile docker-compose.yml .dockerignore deploy package.json package-lock.json)
export DOCKER_BUILDKIT=0

mkdir -p "$STATE"
exec 9>"$STATE/lock"; flock -n 9 || exit 0
log() { echo "$(date -u +%FT%TZ) $*"; }
dc() { docker compose --env-file "$ENV_FILE" "$@"; }
cd "$APP_DIR" || exit 1

git fetch -q origin "$BRANCH" 2>/dev/null || { log "fetch failed (network?) - will retry"; exit 0; }
NEW=$(git rev-parse "origin/$BRANCH")
[ "$NEW" = "$(cat "$STATE/seen" 2>/dev/null)" ] && exit 0
DEPLOYED=$(cat "$STATE/deployed" 2>/dev/null || git rev-parse HEAD)

# Frontend / docs only -> leave the VM completely alone.
if git diff --quiet "$DEPLOYED" "$NEW" -- "${BACKEND_PATHS[@]}" 2>/dev/null; then
  log "${NEW:0:7}: no backend change (frontend/docs only) - VM untouched"; echo "$NEW" > "$STATE/seen"; exit 0
fi

# Cool-down after a CI wait that timed out (keeps us under GitHub's unauthenticated API limit).
if [ -f "$STATE/cooldown" ] && [ $(( $(date +%s) - $(stat -c %Y "$STATE/cooldown") )) -lt 240 ]; then exit 0; fi

if [ "$REQUIRE_CI" = true ]; then
  waited=0
  while :; do
    verdict=$(curl -fsS -m 15 -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/$REPO/commits/$NEW/check-runs?per_page=100" 2>/dev/null \
      | python3 -c "
import sys, json
try: runs = json.load(sys.stdin).get('check_runs', [])
except Exception: print('unknown'); sys.exit()
r = [x for x in runs if x['name'] == '$CI_CHECK']
if not r: print('pending')
elif r[0]['status'] != 'completed': print('pending')
else: print('pass' if r[0]['conclusion'] == 'success' else 'fail')" )
    case "$verdict" in
      pass) break ;;
      fail) log "${NEW:0:7}: CI failed - NOT deployed"; echo "$NEW" > "$STATE/seen"; exit 0 ;;
      *) if [ "$waited" -ge "$CI_WAIT" ]; then log "${NEW:0:7}: CI result not available after ${CI_WAIT}s - will retry later"; touch "$STATE/cooldown"; exit 0; fi
         sleep 10; waited=$((waited + 10)) ;;
    esac
  done
fi

START=$(date +%s)
log "${NEW:0:7}: deploying (was ${DEPLOYED:0:7})"
dc exec -T backup node scripts/backup.mjs --to /backups --keep 30 >/dev/null 2>&1 && log "pre-deploy backup ok" || log "pre-deploy backup skipped"
docker image inspect "$IMAGE:local" >/dev/null 2>&1 && docker tag "$IMAGE:local" "$IMAGE:rollback"
git reset -q --hard "$NEW"

healthy() {
  local i=0
  while [ "$i" -lt "$HEALTH_TIMEOUT" ]; do
    if curl -fsS -m 3 "$HEALTH_URL" >/dev/null 2>&1; then
      sleep 5   # must stay up: catches a crash right after boot
      curl -fsS -m 3 "$HEALTH_URL" >/dev/null 2>&1 && return 0
    fi
    sleep 1; i=$((i + 1))
  done
  return 1
}

# The freshly built image is smoke-tested BEFORE it replaces the running app (production mode, demo workspace, sample files, static UI).
smoke() { [ "${SMOKE:-true}" != true ] || docker run --rm -i "$IMAGE:local" node - < "$APP_DIR/test/image-smoke.mjs" >>"$STATE/build.log" 2>&1; }

if dc build app >"$STATE/build.log" 2>&1 && smoke && dc up -d --remove-orphans >>"$STATE/build.log" 2>&1 && healthy; then
  echo "$NEW" > "$STATE/deployed"; echo "$NEW" > "$STATE/seen"; rm -f "$STATE/cooldown"
  docker image prune -f >/dev/null 2>&1
  log "${NEW:0:7}: DEPLOYED OK in $(( $(date +%s) - START ))s"
  exit 0
fi

# ---- failed: roll back ----
log "${NEW:0:7}: NEW VERSION UNHEALTHY - rolling back to ${DEPLOYED:0:7}"
{ echo "commit $NEW failed at $(date -u +%FT%TZ)"; tail -n 30 "$STATE/build.log"; dc logs --tail=40 app 2>&1; } > "$STATE/last-failure.log"
git reset -q --hard "$DEPLOYED"
if docker image inspect "$IMAGE:rollback" >/dev/null 2>&1; then
  docker tag "$IMAGE:rollback" "$IMAGE:local"
  dc up -d --no-build --remove-orphans >>"$STATE/build.log" 2>&1
else
  log "no rollback image - rebuilding the previous commit"
  dc build app >>"$STATE/build.log" 2>&1 && dc up -d --remove-orphans >>"$STATE/build.log" 2>&1
fi
echo "$NEW" > "$STATE/seen"   # never retry the broken commit; the next push is a new commit
if healthy; then log "ROLLED BACK OK to ${DEPLOYED:0:7} in $(( $(date +%s) - START ))s (details: $STATE/last-failure.log)"
else log "CRITICAL: rollback is not healthy either - manual action needed"; fi
exit 1
