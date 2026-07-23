#!/usr/bin/env bash
#
# Local development stack wrapper.
#
# Resolves the repository root itself, so it works no matter which directory it
# is invoked from, and fails with an actionable message when Docker isn't ready
# (rather than a confusing compose/socket error).
#
# Usage: tools/stack.sh {up|down|logs|ps|reset}
#
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/infra/docker/docker-compose.yml"

if ! command -v docker >/dev/null 2>&1; then
  echo "error: 'docker' is not installed or not on PATH." >&2
  echo "       Install Docker Desktop: https://docs.docker.com/desktop/" >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "error: the Docker daemon is not running." >&2
  case "$(uname -s)" in
    Darwin) echo "       Start it with:  open -a Docker    (then wait ~30s)" >&2 ;;
    Linux)  echo "       Start it with:  sudo systemctl start docker" >&2 ;;
    *)      echo "       Start Docker, then re-run this command." >&2 ;;
  esac
  exit 1
fi

if [[ ! -f "$COMPOSE_FILE" ]]; then
  echo "error: compose file not found at $COMPOSE_FILE" >&2
  exit 1
fi

ACTION="${1:-up}"
shift || true

case "$ACTION" in
  up)
    docker compose -f "$COMPOSE_FILE" up -d "$@"
    echo ""
    echo "Local stack is up:"
    echo "  Postgres  localhost:5432  (smartcat/smartcat, db: smartcatalogue)"
    echo "  Redis     localhost:6379"
    echo "  MinIO     localhost:9000  (console http://localhost:9001, minioadmin/minioadmin)"
    echo "  Mailhog   localhost:1025  (UI http://localhost:8025)"
    ;;
  down)
    docker compose -f "$COMPOSE_FILE" down "$@"
    ;;
  logs)
    docker compose -f "$COMPOSE_FILE" logs -f "$@"
    ;;
  ps)
    docker compose -f "$COMPOSE_FILE" ps "$@"
    ;;
  reset)
    # Destroys local volumes — development data only.
    docker compose -f "$COMPOSE_FILE" down -v "$@"
    rm -rf "$REPO_ROOT/infra/docker/.data"
    echo "Local stack reset (volumes and .data removed)."
    ;;
  *)
    echo "usage: tools/stack.sh {up|down|logs|ps|reset}" >&2
    exit 2
    ;;
esac
