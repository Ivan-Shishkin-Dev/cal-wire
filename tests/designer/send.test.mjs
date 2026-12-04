import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS } from "../../src/scripts/designer/config.js";
import { createState, submitSentence } from "../../src/scripts/designer/state.js";
import { productLabel, newRequestId, buildRequest } from "../../src/scripts/designer/send.js";

const titles = { "type-101": "Woven wire partitions", "type-202": "Welded wire partitions", "type-333": "Heavy-duty woven partitions", square: "square weave", diamond: "diamond weave" };
const workerId = /^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test("productLabel matches the quote form's values", () => {
  assert.equal(productLabel(DEFAULTS, titles), "Woven wire partitions (square weave)");
  assert.equal(productLabel({ ...DEFAULTS, weave: "diamond" }, titles), "Woven wire partitions (diamond weave)");
  assert.equal(productLabel({ ...DEFAULTS, system: "type-202" }, titles), "Welded wire partitions");
});

test("newRequestId matches the Worker's format", () => assert.match(newRequestId(), workerId));

test("buildRequest fills the Worker's fields", () => {
  const state = submitSentence(createState(), "10 by 12");
  const snapshot = new Blob(["x"], { type: "image/png" });
  const data = buildRequest({ state, titles, email: " pat@example.com ", name: "", snapshot });
  assert.equal(data.get("email"), "pat@example.com");
  assert.equal(data.get("name"), "pat@example.com");
  assert.equal(data.get("product"), "Woven wire partitions (square weave)");
  assert.ok(data.get("details").startsWith("Sent from the design tool."));
  assert.ok(data.get("details").length <= 1400);
  assert.match(data.get("requestId"), workerId);
  assert.equal(data.get("plan").name, "design-concept.png");
  assert.equal(data.get("company"), null);
});

test("buildRequest keeps a given name and skips a missing snapshot", () => {
  const data = buildRequest({ state: createState(), titles, email: "pat@example.com", name: "Pat", snapshot: null });
  assert.equal(data.get("name"), "Pat");
  assert.equal(data.get("plan"), null);
});
