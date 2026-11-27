import { loadConfig } from "./config.js";
import { setKilled, appendAudit } from "./store.js";
import { killOnChain } from "./chain.js";
import { pathToFileURL } from "node:url";

export async function kill(cfg = loadConfig(), by = "cli") {
  setKilled(cfg.killFile, true, by);
  let settlement = { mode: "local" };
  if (cfg.broadcast) {
    try {
      settlement = await killOnChain(cfg);
    } catch (err) {
      settlement = { mode: "chain", error: err.shortMessage || err.message || String(err) };
    }
  }
  appendAudit(cfg.auditPath, {
    at: new Date().toISOString(),
    action: "kill",
    reason: "kill-switch",
    detail: "Kill switch armed. Further payments are blocked.",
    invoiceId: "",
    payee: "",
    payeeName: "",
    amount: 0,
    by,
    settlement,
  });
  return settlement;
}

const isMain = import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  kill(loadConfig(), "cli")
    .then((s) => {
      console.log("kill switch armed", s);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
