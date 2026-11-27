import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decide, usdToAtomic, fromAtomic, normalizeAddress } from "../policy.js";

const alice = "0x1111111111111111111111111111111111111111";
const bob = "0x2222222222222222222222222222222222222222";

function state(over = {}) {
  return {
    killed: false,
    allowlist: { [alice]: "Alice Cleaning" },
    dailyCap: usdToAtomic("50"),
    maxPayment: usdToAtomic("50"),
    spentToday: 0,
    paidIds: new Set(),
    now: Date.parse("2026-11-27T18:00:00Z"),
    ...over,
  };
}

function inv(over = {}) {
  return {
    id: "inv-101",
    payee: alice,
    amount: "12.00",
    currency: "mUSD",
    due: "2026-11-28",
    memo: "November office clean",
    ...over,
  };
}

describe("usdToAtomic", () => {
  it("parses decimals up to 6 places", () => {
    assert.equal(usdToAtomic("12"), 12_000_000);
    assert.equal(usdToAtomic("12.50"), 12_500_000);
    assert.equal(usdToAtomic("0.000001"), 1);
    assert.equal(usdToAtomic("50.00"), 50_000_000);
  });
  it("rejects junk", () => {
    assert.equal(usdToAtomic("12.1234567"), null);
    assert.equal(usdToAtomic("-1"), null);
    assert.equal(usdToAtomic("1e6"), null);
    assert.equal(usdToAtomic("abc"), null);
  });
  it("round-trips", () => {
    assert.equal(fromAtomic(12_500_000), "12.5");
    assert.equal(fromAtomic(1), "0.000001");
  });
});

describe("normalizeAddress", () => {
  it("lowercases a valid address and rejects the zero address", () => {
    assert.equal(normalizeAddress("0x1111111111111111111111111111111111111111"), alice);
    assert.equal(normalizeAddress("0x0000000000000000000000000000000000000000"), null);
    assert.equal(normalizeAddress("1111"), null);
  });
});

describe("decide", () => {
  it("pays an allowlisted invoice under the caps", () => {
    const d = decide(inv(), state());
    assert.equal(d.action, "pay");
    assert.equal(d.amount, 12_000_000);
    assert.equal(d.payee, alice);
  });

  it("blocks a kill switch", () => {
    const d = decide(inv(), state({ killed: true }));
    assert.equal(d.action, "block");
    assert.equal(d.reason, "killed");
  });

  it("blocks an unknown payee", () => {
    const d = decide(inv({ payee: bob }), state());
    assert.equal(d.action, "block");
    assert.equal(d.reason, "payee-not-allowed");
  });

  it("blocks a duplicate invoice id", () => {
    const d = decide(inv(), state({ paidIds: new Set(["inv-101"]) }));
    assert.equal(d.action, "block");
    assert.equal(d.reason, "already-paid");
  });

  it("blocks over the per-payment cap", () => {
    const d = decide(inv({ amount: "50.000001" }), state());
    assert.equal(d.action, "block");
    assert.equal(d.reason, "exceeds-max-payment");
  });

  it("blocks when the daily cap would be exceeded", () => {
    const d = decide(inv({ id: "inv-105", amount: "45" }), state({ spentToday: 12_000_000 }));
    assert.equal(d.action, "block");
    assert.equal(d.reason, "exceeds-daily-cap");
  });

  it("blocks a stale invoice", () => {
    const d = decide(inv({ due: "2026-09-01" }), state());
    assert.equal(d.action, "block");
    assert.equal(d.reason, "stale-invoice");
  });

  it("blocks the wrong currency and a malformed amount", () => {
    assert.equal(decide(inv({ currency: "EUR" }), state()).reason, "wrong-currency");
    assert.equal(decide(inv({ amount: "12.00.1" }), state()).reason, "invalid-amount");
    assert.equal(decide(inv({ payee: "not-an-address" }), state()).reason, "invalid-payee");
    assert.equal(decide({ amount: "1" }, state()).reason, "invalid-invoice");
  });

  it("allows a second payment that still fits the daily cap", () => {
    const d = decide(inv({ id: "inv-106", amount: "38" }), state({ spentToday: 12_000_000 }));
    assert.equal(d.action, "pay");
  });
});
