#!/usr/bin/env bash
# The Playwright suite's own Nook installation, separate from development in
# every part: its own Postgres, Redis, MinIO, registry and Dex (compose
# project nook-e2e), control plane, worker agent and gateway, CA, secrets,
# ports, firewall chain and Docker networks. All of it lives in .nook-e2e/
# and is created for a run and removed after it. It reads nothing from .env.
#
#   stack.sh up                start the services, the control plane, the gateway
#   stack.sh agent <file>      join with the `nook-agent join ...` command in
#                              <file> (mode 0600, deleted after use) and run it
#   stack.sh down              stop and remove everything; only logs stay
#
# Playwright's global setup and teardown call it; see e2e/README.md.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$root"
state="$root/.nook-e2e"
envfile="$state/env"
compose=(docker compose -p nook-e2e --env-file "$envfile"
  -f deploy/compose/docker-compose.dev.yml -f deploy/compose/docker-compose.e2e.yml)

# Creates .nook-e2e/env: the development template with fresh secrets and
# this installation's own ports, addresses and paths.
write_env() {
  go run ./tools/devenv --out "$envfile" >/dev/null
  set_var() { sed -i "s|^$1=.*|$1=$2|" "$envfile"; }
  set_var POSTGRES_PORT 5533
  set_var REDIS_PORT 6479
  set_var MINIO_API_PORT 9200
  set_var MINIO_CONSOLE_PORT 9201
  set_var REGISTRY_PORT 5100
  set_var DEX_PORT 5656
  set_var MAILPIT_SMTP_PORT 1125
  set_var MAILPIT_UI_PORT 8125
  set_var GATEWAY_PORT 8190
  set_var NOOK_HTTP_ADDR 127.0.0.1:8180
  set_var NOOK_PUBLIC_URL http://localhost:8180
  set_var NOOK_GRPC_ADDR 127.0.0.1:9543
  set_var NOOK_GRPC_PUBLIC_ADDR 127.0.0.1:9543
  set_var NOOK_PKI_CA_PATH "$state/pki/ca.pem"
  set_var NOOK_SECRETS_KEY_FILE "$state/secrets.key"
  set_var NOOK_APPDB_S3_ENDPOINT http://172.31.251.11:9000
  set_var NOOK_GATEWAY_CONTROL_PLANE_URL http://127.0.0.1:8180
  set_var NOOK_GATEWAY_OPS_ADDR 127.0.0.1:9192
  set_var NOOK_AGENT_STATE_DIR "$state/agent"
  set_var NOOK_AGENT_HEALTH_ADDR 127.0.0.1:9111
  set_var NOOK_AGENT_BUILD_HOSTS registry=172.31.251.10
  set_var NOOK_AGENT_BUILD_EGRESS_ALLOW 172.31.251.10
  set_var NOOK_AGENT_DB_EGRESS_ALLOW 172.31.251.11
  set_var NOOK_AGENT_DB_PORT 5441
  cat >>"$envfile" <<VARS
NOOK_AGENT_FIREWALL_CHAIN=NOOKE2E
NOOK_AGENT_APP_BRIDGE_PREFIX=nke2e
NOOK_AGENT_BUILD_NETWORK=nook-e2e-builds
NOOK_AGENT_DB_NETWORK=nook-e2e-db
VARS
}

load_env() {
  set -a
  # shellcheck disable=SC1090
  source "$envfile"
  set +a
}

# start NAME CMD...: runs CMD in the background, logging to .nook-e2e/NAME.log.
start() {
  local name="$1"
  shift
  nohup "$@" >"$state/$name.log" 2>&1 &
  echo $! >"$state/$name.pid"
}

# wait_for URL NAME: polls URL until it answers 2xx, for up to two minutes.
wait_for() {
  local deadline=$((SECONDS + 120))
  until curl -fs -o /dev/null "$1"; do
    if ((SECONDS > deadline)); then
      echo "$2 did not become ready; the last lines of .nook-e2e/$2.log:" >&2
      tail -n 40 "$state/$2.log" >&2
      exit 1
    fi
    sleep 1
  done
}

up() {
  for bin in nook-server nook-agent nook-gateway nook; do
    [[ -x "bin/$bin" ]] || { echo "bin/$bin is missing: run make build" >&2; exit 1; }
  done
  # Whatever an interrupted run left behind goes first.
  down
  mkdir -p -m 0700 "$state"
  write_env
  # Before loading the settings, which name the key file.
  bin/nook-server secrets init --out "$state/secrets.key" >/dev/null
  load_env
  bin/nook-server registry-cert --out "$state/registry" --names registry,localhost,127.0.0.1 >/dev/null
  "${compose[@]}" up --detach --wait --wait-timeout 180 --quiet-pull 2>"$state/compose.log" ||
    { cat "$state/compose.log" >&2; exit 1; }
  start server bin/nook-server
  wait_for http://127.0.0.1:8180/readyz server
  start gateway bin/nook-gateway
  wait_for http://127.0.0.1:9192/readyz gateway
}

agent() {
  local file="$1"
  load_env
  local cmd
  cmd="$(cat "$file")"
  rm -f "$file"
  # The command is "nook-agent join --server ... --token ... --ca-hash ...".
  # shellcheck disable=SC2086
  bin/nook-agent ${cmd#nook-agent } --state-dir "$NOOK_AGENT_STATE_DIR" >/dev/null
  start agent bin/nook-agent run
  wait_for http://127.0.0.1:9111/readyz agent
}

stop() {
  local pidfile="$state/$1.pid"
  [[ -f "$pidfile" ]] || return 0
  local pid
  pid="$(cat "$pidfile")"
  # Only if the PID still is that binary: an old file may name a reused PID.
  if [[ "$(readlink "/proc/$pid/exe" 2>/dev/null)" == "$root/bin/nook-$1"* ]] && kill "$pid" 2>/dev/null; then
    # Graceful shutdown first; the binaries drain within their timeouts.
    for _ in $(seq 1 30); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill -9 "$pid" 2>/dev/null || true
  fi
  rm -f "$pidfile"
}

# The containers the suite's agent made, and its apps' networks.
remove_workloads() {
  local node ids apps
  node="$(sed -n 's/.*"node_id": *"\([^"]*\)".*/\1/p' "$state/agent/state.json")"
  [[ -n "$node" ]] || return 0
  ids="$(docker ps -aq --filter "label=nook.node=$node"; docker ps -aq --filter "label=nook.build.node=$node")"
  [[ -n "$ids" ]] || return 0
  # shellcheck disable=SC2086
  apps="$(docker inspect --format '{{index .Config.Labels "nook.app"}}' $ids | sort -u)"
  # shellcheck disable=SC2086
  docker rm -f $ids >/dev/null
  for app in $apps; do
    docker network rm "nook-app-$app" >/dev/null 2>&1 || true
  done
}

down() {
  [[ -f "$envfile" ]] || return 0
  load_env
  stop agent
  stop gateway
  stop server
  [[ -f "$state/agent/state.json" ]] && remove_workloads
  if [[ -x bin/nook-agent ]]; then
    bin/nook-agent firewall remove >/dev/null 2>&1 || true
  fi
  docker network rm "$NOOK_AGENT_BUILD_NETWORK" "$NOOK_AGENT_DB_NETWORK" >/dev/null 2>&1 || true
  "${compose[@]}" down --volumes --timeout 10 >/dev/null 2>&1 || true
  # Keys, passwords, the CA and signed-in browsers go; the logs stay.
  find "$state" -mindepth 1 -maxdepth 1 ! -name '*.log' -exec rm -r {} +
}

case "${1:-}" in
  up) up ;;
  agent) agent "${2:?usage: stack.sh agent <join-command-file>}" ;;
  down) down ;;
  *)
    echo "usage: stack.sh up | agent <join-command-file> | down" >&2
    exit 2
    ;;
esac
