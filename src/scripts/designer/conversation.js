import { WALLS, GATES, GATE_NAMES, formatFeet, gateReach, check, wallLength } from "./config.js";
import { parseLength, parse } from "./parse.js";

// Geometric quantities only. Wall run includes the opening and excludes
// existing building walls. These are neither material quantities nor pricing.
export function quantities(config) {
  if (check(config).length || (config.walls === 1 && config.ceiling)) return null;
  const run = WALLS[config.walls].reduce((total, wall) => total + wallLength(config, wall), 0);
  const footprint = config.walls === 1 ? null : Number((config.width * config.depth).toFixed(2));
  return { run, footprint };
}
export function scopeText(config) {
  const scope = quantities(config);
  if (!scope) return "Preview adjusted to drawing limits. Check the requested sizes with Cal Wire.";
  const floor = scope.footprint === null ? "" : `${scope.footprint} sq ft footprint · `;
  return floor + formatFeet(scope.run) + " wall run" + (config.gate === "none" ? "" : " incl. gate");
}

const noChange = reply => ({ patch: {}, unclear: [], reply });
export const priceQuestion = text => /\b(price|pricing|costs?|budget|estimate|quote|how much(?! (?:room|space|floor|wire|area|clearance|wider|larger|bigger|taller))|dollars?|usd)\b|\$/i.test(text);
export const pricingReply = "Cal Wire prices each design individually. Choose Send to Cal Wire to request a quote.";

// Answer common questions locally without guessing at cost or changing a design.
export function localQuestion(text, config) {
  if (/^how much (?:space|floor space|room|area)\b/i.test(text)) return noChange(scopeText(config));
  if (priceQuestion(text) && !/\b(add|change|make|move|remove|switch|by|tall|wide|deep|with|need|want|build)\b|\d\s*[x×]/i.test(text))
    return noChange(scopeText(config) + ". " + pricingReply);
  if (/^(what|which|can|do|how)\b/i.test(text) && /\b(gate|door)s?\b/i.test(text) && /\b(types?|options?|available|offer|get|choices?)\b/i.test(text)) {
    return noChange("For this system, choose " + GATES[config.system].map(key => GATE_NAMES[key].toLowerCase()).join(", ") + ". Which would you like?");
  }
  if (/^(?:what(?:'s| is)|how (?:big|large|much))\b.*(?:floor area|footprint|square feet|wall run|square footage|floor space)/i.test(text))
    return noChange(scopeText(config));
  return null;
}

// A deliberately small, transparent fallback for the built site and outages.
export function localReading(text, config) {
  const question = localQuestion(text, config);
  if (question) return question;
  const phrase = text.trim().toLowerCase().replace(/[.!?]+$/, "");
  const move = phrase.match(/^(?:move|slide|shift) (?:the )?(?:gate|door|it) (.+?) (?:to the )?(left|right)$/);
  if (move && config.gate !== "none") {
    const distance = parseLength(move[1]);
    if (distance) {
      const limit = gateReach(config);
      const gateOffset = Math.max(-limit, Math.min(limit, config.gateOffset + distance * (move[2] === "left" ? -1 : 1)));
      return { patch: { gateOffset }, unclear: [] };
    }
  }
  if (/^cent(er|re) (the )?(gate|door|it)$/.test(phrase) && config.gate !== "none") return { patch: { gateOffset: 0 }, unclear: [] };
  if (/^(?:i |we )?(?:need |want |have )?(?:a |some )?(?:secure )?(?:storage (?:space )?for (?:my |our )?tools|tool storage|tool crib)(?: against a wall| in a corner)?$/.test(phrase)) {
    const patch = {};
    if (phrase.endsWith("against a wall")) patch.walls = 3;
    if (phrase.endsWith("in a corner")) patch.walls = 2;
    return { patch, unclear: [], reply: `Let’s start with ${formatFeet(config.width)} of width. How wide is the largest item you’ll take through the gate?` };
  }
  const wall = phrase.match(/^(?:put|move|shift|switch) (?:the )?(?:gate|door|it) (?:on|to|onto) (?:the )?(front|right|left|back)(?: wall| side)?$/);
  if (wall && config.gate !== "none") {
    if (!WALLS[config.walls].includes(wall[1])) return noChange("That side has no mesh. Choose " + WALLS[config.walls].join(" or ") + " instead.");
    return { patch: { gateWall: wall[1] }, unclear: [] };
  }
  if (/^(?:make|can you make) (?:the )?(?:gate|door) wider$/.test(phrase)) {
    return noChange("What opening width do you need? Try “4 ft wide gate”.");
  }
  const result = parse(text, config);
  // An unclear request isn't evidence that special fabrication is required.
  const unknown = result.unclear.filter(item => item.why === "not-understood");
  if (unknown.length) {
    result.unclear = result.unclear.filter(item => item.why !== "not-understood");
    if (result.unclear.length) return result;
    if (/\b(bikes?|bicycles?|equipment|store|storage|tools?|chests?|carts?)\b/i.test(text) && !Object.keys(result.patch).length)
      return noChange("How much floor space do you have? Try “12 by 8 against a wall” and I’ll sketch it.");
    const intro = Object.keys(result.patch).length ? "I applied the parts I understood. " : "I haven’t changed the drawing. ";
    result.reply = intro + "Could you describe “" + unknown[0].words.slice(0, 60) + "” more precisely? Try a size, wall layout or gate type.";
  }
  return result;
}
