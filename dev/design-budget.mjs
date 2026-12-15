// Shared by Cal Wire previews under one OS login, outside the served repository.
// Integer microdollars. Standard rates per million tokens, checked 2026-12-15.
// https://platform.claude.com/docs/en/models/opus-5-5/overview
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const MODEL = "claude-opus-5-5";
export const LIMIT = 50_000_000;
export const MAX_OUTPUT = 8000;
// Plain text only, no tools, cache writes or premium routing. Allow 64k input
// tokens for 48 KiB of JSON plus protocol overhead, and round the hold up.
const MAX_BYTES = 48 * 1024;
export const HOLD = 500_000;
const base = process.platform === "darwin" ? join(homedir(), "Library", "Application Support")
  : process.env.LOCALAPPDATA || process.env.XDG_STATE_HOME || join(homedir(), ".local", "state");
const directory = join(base, "cal-wire");

function withLedger(dir, action) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dir, "design-budget.sqlite"));
  try {
    db.exec(`PRAGMA busy_timeout=2500;
      CREATE TABLE IF NOT EXISTS requests (
        amount INTEGER NOT NULL CHECK(amount >= 0),
        pending INTEGER NOT NULL DEFAULT 1
      ) STRICT`);
    return action(db);
  } finally {
    db.close();
  }
}

export function balance(dir = directory) {
  return withLedger(dir, db => db.prepare(`
    SELECT coalesce(sum(amount), 0) AS used, coalesce(sum(pending), 0) AS holds FROM requests
  `).get());
}

export class BudgetError extends Error {}

export async function withinBudget(request, send, dir = directory) {
  if (request.model !== MODEL || request.max_tokens !== MAX_OUTPUT || request.service_tier !== "standard_only" ||
      Buffer.byteLength(JSON.stringify(request)) > MAX_BYTES) {
    throw new BudgetError("Request outside the local AI budget rules.");
  }
  // One atomic statement across tabs, restarts and concurrent dev servers.
  // No network request unless the reservation is already durable.
  const reservation = withLedger(dir, db => db.prepare(`
    INSERT INTO requests(amount) SELECT ?
    WHERE (SELECT coalesce(sum(amount), 0) FROM requests) <= ?
  `).run(HOLD, LIMIT - HOLD));
  if (!reservation.changes) throw new BudgetError("Local AI budget too low for another request.");

  // If the server crashes, times out or gets no usable meter, keep the hold.
  const response = await send(request);
  const usage = response.usage;
  const counts = [usage?.input_tokens, usage?.output_tokens,
    usage?.cache_creation_input_tokens ?? 0, usage?.cache_read_input_tokens ?? 0];
  if (response.model === MODEL && counts.every(n => Number.isSafeInteger(n) && n >= 0) &&
      (!usage.speed || usage.speed === "standard") && (!usage.service_tier || usage.service_tier === "standard")) {
    const [input, output, writes, hits] = counts;
    // Round cache writes up to the one-hour rate and cache reads up to a microdollar.
    const charge = input * 4 + output * 20 + writes * 8 + Math.ceil(hits / 5);
    withLedger(dir, db => db.prepare("UPDATE requests SET amount=?, pending=0 WHERE rowid=?")
      .run(charge, reservation.lastInsertRowid));
  }
  return response;
}

if (import.meta.main) {
  const { used, holds } = balance();
  console.log(`Cal Wire local AI budget: $${(used / 1e6).toFixed(6)} of $${LIMIT / 1e6} counted, including ${holds} open or unconfirmed holds. ` +
    (used + HOLD <= LIMIT ? "Room for another request." : "Built-in commands only."));
}
