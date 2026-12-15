import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, check } from "../../src/scripts/designer/config.js";
import { guidePreview, revise } from "../../src/scripts/designer/guide.js";
import { createState, submitSentence } from "../../src/scripts/designer/state.js";

test("frame and mesh steps hide unfinished elements without mutating saved settings", () => {
  const original = Object.freeze({ ...DEFAULTS, gate: "sliding", ceiling: true });
  assert.deepEqual(guidePreview(original, 0), { ...original, gate: "none", ceiling: false });
  assert.deepEqual(guidePreview(original, 1), { ...original, gate: "none" });
  assert.equal(guidePreview(original, 2).gate, "sliding");
  assert.deepEqual(guidePreview(original, 3), original);
});

test("moving from a room to a single partition keeps a drawable gate and removes the roof", () => {
  const start = { ...DEFAULTS, width: 5, gateWall: "right", gateWidth: 7, ceiling: true, gateOffset: 1 };
  const next = revise(start, { walls: 1 });
  assert.equal(next.gateWall, "front");
  assert.equal(next.gateOffset, 0);
  assert.equal(next.gateWidth, 4);
  assert.equal(next.ceiling, false);
  assert.deepEqual(check(next), []);
  assert.equal(start.gateWall, "right");
});

test("guided edits keep the opening inside the shortened wall", () => {
  const next = revise({ ...DEFAULTS, gateOffset: 3.5 }, { width: 4 });
  assert.equal(next.gateOffset, 0.5);
  assert.deepEqual(check(next), []);
});

test("chat can adjust a guided design by a relative amount without a service", () => {
  let state = { ...createState(), config: revise(DEFAULTS, { width: 12 }) };
  for (const text of ["make it two feet wider", "6 inches taller", "make the gate 1 ft wider", "make it 3 feet shallower"]) {
    state = submitSentence(state, text);
    assert.deepEqual(state.sentences.at(-1).unclear, []);
  }
  assert.deepEqual(state.config, { ...DEFAULTS, width: 14, height: 8.5, gateWidth: 4, depth: 7 });
  assert.equal(submitSentence(state, "make the door two feet taller").config.height, 8.5);
});
