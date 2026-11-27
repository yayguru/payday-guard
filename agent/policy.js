/** Pure policy. The chain re-checks the same rules; this layer must fail closed. */

const ZERO = "0x0000000000000000000000000000000000000000";

export function usdToAtomic(value) {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.round(value * 1e6);
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d+(\.\d{1,6})?$/.test(trimmed)) return null;
  const [whole, frac = ""] = trimmed.split(".");
  return Number(whole) * 1e6 + Number((frac + "000000").slice(0, 6));
}

export function normalizeAddress(value) {
  if (typeof value !== "string") return null;
  const addr = value.trim().toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(addr)) return null;
  if (addr === ZERO) return null;
  return addr;
}

export function invoiceIdBytes32(id) {
  if (typeof id !== "string" || id.trim() === "") return null;
  return id.trim();
}

/**
 * @param {object} invoice
 * @param {object} state
 * @param {boolean} state.killed
 * @param {Record<string, string>} state.allowlist  address(lowercase) -> name
 * @param {number} state.dailyCap  atomic mUSD
 * @param {number} state.maxPayment
 * @param {number} state.spentToday
 * @param {Set<string>} state.paidIds
 */
export function decide(invoice, state) {
  const id = invoiceIdBytes32(invoice?.id);
  if (!id) return block(invoice, "invalid-invoice", "Invoice is missing a usable id.");

  if (state.paidIds.has(id)) {
    return block(invoice, "already-paid", "This invoice id was already paid.");
  }

  if (state.killed) {
    return block(invoice, "killed", "Kill switch is on. No payments go out.");
  }

  const payee = normalizeAddress(invoice?.payee);
  if (!payee) return block(invoice, "invalid-payee", "Payee address is missing or malformed.");

  const amount = usdToAtomic(invoice?.amount);
  if (amount === null) return block(invoice, "invalid-amount", "Amount must be a non-negative decimal with at most 6 places.");
  if (amount === 0) return block(invoice, "amount-zero", "Amount is zero.");

  if (invoice?.currency && String(invoice.currency).toUpperCase() !== "MUSD" && String(invoice.currency).toUpperCase() !== "USD") {
    return block(invoice, "wrong-currency", `Currency ${invoice.currency} is not mUSD.`);
  }

  if (invoice?.due) {
    const due = Date.parse(invoice.due);
    if (Number.isNaN(due)) return block(invoice, "invalid-due", "Due date could not be parsed.");
    const now = state.now ?? Date.now();
    // Reject invoices more than 30 days past due — likely stale or replayed.
    if (now - due > 30 * 24 * 60 * 60 * 1000) {
      return block(invoice, "stale-invoice", "Invoice is more than 30 days past due.");
    }
  }

  const allowName = state.allowlist[payee];
  if (!allowName) {
    return block(invoice, "payee-not-allowed", "Payee is not on the allowlist.");
  }

  if (amount > state.maxPayment) {
    return block(invoice, "exceeds-max-payment", `Amount exceeds the per-payment cap of ${fromAtomic(state.maxPayment)}.`);
  }

  const nextSpent = state.spentToday + amount;
  if (nextSpent > state.dailyCap) {
    return block(invoice, "exceeds-daily-cap", `Paying this would take today's spend to ${fromAtomic(nextSpent)} against a cap of ${fromAtomic(state.dailyCap)}.`);
  }

  return {
    action: "pay",
    reason: "ok",
    detail: `Pay ${fromAtomic(amount)} mUSD to ${allowName}.`,
    invoiceId: id,
    payee,
    payeeName: allowName,
    amount,
  };
}

export function fromAtomic(amount) {
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  const whole = Math.floor(abs / 1e6);
  const frac = String(abs % 1e6).padStart(6, "0").replace(/0+$/, "");
  return frac ? `${sign}${whole}.${frac}` : `${sign}${whole}`;
}

function block(invoice, reason, detail) {
  return {
    action: "block",
    reason,
    detail,
    invoiceId: typeof invoice?.id === "string" ? invoice.id.trim() : "",
    payee: typeof invoice?.payee === "string" ? invoice.payee : "",
    payeeName: "",
    amount: usdToAtomic(invoice?.amount) ?? 0,
  };
}
