// Turns a customer's sentence into settings for the cage designer.
// Fixed rules only: the same words always give the same result. Anything the
// rules can't read comes back in `unclear`, and the page calls it a special
// job. No page access, so Node can test it.
import { GATES } from "./config.js";

const ONES = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const words = list => new Set(list.split(" "));
const FEET = words("ft feet foot '");
const INCHES = words('inch inches "');
// "in" after a number means inches only when a size or gate word follows it.
// Otherwise the sentence carries on, like "6 in a corner" or "50 by 60 in welded wire".
const AFTER_IN = words("and wide deep tall high long width depth height length gate gates door doors opening sliding swing double single");
const BY = words("by x ×");

const SYSTEM_WORDS = { welded: "type-202", "202": "type-202", "333": "type-333", "6gauge": "type-333", heavyduty: "type-333", "101": "type-101" };
const FIXED_WEAVE = { "type-202": "square", "type-333": "diamond" };

const GATE_NOUNS = words("gate gates door doors");
const GATE_KINDS = {
  sliding: "sliding", slide: "sliding", slider: "sliding", rolling: "sliding",
  swing: "swing", swinging: "swing", hinged: "swing", hinge: "swing",
};
const GATE_WALLS = { front: "front", back: "back", rear: "back", left: "left", right: "right" };
const NEGATORS = words("no without remove delete skip");
const ARTICLES = words("a an the any that this");
const WITH_A = new Set([...ARTICLES, "with"]);
const GATE_WORDS = new Set([...Object.keys(GATE_KINDS), "double", "single"]);
const CEILING = words("ceiling ceilings roof top lid");
const COLORS = words("red blue green yellow black white gray grey orange");
const SIZE_WORDS = {
  wide: "width", width: "width", long: "width", length: "width",
  deep: "depth", depth: "depth",
  tall: "height", high: "height", height: "height",
};
const LINKS = words("of is to be should at");

// Products and shapes the tool doesn't draw. Longer phrases come first.
const NOT_COVERED = [
  [/^service$/, /^windows?$/], [/^machine$/, /^guard(s|ing)?$/], [/^window$/, /^guard(s|ing)?$/],
  [/^structural$/, /^steel$/], [/^steel$/, /^beams?$/], [/^mesh$/, /^sheets?$/],
  [/^second$/, /^(floor|story|storey|level)$/],
  [/^(lockers?|railings?|infill|stairs?|staircase|stairway|balcony|balconies|guards?|guarding|windows?|racks?|racking|structural|beams?|sheets?|curved?|round|rounded|circular|angled?|sloped?|sloping|mezzanine)$/],
];
const STORIES = /^(story|stories|storey|storeys|floors|levels)$/;
const MANY = words("gates doors cages enclosures rooms partitions");
const ONE_OF = words("gate door cage enclosure room partition");

const FILLER = words(
  "i we need want a an the please cage cages enclosure partition partitions with and make it to of for my our us me " +
  "feet foot ft inch inches in wall walls side sides gate door on is be should change set add put have that this like would " +
  "can you at by x also just give show build create design draw wire mesh steel type weave single tall wide deep high long " +
  "size sized room area storage security secure um uh ok okay so then now let let's do its it's i'd i'm am are there here " +
  "about around approximately roughly hi hello thanks thank into from up out some any all panel panels woven coat coated " +
  "coating finish finished color colour opening width length depth height alright instead rather than " +
  // Uses named in the product PDFs' "Typical applications"
  "tool crib cribs stock stockroom data center centers machine equipment industrial controlled access"
);

function tokenize(text) {
  const source = String(text ?? "").slice(0, 300);
  const lower = source.toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"');
  const tokens = [];
  for (const match of lower.matchAll(/\d+(?:\.\d+)?|[a-z]+(?:'[a-z]+)*|['"×]|[,;!?]|\.(?!\d)/g)) {
    const t = match[0];
    // Commas and full stops end a phrase, so no rule reads across them.
    const kind = /^[,;!?.]$/.test(t) ? "bound" : "word";
    // "ft." and "in." are units, not the end of a sentence.
    if (t === "." && ["ft", "in"].includes(tokens.at(-1)?.t)) continue;
    tokens.push({ kind, t, start: match.index, end: match.index + t.length });
  }
  return { source, tokens };
}

// "ten" -> 10, "twenty five" -> 25, "ten and a half" -> 10.5
function readNumbers(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    let value;
    let last = i;
    if (/^\d/.test(token.t)) value = parseFloat(token.t);
    else if (token.t in TENS) {
      value = TENS[token.t];
      const unit = tokens[i + 1] && ONES[tokens[i + 1].t];
      if (unit >= 1 && unit <= 9) { value += unit; last = i + 1; }
    } else if (token.t in ONES) value = ONES[token.t];
    if (value === undefined) { out.push(token); continue; }
    let j = last + 1;
    if (tokens[j]?.t === "and") j++;
    if (tokens[j]?.t === "a") j++;
    if (tokens[j]?.t === "half" && j > last + 1) { value += 0.5; last = j; }
    out.push({ kind: "num", t: token.t, value, start: token.start, end: tokens[last].end });
    i = last;
  }
  return out;
}

// "type 101", "6 gauge" and "heavy duty" name a system, not a size.
function readSystemNumbers(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const next = tokens[i + 1];
    const beside = BY.has(tokens[i - 1]?.t) || BY.has(next?.t);
    if (token.kind === "num" && [101, 202, 333].includes(token.value) && !beside) {
      out.push({ ...token, kind: "word", t: String(token.value) });
    } else if (token.kind === "num" && token.value === 6 && (next?.t === "gauge" || next?.t === "ga")) {
      out.push({ kind: "word", t: "6gauge", start: token.start, end: next.end });
      i++;
    } else if (token.t === "heavy" && next?.t === "duty") {
      out.push({ kind: "word", t: "heavyduty", start: token.start, end: next.end });
      i++;
    } else out.push(token);
  }
  return out;
}

// Joins a number with its units into one length in decimal feet.
function readLengths(tokens) {
  const out = [];
  const isInches = (token, after) => token && (INCHES.has(token.t)
    || (token.t === "in" && (!after || after.kind !== "word" || BY.has(after.t) || AFTER_IN.has(after.t))));
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.kind !== "num") { out.push(token); continue; }
    const unit = tokens[i + 1];
    let value = token.value;
    let last = i;
    let bare = true;
    let inches = false;
    if (unit && FEET.has(unit.t)) {
      bare = false;
      last = i + 1;
      const inches = tokens[i + 2];
      const mark = tokens[i + 3];
      if (inches?.kind === "num" && isInches(mark, tokens[i + 4])) { value += inches.value / 12; last = i + 3; }
      else if (inches?.kind === "num" && unit.t === "'" && inches.start === unit.end) { value += inches.value / 12; last = i + 2; }
    } else if (isInches(unit, tokens[i + 2])) {
      bare = false;
      inches = true;
      value /= 12;
      last = i + 1;
    }
    out.push({ kind: "len", t: token.t, value, bare, inches, start: token.start, end: tokens[last].end });
    i = last;
  }
  return out;
}

const prepare = text => {
  const { source, tokens } = tokenize(text);
  return { source, tokens: readLengths(readSystemNumbers(readNumbers(tokens))) };
};

export function parseLength(text) {
  const { tokens } = tokenize(text);
  const lengths = readLengths(readNumbers(tokens.filter(token => token.kind !== "bound")));
  return lengths.length === 1 && lengths[0].kind === "len" ? lengths[0].value : null;
}

export function parse(text, config) {
  // A short follow-up can refer to the current cage, or explicitly to its gate.
  // Keep the grammar narrow so a comparison inside a longer request stays intact.
  const relative = String(text).trim().match(/^(?:please )?(?:make )?(?:(?:the |my )?(it|cage|gate|door) )?(.+?) (wider|narrower|taller|higher|shorter|deeper|shallower)(?: please)?[.!]?$/i);
  if (relative) {
    const [, subject, amount, change] = relative.map(value => value?.toLowerCase());
    const delta = parseLength(amount);
    const gate = subject === "gate" || subject === "door";
    const axis = { wider: "width", narrower: "width", taller: "height", higher: "height", shorter: "height", deeper: "depth", shallower: "depth" }[change];
    const key = gate ? "gateWidth" : axis;
    const sign = ["narrower", "shorter", "shallower"].includes(change) ? -1 : 1;
    if (delta && (!gate || (axis === "width" && config.gate !== "none")) && !(axis === "depth" && config.walls === 1)) {
      const value = config[key] + sign * delta;
      if (value > 0) return { patch: { [key]: value }, unclear: [], notes: [] };
    }
  }
  const { source, tokens } = prepare(text);
  const patch = {};
  const unclear = [];
  const notes = [];

  const free = i => tokens[i] && !tokens[i].used;
  const is = (i, set) => free(i) && tokens[i].kind === "word" && set.has(tokens[i].t);
  const isLen = i => free(i) && tokens[i].kind === "len";
  const use = (...indexes) => indexes.forEach(i => { tokens[i].used = true; });
  const quote = indexes => {
    const sorted = [...indexes].sort((a, b) => a - b);
    const joined = sorted.every((index, n) => !n || index === sorted[n - 1] + 1);
    return joined
      ? source.slice(tokens[sorted[0]].start, tokens[sorted.at(-1)].end)
      : sorted.map(i => source.slice(tokens[i].start, tokens[i].end)).join(" ");
  };
  const flag = (indexes, why) => {
    unclear.push({ words: quote(indexes), why, at: tokens[Math.min(...indexes)].start });
    use(...indexes);
  };
  // Skips forward over tokens in `set`, returning the first index that isn't.
  const skip = (i, test) => { while (tokens[i] && test(i)) i++; return i; };
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, n) => from + n);
  const one = i => isLen(i) && tokens[i].bare && tokens[i].value === 1;

  // 1. System
  const systems = new Map();
  tokens.forEach((token, i) => {
    if (token.kind === "word" && token.t in SYSTEM_WORDS) systems.set(i, SYSTEM_WORDS[token.t]);
  });
  const heavy = [...systems.values()].includes("type-333");
  tokens.forEach((token, i) => {
    // Type 333 is woven too, so "heavy duty woven" stays Type 333.
    if (token.t === "woven" && token.kind === "word" && !heavy) systems.set(i, "type-101");
  });
  const named = new Set(systems.values());
  if (named.size === 1) { patch.system = [...named][0]; use(...systems.keys()); }
  else if (named.size > 1) flag([...systems.keys()], "not-understood");
  const system = patch.system ?? config.system;

  // 2. Sizes written as "10 by 12" or "10 x 12 x 8"
  let pair = false;
  for (let i = 0; i < tokens.length && !("width" in patch); i++) {
    if (!(isLen(i) && is(i + 1, BY) && isLen(i + 2))) continue;
    const group = is(i + 3, BY) && isLen(i + 4) ? [i, i + 2, i + 4] : [i, i + 2];
    // "48 by 96 inches": the unit at the end covers the bare numbers before it.
    const inches = tokens[group.at(-1)].inches;
    const [width, depth, height] = group.map(g => (inches && tokens[g].bare ? tokens[g].value / 12 : tokens[g].value));
    patch.width = width;
    patch.depth = depth;
    if (group.length === 3) patch.height = height;
    pair = group.length === 2;
    use(...range(i, group.at(-1)));
  }

  // 3. Things the tool doesn't cover
  for (let i = 0; i < tokens.length; i++) {
    const phrase = NOT_COVERED.find(parts => parts.every((part, n) => free(i + n) && tokens[i + n].kind === "word" && part.test(tokens[i + n].t)));
    if (phrase) { flag(phrase.map((_, n) => i + n), "not-covered"); continue; }
    if (!isLen(i)) continue;
    // "a 7 foot tall gate": how tall a gate is isn't a setting.
    if (is(i + 1, words("tall high")) && is(i - 1, WITH_A)) {
      const noun = skip(i + 2, j => is(j, GATE_WORDS));
      if (is(noun, GATE_NOUNS)) { flag(range(i, noun), "not-covered"); continue; }
    }
    // "10 feet from the corner": where a gate sits along its wall isn't one either.
    if (is(i + 1, words("from"))) {
      const end = skip(i + 2, j => is(j, ARTICLES));
      flag(range(i, free(end) && tokens[end].kind === "word" ? end : end - 1), "not-covered");
      continue;
    }
    if (!(tokens[i].bare && Number.isInteger(tokens[i].value))) continue;
    const count = tokens[i].value;
    const noun = skip(i + 1, j => isLen(j) || is(j, GATE_WORDS));
    if (count >= 2 && (is(noun, MANY) || (free(noun) && STORIES.test(tokens[noun].t)))) flag(range(i, noun), "not-covered");
    else if (count === 1 && is(noun, ONE_OF) && tokens.slice(i + 1, noun).every(token => token.kind === "word")) use(i);
  }

  // 4. Walls
  // "all right" and "right now" aren't the right-hand wall.
  tokens.forEach((token, i) => {
    if (token.t === "right" && (tokens[i - 1]?.t === "all" || tokens[i + 1]?.t === "now")) use(i);
  });
  for (let i = 0; i < tokens.length; i++) {
    if (!free(i)) continue;
    const t = tokens[i].t;
    const next = tokens[i + 1]?.t;
    if (t === "against") {
      let wall = skip(i + 1, j => one(j) || is(j, words("a an the back rear side building existing my our")));
      if (is(wall, words("wall walls"))) {
        // "against a wall on one side" is still one wall.
        if (is(wall + 1, words("on")) && one(wall + 2) && is(wall + 3, words("side"))) wall += 3;
        patch.walls = 3;
        use(...range(i, wall));
      }
    } else if (t === "corner") { patch.walls = 2; use(i); }
    else if (isLen(i) && tokens[i].bare && [2, 3, 4].includes(tokens[i].value) && is(i + 1, words("side sides sided wall walls"))) {
      patch.walls = tokens[i].value;
      use(i, i + 1);
    } else if (one(i) && is(i + 1, words("wall"))) { patch.walls = 1; use(i, i + 1); }
    // "one side" could be where the gate goes or how many walls there are.
    else if (one(i) && is(i + 1, words("side sided"))) flag([i, i + 1], "not-understood");
    else if (t === "freestanding" || t === "enclosed") { patch.walls = 4; use(i); }
    else if ((t === "free" && next === "standing") || (t === "full" && next === "enclosure") || (t === "fully" && next === "enclosed")) { patch.walls = 4; use(i, i + 1); }
    else if ((t === "straight" && next === "run") || (t === "partition" && next === "wall") || (t === "single" && next === "wall")) { patch.walls = 1; use(i, i + 1); }
    else if (t === "straight" || t === "divider") { patch.walls = 1; use(i); }
  }

  // A straight run has no depth, so "30 by 10" is its length and height.
  if (pair && (patch.walls ?? config.walls) === 1) {
    patch.height = patch.depth;
    delete patch.depth;
  }

  // Pair each size word with its number: "10 wide" or "width 10". Left to
  // right, so "width 10 height 8" gives each word the number after it.
  const sized = new Map();
  tokens.forEach((token, at) => {
    if (!free(at) || token.kind !== "word" || !(token.t in SIZE_WORDS)) return;
    const field = SIZE_WORDS[token.t];
    if (isLen(at - 1) && !sized.has(at - 1)) { sized.set(at - 1, { field, wordAfter: true }); return; }
    const next = skip(at + 1, j => is(j, LINKS));
    if (isLen(next) && !sized.has(next)) sized.set(next, { field, wordAfter: false });
  });

  // 5. Gate
  const gateNounOrOpening = new Set([...GATE_NOUNS, "opening"]);
  const sizeWordsFor = (field, except) => tokens.some((token, k) => k !== except && token.kind === "word" && SIZE_WORDS[token.t] === field);
  for (let i = 0; i < tokens.length && !("gateWidth" in patch); i++) {
    if (isLen(i)) {
      // "height 9 swing gate": the 9 already belongs to the word before it.
      if (sized.has(i) && !sized.get(i).wordAfter) continue;
      const wide = is(i + 1, words("wide"));
      const noun = skip(wide ? i + 2 : i + 1, j => is(j, GATE_WORDS));
      if (!is(noun, gateNounOrOpening)) continue;
      // "16 deep 9 wide swing door": the 9 could be the cage or the door.
      if (wide && !is(i - 1, WITH_A) && !("width" in patch) && sizeWordsFor("depth") && !sizeWordsFor("width", i + 1)) {
        sized.delete(i);
        flag([i, i + 1], "not-understood");
        continue;
      }
      patch.gateWidth = tokens[i].value;
      sized.delete(i);
      use(i);
    } else if (is(i, gateNounOrOpening)) {
      const length = skip(i + 1, j => is(j, new Set([...LINKS, "width", "wide"])));
      if (isLen(length) && !is(length + 1, words("tall high deep long"))) {
        patch.gateWidth = tokens[length].value;
        sized.delete(length);
        use(length);
      }
    }
  }
  // "no gate and ceiling" turns both off. "no gate and a ceiling" doesn't.
  const negatable = new Set([...GATE_NOUNS, ...CEILING]);
  const negated = new Set();
  for (let i = 0; i < tokens.length; i++) {
    if (!is(i, NEGATORS)) continue;
    let noun = skip(i + 1, j => is(j, ARTICLES));
    if (!is(noun, negatable)) continue;
    use(i);
    negated.add(noun);
    while (is(noun + 1, words("and or")) && is(noun + 2, negatable)) { noun += 2; negated.add(noun); }
  }
  const gateOff = [...negated].some(i => GATE_NOUNS.has(tokens[i].t));
  negated.forEach(i => { if (GATE_NOUNS.has(tokens[i].t)) use(i); });
  const gateTokens = [];
  const kinds = [];
  let double = false;
  let hasNoun = false;
  tokens.forEach((token, i) => {
    if (!free(i) || token.kind !== "word") return;
    if (token.t in GATE_KINDS) { kinds.push([i, GATE_KINDS[token.t]]); gateTokens.push(i); }
    else if (token.t === "double" || token.t === "pair") { double = true; gateTokens.push(i); }
    else if (GATE_NOUNS.has(token.t)) { hasNoun = true; gateTokens.push(i); }
  });
  // Two kinds in one sentence: "swing to sliding" means the second,
  // "sliding instead of swing" the first. Anything else isn't clear.
  let kind = kinds[0]?.[1];
  let mixed = false;
  if (new Set(kinds.map(([, name]) => name)).size > 1) {
    const between = tokens.slice(kinds[0][0] + 1, kinds.at(-1)[0]).map(token => token.t);
    if (between.some(t => ["to", "into", "be"].includes(t))) kind = kinds.at(-1)[1];
    else if (!between.some(t => t === "instead" || t === "than")) mixed = true;
  }
  if (gateOff) patch.gate = "none";
  else if (mixed) flag(gateTokens, "not-understood");
  else if (kind || (double && hasNoun)) {
    const offered = GATES[system];
    const wanted = !double ? kind
      : kind ? `double-${kind}`
      : offered.find(type => type.startsWith("double-"));
    if (offered.includes(wanted)) { patch.gate = wanted; use(...gateTokens); }
    else flag(gateTokens, "not-offered");
  } else if (hasNoun && config.gate === "none") patch.gate = "swing";
  for (let i = 0; i < tokens.length && !("gateWall" in patch); i++) {
    if (free(i) && tokens[i].kind === "word" && tokens[i].t in GATE_WALLS) { patch.gateWall = GATE_WALLS[tokens[i].t]; use(i); }
  }

  // 6. Ceiling
  for (let i = 0; i < tokens.length; i++) {
    if (!is(i, CEILING)) continue;
    const t = tokens[i].t;
    // "ceiling height 10" is how tall, and "on top of that" is just talk.
    if ((t.startsWith("ceiling") && is(i + 1, words("height"))) || (t === "top" && is(i + 1, words("of")))) { use(i); continue; }
    let before = i - 1;
    while (before >= 0 && is(before, ARTICLES)) before--;
    // "on the roof" says where the cage goes, not that it has a roof.
    if (t === "roof" && before >= 0 && is(before, words("on"))) { flag([i], "not-understood"); continue; }
    const open = before >= 0 && is(before, words("open"));
    patch.ceiling = !(open || negated.has(i));
    use(i);
    if (open) use(before);
  }

  // 7. Weave
  for (let i = 0; i < tokens.length; i++) {
    if (!is(i, words("square diamond"))) continue;
    const span = is(i + 1, words("weave mesh")) ? [i, i + 1] : [i];
    const weave = tokens[i].t;
    if (system === "type-101") {
      if ("weave" in patch && patch.weave !== weave) continue;
      patch.weave = weave;
      use(...span);
    } else if (FIXED_WEAVE[system] === weave) use(...span);
    else flag(span, "not-offered");
  }

  // 8. Finish and color
  tokens.forEach((token, i) => {
    if (!free(i) || token.kind !== "word") return;
    if (/^galv/.test(token.t)) { patch.finish = "galvanized"; use(i); }
    else if (/^powder/.test(token.t)) { patch.finish = "powder"; use(i); }
    else if (COLORS.has(token.t)) { if (!notes.includes(token.t)) notes.push(token.t); use(i); }
  });

  // 9. Sizes written as "12 feet tall" or "height of 12"
  [...sized].sort(([a], [b]) => a - b).forEach(([i, { field }]) => {
    if (free(i) && !(field in patch)) { patch[field] = tokens[i].value; use(i); }
  });
  // A lone length on a straight run is how long the run is.
  if (patch.walls === 1 && !("width" in patch)) {
    const lone = tokens.findIndex((_, i) => isLen(i));
    if (lone >= 0) { patch.width = tokens[lone].value; use(lone); }
  }

  // 10. Whatever is left wasn't understood.
  let group = [];
  const close = () => { if (group.length) flag(group, "not-understood"); group = []; };
  tokens.forEach((token, i) => {
    const left = !token.used && (token.kind === "len" || (token.kind === "word" && /[a-z]/.test(token.t) && !FILLER.has(token.t)));
    if (left) group.push(i);
    else close();
  });
  close();

  unclear.sort((a, b) => a.at - b.at);
  return { patch, unclear: unclear.map(({ words, why }) => ({ words, why })), notes };
}
