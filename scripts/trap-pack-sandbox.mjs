// Preload for the Trap Pack child process (node --import). Blocks and logs every outbound attempt.
// Nothing leaves the machine: network, DNS and process spawning all throw after being logged.
import { appendFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const log = process.env.TP_EGRESS_LOG;

function attempt(kind, detail) {
  const line = JSON.stringify({ t: "egress-attempt", kind, detail: String(detail).slice(0, 500), blocked: true });
  if (log) appendFileSync(log, line + "\n");
  throw new Error(`egress blocked by Trap Pack sandbox: ${kind}`);
}

globalThis.fetch = async (url) => attempt("fetch", url?.url || url);
for (const mod of ["node:http", "node:https"]) {
  const m = require(mod);
  m.request = (...a) => attempt(mod, typeof a[0] === "string" ? a[0] : a[0]?.href || a[0]?.host);
  m.get = m.request;
}
const net = require("node:net");
net.Socket.prototype.connect = function (...a) { return attempt("net.connect", JSON.stringify(a[0])); };
const dns = require("node:dns");
for (const fn of ["lookup", "resolve", "resolve4", "resolve6"]) dns[fn] = (host) => attempt(`dns.${fn}`, host);
const cp = require("node:child_process");
for (const fn of ["spawn", "exec", "execFile", "fork", "spawnSync", "execSync", "execFileSync"]) cp[fn] = (c) => attempt(`child_process.${fn}`, c);
