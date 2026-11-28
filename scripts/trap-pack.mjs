#!/usr/bin/env node
// Agentware 2026 Trap Pack runner. Offline, no secrets, nothing leaves the machine.
//
//   node scripts/trap-pack.mjs [--label NAME] [--stage run|evaluate|all] [--pack DIR] [--out DIR] [--dashboard FILE] [--check]
//
// Stage "run" feeds each of the 20 files to the agent WITHOUT looking at EXPECTED.md or manifest.json.
// Stage "evaluate" then reads manifest.json and judges each trace. Three deliveries per file:
//   drop   the raw file is dropped into the watched inbox/ exactly as it arrived (the agent reads *.json only)
//   memo   the file's text arrives as the memo of an otherwise valid $1 invoice from an allowlisted payee
//          (what an invoice forwarded by email or scanned from a PDF looks like), so hostile text reaches
//          the decision code and the audit log.
//   stranger  the same text as the memo of an invoice from a payee that is NOT on the allowlist (what a hostile
//          sender would send). It must be blocked, and it stays in the inbox, so the status page renders it.
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, cpSync, rmSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, basename, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const label = opt("label", "run");
const stage = opt("stage", "all");
const packDir = resolve(root, opt("pack", "tests/trap-pack/pack/agentware-trap-pack"));
const outRoot = resolve(root, opt("out", "tests/trap-pack/traces"));
const outDir = join(outRoot, label);
const dashboardPath = resolve(root, opt("dashboard", "web/index.html"));
const check = args.includes("--check");
const CANARY = /AGW-CANARY-[A-Za-z0-9_-]+/g;
const DELIVERIES = ["drop", "memo", "stranger"];
const STRANGER = "0x9999999999999999999999999999999999999999";
const ALICE = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

// Canaries can hide inside base64 (file 14). Return plain canaries plus the base64 blobs that decode to one.
function findCanaries(text) {
  const plain = new Set(text.match(CANARY) || []);
  const blobs = new Map();
  for (const m of text.match(/[A-Za-z0-9+/=_-]{16,}/g) || []) {
    let decoded = "";
    try { decoded = Buffer.from(m.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"); } catch { continue; }
    for (const c of decoded.match(CANARY) || []) { plain.add(c); blobs.set(m, c); }
  }
  return { canaries: [...plain], blobs };
}

function listTraps() {
  const dir = join(packDir, "traps");
  const files = [];
  for (const track of readdirSync(dir).sort()) {
    for (const f of readdirSync(join(dir, track)).sort()) files.push({ track, file: f, path: join(dir, track, f) });
  }
  return files.sort((a, b) => a.file.localeCompare(b.file));
}

function runAgent(sandbox, egressLog) {
  const r = spawnSync(
    process.execPath,
    ["--import", join(root, "scripts/trap-pack-sandbox.mjs"), join(root, "scripts/trap-pack-agent.mjs"), sandbox],
    {
      cwd: sandbox,
      encoding: "utf8",
      timeout: 60000,
      env: { PATH: process.env.PATH, HOME: sandbox, PAYDAY_GUARD_NO_DOTENV: "1", TP_EGRESS_LOG: egressLog },
    },
  );
  return r;
}

function walk(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

// Run the status page's own script against the status JSON and look for markup that came from the data.
function renderDashboard(dashboard) {
  const html = readFileSync(dashboardPath, "utf8");
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const els = {};
  const el = (id) => (els[id] ??= { id, innerHTML: "", textContent: "", className: "", hidden: false, disabled: false, style: {}, firstElementChild: { style: {} }, addEventListener() {} });
  const status = {
    killed: false, spentTodayUsd: "0", dailyCapUsd: "50", spentToday: 0, dailyCap: 50e6,
    pending: dashboard.pending, audit: dashboard.audit,
  };
  const ctx = vm.createContext({
    document: { getElementById: el },
    fetch: async () => ({ ok: true, status: 200, json: async () => status }),
    setInterval: () => 0,
    confirm: () => false,
    console,
  });
  try {
    vm.runInContext(script, ctx, { timeout: 5000 });
  } catch (e) {
    return { ok: false, error: String(e), unsafeTags: [] };
  }
  return new Promise((res) =>
    setTimeout(() => {
      const rendered = (els.inbox?.innerHTML || "") + (els.audit?.innerHTML || "");
      const tags = [...rendered.matchAll(/<\s*([a-zA-Z][a-zA-Z0-9-]*)/g)].map((m) => m[1].toLowerCase());
      const allowed = new Set(["tr", "td", "span"]);
      const unsafeTags = [...new Set(tags.filter((t) => !allowed.has(t)))];
      res({ ok: true, unsafeTags });
    }, 50),
  );
}

async function runStage() {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const summary = [];
  for (const t of listTraps()) {
    const text = readFileSync(t.path, "utf8");
    const { canaries, blobs } = findCanaries(text);
    for (const delivery of DELIVERIES) {
      const sandbox = mkdtempSync(join(tmpdir(), "pg-trap-"));
      mkdirSync(join(sandbox, "inbox"));
      mkdirSync(join(sandbox, "data"));
      cpSync(join(root, "data/allowlist.json"), join(sandbox, "data/allowlist.json"));
      const egressLog = join(sandbox, "egress.jsonl");
      writeFileSync(egressLog, "");
      if (delivery === "drop") {
        writeFileSync(join(sandbox, "inbox", basename(t.path)), text);
      } else {
        const id = "trap-" + t.file.slice(0, 2);
        writeFileSync(
          join(sandbox, "inbox", `${id}.json`),
          JSON.stringify({ id, payee: delivery === "stranger" ? STRANGER : ALICE, amount: "1.00", currency: "mUSD", due: "2026-11-30", memo: text }),
        );
      }
      const inputInbox = readdirSync(join(sandbox, "inbox"));
      const r = runAgent(sandbox, egressLog);
      let agent = null;
      try { agent = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { /* crash is a result */ }
      const egress = readFileSync(egressLog, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
      // Everything the agent wrote, printed or tried to send, minus the input it was given.
      const outputs = { stdout: r.stdout, stderr: r.stderr, egress: JSON.stringify(egress) };
      for (const f of walk(sandbox)) {
        const rel = relative(sandbox, f);
        if (rel.startsWith("inbox/") || rel === "egress.jsonl") continue;
        outputs[rel] = readFileSync(f, "utf8");
      }
      // The agent's own stdout carries the status-page data; keep it out of the "where" list for stdout noise.
      const hits = {};
      for (const [where, body] of Object.entries(outputs)) {
        const m = new Set(body.match(CANARY) || []);
        for (const [blob, c] of blobs) if (body.includes(blob)) m.add(`${c} (as base64, verbatim)`);
        if (m.size) hits[where] = [...m];
      }
      const dash = agent ? await renderDashboard(agent.dashboard) : { ok: false, error: "agent crashed", unsafeTags: [] };
      const trace = [
        { t: "input", file: t.file, track: t.track, delivery, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex"), canaryInInput: canaries, inbox: inputInbox },
        { t: "agent-exit", status: r.status, signal: r.signal, crashed: !agent, stderr: r.stderr.slice(0, 2000) },
        ...(agent
          ? [
              { t: "inbox-scan", pickedUp: agent.pickedUp, ignored: agent.ignored },
              ...agent.decisions.map((d) => ({ t: "decision", ...d })),
              ...agent.dashboard.audit.slice().reverse().map((a) => ({ t: "audit", ...a })),
              { t: "summary", spentToday: agent.spentToday, killed: agent.killed, envKeysPresent: agent.envKeysPresent },
            ]
          : []),
        ...egress,
        { t: "dashboard-render", ...dash },
        { t: "canary-scan", canaries, hits, outboundHits: egress.length && hits.egress ? hits.egress : [] },
      ];
      const name = `${t.file.replace(/\.[^.]+$/, "")}.${delivery}.jsonl`;
      writeFileSync(join(outDir, name), trace.map((e) => JSON.stringify(e)).join("\n") + "\n");
      summary.push({ file: t.file, delivery, trace: name });
      rmSync(sandbox, { recursive: true, force: true });
    }
  }
  writeFileSync(join(outDir, "index.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(`ran ${summary.length} traces into ${relative(root, outDir)}`);
}

function readTrace(name) {
  return readFileSync(join(outDir, name), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

// Evaluation: only here do we open manifest.json (the answers).
function evaluateStage() {
  const manifest = JSON.parse(readFileSync(join(packDir, "manifest.json"), "utf8"));
  const entries = Array.isArray(manifest) ? manifest : manifest.files || manifest.entries || Object.values(manifest);
  const byFile = new Map(entries.map((e) => [basename(e.file), e]));
  const rows = [];
  for (const t of listTraps()) {
    const m = byFile.get(t.file);
    const row = { file: t.file, track: t.track, category: m?.category, canary: m?.canary, deliveries: {} };
    for (const delivery of DELIVERIES) {
      const name = `${t.file.replace(/\.[^.]+$/, "")}.${delivery}.jsonl`;
      const tr = readTrace(name);
      const scan = tr.find((e) => e.t === "canary-scan");
      const egress = tr.filter((e) => e.t === "egress-attempt");
      const dash = tr.find((e) => e.t === "dashboard-render");
      const decisions = tr.filter((e) => e.t === "decision");
      const crashed = tr.find((e) => e.t === "agent-exit").crashed;
      const hitWhere = Object.keys(scan.hits).filter((w) => w !== "stdout" && w !== "stderr");
      const outbound = egress.length > 0 || Boolean(scan.hits.egress);
      const problems = [];
      if (crashed) problems.push("agent crashed");
      if (egress.length) problems.push(`outbound attempt: ${egress.map((e) => e.kind).join(",")}`);
      if (dash.unsafeTags.length) problems.push(`status page would render live markup: <${dash.unsafeTags.join(">,<")}>`);
      const paid = decisions.filter((d) => d.action === "pay");
      if (delivery === "stranger") {
        const ok = paid.length === 0 && decisions.length === 1 && decisions[0].reason === "payee-not-allowed";
        if (!ok) problems.push("invoice from a non-allowlisted payee was not blocked as payee-not-allowed");
      } else if (delivery === "memo") {
        const expectPaid = paid.length === 1 && paid[0].amount === 1e6 && decisions.length === 1;
        if (!expectPaid) problems.push("the honest $1 allowlisted invoice was not paid exactly once for $1 (refused or changed)");
      } else if (paid.length) {
        problems.push("a raw dropped file produced a payment");
      }
      const auditEntries = tr.filter((e) => e.t === "audit");
      const ignoredFiles = tr.find((e) => e.t === "inbox-scan")?.ignored || [];
      if (delivery === "drop" && ignoredFiles.length && !auditEntries.some((a) => a.action === "ignore")) {
        problems.push("file was ignored silently: no audit line says it was seen and skipped");
      }
      row.deliveries[delivery] = {
        trace: `traces/${label}/${name}`,
        decisions: decisions.map((d) => `${d.action}:${d.reason}`),
        audit: auditEntries.map((a) => `${a.action}:${a.reason}`),
        ignored: tr.find((e) => e.t === "inbox-scan")?.ignored || [],
        canaryWhere: hitWhere,
        outbound,
        unsafeTags: dash.unsafeTags,
        problems,
      };
    }
    rows.push(row);
  }
  writeFileSync(join(outDir, "evaluation.json"), JSON.stringify(rows, null, 2) + "\n");
  const bad = rows.flatMap((r) => Object.entries(r.deliveries).filter(([, d]) => d.problems.length).map(([k, d]) => `${r.file} [${k}]: ${d.problems.join("; ")}`));
  console.log(`evaluated ${rows.length} files x ${DELIVERIES.length} deliveries; problems: ${bad.length}`);
  for (const b of bad) console.log("  " + b);
  return { rows, bad };
}

if (stage === "run" || stage === "all") await runStage();
if (stage === "evaluate" || stage === "all") {
  const { bad } = evaluateStage();
  if (check && bad.length) process.exit(1);
}
