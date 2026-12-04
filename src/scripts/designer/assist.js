// Local testing only. Reads the answer Claude gave for a sentence the fixed
// rules couldn't read. The page loads this file only in the dev server, so it
// never ships. Nothing here trusts the answer: fields and values outside the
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

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

// Turns Claude's answer into the same { patch, unclear } the fixed rules give,
// or null when it isn't an answer at all.
export function readAnswer(answer, config) {
  if (!isObject(answer) || !isObject(answer.settings) || !Array.isArray(answer.unclear)) return null;
  const { settings } = answer;
  const patch = {};
  const unclear = [];

  for (const [field, allowed] of Object.entries(CHOICES)) {
    if (allowed.includes(settings[field])) patch[field] = settings[field];
  }
  for (const field of LENGTHS) {
    if (Number.isFinite(settings[field]) && settings[field] >= 0) patch[field] = settings[field];
  }
  if ([1, 2, 3, 4].includes(settings.walls)) patch.walls = settings.walls;
  if (typeof settings.ceiling === "boolean") patch.ceiling = settings.ceiling;

  // A gate has to be one the system offers, as it does for typed words.
  if (settings.gate === "none" || GATES[patch.system ?? config.system].includes(settings.gate)) patch.gate = settings.gate;
  else if (GATE_TYPES.has(settings.gate)) unclear.push({ words: settings.gate.replace("-", " ") + " gate", why: "not-offered" });

  for (const words of answer.unclear) {
    const kept = typeof words === "string" ? words.trim().slice(0, 60) : "";
    if (kept && unclear.length < MAX_UNCLEAR) unclear.push({ words: kept, why: "not-understood" });
  }
  return { patch, unclear };
}

// Asks the dev server's helper. Any failure gives null, and the page keeps
// what the fixed rules read.
export function createAssist(status) {
  return async function assist(text, config) {
    status.textContent = "Asking Claude…";
    let reading = null;
    try {
      const response = await fetch(HELPER, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, config }),
        signal: AbortSignal.timeout(30_000),
      });
      const body = await response.json();
      if (response.ok) reading = readAnswer(body, config);
      else console.info("Design helper:", body.message);
    } catch (error) {
      console.info("Design helper:", error.message);
    }
    status.textContent = reading ? "Claude read that sentence." : "";
    return reading;
  };
}
