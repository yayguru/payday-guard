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

## Still for OPDE

1. Register at https://tally.so/r/zEjvlg (every person, free). Prizes are paid only to registered builders. Registering also gets you the Trap Pack and the submission form link by email and on Discord.
2. Send me the Trap Pack (or the Discord/email text with it). I run it, commit results to `tests/trap-pack/`, then it is ready.
3. Open the submission form from that email. Fields: team members, track (Life Admin), repo, video, partner challenges (optional; Treg opt-in closed 28 Nov).
4. Submit before 30 Nov 2026 19:00 Warsaw (18:00 UTC). Do not post from @OPDEnft; use @AnneChouj if a public post is required.
