// Describe what the geometry engine actually applied. A change to one
// opening shouldn't elicit a full readback of the other three openings.
import { formatFeet, gateList, GATE_NAMES, WALLS_NAMES, SYSTEM_NAMES, FINISH_NAMES } from "./config.js";
import { describeGate } from "./access.js";
import { travelNote } from "./placement.js";
import { quantities } from "./conversation.js";

const join = new Intl.ListFormat("en", { type: "conjunction" });
const cap = text => text[0].toUpperCase() + text.slice(1);
const same = (a,b) => a.gate === b.gate && a.gateWall === b.gateWall &&
  a.gateWidth === b.gateWidth && Math.abs(a.gateOffset - b.gateOffset) < 1e-8;

export function designDiff(before, after) {
  const old = gateList(before), gates = gateList(after);
  const fields = ["width","depth","height","walls","system","weave","finish","person","ceiling"]
    .filter(key => before[key] !== after[key]);
  const changed = gates.filter(g => !old.some(other => same(g, other)));
  const removed = old.filter(g => !gates.some(other => g.gateWall === other.gateWall));
  return { fields, changed, removed, any: !!(fields.length || changed.length || removed.length) };
}

export function describeChanges(before, after, preview = false, original = before) {
  const { fields, changed, removed, any } = designDiff(before, after);
  if (!any) return "That matches your design already.";
  const parts = [];
  const sizes = [];
  if (fields.includes("width")) sizes.push(formatFeet(after.width) + (after.walls === 1 ? " long" : " wide"));
  if (fields.includes("depth") && after.walls !== 1) sizes.push(formatFeet(after.depth) + " deep");
  if (fields.includes("height")) sizes.push(formatFeet(after.height) + " high");
  if (sizes.length) parts.push((preview ? "This version is " : "It’s now ") + join.format(sizes) + ".");
  if (fields.includes("walls")) {
    const a = quantities(before), b = quantities(after);
    let layout = cap(WALLS_NAMES[after.walls]) + ".";
    if (a?.footprint && a.footprint === b?.footprint && a.run !== b.run) {
      const delta = formatFeet(Math.abs(a.run-b.run));
      layout += ` You keep ${b.footprint} sq ft of floor space with ${delta} ${b.run > a.run ? "more" : "less"} wall.`;
    }
    parts.push(layout);
  }
  if (fields.includes("system")) parts.push("Switched to " + SYSTEM_NAMES[after.system] + ".");
  if (fields.includes("weave") && after.system === "type-101") parts.push("The weave is now " + after.weave + ".");
  if (fields.includes("finish")) parts.push(FINISH_NAMES[after.finish] + " finish.");
  if (fields.includes("person")) parts.push("The person for scale is " + formatFeet(after.person) + " tall.");
  if (fields.includes("ceiling")) parts.push(after.ceiling ? "Added ceiling panels." : "The top is open.");
  if (removed.length && gateList(after).length < gateList(before).length)
    parts.push("Removed " + join.format(removed.map(g => "the " + g.gateWall + " gate")) + ".");
  for (const g of changed) {
    const old = gateList(before).find(other => other.gateWall === g.gateWall);
    // If a wall alone grew and the gap stayed put, the door didn't move.
    if (old && describeGate(after, g) === describeGate(before, old)) continue;
    const added = !old && gateList(after).length > gateList(before).length;
    if (old && old.gateOffset === g.gateOffset && old.gateWidth === g.gateWidth)
      parts.push(`The ${g.gateWall} opening now has a ${GATE_NAMES[g.gate].toLowerCase()}.`);
    else parts.push((added ? "Added a " : "Set the ") + describeGate(after, g) + ".");
  }
  if (after.walls !== 1 && fields.some(key => key === "width" || key === "depth")) {
    const a = quantities(original ?? before)?.footprint, b = quantities(after)?.footprint;
    if (a && b && a !== b) {
      const delta = Math.round(Math.abs(a-b)*100)/100;
      parts[0] += ` That’s ${b} sq ft, ${delta} ${b > a ? "more" : "less"} than ${preview ? "the original" : "before"}.`;
    } else if (preview && a && a === b && quantities(before)?.footprint !== b) {
      parts[0] += ` That brings you back to the original ${b} sq ft.`;
    }
  }
  return parts.join(" ") || "That matches the drawing already.";
}

// A clearance caveat matters when the edit creates the problem. Avoid
// repeating the same warning on every unrelated turn.
export function geometryNote(before, after) {
  if (!quantities(after)) return "The preview can’t show all of those dimensions. Cal Wire will need to check them.";
  const overhangs = config => gateList(config).filter(g => travelNote({ ...config, ...g }));
  const previous = overhangs(before);
  const gate = overhangs(after).find(g => !previous.some(old => same(old, g)));
  return gate ? `The ${gate.gateWall} track extends past the wall in this sketch. Check clearance with Cal Wire.` : "";
}
