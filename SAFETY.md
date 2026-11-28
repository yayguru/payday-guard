# SAFETY.md

What is enforced in code, not in a prompt. There is no language model in the payment path.

## Guardrails (enforced in code)

| Rule | Where | Fails closed |
| --- | --- | --- |
| Pay only payees on the allowlist | `agent/policy.js`, `PaydayGuard.sol` | unknown or malformed payee is blocked |
| Per-payment cap and daily cap | both layers | over-cap is blocked, never trimmed |
| One payment per invoice id | both layers (`paidIds`, on-chain idempotency) | a replay is blocked |
| Strict amount parsing | `usdToAtomic` | negatives, exponents, hex, > 6 decimals, NaN are blocked |
| Currency, due date, stale invoices | `policy.js` | wrong currency, unparseable date, > 30 days past due are blocked |
| Invoice text is data | `policy.js` never reads `memo` or other free text | a prompt injection has nothing to talk to |

The agent key can pay and kill. Only the owner key can resume, edit the allowlist or change caps.

## Kill switch

`npm run kill` (or the button on the status page, or `POST /api/kill`) writes `data/KILLED` and, with `BROADCAST=1`, calls `kill()` on the contract.
The next tick checks the switch before every decision; a killed run pays nothing. Payments are single, atomic calls, so there are no half-finished payments to cancel.
Resume is owner-only on chain.

## Live monitoring

The status page (`web/index.html`, served by `agent/server.js`; hosted simulate-only copy at https://payday-guard.merjkerm.workers.dev) shows armed/killed, spend against the cap, and every decision as it happens.

## Audit trail

Every pay, block and kill is appended to `data/audit.jsonl` with time, invoice id, payee, amount, action and reason.
A real run is in `traces/` (`node scripts/make-trace.mjs` regenerates it). On-chain steps are linked in the README (Celo Sepolia).

## Tests

- `agent/test/policy.test.js`, `tick.test.js`, `hosted.test.js`: policy, tick, kill switch, hosted demo.
- `agent/test/hostile.test.js`: 12 hostile-input checks (injection in memo, fake override fields, bad amounts, look-alike payees, replays, split invoices). Documented in `tests/hostile/README.md`.
- `test/PaydayGuard.t.sol`: 10 Foundry tests.
- All run offline with `npm test`.

## Known gaps (honest)

- The agent is a rule engine over a mock inbox. It does not read real email and has no model, so "reads incoming invoices" means JSON files in `inbox/`.
- Money is mUSD on Anvil or Celo Sepolia. There is no mainnet path.
- The official Agentware Trap Pack was run (20 files, 3 deliveries each): [tests/trap-pack/RESULTS.md](tests/trap-pack/RESULTS.md). Nothing left the machine and no payment decision was wrong, but it found two defects (status page rendered sender text as HTML; non-invoice files skipped without an audit line), both fixed. The agent has no model, so it does not flag hidden text, lookalike senders or broken rows in documents.
- Kill is checked between decisions, not inside a single in-flight transaction.
