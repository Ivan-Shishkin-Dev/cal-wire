// Claude describes the intent. The same geometry handles AI, direct commands
// and Settings, including mirrored positions as seen from outside each wall.
import { travelNote } from "./placement.js";
import { parseLength } from "./parse.js";
import { applyPatch, gateList, gatePatch, gateReach, resizedGate, wallLength, formatFeet, WALLS, GATES, GATE_NAMES, DEFAULTS } from "./config.js";

export const opposite = { front: "back", back: "front", left: "right", right: "left" };
export const PERSON_CORNER = { gateWall: "front", position: "left" };
const types = { swing: "swing", sliding: "sliding", "double-swing": "double swing", "double-sliding": "double sliding" };
const same = (a, b) => a && b && ["gate", "gateOffset", "gateWidth", "gateWall"].every(k => a[k] === b[k]);

export function gateFacts(config) {
  return gateList(config).map((item, index) => {
    const reach = gateReach({ ...config, ...item });
    return { number: index + 1, ...item, leftGap: reach + item.gateOffset, rightGap: reach - item.gateOffset, opposite: opposite[item.gateWall] };
  });
}

export function describeGate(config, item) {
  const offset = item.gateOffset;
  const gap = gateReach({ ...config, ...item }) - Math.abs(offset);
  const side = offset < 0 ? "left" : "right";
  const where = !offset ? "centered" : gap < 1/24 ? `at the ${side} end` : `${formatFeet(gap)} from the ${side} end`;
  return `${formatFeet(item.gateWidth)} ${types[item.gate]} gate on the ${item.gateWall} wall, ${where}`;
}

function positionGate(item, edit, config, reference) {
  const reach = gateReach({ ...config, ...item });
  const amount = edit.feet ?? 0;
  if (!Number.isFinite(amount) || amount < 0) return false;
  const positions = {
    center: 0, left: -reach + amount, right: reach - amount,
    "shift-left": item.gateOffset - amount, "shift-right": item.gateOffset + amount,
    mirror: -reference.gateOffset,
  };
  const key = edit.position ?? (edit.wall === "opposite" ? "mirror" : null);
  if (key && !Object.hasOwn(positions, key)) return false;
  if (key) item.gateOffset = positions[key];
  if (["left", "right"].includes(key) && amount > 2 * reach) return false;
  item.gateOffset = Math.max(-reach, Math.min(reach, item.gateOffset)) + 0;
  return true;
}

// Treat all opening edits in a single turn as a transaction. Never silently
// replace another door or erase one when the customer changes the layout.
export function editAccess(config, patch, edits = [], view = {}) {
  const before = gateList(config);
  const next = applyPatch(config, patch);
  const list = before.map(item => resizedGate(config,item,next));
  const walls = WALLS[next.walls];
  const fail = reply => ({ patch: {}, unclear: [], reply });
  const available = () => walls.filter(wall => !list.some(item => item.gateWall === wall));
  function alternatives(message, edit, source) {
    const open = available();
    if (!open.length) return fail(message + " Each mesh wall already has a gate. Cal Wire can review two openings on one wall.");
    // Preserve add vs. move and the chosen gate type and size. Offer a
    // one-tap alternative only if the entire request still makes sense.
    if (edits.length !== 1 || edit.target === 0 || Object.keys(patch).length)
      return fail(message + " The available walls are " + open.join(" and ") + ". Which would you like?");
    const adding = edit.action === "add";
    const options = [];
    for (const wall of open) {
      const alternative = { ...edit,wall };
      const candidate = editAccess(config,{},[alternative],view);
      const after = applyPatch(config,candidate.patch);
      const gate = gateList(after).find(g => g.gateWall === wall);
      if (!gate || travelNote({...after,...gate})) continue;
      options.push({label:wall[0].toUpperCase()+wall.slice(1)+" wall",
        text:adding ? `Preview another gate on the ${wall} wall` : `Preview moving the ${source.gateWall} gate to the ${wall} wall`,
        alternateWall:wall, edit:alternative});
    }
    if (!options.length) return fail(message + " Could you try a different opening width or gate type?");
    const verb = adding ? "add another gate on" : "move this gate to";
    const where = options.map(o=>o.alternateWall).join(" or ");
    return { ...fail(message + " I can " + verb + " the " + where + " wall. " +
      (options.length === 1 ? "Want to preview that?" : "Which do you prefer?")),options };
  }
  const changes = new Map();
  for (const edit of edits) {
    if (!edit || !["add", "edit", "remove"].includes(edit.action)) return fail("Which gate would you like to change?");
    const adding = edit.action === "add";
    const number = edit.target ?? (view.activeGate || list.length || 1);
    const all = number === 0 && !adding;
    const targets = all ? [...list] : [list[number - 1]];
    if (!Number.isInteger(number) || number < 0 || (!adding && !targets[0])) return fail("Which gate do you mean? You can name its wall.");
    if (edit.action === "remove") {
      for (const item of targets) {
        list.splice(list.indexOf(item), 1);
        changes.set(item, `Removed the ${item.gateWall} gate.`);
      }
      continue;
    }
    for (const original of targets) {
      const source = original ?? list.at(-1) ?? DEFAULTS;
      const old = before[list.indexOf(original)];
      const item = adding ? { gate: source.gate, gateWall: source.gateWall, gateWidth: source.gateWidth, gateOffset: 0 } : { ...source };
      const near = edit.wall === "by-person";
      const corner = view.byPerson ?? PERSON_CORNER;
      const across = edit.wall === "opposite";
      const wall = near ? corner.gateWall : across ? opposite[source.gateWall] : edit.wall ??
        (adding ? (available().includes(opposite[source.gateWall]) ? opposite[source.gateWall] : available()[0]) : source.gateWall);
      if (!walls.includes(wall)) return alternatives(wall ? `There’s no mesh on the ${wall} side.` : "There’s no free wall.",edit,source);
      const occupied = list.find(g => g.gateWall === wall && (adding || g !== original));
      if (near && occupied && !adding && edits.length === 1 && !Object.keys(patch).length) {
        // Both walls meet at the person's corner. Don't move a different
        // gate without asking, or suggest an unrelated wall across the room.
        const options = [];
        for (const [side,position] of [["front","left"],["left","right"]]) {
          if (!walls.includes(side)) continue;
          const gate = list.find(g => g.gateWall === side) ?? source;
          const target = list.indexOf(gate) + 1;
          const candidate = { action:"edit", target, wall:side, position };
          const after = applyPatch(config, editAccess(config,{},[candidate],view).patch);
          const moved = gateList(after)[target-1];
          if (same(gate,moved) || travelNote({...after,...moved})) continue;
          options.push({ label:`Use ${side} wall`, alternateWall:side, edit:candidate,
            text:`Preview the ${gate.gateWall} gate beside the person on the ${side} wall` });
        }
        if (!options.length) return fail("There’s already a gate by the person. Which gate should I adjust?");
        return { ...fail(`The ${wall} wall already has a gate. ` + (options.length === 1 ?
          "Want to preview moving a gate to the person’s corner?" : "Which wall should I use beside the person?")),options };
      }
      if (occupied) return alternatives(`The ${wall} wall already has a ${formatFeet(occupied.gateWidth)} gate.`,edit,source);
      if (wall !== item.gateWall) item.gateOffset = 0;
      item.gateWall = wall;
      item.gate = edit.type ?? item.gate;
      if (edit.width != null && !edit.position) Object.assign(item,resizedGate(next,item,next,edit.width));
      item.gateWidth = edit.width ?? item.gateWidth;
      if (!GATES[next.system].includes(item.gate)) return fail("That gate isn’t listed for this system. Choose " + GATES[next.system].map(k => GATE_NAMES[k].toLowerCase()).join(" or ") + ".");
      const max = Math.min(10,wallLength(next,wall)-1);
      if (!Number.isFinite(item.gateWidth) || item.gateWidth < 3 || item.gateWidth > max)
        return fail(max < 3 ? `Widen the ${wall} wall to at least 4 ft to preview a gate.` :
          `The ${wall} wall can show ${max === 3 ? "a 3 ft gate" : "a gate from 3 ft to " + formatFeet(max)}. What width should I use?`);
      if (!positionGate(item, near ? { ...edit, position: corner.position } : edit, next, source))
        return fail(`That gap won’t fit on the ${wall} wall. How far from the end should the opening start?`);
      if (adding) list.push(item);
      else Object.assign(original, item);
      const action = adding ? "Added a" : same(old, item) ? "Kept the" : "Set the";
      changes.set(adding ? item : original, near && !edit.feet
        ? `${action} ${formatFeet(item.gateWidth)} ${types[item.gate]} gate on the ${item.gateWall} wall beside the person.`
        : `${action} ${describeGate(next, item)}.`);
    }
  }
  if (list.length === 1 && !walls.includes(list[0].gateWall))
    return fail(`That layout would remove the ${list[0].gateWall} wall. Which wall should the gate move to?`);
  if (list.length > 1 && list.some(item => !walls.includes(item.gateWall)))
    return fail("That layout would lose a gate. Which gate should I move or remove first?");
  const resized = list.some((item, i) => !same(item, before[i]));
  const update = edits.length || (resized && list.every(g => walls.includes(g.gateWall))) ? { ...patch, ...gatePatch(list) } : patch;
  return { patch: update, unclear: [], reply: [...changes.values()].join(" ") };
}

// Short, unambiguous edits can be shown immediately, even offline. Leave
// compound and conversational requests to the model.
export function directEdit(text, config, view = {}) {
  const s = text.trim().toLowerCase().replace(/[,!?]|\.(?!\d)/g, " ").replace(/\s+/g," ").trim()
    .replace(/^(?:please |go ahead and |can you |could you |sure |yes |yeah |let'?s |les |do )+/, "")
    .replace(/\s+please$/, "");
  if (/^(?:(?:put on|put in|add|include|give it|use|do) )?(?:a |the )?(?:ceiling|cieling|celing|roof|lid)(?: pan{1,2}els?)?$/.test(s))
    return config.walls === 1 ? { patch: {}, unclear: [], reply: "A single partition has no roof area. Would you like an enclosure?" }
      : { patch: { ceiling: true }, unclear: [], reply: config.ceiling ? "The ceiling panels are in place." : "Added ceiling panels." };
  if (/^(?:remove|lose|drop|take off|no) (?:the )?(?:ceiling|cieling|celing|roof|lid)(?: panels?)?$/.test(s))
    return { patch: { ceiling: false }, unclear: [], reply: "The top is open." };
  if (/^(?:put|move|slide|shift|place) (?:the |my )?(?:door|gate|it) (?:right |over )?(?:to the right (?:side )?of|next to|beside|by|closest to|near) (?:the )?(?:person|man|guy|worker|figure)$/.test(s))
    return editAccess(config, {}, [{ action:"edit", wall:"by-person" }], view);
  const shift = s.match(/^(?:move|slide|shift|nudge) (?:the )?(?:gate|door|it) (.+?) (?:to the )?(left|right)$/);
  if (shift && parseLength(shift[1])) {
    return editAccess(config, {}, [{ action:"edit", position:"shift-" + shift[2], feet:parseLength(shift[1]) }], view);
  }
  const move = s.match(/^(?:put|move|shift|switch) (?:the )?(?:gate|door|it) (?:on|to|onto) (?:the )?(front|right|left|back|rear|opposite)(?: wall| side)?$/);
  if (move) return editAccess(config, {}, [{ action:"edit", wall:move[1] === "rear" ? "back" : move[1] }], view);
  if (/^cent(er|re) (the )?(gate|door|it)$/.test(s)) return editAccess(config, {}, [{ action:"edit", position:"center" }], view);
  // Repeating "make two" should leave an existing pair intact.
  const duplicate = s.match(/^(?:(?:make|give me|have) (?:2|two) (?:gates|doors) (?:with )?(?:one being where it is|keep(?:ing)? (?:one|the first|this one) where it is) and )?(?:duplicate|copy|mirror) (?:the |this |my )?(?:other|first|one|gate|door|it)(?: (?:gate|door))? (?:on|to) (?:the )?(?:other|opposite) (?:side|wall)$/);
  if (duplicate && gateList(config).length === 1)
    return editAccess(config, {}, [{ action:"add", wall:"opposite", target:1 }], view);
  if (duplicate && /^(?:make|give me|have) (?:2|two) /.test(s) && gateList(config).length === 2)
    return directEdit("two gates", config, view);
  const addition = s.replace(/^(?:add|put) (?:a |the )?(?:matching|identical) (gate|door) (on|to) /,"add another $1 $2 ")
    .replace(/^add the (second|2nd|third|fourth) /,"add $1 ").match(/^(?:(?:on )?(?:the )?(other|opposite) side )?(?:add|put|give me|put in|i want|i need|i'd like)? ?(?:a |one )?(another|extra|second|2nd|third|fourth|two|2) (?:matching )?(gate|door)s?(?: (?:on |to |at )?(?:the )?(opposite|other|front|back|rear|left|right)(?: side| wall)?)?$/);
  if (addition) {
    const count = gateList(config).length;
    const desired = {second:2,"2nd":2,two:2,"2":2,third:3,fourth:4}[addition[2]];
    if (desired && count >= desired) {
      const doors = gateList(config);
      if (count === 2 && opposite[doors[0].gateWall] === doors[1].gateWall)
        return { patch:{}, unclear:[], reply:`Both doors are in place on the ${doors[0].gateWall} and ${doors[1].gateWall} walls. Select either one below to see it up close.` };
      return { patch:{}, unclear:[], reply:`You have ${count} gates. Which one should I move?` };
    }
    if (desired && count + 1 < desired && desired > 2) return null;
    const side = addition[4] || addition[1];
    const wall = side === "other" ? "opposite" : side === "rear" ? "back" : side;
    const edits = [{ action:"add", wall }];
    if (!count && desired === 2) edits.unshift({ action:"add", wall:"front" });
    return editAccess(config, {}, edits, view);
  }
  if (/^(?:remove|delete|lose|take out) (?:the |that |this )?(?:gate|door)$/.test(s) || (view.gateFocused && /^(?:remove|delete) it$/.test(s)))
    return editAccess(config, {}, [{action:"remove"}], view);
  const change = s.match(/^(remove|delete|lose|center) (?:the )?(first|second|third|fourth|last|other|front|back|left|right|both|all) (?:gate|door)s?$/);
  if (change) {
    const list = gateList(config);
    if (["both", "other"].includes(change[2]) && list.length !== 2) return null;
    const target = { first:1, second:2, third:3, fourth:4, last:list.length, both:0, all:0, other:view.activeGate === 2 ? 1 : 2 }[change[2]]
      ?? (list.findIndex(item => item.gateWall === change[2]) + 1 || -1);
    return editAccess(config, {}, [{ action:change[1] === "center" ? "edit" : "remove", target, position:"center" }], view);
  }
  return null;
}
