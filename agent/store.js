import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";

export function ensureDir(path) {
  mkdirSync(path, { recursive: true });
}

export function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, "utf8"));
}

export function writeJson(path, value) {
  ensureDir(dirname(path));
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

export function isKilled(killFile) {
  return existsSync(killFile);
}

export function setKilled(killFile, on, by) {
  ensureDir(dirname(killFile));
  if (on) {
    writeFileSync(killFile, JSON.stringify({ killed: true, by, at: new Date().toISOString() }) + "\n");
  } else if (existsSync(killFile)) {
    unlinkSync(killFile);
  }
}

export function loadAllowlist(path) {
  const raw = readJson(path, {});
  const out = {};
  for (const [addr, name] of Object.entries(raw)) {
    out[addr.toLowerCase()] = String(name);
  }
  return out;
}

export function loadState(path) {
  const raw = readJson(path, { spentToday: 0, day: "", paidIds: [], decidedIds: [], lastTick: null });
  return {
    spentToday: Number(raw.spentToday) || 0,
    day: raw.day || utcDay(Date.now()),
    paidIds: new Set(Array.isArray(raw.paidIds) ? raw.paidIds : []),
    decidedIds: new Set(Array.isArray(raw.decidedIds) ? raw.decidedIds : raw.paidIds || []),
    lastTick: raw.lastTick || null,
  };
}

export function saveState(path, state) {
  writeJson(path, {
    spentToday: state.spentToday,
    day: state.day,
    paidIds: [...state.paidIds],
    decidedIds: [...state.decidedIds],
    lastTick: state.lastTick,
  });
}

export function utcDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function rollDay(state, now = Date.now()) {
  const day = utcDay(now);
  if (state.day !== day) {
    state.day = day;
    state.spentToday = 0;
  }
  return state;
}

export function readInbox(dir) {
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir).filter((f) => f.endsWith(".json") && !f.startsWith("."));
  files.sort();
  const invoices = [];
  for (const file of files) {
    const path = join(dir, file);
    try {
      const data = JSON.parse(readFileSync(path, "utf8"));
      invoices.push({ ...data, _file: file, _path: path });
    } catch (err) {
      invoices.push({ id: file, _file: file, _path: path, _parseError: String(err.message || err) });
    }
  }
  return invoices;
}

/** Files in the inbox the agent does not read as invoices (anything that is not *.json, dotfiles aside). */
export function listIgnored(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.endsWith(".json") && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort();
}

export function appendAudit(path, entry) {
  ensureDir(dirname(path));
  appendFileSync(path, JSON.stringify(entry) + "\n");
}

export function readAudit(path, limit = 100) {
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean);
  const slice = lines.slice(-limit);
  const rows = [];
  for (const line of slice) {
    try {
      rows.push(JSON.parse(line));
    } catch {
      rows.push({ parseError: true, raw: line });
    }
  }
  return rows.reverse();
}
