// Only offer actions that the current model can draw. Options are transient:
// they are recomputed on the current sketch, never restored from user text.
import { applyPatch, check, drawable, gateList, LIMITS, wallLength, formatFeet, GATES, GATE_NAMES } from "./config.js";
import { editAccess } from "./access.js";
import { quantities } from "./conversation.js";
import { travelNote } from "./placement.js";

export function openingOptions(config, number, inches) {
  const gate = gateList(config)[number-1];
  if (!gate || !quantities(config)) return [];
  const suggestions = [];
  const max = Math.min(LIMITS.gateWidth[1], wallLength(config,gate.gateWall)-1);
  // Use the next whole foot strictly wider than the item. This is an
  // illustration, never an assertion that the real opening will clear it.
  const width = Math.floor(inches / 12) + 1;
  if (width > gate.gateWidth && width <= max) {
    suggestions.push({ label:`Try ${formatFeet(width)} wide`, text:`Preview the ${gate.gateWall} gate at ${formatFeet(width)} wide`,
      edit:{action:"edit", target:number, width} });
  }
  for (const [i, other] of gateList(config).entries()) {
    if (i+1 !== number && other.gateWidth*12 > inches)
      suggestions.push({ label:`Show ${other.gateWall} gate`, text:`Show me the ${other.gateWall} gate` });
  }
  return suggestions.slice(0,2);
}

export function typeOptions(config, number) {
  const gate = gateList(config)[number-1];
  if (!gate || !quantities(config)) return [];
  return GATES[config.system].filter(type => type !== gate.gate).map(type => ({
    label:"Try " + GATE_NAMES[type].toLowerCase().replace(/ gate$/, ""),
    text:`Preview a ${GATE_NAMES[type].toLowerCase()} on the ${gate.gateWall} wall`,
    edit:{action:"edit", target:number, type},
  }));
}

// A customer may know the floor area before they know either dimension.
// Test both ways of reaching the target, rounding up to whole inches. Do
// not resize or silently drop gates, or suggest a new track overhang.
export function floorOptions(config, target, fixed) {
  const now = quantities(config);
  if (!now?.footprint || !Number.isFinite(target) || target <= 0) return [];
  const choices = [];
  for (const axis of ["depth","width"]) {
    if (axis === fixed) continue;
    const keep = axis === "width" ? "depth" : "width";
    const length = Math.ceil(target * 12 / config[keep] - 1e-8) / 12;
    const result = editAccess(config, { [axis]:length });
    const next = applyPatch(config, result.patch);
    if (!result.patch[axis] || check(next).length || next[axis] === config[axis]) continue;
    const drawn = gateList(drawable(next));
    const mismatch = gateList(next).some((g,i) => g.gateWidth !== drawn[i]?.gateWidth ||
      (travelNote({...next,...g}) && !travelNote({...config,...gateList(config)[i]})));
    if (mismatch) continue;
    choices.push({
      label:`${formatFeet(next.width)} × ${formatFeet(next.depth)}`,
      text:`Preview ${formatFeet(next.width)} wide by ${formatFeet(next.depth)} deep`,
      patch:{[axis]:length}, floor:{width:next.width, depth:next.depth},
    });
  }
  return choices;
}

export function areaRequest(text, config) {
  const m = text.match(/^(?:(?:i|we) (?:need|want)|(?:can|could) (?:we|i) get|give me|(?:aim|shoot) for|try|preview|what about|how about|what if we had)?\s*(?:at least |about |roughly )?(\d+(?:\.\d+)?)\s*(?:square (?:feet|ft)|sq\.? ?(?:ft|feet)|ft²)(?: of (?:floor )?(?:space|area|room))?(?:,? (?:but |while |and )?(?:(?:keep|keeping|hold|holding) (?:the |our |this |current )*(width|depth)(?: the same| fixed)?|without (?:going|getting|making it) (wider|deeper)))?$/);
  if (!m || Number(m[1]) <= 0) return null;
  const target = Number(m[1]);
  const fixed = m[2] || (m[3] === "wider" ? "width" : m[3] === "deeper" ? "depth" : null);
  const current = quantities(config)?.footprint;
  if (!current) return null;
  const answer = reply => ({ patch:{}, unclear:[], reply });
  if (target === current || (text.includes("at least") && current >= target))
    return answer(`Your current footprint is ${current} sq ft. It already meets that target.`);
  const options = floorOptions(config, target, fixed);
  if (!options.length) return null; // a more involved design belongs with the assistant
  if (options.length === 1) return { ...editAccess(config, options[0].patch), trial:true };
  const runs = options.map(o => quantities(applyPatch(config,o.patch)).run);
  const difference = Math.abs(runs[0]-runs[1]);
  const detail = difference < 1/24 ? `Each uses ${formatFeet(runs[0])} of wall.`
    : `Keeping the ${runs[0] < runs[1] ? "width" : "depth"} uses ${formatFeet(difference)} less wall.`;
  return { ...answer(`You have ${current} sq ft now. Both layouts reach ${target} sq ft. ${detail}`), options };
}

export function optionReading(option, config, view) {
  if (!option) return null;
  if (option.floor) {
    const result = editAccess(config,option.floor);
    const other = view.options.find(o => o.floor && o !== option)?.floor ?? option.other;
    if (other && Object.keys(result.patch).length) {
      const label = formatFeet(other.width) + " × " + formatFeet(other.depth);
      result.options = [{ label:"Try " + label, text:"Preview " + label, floor:other, other:option.floor }];
    }
    return { ...result,trial:true };
  }
  if (option.patch || option.edit)
    return { ...editAccess(config, option.patch ?? {}, option.edit ? [option.edit] : [], view), trial:true };
  return null;
}

// Resolve a fragment only when it refers to an option actually on screen.
// Other free-form responses go to the assistant with the options as context.
export function chooseOption(text, options = []) {
  if (!options.length) return;
  const exact = options.find(o => o.text.toLowerCase() === text || o.label.toLowerCase() === text);
  if (exact) return exact;
  if (options.length === 1 && options[0].other && /^(?:(?:try|show me|what about|how about) )?(?:the )?other(?: one| option| layout| way)?$/.test(text)) return options[0];
  const wall = text.match(/^(?:on |try |use )?(?:the )?(left|right|front|back|rear)(?: one| side| wall)?(?: please| instead)?$/);
  if (wall) return options.find(o => o.alternateWall === (wall[1] === "rear" ? "back" : wall[1]));
  if (/^(?:the )?(?:first|1st|option 1|first one|former)$/.test(text)) return options[0];
  if (/^(?:the )?(?:second|2nd|option 2|second one|latter)$/.test(text)) return options[1];
  if (options.length === 1 && (options[0].edit || options[0].patch) && /^(?:sure|yes|yep|yeah|go ahead|try it|do it|let['’]?s try it)$/.test(text)) return options[0];
  const fixed = text.match(/^(?:keep |same |hold )?(?:the )?(width|depth)(?: the same| fixed)?$/);
  if (fixed) return options.find(o => o.patch && !o.edit && !(fixed[1] in o.patch));
}
