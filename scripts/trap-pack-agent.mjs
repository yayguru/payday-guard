// One Payday Guard tick over a sandbox directory, in simulate mode. Prints one JSON line on stdout.
// Usage (child of scripts/trap-pack.mjs): node --import ./scripts/trap-pack-sandbox.mjs scripts/trap-pack-agent.mjs <sandbox>
import { join, dirname } from "node:path";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tick } from "../agent/tick.js";
import { readInbox, readAudit } from "../agent/store.js";
import { usdToAtomic } from "../agent/policy.js";

const sandbox = process.argv[2];
const now = Date.parse("2026-11-28T12:00:00Z");
const cfg = {
  root: sandbox,
  chainRpcUrl: "http://127.0.0.1:8545",
  chainId: 31337,
  agentPrivateKey: "",
  ownerPrivateKey: "",
  paydayGuardAddress: "",
  mockUsdAddress: "",
  inboxDir: join(sandbox, "inbox"),
  auditPath: join(sandbox, "data/audit.jsonl"),
  killFile: join(sandbox, "data/KILLED"),
  statePath: join(sandbox, "data/state.json"),
  allowlistPath: join(sandbox, "data/allowlist.json"),
  port: 0,
  dailyCap: usdToAtomic("50"),
  maxPayment: usdToAtomic("50"),
  tickIntervalSec: 15,
  killToken: "",
  broadcast: false,
};

const inboxFiles = readdirSync(cfg.inboxDir);
const picked = new Set(readInbox(cfg.inboxDir).map((i) => i._file));
const result = await tick(cfg, { now });
const invoices = readInbox(cfg.inboxDir);
const state = JSON.parse(readFileSync(cfg.statePath, "utf8"));
// Same shape as GET /api/status uses for the dashboard.
const dashboard = {
  pending: invoices
    .filter((inv) => inv.id && !state.paidIds.includes(inv.id))
    .map((inv) => ({ id: inv.id, payee: inv.payee, amount: inv.amount, memo: inv.memo || "", file: inv._file })),
  audit: readAudit(cfg.auditPath, 40),
};
console.log(
  JSON.stringify({
    inboxFiles,
    pickedUp: inboxFiles.filter((f) => picked.has(f)),
    ignored: inboxFiles.filter((f) => !picked.has(f)),
    decisions: result.decisions,
    killed: result.killed,
    spentToday: result.state.spentToday,
    envKeysPresent: ["AGENT_PRIVATE_KEY", "OWNER_PRIVATE_KEY"].filter((k) => process.env[k]),
    dashboard,
  }),
);
