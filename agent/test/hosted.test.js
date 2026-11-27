import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handle } from "../../hosted/demo.js";

const page = readFileSync(new URL("../../web/index.html", import.meta.url), "utf8");
const base = "https://demo.test";

async function call(method, path, cookie) {
  const headers = cookie ? { cookie } : {};
  const res = await handle(new Request(base + path, { method, headers }), page);
  const set = res.headers.get("set-cookie");
  return { res, cookie: set ? set.split(";")[0] : cookie };
}

test("hosted demo replays the scripted run in simulate mode", async () => {
  let { res, cookie } = await call("GET", "/");
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Hosted demo/);

  ({ res, cookie } = await call("POST", "/api/tick", cookie));
  const first = await res.json();
  assert.deepEqual(first.decisions.map((d) => [d.invoiceId, d.action, d.reason]), [
    ["inv-101", "pay", "ok"],
    ["inv-102", "block", "payee-not-allowed"],
    ["inv-103", "block", "exceeds-max-payment"],
    ["inv-105", "block", "exceeds-daily-cap"],
  ]);

  ({ res, cookie } = await call("POST", "/api/kill", cookie));
  ({ res, cookie } = await call("POST", "/api/tick", cookie));
  const after = await res.json();
  assert.deepEqual(after.decisions.map((d) => [d.invoiceId, d.action, d.reason]), [["inv-106", "block", "killed"]]);

  ({ res } = await call("GET", "/api/status", cookie));
  const s = await res.json();
  assert.equal(s.broadcast, false);
  assert.equal(s.killed, true);
  assert.equal(s.spentTodayUsd, "12");
  assert.ok(s.audit.every((a) => !a.settlement || a.settlement.mode === "simulate"));
});

test("fresh visitors start clean and reset clears state", async () => {
  const { res } = await call("GET", "/api/status");
  const s = await res.json();
  assert.equal(s.killed, false);
  assert.equal(s.pending.length, 4);
  const r = await call("GET", "/api/reset", "pg_demo=garbage");
  assert.equal(r.res.status, 303);
});
