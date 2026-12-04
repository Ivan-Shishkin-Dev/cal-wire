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
// "in" after a number means inches, unless the sentence carries on like "in a corner".
const AFTER_IN = words("a an the my our corner front back");
const BY = words("by x ×");

const SYSTEM_WORDS = { welded: "type-202", "202": "type-202", "333": "type-333", "6gauge": "type-333", heavyduty: "type-333", "101": "type-101" };
const FIXED_WEAVE = { "type-202": "square", "type-333": "diamond" };

const GATE_NOUNS = words("gate gates door doors");
const GATE_KINDS = {
  sliding: "sliding", slide: "sliding", slider: "sliding", rolling: "sliding",
  swing: "swing", swinging: "swing", hinged: "swing", hinge: "swing",
};
const GATE_WALLS = { front: "front", back: "back", rear: "back", left: "left", right: "right" };
const NEGATORS = words("no without remove delete drop skip");
const ARTICLES = words("a an the any that this");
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
  "coating finish finished color colour opening width length depth height " +
  // Uses named in the product PDFs' "Typical applications"
  "tool crib cribs stock stockroom data center centers machine equipment industrial controlled access"
);

function tokenize(text) {
  const source = String(text ?? "").slice(0, 300);
  const lower = source.toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"');
  const tokens = [];
  for (const match of lower.matchAll(/\d+(?:\.\d+)?|[a-z]+(?:'[a-z]+)*|['"×]/g)) {
    tokens.push({ kind: "word", t: match[0], start: match.index, end: match.index + match[0].length });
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
  const isInches = (token, after) => token && (INCHES.has(token.t) || (token.t === "in" && !AFTER_IN.has(after?.t)));
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.kind !== "num") { out.push(token); continue; }
    const unit = tokens[i + 1];
    let value = token.value;
    let last = i;
    let bare = true;
    if (unit && FEET.has(unit.t)) {
      bare = false;
      last = i + 1;
      const inches = tokens[i + 2];
      const mark = tokens[i + 3];
      if (inches?.kind === "num" && isInches(mark, tokens[i + 4])) { value += inches.value / 12; last = i + 3; }
      else if (inches?.kind === "num" && unit.t === "'" && inches.start === unit.end) { value += inches.value / 12; last = i + 2; }
    } else if (isInches(unit, tokens[i + 2])) {
      bare = false;
      value /= 12;
      last = i + 1;
    }
    out.push({ kind: "len", t: token.t, value, bare, start: token.start, end: tokens[last].end });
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
  const lengths = readLengths(readNumbers(tokens));
  return lengths.length === 1 && lengths[0].kind === "len" ? lengths[0].value : null;
}

export function parse(text, config) {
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
  for (let i = 0; i < tokens.length && !("width" in patch); i++) {
    if (!(isLen(i) && is(i + 1, BY) && isLen(i + 2))) continue;
    patch.width = tokens[i].value;
    patch.depth = tokens[i + 2].value;
    use(i, i + 1, i + 2);
    if (is(i + 3, BY) && isLen(i + 4)) { patch.height = tokens[i + 4].value; use(i + 3, i + 4); }
  }

  // 3. Things the tool doesn't cover
  for (let i = 0; i < tokens.length; i++) {
    const phrase = NOT_COVERED.find(parts => parts.every((part, n) => free(i + n) && tokens[i + n].kind === "word" && part.test(tokens[i + n].t)));
    if (phrase) { flag(phrase.map((_, n) => i + n), "not-covered"); continue; }
    if (!(isLen(i) && tokens[i].bare && Number.isInteger(tokens[i].value))) continue;
    const count = tokens[i].value;
    const noun = skip(i + 1, j => isLen(j) || is(j, new Set([...Object.keys(GATE_KINDS), "double", "single"])));
    const span = Array.from({ length: noun - i + 1 }, (_, n) => i + n);
    if (count >= 2 && (is(noun, MANY) || (free(noun) && STORIES.test(tokens[noun].t)))) flag(span, "not-covered");
    else if (count === 1 && noun === i + 1 && is(noun, ONE_OF)) use(i);
  }

  // 4. Walls
  for (let i = 0; i < tokens.length; i++) {
    if (!free(i)) continue;
    const t = tokens[i].t;
    const next = tokens[i + 1]?.t;
    if (t === "against") {
      const wall = skip(i + 1, j => is(j, words("a an the one back rear side building existing my our")));
      if (is(wall, words("wall walls"))) { patch.walls = 3; use(...Array.from({ length: wall - i + 1 }, (_, n) => i + n)); }
    } else if (t === "corner") { patch.walls = 2; use(i); }
    else if (isLen(i) && tokens[i].bare && [1, 2, 3, 4].includes(tokens[i].value) && is(i + 1, words("side sides sided wall walls"))) {
      patch.walls = tokens[i].value;
      use(i, i + 1);
    } else if (t === "freestanding" || t === "enclosed") { patch.walls = 4; use(i); }
    else if ((t === "free" && next === "standing") || (t === "full" && next === "enclosure") || (t === "fully" && next === "enclosed")) { patch.walls = 4; use(i, i + 1); }
    else if ((t === "straight" && next === "run") || (t === "partition" && next === "wall") || (t === "single" && next === "wall")) { patch.walls = 1; use(i, i + 1); }
    else if (t === "straight" || t === "divider") { patch.walls = 1; use(i); }
  }

  // 5. Gate
  const gateWidthSkips = new Set([...Object.keys(GATE_KINDS), "double", "single", "wide"]);
  const gateNounOrOpening = new Set([...GATE_NOUNS, "opening"]);
  for (let i = 0; i < tokens.length && !("gateWidth" in patch); i++) {
    if (isLen(i)) {
      const noun = skip(i + 1, j => is(j, gateWidthSkips));
      if (is(noun, gateNounOrOpening)) { patch.gateWidth = tokens[i].value; use(i); }
    } else if (is(i, gateNounOrOpening)) {
      const length = skip(i + 1, j => is(j, new Set([...LINKS, "width", "wide"])));
      if (isLen(length) && !is(length + 1, words("tall high deep long"))) { patch.gateWidth = tokens[length].value; use(length); }
    }
  }
  let gateOff = false;
  for (let i = 0; i < tokens.length; i++) {
    if (!is(i, NEGATORS)) continue;
    const noun = skip(i + 1, j => is(j, ARTICLES));
    if (is(noun, GATE_NOUNS)) { gateOff = true; use(i, noun); }
  }
  const gateTokens = [];
  let kind;
  let double = false;
  let hasNoun = false;
  tokens.forEach((token, i) => {
    if (!free(i) || token.kind !== "word") return;
    if (token.t in GATE_KINDS) { kind ??= GATE_KINDS[token.t]; gateTokens.push(i); }
    else if (token.t === "double" || token.t === "pair") { double = true; gateTokens.push(i); }
    else if (GATE_NOUNS.has(token.t)) { hasNoun = true; gateTokens.push(i); }
  });
  if (gateOff) patch.gate = "none";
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
    let before = i - 1;
    while (before >= 0 && is(before, ARTICLES)) before--;
    const off = before >= 0 && (is(before, NEGATORS) || is(before, words("open")));
    patch.ceiling = !off;
    use(i);
    if (off) use(before);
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
  for (let i = 0; i < tokens.length; i++) {
    if (!isLen(i)) continue;
    let field = free(i + 1) && SIZE_WORDS[tokens[i + 1].t];
    if (!field) {
      let before = i - 1;
      while (before >= 0 && is(before, LINKS)) before--;
      field = before >= 0 && free(before) && SIZE_WORDS[tokens[before].t];
    }
    if (field && !(field in patch)) { patch[field] = tokens[i].value; use(i); }
  }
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
