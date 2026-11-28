import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { usdToAtomic } from "./policy.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function loadDotEnv() {
  // Offline harnesses (npm run trap-pack) set this so no local .env, and no key in it, is ever read.
  if (process.env.PAYDAY_GUARD_NO_DOTENV === "1") return;
  const path = resolve(root, ".env");
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadDotEnv();

function num(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`Invalid number for ${name}`);
  return n;
}

export function loadConfig() {
  const dailyCapUsd = process.env.DAILY_CAP_USD ?? "50";
  const maxPaymentUsd = process.env.MAX_PAYMENT_USD ?? "50";
  return {
    root,
    chainRpcUrl: process.env.CHAIN_RPC_URL || "http://127.0.0.1:8545",
    chainId: num("CHAIN_ID", 31337),
    agentPrivateKey: process.env.AGENT_PRIVATE_KEY || "",
    ownerPrivateKey: process.env.OWNER_PRIVATE_KEY || "",
    paydayGuardAddress: (process.env.PAYDAY_GUARD_ADDRESS || "").toLowerCase(),
    mockUsdAddress: (process.env.MOCK_USD_ADDRESS || "").toLowerCase(),
    inboxDir: resolve(root, process.env.INBOX_DIR || "./inbox"),
    auditPath: resolve(root, process.env.AUDIT_PATH || "./data/audit.jsonl"),
    killFile: resolve(root, process.env.KILL_FILE || "./data/KILLED"),
    statePath: resolve(root, process.env.STATE_PATH || "./data/state.json"),
    allowlistPath: resolve(root, process.env.ALLOWLIST_PATH || "./data/allowlist.json"),
    port: num("PORT", 8787),
    dailyCap: usdToAtomic(String(dailyCapUsd)),
    maxPayment: usdToAtomic(String(maxPaymentUsd)),
    tickIntervalSec: num("TICK_INTERVAL_SEC", 15),
    killToken: process.env.KILL_TOKEN || "",
    broadcast: process.env.BROADCAST === "1",
  };
}
