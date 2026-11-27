// Logic of the hosted read-only demo of Payday Guard (Cloudflare Worker).
// Simulate mode only: no chain, no keys, BROADCAST off. Each visitor's demo state
// lives in a cookie in their own browser, so nobody can affect anyone else's run.
// The decisions come from the same agent/policy.js the real agent uses.
import { decide, fromAtomic, normalizeAddress } from "../agent/policy.js";
import allowlistJson from "../data/allowlist.json" with { type: "json" };
import inv101 from "../inbox/examples/inv-101-alice.json" with { type: "json" };
import inv102 from "../inbox/examples/inv-102-unknown.json" with { type: "json" };
import inv103 from "../inbox/examples/inv-103-over-max.json" with { type: "json" };
import inv105 from "../inbox/examples/inv-105-daily-cap.json" with { type: "json" };
import inv106 from "../inbox/examples/inv-106-after-kill.json" with { type: "json" };

const DAILY_CAP = 50_000_000; // $50 in 6-decimal mUSD, same default as the agent
const MAX_PAYMENT = 50_000_000; // $50, same default as the agent
const FIRST_INBOX = [inv101, inv102, inv103, inv105];
const AFTER_KILL = inv106; // dropped into the inbox once the kill switch is armed, like scripts/demo.sh
const COOKIE = "pg_demo";

const allowlist = Object.fromEntries(
  Object.entries(allowlistJson).map(([addr, name]) => [normalizeAddress(addr), name]),
);

function fresh() {
  return { spent: 0, decided: [], paid: [], killed: false, audit: [], lastTick: null };
}

function readState(request) {
  const raw = (request.headers.get("cookie") || "")
    .split(/;\s*/)
    .find((c) => c.startsWith(COOKIE + "="));
  if (!raw) return fresh();
  try {
    const s = JSON.parse(decodeURIComponent(raw.slice(COOKIE.length + 1)));
    if (typeof s !== "object" || !Array.isArray(s.audit)) return fresh();
    return { ...fresh(), ...s };
  } catch {
    return fresh();
  }
}

function cookieFor(state) {
  return `${COOKIE}=${encodeURIComponent(JSON.stringify(state))}; Path=/; Max-Age=86400; SameSite=Lax; Secure; HttpOnly`;
}

function inbox(state) {
  return state.killed ? [...FIRST_INBOX, AFTER_KILL] : FIRST_INBOX;
}

export function runTick(state, now = Date.now()) {
  const decisions = [];
  for (const invoice of inbox(state)) {
    if (state.decided.includes(invoice.id)) continue;
    const d = decide(invoice, {
      killed: state.killed,
      allowlist,
      dailyCap: DAILY_CAP,
      maxPayment: MAX_PAYMENT,
      spentToday: state.spent,
      paidIds: new Set(state.paid),
      now,
    });
    if (d.action === "pay") {
      state.spent += d.amount;
      state.paid.push(d.invoiceId);
    }
    state.decided.push(d.invoiceId);
    state.audit.unshift({
      at: new Date(now).toISOString(),
      action: d.action,
      reason: d.reason,
      detail: d.detail,
      invoiceId: d.invoiceId,
      settlement: { mode: "simulate" },
    });
    decisions.push(d);
  }
  state.lastTick = new Date(now).toISOString();
  return decisions;
}

function status(state) {
  return {
    name: "Payday Guard",
    mode: "hosted-demo",
    note: "Simulate mode. No chain, no keys, BROADCAST off. State is kept in a cookie in your browser.",
    at: new Date().toISOString(),
    killed: state.killed,
    spentToday: state.spent,
    spentTodayUsd: fromAtomic(state.spent),
    dailyCap: DAILY_CAP,
    dailyCapUsd: fromAtomic(DAILY_CAP),
    maxPayment: MAX_PAYMENT,
    maxPaymentUsd: fromAtomic(MAX_PAYMENT),
    lastTick: state.lastTick,
    allowlist,
    broadcast: false,
    pending: inbox(state)
      .filter((i) => !state.decided.includes(i.id))
      .map((i) => ({ id: i.id, payee: i.payee, amount: i.amount, memo: i.memo || "" })),
    audit: state.audit.slice(0, 40),
  };
}

const BANNER = `<div style="background:#2a2418;border:1px solid #5a4a2a;border-radius:10px;padding:10px 14px;margin:0 0 24px;font:14px/1.4 system-ui,sans-serif;color:#e9dcc4">
<b>Hosted demo</b> · simulate mode: no chain, no keys, nothing is paid. Your run is stored in a cookie in this browser only.
Click <b>Run tick</b>, then <b>Kill switch</b> (inv-106 arrives), then <b>Run tick</b> again.
<a href="/api/reset" style="color:#c6d46e">Reset</a> · <a href="https://github.com/yayguru/payday-guard" style="color:#c6d46e">Source</a></div>`;

function json(body, state, code = 200) {
  const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
  if (state) headers["set-cookie"] = cookieFor(state);
  return new Response(JSON.stringify(body), { status: code, headers });
}

export async function handle(request, page) {
  {
    const url = new URL(request.url);
    const state = readState(request);
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      const html = page.replace("<body>", "<body>" + BANNER);
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
    if (request.method === "GET" && url.pathname === "/health") return json({ ok: true, mode: "hosted-demo", broadcast: false });
    if (request.method === "GET" && url.pathname === "/api/status") return json(status(state), null);
    if (request.method === "POST" && url.pathname === "/api/tick") {
      const decisions = runTick(state);
      return json({ decisions, killed: state.killed }, state);
    }
    if (request.method === "POST" && url.pathname === "/api/kill") {
      if (!state.killed) {
        state.killed = true;
        state.audit.unshift({ at: new Date().toISOString(), action: "kill", reason: "kill-switch", detail: "Kill switch armed from the status page. No payments go out.", invoiceId: "", settlement: { mode: "simulate" } });
      }
      return json({ ok: true, settlement: { mode: "simulate" } }, state);
    }
    if (url.pathname === "/api/reset") {
      return new Response(null, { status: 303, headers: { location: "/", "set-cookie": cookieFor(fresh()) } });
    }
    return json({ error: "not found" }, null, 404);
  }
}
