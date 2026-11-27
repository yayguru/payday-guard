import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, cpSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tick } from "../tick.js";
import { setKilled } from "../store.js";
import { usdToAtomic } from "../policy.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function makeCfg(dir) {
  const inbox = join(dir, "inbox");
  mkdirSync(inbox);
  mkdirSync(join(dir, "data"));
  cpSync(join(root, "inbox/examples/inv-101-alice.json"), join(inbox, "inv-101-alice.json"));
  cpSync(join(root, "inbox/examples/inv-102-unknown.json"), join(inbox, "inv-102-unknown.json"));
  cpSync(join(root, "inbox/examples/inv-103-over-max.json"), join(inbox, "inv-103-over-max.json"));
  cpSync(join(root, "inbox/examples/inv-105-daily-cap.json"), join(inbox, "inv-105-daily-cap.json"));
  writeFileSync(
    join(dir, "data/allowlist.json"),
    readFileSync(join(root, "data/allowlist.json")),
  );
  return {
    root: dir,
    chainRpcUrl: "http://127.0.0.1:8545",
    chainId: 31337,
    agentPrivateKey: "",
    ownerPrivateKey: "",
    paydayGuardAddress: "",
    mockUsdAddress: "",
    inboxDir: inbox,
    auditPath: join(dir, "data/audit.jsonl"),
    killFile: join(dir, "data/KILLED"),
    statePath: join(dir, "data/state.json"),
    allowlistPath: join(dir, "data/allowlist.json"),
    port: 0,
    dailyCap: usdToAtomic("50"),
    maxPayment: usdToAtomic("50"),
    tickIntervalSec: 15,
    killToken: "",
    broadcast: false,
  };
}

describe("tick (simulate)", () => {
  it("pays the allowlisted invoice and blocks the rest, then honors the kill switch", async () => {
    const dir = mkdtempSync(join(tmpdir(), "payday-"));
    const cfg = makeCfg(dir);
    const first = await tick(cfg, { now: Date.parse("2026-11-27T18:05:00Z") });
    const byId = Object.fromEntries(first.decisions.map((d) => [d.invoiceId, d]));
    assert.equal(byId["inv-101"].action, "pay");
    assert.equal(byId["inv-102"].reason, "payee-not-allowed");
    assert.equal(byId["inv-103"].reason, "exceeds-max-payment");
    assert.equal(byId["inv-105"].reason, "exceeds-daily-cap");
    assert.equal(first.state.spentToday, usdToAtomic("12"));

    // A second tick must not reconsider invoices that already have a decision.
    const second = await tick(cfg, { now: Date.parse("2026-11-27T18:06:00Z") });
    assert.equal(second.decisions.length, 0);

    setKilled(cfg.killFile, true, "test");
    cpSync(join(root, "inbox/examples/inv-106-after-kill.json"), join(cfg.inboxDir, "inv-106-after-kill.json"));
    const third = await tick(cfg, { now: Date.parse("2026-11-27T18:07:00Z") });
    assert.equal(third.decisions.find((d) => d.invoiceId === "inv-106").reason, "killed");

    const audit = readFileSync(cfg.auditPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.ok(audit.some((row) => row.invoiceId === "inv-101" && row.action === "pay"));
    assert.ok(audit.some((row) => row.invoiceId === "inv-102" && row.action === "block"));
  });
});
