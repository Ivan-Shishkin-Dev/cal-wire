// Local testing only. Asks Claude to answer a chat message and checks what
// comes back. The page loads this file only in the dev server, so it never
// ships. Nothing here trusts the answer: fields and values outside the
// allowed set are dropped. See dev/design-assist.mjs for the other half.
import { GATES } from "./config.js";

const HELPER = "/__design-assist";
const CHOICES = {
  system: Object.keys(GATES),
  weave: ["square", "diamond"],
  gateWall: ["front", "back", "left", "right"],
  finish: ["galvanized", "powder"],
};
const LENGTHS = ["width", "depth", "height", "gateWidth"];
const GATE_TYPES = new Set(Object.values(GATES).flat());
const MAX_UNCLEAR = 5;
const MAX_REPLY = 500;

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

// Turns Claude's answer into the { patch, unclear } the fixed rules give, plus
// the chat reply. Gives null when it isn't an answer at all. A null reply
// means the page writes its own from what actually changed.
export function readAnswer(answer, config) {
  if (!isObject(answer) || !isObject(answer.settings) || !Array.isArray(answer.needsPerson) || typeof answer.reply !== "string") return null;
  const { settings } = answer;
  const patch = {};
  const unclear = [];
  // The reply is shown as plain text. One that names a price isn't shown.
  let reply = answer.reply.trim().slice(0, MAX_REPLY) || null;
  if (/[$€£¥]|\b(?:usd|eur|dollars?|cents?|prices?|pricing|costs?|estimate[sd]?|budget|discounts?|cheaper|expensive|lead time|delivery date)\b|\d+\s*(?:weeks?|days?)\b/i.test(reply)) reply = null;

  for (const [field, allowed] of Object.entries(CHOICES)) {
    if (allowed.includes(settings[field])) patch[field] = settings[field];
  }
  for (const field of LENGTHS) {
    if (Number.isFinite(settings[field]) && settings[field] >= 0) patch[field] = settings[field];
  }
  if ([1, 2, 3, 4].includes(settings.walls)) patch.walls = settings.walls;
  if (typeof settings.ceiling === "boolean") patch.ceiling = settings.ceiling;
  if (Number.isFinite(settings.gateOffset)) patch.gateOffset = settings.gateOffset;
  if (Number.isFinite(settings.person) && settings.person > 0) patch.person = settings.person;

  // A gate has to be one the system offers, as it does for typed words. When
  // it isn't, Claude's reply describes a gate that wasn't drawn, so it goes.
  if (settings.gate === "none" || GATES[patch.system ?? config.system].includes(settings.gate)) patch.gate = settings.gate;
  else if (GATE_TYPES.has(settings.gate)) {
    unclear.push({ words: settings.gate.replace("-", " ") + " gate", why: "not-offered" });
    reply = null;
  }

  for (const words of answer.needsPerson) {
    const kept = typeof words === "string" ? words.trim().slice(0, 60) : "";
    if (kept && unclear.length < MAX_UNCLEAR) unclear.push({ words: kept, why: "not-covered" });
  }
  return { patch, unclear, reply };
}

// Asks the dev server's helper. Any failure gives null, and the page falls
// back to the fixed rules. `history` is the last few chat messages.
export async function assist(text, config, history) {
  try {
    const response = await fetch(HELPER, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, config, history }),
      signal: AbortSignal.timeout(30_000),
    });
    const body = await response.json();
    if (response.ok) return readAnswer(body, config);
    console.info("Design helper:", body.message);
  } catch (error) {
    console.info("Design helper:", error.message);
  }
  return null;
}
