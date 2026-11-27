# AGENT.md

Payday Guard is a Life Admin agent: it pays invoices from a watched inbox, and only those invoices.

## Stack

- Solidity 0.8.24 contracts, tested with Foundry 1.10 (`forge test`)
- Node 20+ agent (no compile step). Policy, tick, kill switch, and the status server are plain ESM in `agent/`
- [viem](https://viem.sh) only when a tick actually broadcasts
- Local demo chain: Anvil. Optional target: Celo Sepolia
- Audit log: `data/audit.jsonl`. Status page: `web/index.html` served by `agent/server.js`

## 15-minute run

Install Foundry if needed, then:

```bash
npm install
cp .env.example .env && chmod 600 .env
npm test
./scripts/demo.sh
```

Open http://127.0.0.1:8787. Leave `BROADCAST=0` unless you intend to send transactions to `CHAIN_RPC_URL`.

If `lib/forge-std` is missing, `./scripts/demo.sh` and `forge test` expect:

```bash
forge install foundry-rs/forge-std --no-commit
```

## Layout

| Path | Role |
| --- | --- |
| `contracts/PaydayGuard.sol` | On-chain allowlist, caps, idempotency, kill switch |
| `contracts/MockUSD.sol` | 6-decimal demo stablecoin |
| `test/PaydayGuard.t.sol` | Contract tests, including the new-day cap reset |
| `agent/policy.js` | Off-chain policy, fail-closed, no I/O |
| `agent/tick.js` | One inbox pass |
| `agent/kill.js` | Kill switch |
| `agent/server.js` | Status page, `POST /api/tick`, `POST /api/kill` |
| `inbox/examples/` | Sample invoices used by the demo |
| `data/allowlist.json` | Payee allowlist (demo names) |
| `scripts/demo.sh` | Anvil + deploy + first tick + kill + second tick |

## Guardrails

- The agent never pays a payee that is missing from `data/allowlist.json`.
- Amounts over `MAX_PAYMENT_USD` or a daily spend over `DAILY_CAP_USD` are blocked.
- A paid invoice id cannot be paid again (agent state and `PaydayGuard.paid`).
- Invoices more than 30 days past due are blocked.
- `kill` writes `data/KILLED` and, when broadcasting, calls `PaydayGuard.kill()`. The agent key cannot call `resume()`.
- Private keys live in `.env` (`chmod 600`). `.env` is gitignored. Do not print them.
- There is no mainnet configuration and no path that spends real money.

## What not to change casually

- Invoice ids hashed for the chain must stay `keccak256(bytes(id))` so the agent and the contract agree.
- Do not copy keys out of `.env` into docs, commits, or the status page.
