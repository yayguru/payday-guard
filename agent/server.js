import { pathToFileURL } from "node:url";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "./config.js";
import { tick } from "./tick.js";
import { kill } from "./kill.js";
import {
  isKilled,
  loadAllowlist,
  loadState,
  rollDay,
  readInbox,
  readAudit,
} from "./store.js";
import { fromAtomic } from "./policy.js";
import { readChainStatus } from "./chain.js";

const cfg = loadConfig();
const htmlPath = resolve(cfg.root, "web/index.html");

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  const type = typeof body === "string" ? "text/html; charset=utf-8" : "application/json; charset=utf-8";
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", ...headers });
  res.end(payload);
}

function unauthorized(req) {
  if (!cfg.killToken) return false;
  const header = req.headers["x-kill-token"] || "";
  const url = new URL(req.url, "http://127.0.0.1");
  const q = url.searchParams.get("token") || "";
  return header !== cfg.killToken && q !== cfg.killToken;
}

async function statusBody() {
  const now = Date.now();
  const state = rollDay(loadState(cfg.statePath), now);
  const invoices = readInbox(cfg.inboxDir);
  const chain = await readChainStatus(cfg);
  return {
    name: "Payday Guard",
    at: new Date(now).toISOString(),
    killed: isKilled(cfg.killFile) || Boolean(chain?.killed),
    day: state.day,
    spentToday: state.spentToday,
    spentTodayUsd: fromAtomic(state.spentToday),
    dailyCap: cfg.dailyCap,
    dailyCapUsd: fromAtomic(cfg.dailyCap),
    maxPayment: cfg.maxPayment,
    maxPaymentUsd: fromAtomic(cfg.maxPayment),
    lastTick: state.lastTick,
    invoiceCount: invoices.length,
    paidCount: state.paidIds.size,
    allowlist: loadAllowlist(cfg.allowlistPath),
    broadcast: cfg.broadcast,
    chainId: cfg.chainId,
    guard: cfg.paydayGuardAddress || null,
    chain,
    pending: invoices
      .filter((inv) => inv.id && !state.paidIds.has(inv.id))
      .map((inv) => ({ id: inv.id, payee: inv.payee, amount: inv.amount, memo: inv.memo || "", file: inv._file })),
    audit: readAudit(cfg.auditPath, 40),
  };
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      if (!existsSync(htmlPath)) return send(res, 500, "web/index.html missing");
      return send(res, 200, readFileSync(htmlPath, "utf8"));
    }
    if (req.method === "GET" && url.pathname === "/api/status") {
      return send(res, 200, await statusBody());
    }
    if (req.method === "POST" && url.pathname === "/api/tick") {
      if (unauthorized(req)) return send(res, 401, { error: "unauthorized" });
      const result = await tick(cfg);
      return send(res, 200, result);
    }
    if (req.method === "POST" && url.pathname === "/api/kill") {
      if (unauthorized(req)) return send(res, 401, { error: "unauthorized" });
      const settlement = await kill(cfg, "status-page");
      return send(res, 200, { ok: true, settlement });
    }
    send(res, 404, { error: "not found" });
  } catch (err) {
    send(res, 500, { error: err.message || String(err) });
  }
});

const isMain = import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  server.listen(cfg.port, "127.0.0.1", () => {
    console.log(`Payday Guard status http://127.0.0.1:${cfg.port}`);
    const interval = setInterval(() => {
      tick(cfg).catch((err) => console.error("tick failed", err));
    }, cfg.tickIntervalSec * 1000);
    interval.unref?.();
    tick(cfg).catch((err) => console.error("tick failed", err));
  });
}

export { server };
