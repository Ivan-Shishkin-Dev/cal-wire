import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS } from "../../src/scripts/designer/config.js";
import { createState, submitSentence } from "../../src/scripts/designer/state.js";
import { emptyStore, parseStore, profileKey, profileNames, putProfile, restore } from "../../src/scripts/designer/profiles.js";

const state = submitSentence(submitSentence(createState(), "20 by 14 cage"), "I need lockers");
const chat = [
  { kind: "you", lines: ["20 by 14 cage"], sentence: 1 },
  { kind: "reply", lines: ["Updated: 20 ft wide × 14 ft deep × 8 ft high."], sentence: 1 },
];
const roundTrip = store => parseStore(JSON.stringify(store));

test("parseStore gives an empty store for anything it can't read", () => {
  for (const bad of [null, "", "not json", "[]", "5", '{"profiles":[]}', '{"profiles":"x"}']) {
    assert.deepEqual(parseStore(bad), emptyStore());
  }
});

test("a profile is found by its name whatever the capitals and spaces", () => {
  assert.equal(profileKey("  Ivan   Shishkin "), "ivan shishkin");
  assert.equal(profileKey("x".repeat(90)).length, 60);
  assert.equal(profileKey("   "), "");
  const store = putProfile(emptyStore(), " Ivan  S ", { state, chat });
  assert.equal(store.current, "ivan s");
  assert.deepEqual(profileNames(store), ["Ivan S"]);
  assert.deepEqual(profileNames(putProfile(store, "ivan s", { state, chat })), ["ivan s"]);
});

test("each profile keeps its own chat and design", () => {
  let store = putProfile(emptyStore(), "Ivan", { state, chat });
  store = putProfile(store, "Ali", { state: createState(), chat: [] });
  store = roundTrip(store);
  assert.equal(store.current, "ali");
  assert.deepEqual(restore(store.profiles.ivan), { state, chat });
  assert.deepEqual(restore(store.profiles.ali), { state: createState(), chat: [] });
});

test("a saved chat keeps only its newest 100 messages", () => {
  const long = Array.from({ length: 130 }, (_, index) => ({ kind: index % 2 ? "reply" : "you", lines: [`message ${index}`], sentence: 1 }));
  const kept = putProfile(emptyStore(), "Ivan", { state, chat: long }).profiles.ivan.chat;
  assert.equal(kept.length, 100);
  assert.deepEqual(kept[0], long[30]);
});

test("restore repairs a design that isn't one", () => {
  const saved = { state: { config: { ...DEFAULTS, system: "type-999", width: "ten", walls: 9, gateOffset: 99, ceiling: "yes", extra: 1 }, sentences: [], nextId: 1 }, chat: [] };
  assert.deepEqual(restore(saved).state.config, { ...DEFAULTS, gateOffset: 3.5 });
});

test("restore drops sentences and messages that aren't whole", () => {
  const good = { id: 2, text: "with a ceiling", unclear: [], notes: [] };
  const saved = {
    state: { config: DEFAULTS, sentences: [{ id: "1", text: "x" }, good, { id: 3, text: 5, unclear: [], notes: [] }, { id: 4, text: "y", unclear: [{ words: "z", why: "made-up" }], notes: [] }], nextId: 1 },
    chat: [{ kind: "you", lines: ["with a ceiling"], sentence: 2 }, { kind: "them", lines: ["x"], sentence: 2 }, { kind: "reply", lines: [], sentence: 2 }, { kind: "reply", lines: ["Updated."], sentence: "2" }],
  };
  const result = restore(saved);
  assert.deepEqual(result.state.sentences, [good]);
  assert.equal(result.state.nextId, 3);
  assert.deepEqual(result.chat, [{ kind: "you", lines: ["with a ceiling"], sentence: 2 }]);
});

test("restore gives nothing for something that was never a saved profile", () => {
  for (const bad of [null, "x", [], {}, { state: null, chat: [] }, { state: { config: DEFAULTS, sentences: "none", nextId: 1 }, chat: [] }]) {
    assert.equal(restore(bad), null);
  }
});
