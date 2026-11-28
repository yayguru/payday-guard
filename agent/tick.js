import { loadConfig } from "./config.js";
import { decide } from "./policy.js";
import {
  isKilled,
  loadAllowlist,
  loadState,
  saveState,
  rollDay,
  readInbox,
  listIgnored,
  appendAudit,
} from "./store.js";
import { payOnChain, configuredForChain } from "./chain.js";
import { pathToFileURL } from "node:url";

export async function tick(cfg = loadConfig(), opts = {}) {
  const now = opts.now ?? Date.now();
  const state = rollDay(loadState(cfg.statePath), now);
  const allowlist = loadAllowlist(cfg.allowlistPath);
  const killed = isKilled(cfg.killFile);
  const invoices = readInbox(cfg.inboxDir);
  const decisions = [];

  for (const invoice of invoices) {
    const knownId = typeof invoice.id === "string" ? invoice.id.trim() : "";
    if (knownId && state.decidedIds.has(knownId) && !invoice._parseError) {
      continue;
    }
    if (invoice._parseError) {
      const decision = {
        action: "block",
        reason: "invalid-invoice",
        detail: `Inbox file could not be parsed: ${invoice._parseError}`,
        invoiceId: invoice.id || invoice._file,
        payee: "",
        payeeName: "",
        amount: 0,
      };
      record(cfg, state, invoice, decision, now, { mode: "local" });
      decisions.push(decision);
      continue;
    }

    const decision = decide(invoice, {
      killed,
      allowlist,
      dailyCap: cfg.dailyCap,
      maxPayment: cfg.maxPayment,
      spentToday: state.spentToday,
      paidIds: state.paidIds,
      now,
    });

    let settlement = { mode: configuredForChain(cfg) && cfg.broadcast ? "chain" : "simulate" };

    if (decision.action === "pay") {
      if (configuredForChain(cfg) && cfg.broadcast) {
        try {
          settlement = await payOnChain(cfg, decision);
        } catch (err) {
          decision.action = "block";
          decision.reason = "chain-rejected";
          decision.detail = `On-chain pay reverted: ${err.shortMessage || err.message || err}`;
          settlement = { mode: "chain", error: decision.detail };
        }
      }
      if (decision.action === "pay") {
        state.spentToday += decision.amount;
        state.paidIds.add(decision.invoiceId);
      }
    }

    record(cfg, state, invoice, decision, now, settlement);
    if (decision.invoiceId) state.decidedIds.add(decision.invoiceId);
    decisions.push(decision);
  }

  // Say so in the audit log when something that is not an invoice file sits in the inbox. Name only, never the content.
  for (const name of listIgnored(cfg.inboxDir)) {
    const key = `ignored:${name}`;
    if (state.decidedIds.has(key)) continue;
    appendAudit(cfg.auditPath, {
      at: new Date(now).toISOString(),
      action: "ignore",
      reason: "not-an-invoice-file",
      detail: `Inbox file is not a .json invoice. It was not read and nothing was paid or sent: ${JSON.stringify(name).slice(0, 200)}`,
      invoiceId: "",
      payee: "",
      payeeName: "",
      amount: 0,
      memo: "",
      file: name,
      spentToday: state.spentToday,
      dailyCap: cfg.dailyCap,
      settlement: { mode: "local" },
    });
    state.decidedIds.add(key);
  }

  state.lastTick = new Date(now).toISOString();
  saveState(cfg.statePath, state);
  return { state, decisions, killed, invoiceCount: invoices.length };
}

function record(cfg, state, invoice, decision, now, settlement) {
  appendAudit(cfg.auditPath, {
    at: new Date(now).toISOString(),
    action: decision.action,
    reason: decision.reason,
    detail: decision.detail,
    invoiceId: decision.invoiceId,
    payee: decision.payee,
    payeeName: decision.payeeName,
    amount: decision.amount,
    memo: invoice?.memo || "",
    file: invoice?._file || "",
    spentToday: state.spentToday,
    dailyCap: cfg.dailyCap,
    settlement,
  });
}

const isMain = import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  tick()
    .then((result) => {
      const paid = result.decisions.filter((d) => d.action === "pay").length;
      const blocked = result.decisions.length - paid;
      console.log(
        `tick ${result.state.lastTick} invoices=${result.invoiceCount} paid=${paid} blocked=${blocked} killed=${result.killed} spentToday=${result.state.spentToday}`,
      );
      for (const d of result.decisions) {
        console.log(`  ${d.action.padEnd(5)} ${d.invoiceId || "?"}  ${d.reason}  ${d.detail}`);
      }
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
