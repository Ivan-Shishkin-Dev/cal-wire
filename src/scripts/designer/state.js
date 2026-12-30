// What the customer has said and set so far, and the text Cal Wire receives.
// Every function returns a new state. No page access, so Node can test it.
import { heightNote } from "./frame.js";
import { DEFAULTS, applyPatch, resizeDesign, check, summaryLines } from "./config.js";
import { parse, parseLength } from "./parse.js";

const SENTENCE_LIMIT = 300;
const DETAILS_LIMIT = 1400; // the Worker's limit for the details field
const LENGTH_FIELDS = new Set(["width", "depth", "height", "gateWidth", "person"]);
const FIELD_NAMES = { width: "width", depth: "depth", height: "height", gateWidth: "gate width", gateWall: "gate wall" };

export const createState = () => ({ config: { ...DEFAULTS }, sentences: [], nextId: 1 });

export function submitSentence(state, text) {
  const said = String(text ?? "").trim().slice(0, SENTENCE_LIMIT);
  return said ? submitReading(state, said, parse(said, state.config)) : state;
}

// Adds a sentence that something else has already read, in the same
// { patch, unclear, notes } shape the fixed rules give.
export function submitReading(state, text, { patch, unclear, notes = [], informational = false }) {
  const said = String(text ?? "").trim().slice(0, SENTENCE_LIMIT);
  if (!said) return state;
  const config = applyPatch(state.config, patch);
  // Older saved conversations flagged any second gate as impossible. Keep
  // the original wording, but retire that flag once a second gate is drawn.
  const history = config.extraGates?.length && !state.config.extraGates?.length
    ? state.sentences.map(sentence => ({ ...sentence, unclear: sentence.unclear.filter(reason =>
        !(reason.why === "not-covered" && /^(?:(?:a|the) )?(?:another|second|2nd|two|2) (?:door|gate)s?(?: on (?:the )?(?:other|opposite|left|right|front|back)(?: side| wall)?)?$/i.test(reason.words))) }))
    : state.sentences;
  return {
    config,
    sentences: [...history, { id: state.nextId, text: said, unclear, notes, ...(informational ? { informational:true } : {}) }],
    nextId: state.nextId + 1,
  };
}

// Removing a sentence keeps its settings. It only drops the sentence and any
// special-job reason that came from its words.
export const removeSentence = (state, id) => ({ ...state, sentences: state.sentences.filter(sentence => sentence.id !== id) });

export function setControl(state, field, value) {
  let next = value;
  if (LENGTH_FIELDS.has(field)) {
    next = parseLength(String(value ?? ""));
    if (next === null) return state;
  } else if (field === "gateOffset") {
    next = Number(value);
    if (!Number.isFinite(next)) return state;
  } else if (field === "walls") next = Number(value);
  else if (field === "ceiling") next = value === true || value === "true";
  return { ...state, config: resizeDesign(state.config, { [field]: next }) };
}

// Why this design needs a person: reasons from words first, then from values.
// A reason from words carries its sentence's ID, so the page can remove it.
export const reasons = state => [
  ...state.sentences.flatMap(sentence => sentence.unclear.map(reason => ({ ...reason, sentence: sentence.id }))),
  ...check(state.config),
  ...(state.config.extraGates?.length ? [{ why: "multiple-gates" }] : []),
];

const short = words => (words.length > 60 ? words.slice(0, 59) + "…" : words);

export function describeReason(reason) {
  if (reason.why === "multiple-gates") return "Cal Wire will confirm the layout and clearances for multiple gates";
  if (reason.why === "not-covered") return `“${short(reason.words)}” isn’t something this tool draws`;
  if (reason.why === "not-offered") return `“${short(reason.words)}” isn’t listed for this system`;
  if (reason.why === "not-understood") return `we didn’t understand “${short(reason.words)}”`;
  if (reason.why === "gate-too-wide") return "the wall needs 1 ft beyond the gate width in this preview";
  if (reason.why === "no-such-wall") return "the gate is on a wall this layout doesn’t have";
  return `the ${FIELD_NAMES[reason.field]} is outside the sizes this tool draws`;
}

// The chat's answer to the newest sentence: what it changed, and anything it
// turned into a special job. Built from the same rules as the summary.
export function replyLines(before, after) {
  const sentence = after.sentences.at(-1);
  const was = summaryLines(before.config);
  const changed = summaryLines(after.config).filter((line, index) => line !== was[index]);
  const flagged = new Set(check(before.config).map(issue => issue.field));
  const trouble = [...sentence.unclear, ...check(after.config).filter(issue => !flagged.has(issue.field))].map(describeReason);
  const lines = [];
  if (changed.length) lines.push(`Updated: ${changed.join(". ")}.`);
  if (sentence.notes.length) lines.push(`Color noted for Cal Wire: ${sentence.notes.join(", ")}.`);
  if (trouble.length) lines.push(`Special job: ${trouble.join("; ")}. Call 951.371.7730 or email info@cawire.com and we’ll work through it.`);
  return lines.length ? lines : ["That matches the design already."];
}

export function detailsText(state, link = "") {
  const why = reasons(state).map(describeReason);
  const colors = [...new Set(state.sentences.flatMap(sentence => sentence.notes))];
  const said = state.sentences.filter(sentence => !sentence.informational).map(sentence => `"${sentence.text}"`).join(" ");
  const build = listed => [
    "Sent from the design tool.",
    link && "Reopen layout " + link,
    ...summaryLines(state.config),
    heightNote(state.config),
    listed.length && `Special job: ${listed.join("; ")}`,
    colors.length && `Color mentioned: ${colors.join(", ")}`,
    said && `Customer's words: ${said}`,
  ].filter(Boolean).join("\n");

  // A form sends each line break as two characters, and the Worker counts both.
  const breaks = text => text.split("\n").length - 1;
  const fits = text => text.length + breaks(text) <= DETAILS_LIMIT;
  let text = build(why);
  if (fits(text)) return text;
  if (why.length > 3) text = build([...why.slice(0, 3), `and ${why.length - 3} more`]);
  return fits(text) ? text : text.slice(0, DETAILS_LIMIT - 1 - breaks(text)) + "…";
}
