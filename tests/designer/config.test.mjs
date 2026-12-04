import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, LIMITS, applyPatch, check, drawable, formatFeet, summaryLines } from "../../src/scripts/designer/config.js";

const with_ = patch => ({ ...DEFAULTS, ...patch });

test("defaults have no issues", () => assert.deepEqual(check(DEFAULTS), []));

test("check flags sizes outside the limits", () => {
  assert.deepEqual(check(with_({ height: 13 })), [{ field: "height", why: "out-of-range" }]);
  assert.deepEqual(check(with_({ width: 80 })), [{ field: "width", why: "out-of-range" }]);
  assert.deepEqual(check(with_({ width: 0 })), [{ field: "width", why: "out-of-range" }]);
  assert.deepEqual(check(with_({ gateWidth: 12 })), [{ field: "gateWidth", why: "out-of-range" }]);
});

test("check ignores depth on a straight run and gate width with no gate", () => {
  assert.deepEqual(check(with_({ walls: 1, depth: 500 })), []);
  assert.deepEqual(check(with_({ gate: "none", gateWidth: 99 })), []);
});

test("check flags a gate as wide as its wall, and a gate on a missing wall", () => {
  assert.deepEqual(check(with_({ width: 5, gateWidth: 6 })), [{ field: "gateWidth", why: "gate-too-wide" }]);
  assert.deepEqual(check(with_({ walls: 3, gateWall: "back" })), [{ field: "gateWall", why: "no-such-wall" }]);
});

test("applyPatch resets a gate the new system doesn't offer", () => {
  assert.equal(applyPatch(with_({ gate: "double-sliding" }), { system: "type-202" }).gate, "swing");
  assert.equal(applyPatch(with_({ gate: "sliding" }), { system: "type-202" }).gate, "sliding");
});

test("applyPatch moves the gate to the front when its wall is removed", () => {
  assert.equal(applyPatch(with_({ gateWall: "back" }), { walls: 3 }).gateWall, "front");
  assert.equal(applyPatch(with_({ walls: 3 }), { gateWall: "back" }).gateWall, "back");
});

test("applyPatch doesn't change its input", () => {
  const before = with_({});
  applyPatch(before, { height: 9 });
  assert.deepEqual(before, DEFAULTS);
});

test("drawable holds sizes inside the limits and never returns NaN", () => {
  assert.equal(drawable(with_({ width: 80 })).width, 60);
  assert.equal(drawable(with_({ height: 5 })).height, 7);
  assert.equal(drawable(with_({ width: 5, gateWidth: 6 })).gateWidth, 4);
  assert.equal(drawable(with_({ walls: 3, gateWall: "back" })).gateWall, "front");
  for (const bad of [NaN, 0, 1000, -3]) {
    const d = drawable(with_({ width: bad, depth: bad, height: bad, gateWidth: bad }));
    for (const key of ["width", "depth", "height", "gateWidth"]) assert.ok(Number.isFinite(d[key]), key);
    assert.ok(d.width >= LIMITS.side[0] && d.width <= LIMITS.side[1]);
  }
});

test("formatFeet writes feet and inches", () => {
  assert.equal(formatFeet(10), "10 ft");
  assert.equal(formatFeet(10.5), "10 ft 6 in");
  assert.equal(formatFeet(3.5), "3 ft 6 in");
  assert.equal(formatFeet(9.999), "10 ft");
});

test("summaryLines describes the design", () => {
  const text = summaryLines(DEFAULTS).join("\n");
  for (const part of ["Type 101", "square", "10 ft", "8 ft", "swing gate", "3 ft", "front", "Galvanized"]) assert.ok(text.includes(part), part);
  assert.ok(!summaryLines(with_({ system: "type-202" })).join("\n").includes("weave"));
  assert.ok(!summaryLines(with_({ walls: 1 })).join("\n").includes("deep"));
  assert.ok(!summaryLines(with_({ gate: "none" })).join("\n").includes("3 ft"));
});
