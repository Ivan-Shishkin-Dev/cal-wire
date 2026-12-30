// Concept motion, in wall-local coordinates. Positive Z is outside the
// cage. The same dimensions drive the physical leaf, track and checks.
import { gateList, wallLength, formatFeet, drawable, applyPatch, check } from "./config.js";
import { editAccess } from "./access.js";
import { travelNote } from "./placement.js";

export const resting = gate => gate.gate.includes("sliding") ? 0 : 0.45 / (Math.PI/2);

export function leafPose(gate, index, progress) {
  const double = gate.gate.startsWith("double");
  const sliding = gate.gate.includes("sliding");
  const leaf = gate.gateWidth / (double ? 2 : 1);
  const sign = index === 0 ? -1 : 1;
  const hinge = gate.gateOffset + sign * gate.gateWidth / 2;
  const slide = double ? sign : gate.gateOffset > 0 ? -1 : 1;
  return {
    x: hinge + (sliding ? slide * progress * leaf : 0),
    yaw: (index ? Math.PI : 0) + (sliding ? 0 : sign * progress * Math.PI / 2),
  };
}

// Return the closest position with one leaf-width alongside the opening.
// If there isn't enough wall, offer a larger drawing only as a preview.
export function trackOption(config, number) {
  const gate = gateList(config)[number-1];
  if (!gate || check(config).length || !travelNote({...config,...gate})) return null;
  const wall = gate.gateWall;
  const length = wallLength(config,wall);
  const width = gate.gateWidth;
  const double = gate.gate === "double-sliding";
  const increase = length < width*2;
  const axis = ["front","back"].includes(wall) ? "width" : "depth";
  const patch = increase ? {[axis]:width * 2} : {};
  const position = double ? "center" : gate.gateOffset > 0 ? "right" : "left";
  const feet = double ? 0 : Math.max(0,length - width*2);
  const edit = {action:"edit",target:number,position,feet};
  const result = editAccess(config,patch,[edit]);
  const next = applyPatch(config,result.patch);
  const moved = gateList(next)[number-1];
  if (!moved || check(next).length || travelNote({...next,...moved})) return null;
  const placement = double ? "centered" : feet ? formatFeet(feet) + " from the " + position : "at the " + position + " end";
  return {
    label:increase ? `Try a ${formatFeet(width*2)} wall` : double ? "Try centering it" : `Try moving it ${position}`,
    text:`Preview the ${wall} gate ${placement}` + (increase ? ` on a ${formatFeet(width*2)} wall` : ""),
    edit,patch,
  };
}

export function motionReading(config, action, target) {
  const list = gateList(config);
  const gates = target === 0 ? list : [list[target-1]].filter(Boolean);
  const answer = reply => ({ patch:{}, unclear:[], informational:true, reply });
  if (!gates.length) return answer(list.length ? "Which gate should I show?" : "There’s no gate in this drawing yet. Which wall should it go on?");
  if (check(config).length || gates.some(g => gateList(drawable(config))[list.indexOf(g)]?.gateWidth !== g.gateWidth))
    return answer("Check the preview dimensions before trying the gates.");
  const blocked = action === "open" && gates.find(g => travelNote({ ...config,...g }));
  if (blocked) {
    const number = list.indexOf(blocked)+1;
    const option = trackOption(config,number);
    const width = blocked.gateWidth;
    const need = blocked.gate === "double-sliding" ? formatFeet(width/2) + " on each side" : formatFeet(width) + " on one side";
    return { ...answer(`The ${blocked.gateWall} slider needs ${need} in this sketch. The track would extend past the wall.`),
      select:number, options:option ? [option] : [] };
  }
  const walls = gates.map(g => g.gateWall);
  const subject = gates.length > 1 ? gates.length === 2 ? "both gates" : "all gates" : "the " + walls[0] + " gate";
  const label = (action === "open" ? "Close " : "Open ") + subject;
  const reply = action === "open" ? `Showing ${subject} open. Cal Wire will confirm direction and clearance.` : `Showing ${subject} closed.`;
  return { ...answer(reply), focus:target || undefined, motion:{action,walls}, options:[{label,text:label}] };
}
