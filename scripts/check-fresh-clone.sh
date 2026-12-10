#!/usr/bin/env bash
# Check committed HEAD (or an explicit repository URL) without local node_modules/.env.
# Usage: scripts/check-fresh-clone.sh [repository-url] [git-ref]
set -Eeuo pipefail

repo_source="${1:-$(git rev-parse --show-toplevel)}"
git_ref="${2:-HEAD}"
check_dir="$(mktemp -d "${TMPDIR:-/tmp}/mosir-fresh.XXXXXX")"
compose_project="mosir-fresh-$$"
export MOSIR_HTTP_PORT="${MOSIR_HTTP_PORT:-3000}"

cleanup() {
  result=$?
  trap - EXIT
  if [[ -f "$check_dir/repo/docker-compose.yml" ]]; then
    if [[ "$result" -ne 0 ]]; then
      docker compose -p "$compose_project" -f "$check_dir/repo/docker-compose.yml" logs --no-color --tail=100 || true
    fi
    docker compose -p "$compose_project" -f "$check_dir/repo/docker-compose.yml" down -v --remove-orphans || true
  fi
  rm -rf "$check_dir"
  exit "$result"
}
trap cleanup EXIT

git clone --no-local "$repo_source" "$check_dir/repo"
cd "$check_dir/repo"
git checkout --detach "$git_ref"
docker compose -p "$compose_project" up --build -d
docker compose -p "$compose_project" up --wait --wait-timeout 120 web worker
curl --fail --silent --show-error "http://localhost:$MOSIR_HTTP_PORT/" -o "$check_dir/home.html"
curl --fail --silent --show-error "http://localhost:$MOSIR_HTTP_PORT/api/v1/dev/clock" -o "$check_dir/clock.json"
# Check that the dev clock is present and the seed's demo date is active.
docker compose -p "$compose_project" exec -T web node -e '
  fetch("http://127.0.0.1:3000/api/v1/dev/clock").then(async r => {
    if (!r.ok) throw new Error(`Clock HTTP ${r.status}`);
    const body = await r.json();
    if (!body.now?.startsWith("2026-12-15T16:")) throw new Error("Demo clock was not seeded");
  }).catch(error => { console.error(error); process.exitCode = 1; });
'
printf 'Fresh-clone Docker check passed (web + worker + seeded Postgres).\n'
