import test from "node:test";
import assert from "node:assert/strict";
import { createState, submitSentence, submitReading, needsHelp, removeSentence, setControl, reasons, detailsText, replyLines } from "../../src/scripts/designer/state.js";

const say = (state, ...texts) => texts.reduce(submitSentence, state);

test("text and controls are equal, and the last one wins", () => {
  let s = say(createState(), "10 by 10");
  s = setControl(s, "width", "12");
  s = say(s, "with a ceiling");
  assert.equal(s.config.width, 12);
  assert.equal(s.config.depth, 10);
  assert.equal(s.config.ceiling, true);
  assert.deepEqual(s.sentences.map(x => x.text), ["10 by 10", "with a ceiling"]);
});

test("a mixed sentence applies the clear part and flags the rest", () => {
  const s = say(createState(), "12 by 20 with a mezzanine");
  assert.equal(s.config.width, 12);
  assert.equal(s.config.depth, 20);
  assert.equal(reasons(s).length, 1);
  assert.equal(reasons(s)[0].why, "not-covered");
});

test("a reason from words stays until its sentence is removed", () => {
  let s = say(createState(), "I need lockers");
  s = setControl(s, "height", "9");
  assert.equal(reasons(s).length, 1);
  s = removeSentence(s, s.sentences[0].id);
  assert.deepEqual(reasons(s), []);
  assert.equal(s.config.height, 9);
});

test("a reason from a value clears when the value is back in range", () => {
  let s = setControl(createState(), "width", "80");
  assert.deepEqual(reasons(s), [{ field: "width", why: "out-of-range" }]);
  s = setControl(s, "width", "20");
  assert.deepEqual(reasons(s), []);
});

test("an empty or unreadable size keeps the previous value", () => {
  const s = setControl(setControl(createState(), "width", ""), "height", "tall");
  assert.equal(s.config.width, 10);
  assert.equal(s.config.height, 8);
});

test("other controls set their values", () => {
  let s = setControl(createState(), "ceiling", "true");
  s = setControl(s, "walls", "3");
  s = setControl(s, "system", "type-202");
  assert.equal(s.config.ceiling, true);
  assert.equal(s.config.walls, 3);
  assert.equal(s.config.system, "type-202");
});

test("empty text adds nothing, and long text is cut to 300 characters", () => {
  assert.equal(say(createState(), "", "   ").sentences.length, 0);
  assert.equal(say(createState(), "x".repeat(5000)).sentences[0].text.length, 300);
});

test("detailsText with a clear design", () => {
  const text = detailsText(say(createState(), "10 by 12", "powder coated blue"));
  assert.ok(text.startsWith("Sent from the design tool."));
  assert.ok(text.includes("12 ft"));
  assert.ok(text.includes("blue"));
  assert.ok(text.includes("10 by 12"));
  assert.ok(!text.includes("Special job"));
});

test("detailsText with only controls leaves out the customer's words", () => {
  const text = detailsText(setControl(createState(), "height", "9"));
  assert.ok(!text.includes("Customer's words"));
});

test("detailsText marks a special job", () => {
  const text = detailsText(say(createState(), "I need lockers"));
  assert.ok(text.includes("Special job"));
  assert.ok(text.includes("lockers"));
});

test("detailsText stays within 1,400 characters", () => {
  const long = Array.from({ length: 40 }, (_, i) => `sentence ${i} ` + "blah ".repeat(50));
  const text = detailsText(say(createState(), ...long));
  // Forms send each line break as two characters, and the Worker counts those.
  assert.ok(text.replace(/\n/g, "\r\n").length <= 1400);
  assert.ok(text.startsWith("Sent from the design tool."));
  assert.ok(text.includes("Type 101"));
});

test("a reason from words names its sentence, so the page can remove it", () => {
  const s = say(createState(), "10 by 10", "I need lockers");
  assert.equal(reasons(s)[0].sentence, s.sentences[1].id);
  assert.deepEqual(reasons(removeSentence(s, reasons(s)[0].sentence)), []);
});

test("needsHelp is true only when every reason is words the rules didn't know", () => {
  const last = text => say(createState(), text).sentences.at(-1);
  assert.equal(needsHelp(last("10 by 10 with flux capacitor")), true);
  assert.equal(needsHelp(last("10 by 10")), false);
  assert.equal(needsHelp(last("I need lockers")), false);
  assert.equal(needsHelp(last("lockers and a flux capacitor")), false);
});

test("submitReading applies another reader's settings and keeps its flags", () => {
  const s = submitReading(createState(), "roomy cage for bikes", { patch: { width: 20 }, unclear: [{ words: "bikes", why: "not-understood" }], notes: [] });
  assert.equal(s.config.width, 20);
  assert.equal(s.sentences[0].text, "roomy cage for bikes");
  assert.equal(reasons(s)[0].words, "bikes");
  assert.equal(submitReading(s, "   ", { patch: { width: 5 }, unclear: [], notes: [] }), s);
});

const reply = (text, start = createState()) => replyLines(start, say(start, text));

test("a reply lists what the sentence changed", () => {
  assert.deepEqual(reply("20 by 14 cage"), ["Updated: 20 ft wide × 14 ft deep × 8 ft high."]);
});

test("a reply lists every changed line", () => {
  assert.deepEqual(reply("12 feet tall with a sliding gate on the left"), [
    "Updated: 10 ft wide × 10 ft deep × 12 ft high. Sliding gate, 3 ft wide, left wall.",
  ]);
});

test("a reply says so when nothing changed", () => {
  assert.deepEqual(reply("10 by 10 cage"), ["That matches the design already."]);
});

test("a reply names the words that make a special job", () => {
  assert.deepEqual(reply("roomy cage 20 wide"), [
    "Updated: 20 ft wide × 10 ft deep × 8 ft high.",
    "Special job: we didn’t understand “roomy”. Call 951.371.7730 or email info@cawire.com and we’ll work through it.",
  ]);
});

test("a reply names a size this sentence pushed out of range", () => {
  assert.deepEqual(reply("80 feet wide"), [
    "Updated: 80 ft wide × 10 ft deep × 8 ft high.",
    "Special job: the width is outside the sizes this tool draws. Call 951.371.7730 or email info@cawire.com and we’ll work through it.",
  ]);
});

test("a reply doesn't repeat trouble from an earlier sentence", () => {
  const start = say(createState(), "80 feet wide");
  assert.deepEqual(reply("with a ceiling", start), ["Updated: With ceiling panels."]);
});

test("a reply notes a color", () => {
  assert.deepEqual(reply("blue cage with a sliding gate"), [
    "Updated: Sliding gate, 3 ft wide, front wall.",
    "Color noted for Cal Wire: blue.",
  ]);
});

test("the gate position control takes a number and ignores anything else", () => {
  const s = setControl(createState(), "gateOffset", "2.5");
  assert.equal(s.config.gateOffset, 2.5);
  assert.equal(setControl(s, "gateOffset", "left"), s);
});

test("the person's height is set like any other length", () => {
  assert.equal(setControl(createState(), "person", "5 ft 6 in").config.person, 5.5);
});
