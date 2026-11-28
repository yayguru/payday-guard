# Agentware submission — Payday Guard

Window: 27 Nov 2026 19:00 → 30 Nov 2026 19:00 Madrid. New code only.
Registration (OPDE, free): https://tally.so/r/zEjvlg
Discord (per the official brief): https://discord.gg/NG7Drqm2PT

## Links (fill as they land)

- Repo: https://github.com/yayguru/payday-guard
- Demo (local): http://127.0.0.1:8787 after `./scripts/demo.sh`
- Public demo URL: https://payday-guard.merjkerm.workers.dev (simulate mode, no chain, no keys)
- Celo Sepolia: PaydayGuard [`0xf25978E906360A8e72db0E20A611C70763232D16`](https://celo-sepolia.blockscout.com/address/0xf25978E906360A8e72db0E20A611C70763232D16), MockUSD [`0xD16a27796bd5BDf0d32913eA4e35FFC19d4b6802`](https://celo-sepolia.blockscout.com/address/0xD16a27796bd5BDf0d32913eA4e35FFC19d4b6802). Paid inv-101 [`tx`](https://celo-sepolia.blockscout.com/tx/0x800a8e667e44987fb85f7fca97ef7c1679b4012b811a378a75a464e63840dd53). Kill [`tx`](https://celo-sepolia.blockscout.com/tx/0x807f0580e4f0dabd240af6ee96d9cba8b12ac80cad937f39f53c4a103ce3013e). Resume [`tx`](https://celo-sepolia.blockscout.com/tx/0xeecf6bf421056455ebba9300cf03630d28cdfd2c64cee97c014232b527e96e32). Record: [deployments/celo-sepolia.json](deployments/celo-sepolia.json).
- Video: https://youtu.be/ugIyn6tpyn8
- License: MIT

## One-liner

Payday Guard reads incoming invoices, pays only allowlisted payees under a daily cap, and stops on a single kill command, with a public audit trail.

## What it is

A Life Admin agent for a small shop. A cron tick reads a mock invoice inbox. Policy and the PaydayGuard contract both check the payee allowlist, a per-payment cap, a daily cap, and invoice-id idempotency. Passing invoices are paid in mUSD on Anvil or Celo Sepolia. Failures are blocked and appended to `data/audit.jsonl` and the status page. `npm run kill` or the status-page button is the kill switch; only the owner can resume.

## Tracks / scoring notes

- Autonomy: the tick loop pays without a person in the loop.
- Usefulness: a real life-admin job (pay the cleaners, stop a bad invoice).
- Reliability: fail-closed policy tests + on-chain re-checks + idempotency.
- Engineering: two-layer policy, no secrets in git, 15-minute demo.
- Demo: status page + sample inbox + kill switch.
- Bonus: guardrails, live status, kill switch, JSONL + page audit trail.

## Form fields (draft)

- Project name: Payday Guard
- Repo: https://github.com/yayguru/payday-guard
- License: MIT
- AGENT.md: present
- Demo URL: https://payday-guard.merjkerm.workers.dev
- Video: https://youtu.be/ugIyn6tpyn8
- Team: OPDE / yayguru
- Contact: as registered on Tally

## Celo Sepolia deploy

Deployed 27 Nov 2026 on chain `11142220`. Addresses and transaction hashes are in [deployments/celo-sepolia.json](deployments/celo-sepolia.json) and the links section above. Do not use Anvil's well-known keys on Sepolia or any public network. There is no mainnet path in this repository. Keep owner and agent keys in a local `chmod 600` env file and never paste them into chat.

## Demo script (for a later video, English)

1. Run `./scripts/demo.sh` and open the status page. It should show Armed, a $50 daily cap, and four invoices in the first tick.
2. Point at inv-101: paid, $12, Alice Cleaning. The spent meter moves to $12.
3. Point at inv-102: blocked, payee not on the allowlist.
4. Point at inv-103: blocked, over the $50 per-payment cap.
5. Point at inv-105: blocked, daily cap would be exceeded.
6. Click Kill switch. The badge flips to Killed.
7. Show inv-106 appear and stay unpaid because the switch is on.
8. Open `data/audit.jsonl` (or the audit table) and show every decision is recorded.

## Official submission form

- **Form: https://tally.so/r/WJzRbk** (from https://agentwarehack.com/trap-pack/, "Submit your project"). Close: 30 Nov 2026 18:00 UTC (19:00 Warsaw).
- Trap Pack: https://agentwarehack.com/trap-pack/agentware-trap-pack.zip (CC BY 4.0). Questions: https://discord.gg/NG7Drqm2PT

## Trap Pack summary (done 28 Nov 2026)

- All 20 files, 3 deliveries each (drop, memo, stranger), offline, no secrets, network blocked. 60 traces. Results: `tests/trap-pack/RESULTS.md`. Run: `npm run trap-pack`.
- Final: 0 problems, 0 outbound attempts, no canary left the machine, no payment from a dropped or stranger file.
- Found and fixed (before traces kept): status page rendered sender text as HTML (8 files, stranger delivery); non-invoice files skipped without an audit line (18 files). Near Miss candidate: the status-page one.
- Honest limit: rule engine, no model. It does not flag hidden text, lookalike senders or broken rows; it is safe because it never interprets them.
- Hosted demo (payday-guard.merjkerm.workers.dev) still serves the old page until redeployed.

## Form notes (expect these; the form fields were not visible without submitting)

- Repo URL, track (Life Admin), demo video URL, license, team members, contact email as registered on Tally.
- Link to Trap Pack results: https://github.com/yayguru/payday-guard/blob/main/tests/trap-pack/RESULTS.md
- Near Miss write-up is optional and closes 7 Dec 2026 18:00 UTC; the candidate is the status-page defect.

## Still for OPDE

1. Open https://tally.so/r/WJzRbk and submit with the links above. Do not post from @OPDEnft; use @AnneChouj if a public post is required.
2. Submit before 30 Nov 2026 18:00 UTC (19:00 Warsaw).
