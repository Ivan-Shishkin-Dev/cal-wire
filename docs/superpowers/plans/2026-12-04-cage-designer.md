# Cage Designer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `/design/` page where a customer describes a cage by voice or typing, sees it as a 3D model, and sends it to Cal Wire with their email.

**Architecture:** Three pure modules hold all the logic: `config.js` (the design and its rules), `parse.js` (words to a patch), and `state.js` (sentence list and request text). They're tested with Node's built-in runner. Browser-only modules (`model.js`, `speech.js`, `send.js`, `main.js`) wire the page to that logic and are checked in the dev server.

**Tech Stack:** Astro 7, Tailwind 4, plain JavaScript modules, three.js 0.187.0, the browser's speech recognition, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-04-cage-designer-design.md`

## Global Constraints

- Work on a new branch, `cage-designer`, cut from `main`. Commit locally after each task. Never push.
- No AI service, no API key. The same words always give the same result.
- Don't edit `worker/index.mjs`. Don't edit `src/scripts/home.js` (CRLF file).
- No prices. The price line always reads "Request pricing".
- The button and page never say "AI".
- Reuse existing styles: `.wrap`, `.panel`, `.btn`, `.btn-primary`, `.btn-secondary`, `.field`, `.link`, `SectionHeader`, colors `navy`, `amber`, `ink`, `frost`, `raised`, `page`. No gradients, glows, emoji, or chat bubbles.
- Phone `951.371.7730` (`tel:+19513717730`), email `info@cawire.com`.
- Every page works at 375 px wide with no sideways scrolling.
- Don't send test requests to a real Worker. Don't use real customer details.
- New dependency: `three` at exactly `0.187.0`. No others.
- All lengths in code are decimal feet.

## Review Focus

1. **Speech and typing write sizes differently.** "10 by 10", "10 x 10", "10X10", "10 × 10 ft", "ten by ten", and "10 by 10 by 8 feet" must all give the same patch. (Task 2 tests)
2. **Empty, whitespace, or very long text.** No patch, no crash. Text is cut to 300 characters. (Tasks 2 and 3 tests)
3. **Sizes that make no sense.** "0 by 5", "1000 by 1000", and "10.5 ft" are accepted, flagged out of range by `check`, and `drawable` never returns `NaN` or a size outside the limits. (Task 1 tests)
4. **A cleared or garbage control.** An empty or unreadable size field keeps the previous value. (Task 3 test)
5. **A long session.** Forty sentences still produce `details` of 1,400 characters or fewer, with the header and summary intact. (Task 3 test)

Not covered by automated tests, check by hand in Task 7: microphone permission denied, send pressed twice, and a browser with no WebGL.

---

## Shared types

```js
// Config: the one design. All lengths are decimal feet.
{
  system: "type-101" | "type-202" | "type-333",
  weave: "square" | "diamond",          // used only by type-101
  width: number, depth: number, height: number,
  walls: 1 | 2 | 3 | 4,
  gate: "none" | "swing" | "double-swing" | "sliding" | "double-sliding",
  gateWidth: number,
  gateWall: "front" | "back" | "left" | "right",
  ceiling: boolean,
  finish: "galvanized" | "powder",
}

// Unclear: a reason that comes from the customer's words.
{ words: string, why: "not-covered" | "not-understood" | "not-offered" }

// Issue: a reason that comes from a value.
{ field: "width" | "depth" | "height" | "gateWidth" | "gateWall",
  why: "out-of-range" | "gate-too-wide" | "no-such-wall" }

// State
{ config: Config,
  sentences: Array<{ id: number, text: string, unclear: Unclear[], notes: string[] }>,
  nextId: number }
```

---

### Task 1: Design rules (`config.js`)

**Files:**
- Create: `src/scripts/designer/config.js`
- Create: `tests/designer/config.test.mjs`
- Modify: `package.json` (add `"test": "node --test tests/"` to `scripts`)

**Interfaces:**
- Produces:
  - `DEFAULTS: Config` = type-101, square, 10 × 10 × 8, 4 walls, `swing` gate 3 ft on `front`, no ceiling, galvanized
  - `LIMITS = { height: [7, 12], side: [4, 60], gateWidth: [3, 10] }`
  - `GATES = { "type-101": ["swing", "sliding", "double-sliding"], "type-202": ["swing", "double-swing", "sliding"], "type-333": ["swing", "double-swing", "sliding"] }` (`"none"` is always allowed)
  - `WALLS = { 1: ["front"], 2: ["front", "left"], 3: ["front", "left", "right"], 4: ["front", "back", "left", "right"] }`
  - `SYSTEM_NAMES = { "type-101": "Type 101", "type-202": "Type 202", "type-333": "Type 333" }`
  - `wallLength(config, wall): number`: `width` for front and back, `depth` for left and right
  - `applyPatch(config, patch): Config`
  - `check(config): Issue[]`
  - `drawable(config): Config`
  - `formatFeet(feet): string`
  - `summaryLines(config): string[]`

- [ ] **Step 1: Create the branch**

Run: `git switch -c cage-designer`

- [ ] **Step 2: Write the failing tests**

```js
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
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `npm test`
Expected: FAIL, cannot find `config.js`.

- [ ] **Step 4: Implement `config.js`**

- `applyPatch` copies, merges, then applies two fixes: a gate type missing from `GATES[system]` becomes `"swing"`; if the patch has `walls` and no `gateWall`, and the gate's wall is no longer in `WALLS[walls]`, the gate moves to `"front"`.
- `check` order: `width`, `depth` (skipped when `walls` is 1), `height`, `gateWidth` (skipped when `gate` is `"none"`; `out-of-range` first, otherwise `gate-too-wide` when `gateWidth >= wallLength`), `gateWall`.
- `drawable`: non-finite values fall back to `DEFAULTS`; sizes clamp to `LIMITS`; a missing gate wall becomes `"front"`; `gateWidth` clamps to `[3, min(10, wallLength - 1)]`.
- `formatFeet` rounds to the nearest inch.
- `summaryLines` returns, in order: system (and weave for type-101), size, walls, gate, ceiling, finish.

- [ ] **Step 5: Run the tests to see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json src/scripts/designer/config.js tests/designer/config.test.mjs
git commit -m "Add the cage designer's design rules"
```

---

### Task 2: Words to settings (`parse.js`)

**Files:**
- Create: `src/scripts/designer/parse.js`
- Create: `tests/designer/parse.test.mjs`

**Interfaces:**
- Consumes: `GATES`, `WALLS` from `config.js`
- Produces:
  - `parse(text: string, config: Config): { patch: Partial<Config>, unclear: Unclear[], notes: string[] }`
  - `parseLength(text: string): number | null`: one length such as `"10"`, `"10.5"`, `"10 ft 6 in"`, `10'6"`, `"42 in"`, `"ten feet"`; `null` when unreadable

- [ ] **Step 1: Write the failing tests**

```js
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
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npm test`
Expected: FAIL, cannot find `parse.js`.

- [ ] **Step 3: Implement `parse.js`**

The order matters, so follow it:

1. Lowercase. Replace number words (one to ninety-nine, plus "and a half") with digits. Turn every length (`10'6"`, `10 ft 6 in`, `42 inch`, `10 feet`) into one token holding decimal feet.
2. Match "not covered" terms first and record each as `not-covered`: locker, railing, infill, stair, balcony, guard, window, rack, structural, steel beam, sheet, curved, round, circular, angled, sloped, mezzanine, second floor, two story, and a count above one before "gate" or "cage".
3. Match settings and remove what matched: system, weave, sizes (`A by B [by C]`, then `N wide/long`, `N deep`, `N tall/high`), gate (type, width next to "gate" or "opening", wall after "on the"), ceiling, walls, finish, colors (red, blue, green, yellow, black, white, gray, grey, orange into `notes`).
4. Negation: "no", "without", "remove", "delete" before "gate" or "ceiling" turns it off.
5. A lone length left over is the `width` when the sentence sets `walls` to 1; otherwise it's `not-understood`.
6. Resolve the gate against `GATES[patch.system ?? config.system]`. "double" alone picks whichever double type that system has. A type the system lacks is `not-offered` with no gate patch.
7. A weave word when the resolved system (`patch.system ?? config.system`) isn't type-101 is ignored if it matches that system's mesh (type-202 square, type-333 diamond) and `not-offered` otherwise.
8. Drop filler words (I, we, need, want, a, an, the, please, cage, enclosure, partition, with, and, make, it, to, of, for, my, feet, foot, ft, wall, side, sides, gate, on, is, be, should, change, set, add, put, have, that, this, like, would, can, you). Group what's left by adjacency into `not-understood` entries.

Use only the first 300 characters of `text`. Every `words` value quotes the customer's original wording ("two gates", not "2 gates").

- [ ] **Step 4: Run the tests to see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/scripts/designer/parse.js tests/designer/parse.test.mjs
git commit -m "Add the cage designer's word rules"
```

---

### Task 3: Sentence list and request text (`state.js`)

**Files:**
- Create: `src/scripts/designer/state.js`
- Create: `tests/designer/state.test.mjs`

**Interfaces:**
- Consumes: `DEFAULTS`, `applyPatch`, `check`, `summaryLines` from `config.js`; `parse`, `parseLength` from `parse.js`
- Produces:
  - `createState(): State`
  - `submitSentence(state, text): State`
  - `removeSentence(state, id): State`
  - `setControl(state, field, value): State`: `value` is a string from a control; size fields go through `parseLength`
  - `reasons(state): Array<Unclear | Issue>`: sentence reasons in order, then `check(state.config)`
  - `detailsText(state): string`: 1,400 characters or fewer

- [ ] **Step 1: Write the failing tests**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { createState, submitSentence, removeSentence, setControl, reasons, detailsText } from "../../src/scripts/designer/state.js";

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
  assert.ok(text.length <= 1400);
  assert.ok(text.startsWith("Sent from the design tool."));
  assert.ok(text.includes("Type 101"));
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npm test`
Expected: FAIL, cannot find `state.js`.

- [ ] **Step 3: Implement `state.js`**

- Every function returns a new state and leaves its input alone.
- `setControl`: `width`, `depth`, `height`, `gateWidth` use `parseLength` (null keeps the old value); `walls` becomes a number; `ceiling` is `value === "true"`; the rest are set as given. All go through `applyPatch`.
- `detailsText` layout, one item per line: `Sent from the design tool.`, then `Special job: …` listing the reasons (only when there are any), then `summaryLines`, then `Color mentioned: …` (only when there are notes), then `Customer's words: "…" "…"` (only when there are sentences). When over 1,400, first cut the special-job line to its first three reasons plus `and N more`, then shorten the customer's words and end them with `…`.

- [ ] **Step 4: Run the tests to see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/scripts/designer/state.js tests/designer/state.test.mjs
git commit -m "Add the cage designer's sentence list and request text"
```

---

### Task 4: The page, without 3D or sending

**Files:**
- Create: `src/pages/design.astro`
- Create: `src/scripts/designer/main.js`

**Interfaces:**
- Consumes: everything from Tasks 1 to 3
- Produces, as element ids the later tasks use:
  - `#designer` root, with `data-titles` holding JSON `{ "type-101": title, "type-202": title, "type-333": title, "square": "square weave", "diamond": "diamond weave" }` built from `products` in `src/data/catalog`
  - `#say-form`, `#say-input` (`maxlength="300"`), `#say-mic` (hidden by default), `#say-note` (hidden by default), `#say-list`
  - `#controls` form, with one control per config field, each with `name` equal to the field: `system`, `weave`, `width`, `depth`, `height`, `walls`, `gate`, `gateWidth`, `gateWall`, `ceiling`, `finish`
  - `#model-canvas`, `#model-fallback` (hidden by default)
  - `#summary`, `#price-line`, `#special` (hidden by default)
  - `#send-form` with inputs `email` (required, `type="email"`, `maxlength="150"`) and `name` (`maxlength="100"`), and `#send-status`
  - `main.js` is the only module that touches the page. It imports the others; nothing imports it.

- [ ] **Step 1: Set the design direction**

Invoke the `unslop` skill in Polish mode. Read any script it wants to run before running it. Audit `src/pages/index.astro` and one product page, then write the direction for this page in 5 lines or fewer in the commit message body. The page keeps the existing look.

- [ ] **Step 2: Build `design.astro`**

- Uses `Base` with title `Design your cage in 3D | Cal Wire` and description `Describe a wire mesh cage or partition, see it in 3D, and send the design to Cal Wire for pricing.`
- Layout from the spec: two halves on `lg`, stacked below. Mobile order: model, text box, "What you said", controls, summary, send form.
- Size controls are text inputs showing `formatFeet` values. The rest are `select` elements and one checkbox.
- The price line reads `Request pricing`.
- Under the model: `Concept drawing. Cal Wire confirms the final layout.`
- A `<noscript>` block links to `/#quote`.
- The page loads its script with `<script>import "../scripts/designer/main.js";</script>`.

- [ ] **Step 3: Build `main.js`**

- Holds one `State`. Every change goes through `submitSentence`, `removeSentence`, or `setControl`, then calls one `render()`.
- `render()` updates: control values; the gate list (only `GATES[system]` plus none); the gate wall list (only `WALLS[walls]`, plus the current value if it's missing); visibility of weave (type-101 only), depth (hidden when walls is 1), and gate width and wall (hidden when gate is none); `#say-list` with a remove button per sentence; `#summary`; `#special`.
- `#special` shows when `reasons(state)` isn't empty and replaces `#price-line`. Text: `This looks like a special job. Call 951.371.7730 or email info@cawire.com and we'll work through it with you.` followed by one line per reason, quoting the customer's words or naming the field.
- Submitting `#say-form` calls `submitSentence` and clears the box.
- All page text is set with `textContent`, never `innerHTML`.

- [ ] **Step 4: Check it in the dev server**

Open `http://127.0.0.1:4173/design/`.
Expected:
- Typing `10 by 12, 9 feet tall, sliding gate on the left` and pressing Enter sets width 10 ft, depth 12 ft, height 9 ft, gate Sliding on Left, and the summary matches.
- Typing `add lockers` shows the special-job notice quoting "lockers". Changing the height doesn't clear it. Removing the sentence does.
- Setting width to `80` shows the notice. Setting it to `20` clears it.
- Choosing Type 202 hides the weave control and offers double swing but not double sliding.
- No console errors. No sideways scrolling at 375 px.

- [ ] **Step 5: Run the build**

Run: `npm run build`
Expected: 178 pages, no errors.

- [ ] **Step 6: Commit**

```bash
git add src/pages/design.astro src/scripts/designer/main.js
git commit -m "Add the cage designer page"
```

---

### Task 5: The 3D model (`model.js`)

**Files:**
- Create: `src/scripts/designer/model.js`
- Modify: `package.json`, `package-lock.json` (add `three` at `0.187.0`)
- Modify: `src/scripts/designer/main.js`

**Interfaces:**
- Consumes: `drawable`, `wallLength`, `WALLS`, `formatFeet` from `config.js`
- Produces: `createModel(canvas: HTMLCanvasElement, options: { reducedMotion: boolean }): { update(config: Config): void, snapshot(): Promise<Blob | null>, dispose(): void }`. It throws when WebGL isn't available.

- [ ] **Step 1: Add the dependency**

Run: `npm install --save-exact three@0.187.0`
Expected: `package.json` lists `"three": "0.187.0"`.

- [ ] **Step 2: Build `model.js`**

- Imports: `import * as THREE from "three"` and `import { OrbitControls } from "three/addons/controls/OrbitControls.js"`.
- `update(config)` draws `drawable(config)`, never the raw config. It removes the old cage group, disposes its geometries, and builds a new one. One scene unit is one foot.
- Floor: a grid with 1 ft cells, slightly larger than the cage.
- Walls: only those in `WALLS[walls]`. Front is the side nearest the starting camera. Each wall has posts at its ends and about every 4 ft, a top and bottom rail, and a mesh plane.
- Mesh: a `CanvasTexture` with `RepeatWrapping`, transparent background, `DoubleSide`. Diamond lines for type-101 diamond and type-333. Square lines for type-101 square and type-202. Type-333 lines are about twice as thick, with thicker posts.
- Gate: in `gateWall`, centered, `gateWidth` wide, framed in amber `#ffb347`. `sliding` adds a track along the top rail that extends one gate width to the side. `double-swing` and `double-sliding` show two leaves. `none` draws plain wall.
- Ceiling: a mesh plane on top when `ceiling` is true.
- Finish: galvanized `#aab4bf`, powder `#1b1f24`.
- Labels: sprites for width, depth, and height using `formatFeet` of the drawable values. Depth is skipped when walls is 1.
- Scale figure: a flat 6 ft outline beside the front-left corner.
- Camera: frames the cage after each update without resetting the angle the visitor chose. `OrbitControls` with pan off, a min and max distance, and the camera kept above the floor.
- Rendering: on demand only (after `update`, on a controls change, on resize). No auto-rotate.
- `snapshot()`: render, then `canvas.toBlob` as PNG in the same task. Resolves `null` on failure.
- Background `#f4f6f8`. Pixel ratio capped at 2. A `ResizeObserver` keeps the canvas at its container's size.

- [ ] **Step 3: Wire it into `main.js`**

- `const { createModel } = await import("./model.js")` inside `try`. On any failure, hide `#model-canvas` and show `#model-fallback` with `Your browser can't show the 3D model. The summary below has your design.`
- Pass `reducedMotion` from `matchMedia("(prefers-reduced-motion: reduce)")`.
- Call `model.update(state.config)` from `render()`.
- The canvas gets `role="img"` and an `aria-label` equal to the summary lines joined.
- Keep a local `getSnapshot(): Promise<Blob | null>` that resolves `null` when there's no model. Task 6 uses it.

- [ ] **Step 4: Check it in the dev server**

Open `http://127.0.0.1:4173/design/` and take screenshots.
Expected:
- The default cage is drawn with a visible gate, labels, and scale figure.
- `20 by 10, 12 feet tall, with a ceiling` reshapes it, and the labels read 20 ft, 10 ft, 12 ft.
- `in a corner` leaves two walls. `partition wall` leaves one.
- Type 333 looks heavier than Type 101. Diamond and square meshes look different.
- `80 by 80` draws a 60 ft cage while the controls say 80 ft.
- Dragging rotates. The page still scrolls on touch outside the canvas.
- No console errors. No sideways scrolling at 375 px.

- [ ] **Step 5: Run the build and tests**

Run: `npm test && npm run build`
Expected: tests pass, 178 pages. Only the `/design/` page's script includes three.js (check that `dist/client/index.html` references no chunk containing it).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/scripts/designer/model.js src/scripts/designer/main.js
git commit -m "Draw the cage designer's 3D model"
```

---

### Task 6: Voice and sending (`speech.js`, `send.js`)

**Files:**
- Create: `src/scripts/designer/speech.js`
- Create: `src/scripts/designer/send.js`
- Create: `tests/designer/send.test.mjs`
- Modify: `src/scripts/designer/main.js`

**Interfaces:**
- Consumes: `detailsText` from `state.js`. `main.js` passes in the state and the snapshot.
- Produces:
  - `createSpeech(handlers: { onInterim(text), onFinal(text), onState(state: "idle" | "listening" | "denied" | "error") }): { supported: boolean, start(): void, stop(): void }`
  - `productLabel(config, titles): string`
  - `newRequestId(): string`
  - `buildRequest({ state, titles, email, name, snapshot }): FormData`
  - `sendDesign(formData: FormData): Promise<{ reference: string }>`

- [ ] **Step 1: Write the failing tests for `send.js`**

```js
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
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npm test`
Expected: FAIL, cannot find `send.js`.

- [ ] **Step 3: Implement `send.js`**

- `newRequestId` is `Date.now() + "-" + crypto.randomUUID()`, the same as `home.js`.
- `sendDesign` posts to `/api/quotes`. It resolves with the JSON when the response is ok and has `reference`. Otherwise it rejects.

- [ ] **Step 4: Run the tests to see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Implement `speech.js`**

- Before writing it, look up the Web Speech API's `SpeechRecognition` on MDN (through Context7) to confirm event names and where audio is processed.
- Uses `window.SpeechRecognition || window.webkitSpeechRecognition`. `supported` is false when neither exists.
- Settings: `lang = "en-US"`, `interimResults = true`, `continuous = false`.
- A `not-allowed` or `service-not-allowed` error reports `"denied"`. Other errors report `"error"`. Ending reports `"idle"`.

- [ ] **Step 6: Wire both into `main.js`**

- Voice: when `supported`, show `#say-mic` and `#say-note`. `#say-note` reads `Your browser turns speech into text. Cal Wire doesn't record or store audio.` Adjust the first sentence to match what Step 5's lookup found. The button has `aria-pressed` and toggles listening. Interim text goes in `#say-input`. Final text is submitted as a sentence. `"denied"` shows `Microphone access is off. You can type instead.` in `#say-note`.
- Sending: on `#send-form` submit, disable the button, show `Sending your design…`, build the request with `getSnapshot()`, and call `sendDesign`. Keep one `requestId` across retries until a send succeeds or the design changes.
- Success: `Cal Wire received your design. Reference: <reference>.`
- Failure: `We couldn't send it. Email info@cawire.com or call 951.371.7730.`
- A second press while sending does nothing.

- [ ] **Step 7: Check it in the dev server**

Expected:
- With a fake `SpeechRecognition` injected through the browser console that fires one final result `10 by 20`, the sentence is added and the model updates.
- Submitting the send form with `pat@example.com` shows the failure message (the dev server has no Worker), and the button is usable again.
- An invalid email is stopped by the browser before any request.
- No console errors beyond the failed request.

- [ ] **Step 8: Commit**

```bash
git add src/scripts/designer/speech.js src/scripts/designer/send.js tests/designer/send.test.mjs src/scripts/designer/main.js
git commit -m "Add voice input and sending to the cage designer"
```

---

### Task 7: Entry points, docs, and the final check

**Files:**
- Modify: `src/pages/index.astro` (hero buttons, near line 80)
- Modify: `src/layouts/Base.astro` (`links`, near line 26)
- Modify: `AGENTS.md`, `README.md`

- [ ] **Step 1: Add the hero button**

In `index.astro`, put `<a class="btn btn-primary" href="/design/">Design your cage in 3D</a>` first. Change "Explore products" to `btn-secondary`. Leave "View drawings & specs" as it is.

- [ ] **Step 2: Add the menu link**

In `Base.astro`, add `["/design/", "Design"]` to `links` after Products.

- [ ] **Step 3: Update the docs**

`AGENTS.md`:
- Page count: 178 (163 blog posts, 8 product pages, and 7 others, adding the design page). Update both places it appears.
- Add rows to the "To change" table for the design page and `src/scripts/designer/`.
- Add `npm test` to "Before you commit" and replace "This repo has no automated tests" with what the tests cover (the designer's rules only).
- Under "Decisions to keep": the designer uses fixed rules and no AI; unclear requests are special jobs; it shows no prices until Cal Wire confirms them; the size limits in `config.js` are placeholders.
- Under "Waiting on Cal Wire": confirm the size limits and whether 7 to 12 ft applies to Type 101 and 333; send the price list and pricing method; do Type 101 double swing gates and Type 202 or 333 double sliding gates exist.
- Under "Launch" step 5: check sending a design from `/design/` on the test site.
- Update "Last updated".

`README.md`: add a short section on the design page and how to change its limits and word lists.

- [ ] **Step 4: Run everything**

Run: `npm test && npm run build`
Expected: tests pass, 178 pages.

- [ ] **Step 5: Check by hand in the dev server**

- Homepage on desktop and at 375 px: three hero buttons, no overflow, the new one goes to `/design/`.
- Menu on desktop and mobile shows Design.
- `/design/` on desktop and at 375 px: the checks from Tasks 4 to 6 still pass.
- With WebGL blocked (override `HTMLCanvasElement.prototype.getContext` to return `null` before the page script runs), the fallback text shows and the rest of the page works.
- Pressing send twice quickly makes one request.
- Run `git ls-files --eol worker/index.mjs src/scripts/home.js` and confirm both are unchanged.

- [ ] **Step 6: Commit**

```bash
git add src/pages/index.astro src/layouts/Base.astro AGENTS.md README.md
git commit -m "Link the cage designer from the homepage and menu"
```
