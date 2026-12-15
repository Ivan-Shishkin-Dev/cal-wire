import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readSetup } from "../../dev/design-assist.mjs";
import { MODEL, LIMIT, MAX_OUTPUT, HOLD, balance, withinBudget, BudgetError } from "../../dev/design-budget.mjs";

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), "cal-wire-budget-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const request = { model: MODEL, max_tokens: MAX_OUTPUT, service_tier: "standard_only" };
const reply = { model: MODEL, usage: { input_tokens: 3300, output_tokens: 500 } };

test("dev:ai opts in on a fresh clone and ordinary dev honors local setup", t => {
  const file = join(sandbox(t), ".env.local");
  assert.deepEqual(readSetup("dev:ai", file), { on: true, apiKey: "" });
  assert.equal(readSetup("dev", file).on, false);
  writeFileSync(file, "DESIGN_ASSIST=on");
  assert.equal(readSetup("dev", file).on, true);
  writeFileSync(file, "ANTHROPIC_API_KEY=fixture");
  assert.deepEqual(readSetup("dev", file), { on: true, apiKey: "fixture" });
});

test("the meter persists across connections and bills reported tokens in microdollars", async t => {
  const dir = sandbox(t);
  assert.equal(LIMIT, 50_000_000);
  assert.equal(balance(dir).used, 0);
  assert.equal(await withinBudget(request, async () => {
    assert.equal(balance(dir).used, HOLD);
    return reply;
  }, dir), reply);
  assert.equal(balance(dir).used, 23_200);
  assert.equal(balance(dir).holds, 0);
  await withinBudget(request, async () => ({ model: MODEL,
    usage: { ...reply.usage, cache_creation_input_tokens: 2, cache_read_input_tokens: 6 } }), dir);
  assert.equal(balance(dir).used, 46_418);
});

test("unknown charges stay reserved and unreadable storage prevents sending", async t => {
  const dir = sandbox(t);
  await assert.rejects(withinBudget(request, async () => { throw Error("timeout"); }, dir), /timeout/);
  await withinBudget(request, async () => ({}), dir);
  assert.equal(balance(dir).used, 2 * HOLD);
  assert.equal(balance(dir).holds, 2);
  const broken = join(dir, "broken");
  writeFileSync(broken, "unavailable");
  let sent = false;
  await assert.rejects(withinBudget(request, () => { sent = true; }, broken));
  assert.equal(sent, false);
});

test("the last available reservation cannot be spent twice, even during a pending call", async t => {
  const dir = sandbox(t);
  const noUsage = async () => ({});
  for (let i = 0; i < LIMIT / HOLD - 1; i++) await withinBudget(request, noUsage, dir);
  let finish;
  const last = withinBudget(request, () => new Promise(resolve => { finish = resolve; }), dir);
  assert.equal(balance(dir).used, LIMIT);
  await assert.rejects(withinBudget(request, assert.fail, dir), BudgetError);
  finish(reply);
  await last;
  assert.equal(balance(dir).used, LIMIT - HOLD + 23_200);
  await assert.rejects(withinBudget(request, assert.fail, dir), BudgetError);
});

test("price assumptions are enforced before any reservation", async t => {
  const dir = sandbox(t);
  for (const change of [{ model: "different" }, { max_tokens: 80_000 }, { system: "x".repeat(50_000) }, { service_tier: "auto" }]) {
    await assert.rejects(withinBudget({ ...request, ...change }, assert.fail, dir), BudgetError);
  }
  assert.equal(balance(dir).used, 0);
});
