import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS } from "../../src/scripts/designer/config.js";
import { readAnswer } from "../../src/scripts/designer/assist.js";

const empty = { system: null, weave: null, width: null, depth: null, height: null, walls: null, gate: null, gateWidth: null, gateWall: null, ceiling: null, finish: null };
const answer = (settings, unclear = []) => ({ settings: { ...empty, ...settings }, unclear });

test("readAnswer keeps the settings Claude filled and skips the empty ones", () => {
  const result = readAnswer(answer({ width: 12, depth: 20, ceiling: true, gate: "sliding" }), DEFAULTS);
  assert.deepEqual(result, { patch: { width: 12, depth: 20, ceiling: true, gate: "sliding" }, unclear: [] });
});

test("readAnswer drops fields and values outside the allowed set", () => {
  const result = readAnswer({
    settings: { ...empty, width: "ten", depth: -4, height: Infinity, walls: 7, system: "type-999", finish: "gold", gateWall: "roof", ceiling: "yes", price: 100 },
    unclear: [],
  }, DEFAULTS);
  assert.deepEqual(result, { patch: {}, unclear: [] });
});

test("readAnswer flags a gate type the system doesn't offer", () => {
  const result = readAnswer(answer({ gate: "double-swing" }), DEFAULTS);
  assert.deepEqual(result, { patch: {}, unclear: [{ words: "double swing gate", why: "not-offered" }] });
});

test("readAnswer checks the gate against the system set in the same answer", () => {
  const result = readAnswer(answer({ system: "type-202", gate: "double-swing" }), DEFAULTS);
  assert.deepEqual(result.patch, { system: "type-202", gate: "double-swing" });
  assert.deepEqual(result.unclear, []);
});

test("readAnswer keeps the words Claude couldn't place, short and few", () => {
  const result = readAnswer(answer({}, ["  dog kennel ", "x".repeat(200), 5, "", "a", "b", "c", "d", "e"]), DEFAULTS);
  assert.equal(result.unclear.length, 5);
  assert.deepEqual(result.unclear[0], { words: "dog kennel", why: "not-understood" });
  assert.equal(result.unclear[1].words.length, 60);
});

test("readAnswer returns null for anything that isn't an answer", () => {
  for (const bad of [null, "width 10", [], {}, { settings: null, unclear: [] }, { settings: {}, unclear: "none" }]) {
    assert.equal(readAnswer(bad, DEFAULTS), null);
  }
});
