// A link contains only the geometry and product options. No name, transcript,
// contact info, quote ID, profile or figure. Keep v1 stable for old quotes.
import { DEFAULTS, GATES, FINISH_NAMES, WALLS, WALL_NAMES, GATE_NAMES, check, gateList, gatePatch, gateReach, wallLength, formatFeet } from "./config.js";
import { gaps, travelNote } from "./placement.js";

const prefix = "#cw1/";
function valid(config) {
  const { system,weave,finish,walls,width,depth,height,ceiling } = config;
  if (!Object.hasOwn(GATES, system) || !["square","diamond"].includes(weave) ||
      !Object.hasOwn(FINISH_NAMES, finish) || !Number.isInteger(walls) || !WALLS[walls] ||
      ![width,height,depth].every(Number.isFinite) || typeof ceiling !== "boolean" ||
      (walls === 1 && ceiling)) return false;
  const gates = gateList(config);
  if (gates.length > walls || new Set(gates.map(g => g.gateWall)).size !== gates.length) return false;
  return gates.every(g => WALLS[walls].includes(g.gateWall) && GATES[system].includes(g.gate) &&
    Number.isFinite(g.gateWidth) && Number.isFinite(g.gateOffset) &&
    Math.abs(g.gateOffset) <= gateReach({...config,...g})) && !check(config).length;
}

export function layoutHash(config) {
  if (!valid(config)) return "";
  const {system,weave,finish,walls,width,depth,height,ceiling} = config;
  const openings = gateList(config).flatMap(g => [g.gateWall,g.gate,g.gateWidth,g.gateOffset]);
  return prefix + [system,weave,finish,walls,width,walls === 1 ? DEFAULTS.depth : depth,height,Number(ceiling),...openings].join("/");
}

export function readLayout(hash) {
  if (typeof hash !== "string" || hash.length > 500 || !hash.startsWith(prefix)) return null;
  const [system,weave,finish,walls,width,depth,height,roof,...parts] = hash.slice(prefix.length).split("/");
  if (parts.length % 4 || parts.length > 16) return null;
  const gates = [];
  for (let i = 0; i < parts.length; i += 4) {
    gates.push({gateWall:parts[i],gate:parts[i+1],gateWidth:Number(parts[i+2]),gateOffset:Number(parts[i+3])});
  }
  const config = { ...DEFAULTS,system,weave,finish,walls:Number(walls),width:Number(width),depth:Number(depth),
    height:Number(height),ceiling:roof === "1",...gatePatch(gates) };
  if (!config.extraGates.length) delete config.extraGates;
  // Reject incomplete or non-canonical input instead of silently changing it.
  return layoutHash(config) === hash ? config : null;
}

export function layoutLink(config, origin) {
  const hash = layoutHash(config);
  return hash ? new URL("/design/" + hash, origin).href : "";
}

// Every measurement is from the outside of that wall. Never infer purchase
// quantities from the purely illustrative spacing of posts and mesh.
export function wallSchedule(config) {
  if (!valid(config)) return [];
  const openings = gateList(config);
  return WALLS[config.walls].map(wall => {
    const gate = openings.find(g => g.gateWall === wall);
    const length = formatFeet(wallLength(config,wall));
    const label = WALL_NAMES[wall] + " · " + length;
    if (!gate) return { label, description:"Continuous mesh" };
    const {left,right} = gaps({...config,...gate});
    const track = travelNote({...config,...gate}) ? " Check track clearance." : "";
    return { label, description:`${formatFeet(gate.gateWidth)} ${GATE_NAMES[gate.gate].toLowerCase()} · ${left} left · ${right} right.${track}` };
  });
}
