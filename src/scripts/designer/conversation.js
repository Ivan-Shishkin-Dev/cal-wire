import { postExample } from "./frame.js";
import { directEdit, editAccess } from "./access.js";
import { LIMITS, WALLS, GATES, GATE_NAMES, formatFeet, check, wallLength } from "./config.js";
import { parse } from "./parse.js";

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
  if (!scope && (config.height < LIMITS.height[0] || config.height > LIMITS.height[1])) {
    const shown = config.height < LIMITS.height[0] ? LIMITS.height[0] : LIMITS.height[1];
    return `Height · ${formatFeet(config.height)} requested · ${formatFeet(shown)} shown`;
  }
  if (!scope) return "Preview adjusted to drawing limits. Check the requested sizes with Cal Wire.";
  const floor = scope.footprint === null ? "" : `${scope.footprint} sq ft footprint · `;
  return floor + formatFeet(scope.run) + " wall run" + (config.gate === "none" ? "" : config.extraGates?.length ? " incl. gates" : " incl. gate");
}

const noChange = reply => ({ patch: {}, unclear: [], reply, informational:true });
// “How much” can mean a gap, an area, or a difference in size. Require
// explicit commercial wording or a standalone price question.
export const priceQuestion = text => /\b(prices?|pricing|costs?|budget|quotes?|dollars?|usd|cheaper|expensive|pricey|how much money)\b|\$|\bestimate\b(?!\s+(?:the\s+)?(?:dimensions?|sizes?|areas?|floor|clearance|wall|space)\b)/i.test(text)
  || /^how much(?: (?:is|for|would|will) (?:it|this|that|this cage|that cage|the cage)(?: be| run| come to)?)?[?!.]*$/i.test(text.trim());
export const pricingReply = "Cal Wire prices each design individually. Choose Send to Cal Wire to request a quote.";

// Answer common questions locally without guessing at cost or changing a design.
export function localQuestion(text, config) {
  const s = text.trim().toLowerCase().replace(/[?!\.]+$/, "");
  if (/^(?:what(?:'s| is) (?:the )?(?:max(?:imum)? height|height limit)|how (?:tall|high) can (?:it|this|the cage|we|i) (?:be|go|make it))$/.test(s))
    return noChange(`You can preview heights from ${LIMITS.height.join(" to ")} ft. Cal Wire can review other heights and confirm the posts needed.`);
  if (/^(?:what (?:size|kind of) (?:are (?:the |these )?)?posts?(?: (?:are you using|do i need|are these|is that))?|how thick are (?:the |these )?posts?)$/.test(s)) {
    const example = postExample(config.height);
    return noChange((example ? `This sketch shows ${example.join(" × ")} in posts.` : "The posts here are illustrative.") + " Cal Wire will confirm the post size for your layout.");
  }
  if (/^(?:can (?:i|we) (?:get|see)|show me|give me|what(?:'s| is)) (?:a |the )?(?:parts list|bill of materials|bom)$/.test(s))
    return noChange(quantities(config) ? scopeText(config) + ". Choose Send to Cal Wire to see wall measurements. Cal Wire confirms the panels, posts and hardware for a parts list." : "Cal Wire needs to check the requested sizes before preparing a parts list.");
  if (/\b(?:if|instead|gain|lose|compare|versus|and|or|add|change|make|move|remove|switch|put|with|build|cheaper|expensive|reduce|save|less)\b|\d/.test(s)) return null;
  if (priceQuestion(s)) return noChange(scopeText(config) + ". " + pricingReply);
  if (/^how much (?:space|floor space|room|area)(?: (?:is (?:it|that|this)|do (?:i|we) have|does (?:this|it|that) (?:use|take up|cover)))?$/.test(s))
    return noChange(scopeText(config));
  if (/^(?:what|which|can|do|how)\b/.test(s) && /\b(gate|door)s?\b/.test(s) &&
      /\b(types?|options?|available|offer|choices?|(?:gates|doors) can (?:we|i) get)\b/.test(s))
    return { ...noChange("This system offers " + new Intl.ListFormat("en", {type:"disjunction"}).format(GATES[config.system].map(key => GATE_NAMES[key].toLowerCase())) + "."), gateChoices:true };
  if (/^(?:what(?:'s| is)|how (?:big|large|much))\b.*(?:floor area|footprint|square feet|wall run|square footage|floor space)$/.test(s))
    return noChange(scopeText(config));
  return null;
}

// A deliberately small, transparent fallback for the built site and outages.
export function localReading(text, config, view = {}) {
  const question = directEdit(text, config, view) || localQuestion(text, config);
  if (question) return question;
  const phrase = text.trim().toLowerCase().replace(/[.!?]+$/, "");
  if (/^(?:i |we )?(?:need |want |have )?(?:a |some )?(?:secure )?(?:storage (?:space )?for (?:my |our )?tools|tool storage|tool crib)(?: against a wall| in a corner)?$/.test(phrase)) {
    const patch = {};
    if (phrase.endsWith("against a wall")) patch.walls = 3;
    if (phrase.endsWith("in a corner")) patch.walls = 2;
    return { patch, unclear: [], reply: `Let’s start with ${formatFeet(config.width)} of width. How wide is the largest item you’ll take through the gate?` };
  }
  if (/^(?:make|can you make) (?:the )?(?:gate|door) wider$/.test(phrase)) {
    return noChange("What opening width do you need? Try “4 ft wide gate”.");
  }
  if (/^(?:how|does|will|would|could|can|which|is|are|do|what|where|why)\b/.test(phrase) &&
      !/^(?:(?:can|could|would|will) you (?:please )?(?:make|move|add|remove|put|change|draw|set|switch)|what if )\b/.test(phrase))
    return noChange("I haven’t changed the drawing. Try a specific edit or ask about your current floor space or gate options.");
  if (/\b(?:fit|fits|fitting|through|clearance|cart|pallet|truck|pickup|equipment|tractor|cabinet|forklift|trailer|shelf|shelving)\b/.test(phrase) &&
      /\d|\b(?:wide|tall|high|long|feet|inches)\b/.test(phrase))
    return noChange("Is that the size of your item or the cage? To check an opening, try “Would a 42-inch cart fit through the gate?”");
  if (/\b(?:not|never|except|unless|either|or|don['’]?t|isn['’]?t)\b/.test(phrase) || /\b(?:will|would|could|can|does) (?:it|this|that|they|my|our)\b/.test(phrase))
    return noChange("I haven’t changed the drawing. Which single change would you like to try first?");
  if (/\b(?:dog|dogs|kennel|pet|puppy)\b/.test(phrase) && !/\d/.test(phrase))
    return noChange("How much space do you have? Give me the width and depth, like “12 by 10”. Check outdoor use and pet containment with Cal Wire.");
  if (/\b(?:square (?:feet|foot|ft)|sq\.? ?ft)\b/.test(phrase))
    return noChange("Try the floor area on its own, like “I need 150 sq ft”. Then we can adjust the doors.");
  const result = parse(text, config);
  if (config.extraGates?.length) {
    const {gate,gateWidth,gateWall,...patch} = result.patch;
    if (gate || gateWidth || gateWall || patch.walls || patch.system || patch.depth || patch.width) {
      if (result.unclear.length || gate === "none" || gateWall)
        return noChange("Which gate should I change? Try “make the back gate 4 ft wide” or select one below.");
      const edits = gate || gateWidth ? [{ action:"edit",type:gate,width:gateWidth }] : [];
      return editAccess(config,patch,edits,view);
    }
  }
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
