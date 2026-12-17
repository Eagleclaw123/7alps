#!/usr/bin/env bash
#
# Deploys the latest main branch on the production server.
#
#   Run as the deploy user:  /var/www/7alps/deploy/deploy.sh
#
# The new frontend is built beside the live one and only swapped in once the
# build succeeds and the backend is healthy.

set -Eeuo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PM2_APP="7alps-backend"
BRANCH="main"
HEALTH_URL="http://127.0.0.1:3000/api/v1/products/public"

step() { printf '\n==> %s\n' "$*"; }
fail() { printf '\nDEPLOY FAILED: %s\n' "$*" >&2; exit 1; }

main() {
  trap 'fail "this command failed: $BASH_COMMAND"' ERR
  cd "$APP_DIR"

  [ "$(id -u)" -ne 0 ] || fail "do not run as root. Run 'su - deploy' first."
  [ -f backend/.env ] || fail "backend/.env is missing."
  [ -f frontend/.env.production ] || fail "frontend/.env.production is missing."
  [ "$(git rev-parse --abbrev-ref HEAD)" = "$BRANCH" ] || fail "not on the $BRANCH branch."
  [ -z "$(git status --porcelain --untracked-files=no)" ] \
    || fail "tracked files were edited on the server. Run 'git status' to see them."

  if [ "${DEPLOY_PULLED:-}" != "1" ]; then
    step "Pulling latest code"
    git pull --ff-only origin "$BRANCH"
    # Restart so the rest runs from the version of this script just pulled.
    DEPLOY_PULLED=1 exec bash "$APP_DIR/deploy/deploy.sh"
  fi

  step "Building frontend"
  cd "$APP_DIR/frontend"
  npm ci
  npm run build -- --outDir dist-next --emptyOutDir
  [ -f dist-next/index.html ] || fail "the build produced no index.html."

  step "Updating backend"
  cd "$APP_DIR/backend"
  npm ci --omit=dev
  mkdir -p logs
  pm2 startOrRestart ecosystem.config.js --env production
  pm2 save

  step "Checking backend"
  local healthy=""
  for _ in $(seq 1 15); do
    if curl -sf --max-time 5 -o /dev/null "$HEALTH_URL"; then healthy=1; break; fi
    sleep 2
  done
  if [ -z "$healthy" ]; then
    pm2 logs "$PM2_APP" --lines 30 --nostream || true
    fail "the backend is not responding. The old frontend is still in place."
  fi

  step "Publishing frontend"
  cd "$APP_DIR/frontend"
  rm -rf dist-previous
  if [ -d dist ]; then mv dist dist-previous; fi
  mv dist-next dist

  step "Deployed $(git log -1 --format='%h %s')"
}

main "$@"
