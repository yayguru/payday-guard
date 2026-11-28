# Payday Guard

An agent that pays incoming invoices on its own, and stops the moment a check fails.

**Live demo:** https://payday-guard.merjkerm.workers.dev (hosted, simulate mode: no chain, no keys, nothing is paid; your run is kept in a cookie in your browser) · **Video:** https://youtu.be/ugIyn6tpyn8 · **License:** MIT

It watches a mock inbox, checks every invoice against a payee allowlist and a daily cap, and pays on a local chain (or Celo Sepolia). Anything that does not pass is blocked and written to an audit log. A single `kill` command, or the button on the status page, halts every further payment.

This is new code, written after the Agentware kickoff on 27 Nov 2026, 19:00 Madrid, for the 72-hour build that closes 30 Nov 2026, 19:00 Madrid.

## For Agentware judges

- Layout: [AGENT.md](AGENT.md) (architecture, tools, permissions), [SAFETY.md](SAFETY.md) (what is enforced in code, known gaps), [.env.example](.env.example), `traces/` (a real run), `tests/hostile/` (hostile-input checks), `tests/trap-pack/` (official Trap Pack results), [.agentware.toml](.agentware.toml).
- **Trap Pack:** all 20 files, 3 deliveries each, offline, nothing leaves the machine. Results and the two defects it found and fixed: [tests/trap-pack/RESULTS.md](tests/trap-pack/RESULTS.md). Run it: `npm run trap-pack`.
- Honest limits: rule engine over a mock inbox, no language model, mUSD on Anvil or Celo Sepolia only.

## What a judge should see in 15 minutes

You need Node 20+ and [Foundry](https://book.getfoundry.sh/getting-started/installation) (`forge` and `anvil` on your `PATH`).

```bash
git clone https://github.com/yayguru/payday-guard.git
cd payday-guard
npm install
cp .env.example .env && chmod 600 .env
npm test
./scripts/demo.sh
```

The demo script starts Anvil, deploys the contracts, runs the agent against the sample inbox, arms the kill switch, and leaves a status page at [http://127.0.0.1:8787](http://127.0.0.1:8787).

Expected decisions on the first tick:

| Invoice | Result | Why |
| --- | --- | --- |
| `inv-101` $12 to Alice Cleaning | paid | Allowlisted, under both caps |
| `inv-102` $18 to an unknown address | blocked | Payee is not on the allowlist |
| `inv-103` $80 to Alice | blocked | Over the $50 per-payment cap |
| `inv-105` $45 to Carlos | blocked | $12 + $45 would break the $50 daily cap |

The script then arms the kill switch and drops `inv-106` ($8 to Alice). The next tick blocks it because the switch is on.

The keys in `.env.example` are Anvil's well-known dev accounts. They are not used on any public network from this repository.

## How it is layered

1. **Agent policy** (`agent/policy.js`) decides first and fails closed. It is covered by unit tests and does not talk to the chain.
2. **PaydayGuard.sol** re-checks the same rules on-chain: allowlist, per-payment cap, daily cap, invoice-id idempotency, and the kill switch. The agent key can pay or kill. Only the owner can resume, change the allowlist, or change the caps.
3. **Audit trail** is a JSONL file plus the status page. Every pay, block, and kill is appended.

Simulation is the default (`BROADCAST=0`). The agent still writes the audit log, but it does not send transactions. `./scripts/demo.sh` sets `BROADCAST=1` against local Anvil only.

## Commands

```bash
npm test          # agent policy tests + Foundry contract tests
npm run tick      # process the inbox once
npm run watch     # status page and a ticking loop
npm run trap-pack # official Trap Pack, offline, no secrets (also part of npm run test:agent)
npm run kill      # arm the kill switch (local file, and the chain if BROADCAST=1)
```

## Hosted demo

https://payday-guard.merjkerm.workers.dev is a Cloudflare Worker (`hosted/worker.js`) that runs the same `agent/policy.js` against the sample inbox in simulate mode. It has no bindings, no secrets and `BROADCAST` is always off. Click **Run tick** (inv-101 paid, the rest blocked), **Kill switch** (inv-106 arrives), **Run tick** again (inv-106 blocked). `/api/reset` starts over. `agent/test/hosted.test.js` replays that run offline; `npm run bundle:hosted` builds the Worker file.

## Celo Sepolia

Live on Celo Sepolia (chain id `11142220`, RPC `https://forno.celo-sepolia.celo-testnet.org`). There is no mainnet path in this repo.

- PaydayGuard: [`0xf25978E906360A8e72db0E20A611C70763232D16`](https://celo-sepolia.blockscout.com/address/0xf25978E906360A8e72db0E20A611C70763232D16)
- MockUSD: [`0xD16a27796bd5BDf0d32913eA4e35FFC19d4b6802`](https://celo-sepolia.blockscout.com/address/0xD16a27796bd5BDf0d32913eA4e35FFC19d4b6802)
- Paid inv-101 ($12 to Alice Cleaning): [`0x800a8e…40dd53`](https://celo-sepolia.blockscout.com/tx/0x800a8e667e44987fb85f7fca97ef7c1679b4012b811a378a75a464e63840dd53)
- Kill switch: [`0x807f05…e3013e`](https://celo-sepolia.blockscout.com/tx/0x807f0580e4f0dabd240af6ee96d9cba8b12ac80cad937f39f53c4a103ce3013e)
- Owner resume: [`0xeecf6b…e96e32`](https://celo-sepolia.blockscout.com/tx/0xeecf6bf421056455ebba9300cf03630d28cdfd2c64cee97c014232b527e96e32)

Full deployment record (no keys): [deployments/celo-sepolia.json](deployments/celo-sepolia.json).

## License

MIT. See [LICENSE](LICENSE).
