import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, LIMITS, applyPatch, check, drawable, formatFeet, layoutFacts, summaryLines } from "../../src/scripts/designer/config.js";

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

const gateLine = config => summaryLines(config)[3];

test("the gate starts in the middle of its wall", () => {
  assert.equal(DEFAULTS.gateOffset, 0);
  assert.equal(gateLine(DEFAULTS), "Single swing gate, 3 ft wide, front wall");
});

test("a gate slid off center says how far it is from the nearer corner", () => {
  assert.equal(gateLine(applyPatch(DEFAULTS, { gateOffset: 2 })), "Single swing gate, 3 ft wide, front wall, 1 ft 6 in from the right corner");
  assert.equal(gateLine(applyPatch(DEFAULTS, { gateOffset: -3.5 })), "Single swing gate, 3 ft wide, front wall, at the left corner");
  assert.equal(gateLine(applyPatch(DEFAULTS, { walls: 1, gateOffset: -2.5 })), "Single swing gate, 3 ft wide, front wall, 1 ft from the left end");
});

test("a gate can't slide past the end of its wall", () => {
  assert.equal(applyPatch(DEFAULTS, { gateOffset: 9 }).gateOffset, 3.5);
  assert.equal(applyPatch(DEFAULTS, { gateOffset: -9 }).gateOffset, -3.5);
  assert.equal(applyPatch(DEFAULTS, { gateOffset: NaN }).gateOffset, 0);
  assert.equal(applyPatch(DEFAULTS, { gateWidth: 12, gateOffset: 2 }).gateOffset, 0);
});

test("a wider gate or a shorter wall pulls the gate back inside", () => {
  const slid = applyPatch(DEFAULTS, { gateOffset: 3 });
  assert.equal(applyPatch(slid, { gateWidth: 8 }).gateOffset, 1);
  assert.equal(applyPatch(slid, { width: 5 }).gateOffset, 1);
});

test("the gate goes back to the middle when it moves to another wall", () => {
  const slid = applyPatch(DEFAULTS, { gateOffset: 3 });
  assert.equal(applyPatch(slid, { gateWall: "left" }).gateOffset, 0);
  assert.equal(applyPatch(applyPatch(slid, { gateWall: "back", gateOffset: 2 }), { walls: 3 }).gateOffset, 0);
  assert.equal(applyPatch(slid, { gateWall: "left", gateOffset: -2 }).gateOffset, -2);
});

test("drawable keeps a slid gate inside the wall it draws", () => {
  assert.equal(drawable(with_({ width: 80, gateOffset: 38 })).gateOffset, 28.5);
  assert.equal(drawable(with_({ gateOffset: NaN })).gateOffset, 0);
});

test("the person for scale is 6 ft unless changed, and stays a believable height", () => {
  assert.equal(DEFAULTS.person, 6);
  assert.equal(applyPatch(DEFAULTS, { person: 5.5 }).person, 5.5);
  assert.equal(applyPatch(DEFAULTS, { person: 12 }).person, LIMITS.person[1]);
  assert.equal(applyPatch(DEFAULTS, { person: 1 }).person, LIMITS.person[0]);
  assert.equal(applyPatch(DEFAULTS, { person: NaN }).person, 6);
  assert.deepEqual(summaryLines(applyPatch(DEFAULTS, { person: 5 })), summaryLines(DEFAULTS));
});

test("layoutFacts says what this layout allows", () => {
  assert.deepEqual(layoutFacts(DEFAULTS), {
    meshWalls: ["front", "back", "left", "right"],
    gateTypes: ["swing", "sliding", "double-sliding"],
    gateWallLength: 10,
    gateOffsetLimit: 3.5,
    problems: [],
  });
  const corner = layoutFacts(applyPatch(DEFAULTS, { system: "type-202", walls: 2, depth: 6, gateWall: "left", gateWidth: 8, height: 14 }));
  assert.deepEqual(corner.meshWalls, ["front", "left"]);
  assert.deepEqual(corner.gateTypes, ["swing", "double-swing", "sliding"]);
  assert.equal(corner.gateWallLength, 6);
  assert.equal(corner.gateOffsetLimit, 0);
  assert.deepEqual(corner.problems, ["the height is outside the sizes the drawing shows", "the gate is as wide as its wall or wider"]);
});

test("layoutFacts copes with settings that aren't a layout", () => {
  assert.deepEqual(layoutFacts({ walls: 9, system: "nope" }).meshWalls, []);
  assert.deepEqual(layoutFacts({ walls: 9, system: "nope" }).gateTypes, []);
});
