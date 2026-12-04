import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS } from "../../src/scripts/designer/config.js";
import { parse, parseLength } from "../../src/scripts/designer/parse.js";

const on = system => ({ ...DEFAULTS, system });
const words = result => result.unclear.map(u => [u.words, u.why]);

// [text, starting config, expected patch, expected unclear]
const cases = [
  ["10 by 10 cage, 8 feet tall, sliding gate on the front", DEFAULTS, { width: 10, depth: 10, height: 8, gate: "sliding", gateWall: "front" }, []],
  ["10x12x9", DEFAULTS, { width: 10, depth: 12, height: 9 }, []],
  ["ten by twelve", DEFAULTS, { width: 10, depth: 12 }, []],
  ["make it 12 feet tall", DEFAULTS, { height: 12 }, []],
  [`10'6" wide`, DEFAULTS, { width: 10.5 }, []],
  ["10 ft 6 in wide and 20 deep", DEFAULTS, { width: 10.5, depth: 20 }, []],
  ["welded", DEFAULTS, { system: "type-202" }, []],
  ["heavy duty", DEFAULTS, { system: "type-333" }, []],
  ["type 101 diamond", on("type-202"), { system: "type-101", weave: "diamond" }, []],
  ["4 foot sliding gate on the left", DEFAULTS, { gate: "sliding", gateWidth: 4, gateWall: "left" }, []],
  ["42 inch gate", DEFAULTS, { gateWidth: 3.5 }, []],
  ["double gate", DEFAULTS, { gate: "double-sliding" }, []],
  ["double gate", on("type-202"), { gate: "double-swing" }, []],
  ["welded with a double gate", DEFAULTS, { system: "type-202", gate: "double-swing" }, []],
  ["double swing gate", DEFAULTS, {}, [["double swing gate", "not-offered"]]],
  ["diamond weave", on("type-202"), {}, [["diamond weave", "not-offered"]]],
  ["diamond", on("type-333"), {}, []],
  ["no gate", DEFAULTS, { gate: "none" }, []],
  ["remove the gate", DEFAULTS, { gate: "none" }, []],
  ["with a ceiling", DEFAULTS, { ceiling: true }, []],
  ["open top", { ...DEFAULTS, ceiling: true }, { ceiling: false }, []],
  ["remove the ceiling", { ...DEFAULTS, ceiling: true }, { ceiling: false }, []],
  ["against a wall", DEFAULTS, { walls: 3 }, []],
  ["in a corner", DEFAULTS, { walls: 2 }, []],
  ["three sides", DEFAULTS, { walls: 3 }, []],
  ["20 foot partition wall", DEFAULTS, { walls: 1, width: 20 }, []],
  ["galvanized", { ...DEFAULTS, finish: "powder" }, { finish: "galvanized" }, []],
  ["12 by 20 with a mezzanine", DEFAULTS, { width: 12, depth: 20 }, [["mezzanine", "not-covered"]]],
  ["I need lockers", DEFAULTS, {}, [["lockers", "not-covered"]]],
  ["two gates", DEFAULTS, {}, [["two gates", "not-covered"]]],
  ["10 by 10 with flux capacitor", DEFAULTS, { width: 10, depth: 10 }, [["flux capacitor", "not-understood"]]],
  ["I need a 10 by 10 cage please", DEFAULTS, { width: 10, depth: 10 }, []],
  ["80 by 80", DEFAULTS, { width: 80, depth: 80 }, []],
  ["0 by 5", DEFAULTS, { width: 0, depth: 5 }, []],
  ["change the height to 9 feet", DEFAULTS, { height: 9 }, []],
  ["tool crib ten by fifteen", DEFAULTS, { width: 10, depth: 15 }, []],
  ["data center cage 20 by 30", DEFAULTS, { width: 20, depth: 30 }, []],
  ["dog kennel 6 by 10", DEFAULTS, { width: 6, depth: 10 }, [["dog kennel", "not-understood"]]],
  // Sizes and gates in one sentence: each number goes to its own label.
  ["10 ft deep, 8 ft wide, sliding gate on left", DEFAULTS, { depth: 10, width: 8, gate: "sliding", gateWall: "left" }, []],
  ["width 10, height 8, sliding gate", DEFAULTS, { width: 10, height: 8, gate: "sliding" }, []],
  ["width 10 height 8 sliding gate", DEFAULTS, { width: 10, height: 8, gate: "sliding" }, []],
  ["10 by 12, height 9, swing gate", DEFAULTS, { width: 10, depth: 12, height: 9, gate: "swing" }, []],
  ["10 by 12 height 9 swing gate", DEFAULTS, { width: 10, depth: 12, height: 9, gate: "swing" }, []],
  ["8 feet deep and 6 feet wide, door on the front", DEFAULTS, { depth: 8, width: 6, gateWall: "front" }, []],
  ["16 deep 9 wide swing door", DEFAULTS, { depth: 16, gate: "swing" }, [["9 wide", "not-understood"]]],
  ["8 ft tall cage with a 4 ft wide gate", DEFAULTS, { height: 8, gateWidth: 4 }, []],
  ["10 by 12 with a 4 foot wide sliding gate", DEFAULTS, { width: 10, depth: 12, gateWidth: 4, gate: "sliding" }, []],
  ["10 by 12 cage with a 7 foot tall gate", DEFAULTS, { width: 10, depth: 12 }, [["7 foot tall gate", "not-covered"]]],
  ["door 10 feet from the corner", DEFAULTS, {}, [["10 feet from the corner", "not-covered"]]],
  ["one sliding gate", DEFAULTS, { gate: "sliding" }, []],
  // Walls
  ["10 by 10 cage with a gate on one side", DEFAULTS, { width: 10, depth: 10 }, [["one side", "not-understood"]]],
  ["10 by 12 cage, against a wall on one side", DEFAULTS, { width: 10, depth: 12, walls: 3 }, []],
  ["against one wall", DEFAULTS, { walls: 3 }, []],
  ["all right make it 10 by 12", DEFAULTS, { width: 10, depth: 12 }, []],
  ["partition wall 30 by 10", DEFAULTS, { walls: 1, width: 30, height: 10 }, []],
  // Two gate kinds in one sentence
  ["change the swing gate to a sliding gate", DEFAULTS, { gate: "sliding" }, []],
  ["the swing gate should be sliding", DEFAULTS, { gate: "sliding" }, []],
  ["a sliding gate and a swing door", DEFAULTS, {}, [["sliding gate swing door", "not-understood"]]],
  // Ceiling words
  ["no gate and ceiling", { ...DEFAULTS, ceiling: true }, { gate: "none", ceiling: false }, []],
  ["without a gate and ceiling", { ...DEFAULTS, ceiling: true }, { gate: "none", ceiling: false }, []],
  ["no gate and a ceiling", DEFAULTS, { gate: "none", ceiling: true }, []],
  ["ceiling height 10 feet", DEFAULTS, { height: 10 }, []],
  ["cage on the roof 10 by 12", DEFAULTS, { width: 10, depth: 12 }, [["roof", "not-understood"]]],
  ["on top of that add a sliding gate", DEFAULTS, { gate: "sliding" }, []],
  ["with a drop ceiling", DEFAULTS, { ceiling: true }, [["drop", "not-understood"]]],
  // Inches
  ["48 by 96 inches", DEFAULTS, { width: 4, depth: 8 }, []],
  ["60 x 72 in", DEFAULTS, { width: 5, depth: 6 }, []],
  ["50 by 60 in welded wire", DEFAULTS, { system: "type-202", width: 50, depth: 60 }, []],
  ["", DEFAULTS, {}, []],
  ["   ", DEFAULTS, {}, []],
];

for (const [text, config, patch, unclear] of cases) {
  test(`parse: ${JSON.stringify(text)} on ${config.system}`, () => {
    const result = parse(text, config);
    assert.deepEqual(result.patch, patch);
    assert.deepEqual(words(result), unclear);
  });
}

test("sizes read the same however they're written", () => {
  for (const text of ["10 by 10", "10 x 10", "10X10", "10 × 10 ft", "ten by ten", "10 feet by 10 feet"]) {
    assert.deepEqual(parse(text, DEFAULTS).patch, { width: 10, depth: 10 }, text);
  }
  assert.deepEqual(parse("10 by 10 by 8 feet", DEFAULTS).patch, { width: 10, depth: 10, height: 8 });
});

test("a color goes in the notes, not the design", () => {
  const result = parse("powder coated blue", DEFAULTS);
  assert.deepEqual(result.patch, { finish: "powder" });
  assert.deepEqual(result.notes, ["blue"]);
  assert.deepEqual(result.unclear, []);
});

test("parse doesn't change the config and survives very long text", () => {
  const before = { ...DEFAULTS };
  parse("12 feet tall", before);
  assert.deepEqual(before, DEFAULTS);
  assert.doesNotThrow(() => parse("cage ".repeat(1000), DEFAULTS));
});

test("parseLength", () => {
  assert.equal(parseLength("10"), 10);
  assert.equal(parseLength("10.5"), 10.5);
  assert.equal(parseLength("10 ft 6 in"), 10.5);
  assert.equal(parseLength(`10'6"`), 10.5);
  assert.equal(parseLength("42 in"), 3.5);
  assert.equal(parseLength("ten feet"), 10);
  assert.equal(parseLength(""), null);
  assert.equal(parseLength("wide"), null);
});
