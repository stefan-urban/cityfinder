#!/usr/bin/env bash
# Runs on the server after GitHub Actions uploaded a new version
# (see .github/workflows/deploy.yml). Needs no sudo.
#
# Deploy folder (the folder this script is uploaded to):
#   site/        the static game, uploaded by the workflow (= DEPLOY_PATH)
#   relay/       the multiplayer relay (server/ in the repo), uploaded by the workflow
#   deploy.sh    this script, uploaded by the workflow
#   deploy.env   server-specific settings, created once by hand, never overwritten:
#                  WEBROOT=/var/www/cityfinder                 folder nginx serves
#                  RELAY_PORT=8090                             relay port on 127.0.0.1
#                  ALLOWED_ORIGINS=https://cityfinder.example  page origins the relay accepts
set -euo pipefail

BASE="$(cd "$(dirname "$0")" && pwd)"
[ -f "$BASE/deploy.env" ] || { echo "::error::$BASE/deploy.env is missing (see the comment in deploy.sh)"; exit 1; }
set -a
. "$BASE/deploy.env"
set +a

: "${WEBROOT:?WEBROOT is not set in deploy.env}"
case "$WEBROOT" in
  /|/home|/home/*/|/var|/var/www) echo "::error::WEBROOT looks wrong: $WEBROOT"; exit 1 ;;
  /*) ;;
  *) echo "::error::WEBROOT must be an absolute path"; exit 1 ;;
esac

# Never publish an incomplete upload over the live site.
for f in index.html css/style.css js/app.js data/cities.js data/world.js; do
  [ -s "$BASE/site/$f" ] || { echo "::error::site/$f is missing, refusing to deploy"; exit 1; }
done

# 1. Relay first, so new pages never talk to an old relay. `up --build` reuses
#    the cached image when nothing changed, and only then leaves the running
#    container (and its games) alone.
if [ -f "$BASE/relay/compose.yaml" ]; then
  echo "==> Relay"
  (cd "$BASE/relay" && docker compose up -d --build --remove-orphans)
  port="${RELAY_PORT:-8090}"
  for i in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:$port/healthz" >/dev/null 2>&1; then
      echo "relay is healthy on 127.0.0.1:$port"
      break
    fi
    if [ "$i" -eq 30 ]; then
      echo "::error::relay did not become healthy"
      docker logs --tail 50 cityfinder-relay || true
      exit 1
    fi
    sleep 1
  done
else
  echo "==> No relay in this version, skipping"
fi

# 2. Static site.
echo "==> Site -> $WEBROOT"
rsync -a --delete --checksum "$BASE/site/" "$WEBROOT/"
echo "==> Done"
