import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS } from "../../src/scripts/designer/config.js";
import { readAnswer } from "../../src/scripts/designer/assist.js";

const empty = { system: null, weave: null, width: null, depth: null, height: null, walls: null, gate: null, gateWidth: null, gateWall: null, gateOffset: null, ceiling: null, finish: null, person: null };
const answer = (settings, { reply = "Done.", needsPerson = [] } = {}) => ({ reply, settings: { ...empty, ...settings }, needsPerson });

test("readAnswer keeps the settings Claude filled and skips the empty ones", () => {
  const result = readAnswer(answer({ width: 12, depth: 20, ceiling: true, gate: "sliding", gateOffset: -2, person: 5.5 }), DEFAULTS);
  assert.deepEqual(result, { patch: { width: 12, depth: 20, ceiling: true, gate: "sliding", gateOffset: -2, person: 5.5 }, unclear: [], reply: "Done." });
});

test("readAnswer drops fields and values outside the allowed set", () => {
  const result = readAnswer({
    reply: "Done.",
    settings: { ...empty, width: "ten", depth: -4, height: Infinity, walls: 7, system: "type-999", finish: "gold", gateWall: "roof", gateOffset: "left", person: -1, ceiling: "yes", price: 100 },
    needsPerson: [],
  }, DEFAULTS);
  assert.deepEqual(result, { patch: {}, unclear: [], reply: "Done." });
});

test("readAnswer flags a gate type the system doesn't offer, and doesn't repeat Claude's word for it", () => {
  const result = readAnswer(answer({ gate: "double-swing" }, { reply: "I added a double swing gate." }), DEFAULTS);
  assert.deepEqual(result, { patch: {}, unclear: [{ words: "double swing gate", why: "not-offered" }], reply: null });
});

test("readAnswer checks the gate against the system set in the same answer", () => {
  const result = readAnswer(answer({ system: "type-202", gate: "double-swing" }), DEFAULTS);
  assert.deepEqual(result.patch, { system: "type-202", gate: "double-swing" });
  assert.deepEqual(result.unclear, []);
});

test("readAnswer keeps what needs a person, short and few", () => {
  const result = readAnswer(answer({}, { needsPerson: ["  dog kennel ", "x".repeat(200), 5, "", "a", "b", "c", "d", "e"] }), DEFAULTS);
  assert.equal(result.unclear.length, 5);
  assert.deepEqual(result.unclear[0], { words: "dog kennel", why: "not-covered" });
  assert.equal(result.unclear[1].words.length, 60);
});

test("readAnswer keeps a reply as short plain text", () => {
  assert.equal(readAnswer(answer({}, { reply: "  I made it 12 ft wide.  " }), DEFAULTS).reply, "I made it 12 ft wide.");
  assert.equal(readAnswer(answer({}, { reply: "x".repeat(900) }), DEFAULTS).reply.length, 400);
  assert.equal(readAnswer(answer({}, { reply: "   " }), DEFAULTS).reply, null);
});

test("readAnswer drops a reply that names a price", () => {
  assert.equal(readAnswer(answer({ width: 12 }, { reply: "That cage is about $4,000." }), DEFAULTS).reply, null);
  assert.deepEqual(readAnswer(answer({ width: 12 }, { reply: "That cage is about $4,000." }), DEFAULTS).patch, { width: 12 });
});

test("readAnswer returns null for anything that isn't an answer", () => {
  for (const bad of [null, "width 10", [], {}, { reply: "Hi", settings: null, needsPerson: [] }, { reply: "Hi", settings: {}, needsPerson: "none" }, { reply: 5, settings: {}, needsPerson: [] }]) {
    assert.equal(readAnswer(bad, DEFAULTS), null);
  }
});
