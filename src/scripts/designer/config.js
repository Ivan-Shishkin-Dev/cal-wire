// The cage designer's rules: what a design is, what Cal Wire's PDFs allow,
// and when a design needs a person. No page access, so Node can test it.
// All lengths are decimal feet.

// Preview limits only. The walkthrough included 15 and 20 ft tall concepts.
// Cal Wire confirms framing separately. These are not product limits.
export const LIMITS = { height: [7, 20], side: [4, 60], gateWidth: [3, 10], person: [4, 7] };

// Gate types listed in each system's PDF. "none" is always allowed.
export const GATES = {
  "type-101": ["swing", "sliding", "double-sliding"],
  "type-202": ["swing", "double-swing", "sliding"],
  "type-333": ["swing", "double-swing", "sliding"],
};

// Which sides are mesh walls. The rest are building walls.
export const WALLS = {
  1: ["front"],
  2: ["front", "left"],
  3: ["front", "left", "right"],
  4: ["front", "back", "left", "right"],
};

export const DEFAULTS = Object.freeze({
  system: "type-101", weave: "square",
  width: 10, depth: 10, height: 8,
  walls: 4,
  gate: "swing", gateWidth: 3, gateWall: "front",
  // Feet from the middle of the gate's wall to the middle of the gate.
  // Negative is toward the left corner, seen from outside.
  gateOffset: 0,
  ceiling: false, finish: "galvanized",
  // The person drawn beside the cage for scale. Not part of the design.
  person: 6,
});

export const SYSTEM_NAMES = { "type-101": "Type 101", "type-202": "Type 202", "type-333": "Type 333" };
export const GATE_NAMES = {
  none: "No gate", swing: "Single swing gate", "double-swing": "Double swing gate",
  sliding: "Sliding gate", "double-sliding": "Double sliding gate",
};
export const WALL_NAMES = { front: "Front", back: "Back", left: "Left", right: "Right" };
export const WALLS_NAMES = {
  1: "Straight partition run", 2: "2 walls, in a corner",
  3: "3 walls, against a building wall", 4: "Full enclosure, 4 walls",
};
export const FINISH_NAMES = { galvanized: "Galvanized", powder: "Powder coated" };

export const wallLength = (config, wall) => (wall === "left" || wall === "right" ? config.depth : config.width);

// How far the middle of the gate can sit from the middle of its wall.
export function gateReach(config) {
  const reach = (wallLength(config, config.gateWall) - config.gateWidth) / 2;
  return reach > 0 ? reach : 0;
}

const inside = (value, [low, high]) => value >= low && value <= high;
const hold = (value, fallback, [low, high]) => Math.min(high, Math.max(low, Number.isFinite(value) ? value : fallback));
// Adding 0 turns a negative zero into a plain zero.
const heldOffset = config => hold(config.gateOffset, 0, [-gateReach(config), gateReach(config)]) + 0;

// Keep the first opening in the original fields for older profiles and the guide.
// Each additional gate has its own wall, type, opening width and center offset.
export function gateList(config) {
  if (config.gate === "none") return [];
  const { gate, gateWall, gateWidth, gateOffset } = config;
  return [{ gate, gateWall, gateWidth, gateOffset }, ...(config.extraGates ?? [])];
}

export function gatePatch(list) {
  return { ...(list[0] ?? { gate: "none", gateOffset: 0 }), extraGates: list.slice(1) };
}

export function gateConfig(config, index) {
  return { ...config, ...gateList(config)[index], extraGates: [] };
}

function normalizeExtras(next, drawing = false) {
  const used = new Set([next.gateWall]);
  const extras = [];
  if (next.gate !== "none" && Array.isArray(next.extraGates)) {
    for (const item of next.extraGates) {
      if (!item || !Object.hasOwn(GATE_NAMES, item.gate) || item.gate === "none" ||
          !Object.hasOwn(WALL_NAMES, item.gateWall) || !Number.isFinite(item.gateWidth)) continue;
      const gateWall = item.gateWall;
      if (used.has(gateWall) || !WALLS[next.walls].includes(gateWall)) continue;
      used.add(gateWall);
      const gate = GATES[next.system].includes(item.gate) ? item.gate : "swing";
      const gateWidth = drawing ? hold(item.gateWidth, 3, [3, Math.min(10, wallLength(next, gateWall) - 1)]) : item.gateWidth;
      const gateOffset = heldOffset({ ...next, gateWall, gateWidth, gateOffset: item.gateOffset });
      extras.push({ gate, gateWall, gateWidth, gateOffset });
    }
  }
  if (extras.length) next.extraGates = extras;
  else delete next.extraGates;
  return next;
}

export function applyPatch(config, patch) {
  const next = { ...config, ...patch };
  if (next.gate !== "none" && !GATES[next.system].includes(next.gate)) next.gate = "swing";
  if ("walls" in patch && !("gateWall" in patch) && !WALLS[next.walls].includes(next.gateWall)) next.gateWall = "front";
  // A gate moved to another wall starts in the middle of it.
  if (next.gateWall !== config.gateWall && !("gateOffset" in patch)) next.gateOffset = 0;
  next.gateOffset = heldOffset(next);
  next.person = hold(next.person, DEFAULTS.person, LIMITS.person);
  return normalizeExtras(next);
}

// Keep off-center gates referenced to their nearer corner across every
// editor. Preserve a centered gate even when its wall changes length.
export function resizedGate(before, gate, after, width = gate.gateWidth) {
  const reach = gateReach({ ...after, ...gate, gateWidth:width });
  const oldReach = gateReach({ ...before, ...gate });
  if (oldReach === reach && width === gate.gateWidth) return { ...gate };
  const gap = oldReach - Math.abs(gate.gateOffset);
  const gateOffset = Math.sign(gate.gateOffset) * Math.max(0,reach - gap) + 0;
  return { ...gate, gateWidth:width, gateOffset };
}

export function resizeDesign(config, patch) {
  if (config.gate === "none" || !["width","depth","gateWidth"].some(key => key in patch))
    return applyPatch(config,patch);
  const list = gateList(config).map((gate,i) =>
    resizedGate(config,gate,{ ...config,...patch },i === 0 ? patch.gateWidth : gate.gateWidth));
  return applyPatch(config,{ ...gatePatch(list), ...patch });
}

export function check(config) {
  const issues = [];
  const flag = (field, why) => issues.push({ field, why });
  if (!inside(config.width, LIMITS.side)) flag("width", "out-of-range");
  if (config.walls !== 1 && !inside(config.depth, LIMITS.side)) flag("depth", "out-of-range");
  if (!inside(config.height, LIMITS.height)) flag("height", "out-of-range");
  if (config.gate !== "none") {
    if (!inside(config.gateWidth, LIMITS.gateWidth)) flag("gateWidth", "out-of-range");
    // A wall that's already out of range is reported once, as the wall.
    else if (inside(wallLength(config, config.gateWall), LIMITS.side) && config.gateWidth > wallLength(config, config.gateWall) - 1) flag("gateWidth", "gate-too-wide");
    if (!WALLS[config.walls].includes(config.gateWall)) flag("gateWall", "no-such-wall");
  }
  for (const extra of config.extraGates ?? []) {
    if (!inside(extra.gateWidth, LIMITS.gateWidth)) flag("gateWidth", "out-of-range");
    else if (extra.gateWidth > wallLength(config, extra.gateWall) - 1) flag("gateWidth", "gate-too-wide");
  }
  return issues;
}

// What this layout allows and what's wrong with it, in plain words. The chat
// helper gets this with every message, so it doesn't have to work it out.
const PROBLEM_FIELDS = { width: "width", depth: "depth", height: "height", gateWidth: "gate width" };
export function layoutFacts(config) {
  const problem = ({ field, why }) => {
    if (why === "gate-too-wide") return gateList(config).some(g => g.gateWidth >= wallLength(config,g.gateWall))
      ? "the gate is as wide as its wall or wider" : "the preview needs 1 ft of wall beyond the gate width";
    if (why === "no-such-wall") return "the gate is on a wall this layout doesn't have";
    return `the ${PROBLEM_FIELDS[field]} is outside the sizes the drawing shows`;
  };
  const meshWalls = WALLS[config.walls] ?? [];
  return {
    meshWalls,
    gateTypes: GATES[config.system] ?? [],
    gateWallLength: wallLength(config, config.gateWall),
    gateOffsetLimit: gateReach(config),
    problems: meshWalls.length ? check(config).map(problem) : [],
  };
}

// The design the model can draw: every size held inside the limits.
export function drawable(config) {
  const next = {
    ...config,
    width: hold(config.width, DEFAULTS.width, LIMITS.side),
    depth: hold(config.depth, DEFAULTS.depth, LIMITS.side),
    height: hold(config.height, DEFAULTS.height, LIMITS.height),
  };
  if (!WALLS[next.walls].includes(next.gateWall)) next.gateWall = "front";
  const widest = Math.min(LIMITS.gateWidth[1], wallLength(next, next.gateWall) - 1);
  next.gateWidth = hold(config.gateWidth, DEFAULTS.gateWidth, [LIMITS.gateWidth[0], widest]);
  next.gateOffset = heldOffset(next);
  next.person = hold(config.person, DEFAULTS.person, LIMITS.person);
  return normalizeExtras(next, true);
}

export function formatFeet(feet) {
  if (!Number.isFinite(feet)) return "";
  const inches = Math.round(feet * 12);
  const whole = Math.trunc(inches / 12);
  const rest = Math.abs(inches % 12);
  if (!rest) return `${whole} ft`;
  return whole ? `${whole} ft ${rest} in` : `${inches} in`;
}

export function summaryLines(config) {
  const system = SYSTEM_NAMES[config.system] + (config.system === "type-101" ? `, ${config.weave} weave` : "");
  const size = config.walls === 1
    ? `${formatFeet(config.width)} long × ${formatFeet(config.height)} high`
    : `${formatFeet(config.width)} wide × ${formatFeet(config.depth)} deep × ${formatFeet(config.height)} high`;
  const gate = gateList(config).map(item => gateDescription({ ...config, ...item })).join(". ") || GATE_NAMES.none;
  return [system, size, WALLS_NAMES[config.walls], gate, config.ceiling ? "With ceiling panels" : "No ceiling", FINISH_NAMES[config.finish]];
}

export function gateDescription(config) {
  const gap = gateReach(config) - Math.abs(config.gateOffset);
  const end = `${config.gateOffset < 0 ? "left" : "right"} ${config.walls === 1 ? "end" : "corner"}`;
  const where = !config.gateOffset ? "" : gap < 1 / 24 ? `, at the ${end}` : `, ${formatFeet(gap)} from the ${end}`;
  return `${GATE_NAMES[config.gate]}, ${formatFeet(config.gateWidth)} wide, ${config.gateWall} wall${where}`;
}
