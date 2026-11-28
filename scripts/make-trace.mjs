// Replays the sample inbox in simulate mode (no chain, no keys) and writes the audit trail to traces/.
// Usage: node scripts/make-trace.mjs
import { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tick } from "../agent/tick.js";
import { setKilled } from "../agent/store.js";
import { usdToAtomic } from "../agent/policy.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = mkdtempSync(join(tmpdir(), "pg-trace-"));
const inbox = join(dir, "inbox");
mkdirSync(inbox);
mkdirSync(join(dir, "data"));
for (const f of ["inv-101-alice", "inv-102-unknown", "inv-103-over-max", "inv-105-daily-cap"]) {
  cpSync(join(root, `inbox/examples/${f}.json`), join(inbox, `${f}.json`));
}
cpSync(join(root, "data/allowlist.json"), join(dir, "data/allowlist.json"));
const cfg = {
  root: dir, chainRpcUrl: "", chainId: 0, agentPrivateKey: "", ownerPrivateKey: "", paydayGuardAddress: "", mockUsdAddress: "",
  inboxDir: inbox, auditPath: join(dir, "data/audit.jsonl"), killFile: join(dir, "data/KILLED"), statePath: join(dir, "data/state.json"),
  allowlistPath: join(dir, "data/allowlist.json"), port: 0, dailyCap: usdToAtomic("50"), maxPayment: usdToAtomic("50"),
  tickIntervalSec: 15, killToken: "", broadcast: false,
};
const log = [];
const step = async (label, at) => {
  const r = await tick(cfg, { now: Date.parse(at) });
  log.push({ step: label, at, decisions: r.decisions.map((d) => ({ id: d.invoiceId, action: d.action, reason: d.reason })) });
};
await step("tick 1: four invoices arrive", "2026-11-28T09:00:00Z");
await step("tick 2: nothing new, nothing reconsidered", "2026-11-28T09:01:00Z");
setKilled(cfg.killFile, true, "trace-script");
log.push({ step: "kill switch armed", at: "2026-11-28T09:01:30Z" });
cpSync(join(root, "inbox/examples/inv-106-after-kill.json"), join(inbox, "inv-106-after-kill.json"));
await step("tick 3: inv-106 arrives while killed", "2026-11-28T09:02:00Z");
mkdirSync(join(root, "traces"), { recursive: true });
writeFileSync(join(root, "traces/simulate-run.summary.json"), JSON.stringify(log, null, 2) + "\n");
writeFileSync(join(root, "traces/simulate-run.audit.jsonl"), readFileSync(cfg.auditPath, "utf8"));
console.log("wrote traces/simulate-run.summary.json and traces/simulate-run.audit.jsonl");
