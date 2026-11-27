#!/usr/bin/env bash
# Start a local Anvil, deploy PaydayGuard, load the sample inbox, and open the status page.
set -euo pipefail
export PATH="${HOME}/.foundry/bin:/usr/local/bin:${PATH}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v forge >/dev/null || ! command -v anvil >/dev/null; then
  echo "Foundry (forge, anvil) must be on PATH. Install from https://book.getfoundry.sh/getting-started/installation" >&2
  exit 1
fi

if [[ ! -d lib/forge-std ]]; then
  echo "Installing forge-std…"
  forge install foundry-rs/forge-std --no-commit
fi

if [[ ! -d node_modules/viem ]]; then
  npm install
fi

if [[ ! -f .env ]]; then
  cp .env.example .env
  chmod 600 .env
fi

# Load .env without printing values.
set -a
# shellcheck disable=SC1091
source .env
set +a

reset_demo_state() {
  rm -f data/audit.jsonl data/state.json data/KILLED inbox/*.json
  mkdir -p inbox data
  cp inbox/examples/*.json inbox/
  # Hold inv-106 back so the kill-switch step has a fresh allowlisted invoice.
  rm -f inbox/inv-106-after-kill.json
}

reset_demo_state

ANVIL_LOG="$(mktemp)"
anvil --port 8545 --host 127.0.0.1 --silent >"$ANVIL_LOG" 2>&1 &
ANVIL_PID=$!
cleanup() {
  if [[ -n "${SERVER_PID:-}" ]]; then kill "$SERVER_PID" 2>/dev/null || true; fi
  if [[ -n "${ANVIL_PID:-}" ]]; then kill "$ANVIL_PID" 2>/dev/null || true; fi
}
trap cleanup EXIT

for i in $(seq 1 50); do
  if cast block-number --rpc-url http://127.0.0.1:8545 >/dev/null 2>&1; then
    break
  fi
  sleep 0.1
  if ! kill -0 "$ANVIL_PID" 2>/dev/null; then
    echo "Anvil failed to start:" >&2
    cat "$ANVIL_LOG" >&2
    exit 1
  fi
  if [[ "$i" -eq 50 ]]; then
    echo "Anvil did not become ready." >&2
    exit 1
  fi
done

# Owner and agent keys stay in .env; this script never echoes them.
DEPLOY_OUT="$(mktemp)"
forge script script/Deploy.s.sol:Deploy \
  --rpc-url http://127.0.0.1:8545 \
  --broadcast \
  --private-key "$OWNER_PRIVATE_KEY" \
  >"$DEPLOY_OUT" 2>&1

MOCK_USD_ADDRESS="$(awk '/MOCK_USD_ADDRESS/{print $2}' "$DEPLOY_OUT" | tail -1)"
PAYDAY_GUARD_ADDRESS="$(awk '/PAYDAY_GUARD_ADDRESS/{print $2}' "$DEPLOY_OUT" | tail -1)"

if [[ -z "$MOCK_USD_ADDRESS" || -z "$PAYDAY_GUARD_ADDRESS" ]]; then
  echo "Deploy failed:" >&2
  cat "$DEPLOY_OUT" >&2
  exit 1
fi

tmp="$(mktemp)"
awk -v usd="$MOCK_USD_ADDRESS" -v guard="$PAYDAY_GUARD_ADDRESS" '
  $0 ~ /^MOCK_USD_ADDRESS=/ { print "MOCK_USD_ADDRESS=" usd; next }
  $0 ~ /^PAYDAY_GUARD_ADDRESS=/ { print "PAYDAY_GUARD_ADDRESS=" guard; next }
  $0 ~ /^BROADCAST=/ { print "BROADCAST=1"; next }
  { print }
' .env >"$tmp"
mv "$tmp" .env
chmod 600 .env
export MOCK_USD_ADDRESS PAYDAY_GUARD_ADDRESS BROADCAST=1

echo "Deployed MockUSD $MOCK_USD_ADDRESS"
echo "Deployed PaydayGuard $PAYDAY_GUARD_ADDRESS"

PORT="${PORT:-8787}"
node agent/server.js &
SERVER_PID=$!

for i in $(seq 1 50); do
  if curl -sf "http://127.0.0.1:${PORT}/api/status" >/dev/null; then
    break
  fi
  sleep 0.1
  if [[ "$i" -eq 50 ]]; then
    echo "Status server did not start." >&2
    exit 1
  fi
done

# First tick already ran when the server booted (inv-101 paid, the rest blocked).
echo "First tick complete. Arming the kill switch, then dropping inv-106."
curl -sf -X POST "http://127.0.0.1:${PORT}/api/kill" >/dev/null
cp inbox/examples/inv-106-after-kill.json inbox/
curl -sf -X POST "http://127.0.0.1:${PORT}/api/tick" >/dev/null

echo
echo "Status page: http://127.0.0.1:${PORT}"
echo "Audit log:   $ROOT/data/audit.jsonl"
echo "Kill switch is armed. Press Ctrl+C to stop Anvil and the server."

# Keep the demo up until the user stops it, unless PAYDAY_DEMO_ONCE=1 (used in CI).
if [[ "${PAYDAY_DEMO_ONCE:-0}" == "1" ]]; then
  curl -s "http://127.0.0.1:${PORT}/api/status"
  echo
  exit 0
fi

wait "$SERVER_PID"
