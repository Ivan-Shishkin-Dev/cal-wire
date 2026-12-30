// Saved chats and designs, one per name the visitor enters. Everything stays
// in this browser. Nothing here touches the page or the browser's storage, so
// Node can test it: main.js does the reading and writing.
import { DEFAULTS, FINISH_NAMES, GATES, GATE_NAMES, WALLS, WALL_NAMES, applyPatch } from "./config.js";

const MAX_NAME = 60;
const MAX_CHAT = 100;
const MAX_LINE = 500;
const WHYS = new Set(["not-covered", "not-offered", "not-understood"]);
const CHOICES = {
  system: Object.keys(GATES),
  weave: ["square", "diamond"],
  walls: Object.keys(WALLS).map(Number),
  gate: Object.keys(GATE_NAMES),
  gateWall: Object.keys(WALL_NAMES),
  finish: Object.keys(FINISH_NAMES),
};

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = value => typeof value === "string" && value.length > 0;
const tidy = name => String(name ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_NAME);

export const emptyStore = () => ({ current: null, seen: false, profiles: {} });

// "Ivan S" and " ivan  s " are the same profile.
export const profileKey = name => tidy(name).toLowerCase();

export const profileNames = store => Object.values(store.profiles).map(profile => profile.name);

// What's in the browser's storage, or an empty store when it can't be read.
export function parseStore(text) {
  try {
    const saved = JSON.parse(text);
    if (!isObject(saved) || !isObject(saved.profiles)) return emptyStore();
    return { current: typeof saved.current === "string" ? saved.current : null, seen: saved.seen === true, profiles: saved.profiles };
  } catch {
    return emptyStore();
  }
}

// Saves this chat and design under a name and makes it the profile in use.
export function putProfile(store, name, { state, chat, focus }) {
  const key = profileKey(name);
  if (!key) return store;
  return { ...store, current: key, profiles: { ...store.profiles, [key]: { name: tidy(name), state, chat: chat.slice(-MAX_CHAT), ...(focus && {focus}) } } };
}

// A saved setting is kept only when it's the right kind and an allowed value.
function restoreConfig(saved) {
  const patch = {};
  for (const [field, start] of Object.entries(DEFAULTS)) {
    const value = saved[field];
    if (typeof value !== typeof start || (typeof value === "number" && !Number.isFinite(value))) continue;
    if (field in CHOICES && !CHOICES[field].includes(value)) continue;
    patch[field] = value;
  }
  return applyPatch({ ...DEFAULTS }, { ...patch, extraGates: saved.extraGates });
}

const wholeSentence = sentence => isObject(sentence) && Number.isInteger(sentence.id) && isText(sentence.text)
  && Array.isArray(sentence.unclear) && sentence.unclear.every(reason => isObject(reason) && isText(reason.words) && WHYS.has(reason.why))
  && Array.isArray(sentence.notes) && sentence.notes.every(isText);

const wholeMessage = message => isObject(message) && (message.kind === "you" || message.kind === "reply")
  && Number.isInteger(message.sentence) && Array.isArray(message.lines) && message.lines.length > 0 && message.lines.every(isText);

// Turns a saved profile back into a chat and a design. Storage can hold
// anything, so every part is checked. Gives null when it was never a profile.
export function restore(saved) {
  if (!isObject(saved) || !isObject(saved.state) || !isObject(saved.state.config) || !Array.isArray(saved.state.sentences) || !Array.isArray(saved.chat)) return null;
  const sentences = saved.state.sentences.filter(wholeSentence)
    .map(({ id, text, unclear, notes, informational }) => ({ id, ...(informational === true ? { informational:true } : {}), text: text.slice(0, 300), unclear: unclear.map(({ words, why }) => ({ words, why })), notes }));
  const chat = saved.chat.filter(wholeMessage).slice(-MAX_CHAT)
    .map(({ kind, lines, sentence }) => ({ kind, lines: lines.slice(0, 5).map(line => line.slice(0, MAX_LINE)), sentence }));
  const nextId = Math.max(0, ...sentences.map(sentence => sentence.id)) + 1;
  const result = { state: { config: restoreConfig(saved.state.config), sentences, nextId }, chat };
  if (isObject(saved.focus)) {
    const {wall,gateFocused,offer} = saved.focus;
    result.focus = { wall: CHOICES.gateWall.includes(wall) ? wall : null, gateFocused:gateFocused === true, offer:offer === true };
  }
  return result;
}
