import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, applyPatch, summaryLines } from "../../src/scripts/designer/config.js";
import { localReading, localQuestion, quantities, scopeText } from "../../src/scripts/designer/conversation.js";
import { gaps, shifted, travelNote } from "../../src/scripts/designer/placement.js";
import { readAnswer } from "../../src/scripts/designer/assist.js";

test("wall run includes gate and excludes existing walls for every layout", () => {
  for (const [walls, run] of [[4,40], [3,28], [2,20], [1,12]]) {
    const config = { ...DEFAULTS, width: 12, depth: 8, walls };
    assert.deepEqual(quantities(config), { run, footprint: walls === 1 ? null : 96 });
    assert.equal(quantities({ ...config, gate: "none" }).run, run);
  }
  assert.equal(quantities({ ...DEFAULTS, width: 62 }), null);
  assert.equal(quantities({ ...DEFAULTS, walls: 1, ceiling: true }), null);
});

test("keyboard placement reaches the whole fractional wall and agrees with the quote", () => {
  const config = { ...DEFAULTS, width: 14.5, gateWidth: 4, gateOffset: -5.25 };
  const { reach } = gaps(config);
  config.gateOffset = shifted(config.gateOffset, 1, reach);
  assert.equal(gaps(config).left, "1 in");
  assert.match(summaryLines(config)[3], /1 in from the left corner/);
  assert.equal(shifted(0, 1000, reach), 5.25);
  assert.equal(shifted(0, -1000, reach), -5.25);
  assert.equal(shifted(1/12, -1, reach), 0);
});

test("side gate positions use depth and keep the right and left gaps distinct", () => {
  assert.deepEqual(gaps({ ...DEFAULTS, gateWall:"right", depth: 8, gateWidth:4, gateOffset:1 }),
    { left:"3 ft", right:"1 ft", reach:2, offset:1 });
});

test("the offline designer can build, revise and reposition an opening", () => {
  let config = DEFAULTS;
  for (const text of ["I need tool storage in a corner with a sliding gate", "make it two feet wider", "move the gate to the left wall", "move it 1 ft right"]) {
    const result = localReading(text, config);
    assert.deepEqual(result.unclear, []);
    config = applyPatch(config, result.patch);
  }
  assert.deepEqual(config, { ...DEFAULTS, walls:2, gate:"sliding", width:12, gateWall:"left", gateOffset:1 });
  assert.deepEqual(localReading("move the gate to the back wall", config).patch, {});
  assert.equal(localReading("center the gate", config).patch.gateOffset, 0);
});

test("questions about price, options or area do not change the model", () => {
  const result = localQuestion("How much would this cost?", DEFAULTS);
  assert.deepEqual(result.patch, {});
  assert.match(result.reply, /request a quote/);
  assert.equal(localQuestion("How much space does this take up?", DEFAULTS).reply, scopeText(DEFAULTS));
  assert.match(localQuestion("What gate types are available?", DEFAULTS).reply, /double sliding/);
  assert.equal(localQuestion("Build a 12 by 8 with a sliding gate and give me an estimate", DEFAULTS), null);
});

test("a vague fallback requests details and explicit unsupported work still gets flagged", () => {
  assert.deepEqual(localReading("I want to store my bikes", DEFAULTS).unclear, []);
  assert.equal(localReading("I need lockers", DEFAULTS).unclear[0].why, "not-covered");
});

test("unverified amounts and delivery claims are dropped independently of valid edits", () => {
  for (const reply of ["It costs 500.", "That’s 4000 USD", "Five thousand dollars.", "In 3 weeks.", "£40 per panel"]) {
    const answer = readAnswer({ reply, settings: { width: 16 }, needsPerson: [] }, DEFAULTS);
    assert.equal(answer.reply, null);
    assert.deepEqual(answer.patch, { width: 16 });
  }
});

test("the Worker stores design and image together once without email credentials", async () => {
  const { default: worker } = await import("../../worker/index.mjs");
  const { buildRequest } = await import("../../src/scripts/designer/send.js");
  const { createState } = await import("../../src/scripts/designer/state.js");
  const state = createState();
  Object.assign(state.config, { walls: 3, width: 14, gate: "sliding", gateWidth: 4, gateOffset: 3, ceiling: true });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  const request = buildRequest({
    state, titles: { "type-101": "Woven wire partitions", square: "square weave" },
    email: "workshop@example.invalid", snapshot: new Blob([png], { type: "image/png" }),
  });
  const saved = new Map();
  const pending = [];
  const env = { QUOTES: { async put(key, bytes, options) {
    if (saved.has(key)) return null;
    saved.set(key, new Response(bytes, { headers: { "Content-Type": options.httpMetadata.contentType } }));
    return {};
  } } };
  for (const status of [201, 200]) {
    const body = new Response(request);
    const bytes = await body.arrayBuffer();
    const req = new Request("https://example.invalid/api/quotes", {
      method: "POST", body: bytes,
      headers: { "Content-Type": body.headers.get("content-type"), "Content-Length": String(bytes.byteLength) },
    });
    const response = await worker.fetch(req, env, { waitUntil(task) { pending.push(task); } });
    assert.equal(response.status, status);
    assert.equal((await response.json()).reference, request.get("requestId"));
  }
  assert.deepEqual(await Promise.all(pending), ["unconfigured"]);
  assert.equal(saved.size, 1);
  const data = await saved.values().next().value.formData();
  assert.match(data.get("details"), /2 ft from the right corner/);
  assert.match(data.get("details"), /With ceiling panels/);
  assert.deepEqual(Buffer.from(await data.get("plan").arrayBuffer()), png);
});

test("a sliding leaf needs room on one side, a pair on both", () => {
  const config = { ...DEFAULTS, width: 8, gateWidth: 4, gate: "sliding", gateOffset: 0 };
  assert.match(travelNote(config), /clearance/);
  assert.equal(travelNote({ ...config, gateOffset: 2 }), "");
  assert.equal(travelNote({ ...config, gate: "double-sliding" }), "");
  assert.match(travelNote({ ...config, gate: "double-sliding", gateOffset: 2 }), /clearance/);
});
