// Local testing only. Asks Claude to answer a chat message and checks what
// comes back. The page loads this file only in the dev server, so it never
// ships. Nothing here trusts the answer: fields and values outside the
// allowed set are dropped. See dev/design-assist.mjs for the other half.
import { motionReading } from "./motion.js";
import { clearance } from "./explore.js";
import { editAccess } from "./access.js";
import { GATES, gateList, applyPatch } from "./config.js";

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
export function readAnswer(answer, config, view = {}) {
  const result = readChanges(answer, config, view);
  if (!result || !answer.intent) return result;
  if (!["answer", "edit", "preview"].includes(answer.intent)) return null;
  const select = Number.isInteger(answer.selectGate) && gateList(config)[answer.selectGate - 1] ? answer.selectGate : undefined;
  if (answer.intent === "answer") {
    // A question cannot mutate the drawing, even if Claude returned a patch.
    if (answer.checkWidthInches != null) return clearance(config, answer.selectGate ?? view.activeGate ?? 1, answer.checkWidthInches);
    const attempted = Object.keys(result.patch).length || answer.gateEdits?.length;
    result.patch = {};
    result.unclear = [];
    result.notes = [];
    result.informational = true;
    if (attempted) result.reply = "I kept your drawing as it is. Would you like to preview that change?";
    if (select) result.select = select;
  }
  if (["open","close"].includes(answer.motion)) {
    const target = answer.selectGate ?? view.activeGate ?? 1;
    const plan = motionReading(applyPatch(config,result.patch),answer.motion,target);
    if (answer.intent === "answer") Object.assign(result,plan);
    else if (Object.keys(result.patch).length) {
      result.motion = plan.motion;
      result.options = plan.options;
      result.focus = plan.focus;
      result.reply = [result.reply,plan.reply].filter(Boolean).join(" ");
    }
  }
  if (["front","back","left","right","top","3d"].includes(answer.camera)) result.camera = answer.camera;
  if (answer.intent === "preview") result.trial = true;
  return result;
}

function readChanges(answer, config, view) {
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
  if (Array.isArray(answer.gateEdits)) {
    const edits = answer.gateEdits;
    if (edits.length > 8) return null;
    const result = editAccess(config, patch, edits, view);
    if (edits.length || result.reply) {
      const applied = Object.keys(result.patch).length > 0;
      // Use the geometry engine's confirmation, never a guessed position.
      if (applied && reply && (Object.keys(patch).length || unclear.length || answer.intent === "preview" || reply.endsWith("?"))) {
        const guidance = reply.split(/(?<=[.!?])\s+/).filter(line =>
          !/\b(?:door|gate)s?\b/i.test(line) || /\?$/.test(line));
        const comment = guidance.join(" ");
        if (answer.intent === "preview") result.guidance = comment;
        result.reply = [comment, result.reply].filter(Boolean).join(" ");
      }
      result.unclear = unclear;
      return result;
    }
    return { patch:result.patch, unclear, reply, ...(answer.intent === "preview" ? {guidance:reply} : {}) };
  }
  return { patch, unclear, reply };
}

// Asks the dev server's helper. Any failure gives null, and the page falls
// back to the fixed rules. `history` is the last few chat messages.
export async function assist(text, config, history, view) {
  try {
    const response = await fetch(HELPER, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, config, history, view }),
      signal: AbortSignal.timeout(30_000),
    });
    const body = await response.json();
    if (response.ok) return readAnswer(body, config, view);
    console.info("Design helper:", body.message);
  } catch (error) {
    console.info("Design helper:", error.message);
  }
  return null;
}
