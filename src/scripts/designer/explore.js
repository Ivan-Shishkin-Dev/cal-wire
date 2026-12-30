// Session-only history. A trial is one reversible change, even if the visitor
// refines it several times. Nothing in an unaccepted trial is saved or sent.
import { gateList, formatFeet, summaryLines } from "./config.js";
import { quantities } from "./conversation.js";
import { areaRequest, chooseOption, openingOptions, optionReading } from "./options.js";
import { motionReading } from "./motion.js";
import { measuredEdit, sizeQuestion } from "./quick.js";
import { directEdit, editAccess, describeGate, gateFacts } from "./access.js";
import { parse, parseLength } from "./parse.js";

export function createHistory() {
  const past = [], future = [];
  let base = null;
  function push(list, value) {
    list.push(value);
    if (list.length > 20) list.shift();
  }
  return {
    get original() { return base; },
    get previous() { return base || past.at(-1); },
    get canUndo() { return !!base || past.length > 0; },
    get canRedo() { return !base && future.length > 0; },
    clear() { base = null; past.length = future.length = 0; },
    record(before, trial = false) {
      if (base) return;
      if (trial) base = before;
      else { push(past, before); future.length = 0; }
    },
    keep() {
      if (!base) return;
      push(past, base);
      base = null;
      future.length = 0;
    },
    back(current) {
      if (base) { const saved = base; base = null; return saved; }
      if (!past.length) return null;
      push(future, current);
      return past.pop();
    },
    forward(current) {
      if (!this.canRedo) return null;
      push(past, current);
      return future.pop();
    },
  };
}

const tidy = text => text.trim().toLowerCase().replace(/[?!.]+$/, "").replace(/\s+/g, " ");
export function historyCommand(text, trial) {
  const s = tidy(text).replace(/^(?:please |ok[,]? |okay[,]? )/, "");
  if (trial && /^(?:yes|yep|yeah|sure|keep|keep (?:it|this|that|(?:the )?changes|this one)|apply(?: it| that| the changes)?|go with (?:it|this|that|this one)|looks good|do it|use (?:it|this|that)|i like (?:it|this|that))$/.test(s)) return "keep";
  if (trial && /^(?:no|nope|discard(?: it| changes)?|cancel|go back|scratch that|keep the original|back to the original|never mind|nevermind)$/.test(s)) return "undo";
  if (/^(?:undo(?: that| last change| the last change)?|put it back|revert that|go back a step)$/.test(s)) return "undo";
  if (/^(?:redo(?: that| the last change)?|bring it back)$/.test(s)) return "redo";
  return null;
}

export function comparison(before, after) {
  const a = quantities(before), b = quantities(after);
  if (!a || !b) return "Check the preview dimensions";
  const changes = [];
  const signed = n => n > 0 ? "+" : "−";
  if (a.footprint !== null && b.footprint !== null) {
    const delta = Number((b.footprint - a.footprint).toFixed(2));
    if (delta) changes.push(`${signed(delta)}${Math.abs(delta)} sq ft`);
  }
  const run = b.run - a.run;
  if (Math.abs(run) >= 1/24) changes.push(`${signed(run)}${formatFeet(Math.abs(run))} of wall`);
  if (!changes.length && before.height !== after.height) changes.push(`${formatFeet(after.height)} high`);
  const count = gateList(after).length;
  if (count !== gateList(before).length) changes.push(`${count} gate${count === 1 ? "" : "s"}`);
  if (changes.length < 2 && before.ceiling !== after.ceiling) changes.push(after.ceiling ? "Ceiling added" : "Open top");
  if (!changes.length) {
    const old = gateList(before);
    const gate = gateList(after).find((g,i) => g.gateWall !== old[i]?.gateWall || g.gate !== old[i]?.gate ||
      g.gateWidth !== old[i]?.gateWidth || g.gateOffset !== old[i]?.gateOffset);
    if (gate) changes.push(`${formatFeet(gate.gateWidth)} ${gate.gate.replace("-"," ")} · ${gate.gateWall} wall`);
  }
  return changes.join(" · ") || (before.walls === 1 ? "Same wall length" : "Same footprint");
}

const question = reply => ({ patch: {}, unclear: [], reply, informational:true });
const names = ["first", "second", "third", "fourth"];
function lookup(list, word, active) {
  if (!word) return active;
  if (word === "other" && list.length === 2) return active === 1 ? 2 : 1;
  if (word === "last" || word === "new") return list.length;
  if (names.includes(word)) return names.indexOf(word) + 1;
  return list.findIndex(g => g.gateWall === (word === "rear" ? "back" : word)) + 1;
}

// Nominal difference only. A gate's actual clear opening and maneuvering
// space both need confirmation. Never infer clearance from a product name.
export function clearance(config, number, inches) {
  const gate = gateList(config)[number - 1];
  if (!gate) return question("Which opening should I check? You can name its wall.");
  if (!quantities(config) || !Number.isFinite(inches) || inches <= 0) return question("Check the design dimensions and give me the widest measurement in inches.");
  const width = Number((gate.gateWidth * 12).toFixed(3));
  const delta = Number((width - inches).toFixed(3));
  const gap = delta === 0 ? "the same width as" : `${Math.abs(delta)} in ${delta > 0 ? "wider" : "narrower"} than`;
  return { ...question(`The ${gate.gateWall} gate is drawn at ${width} in, ${gap} a ${inches} in item. Cal Wire needs to confirm clear opening and turning space.`),
    focus:number, options:openingOptions(config, number, inches) };
}

const compareArea = /^how much (?:more |less )?(?:floor )?(?:space|area|room) (?:would|could) (?:we|i) (?:gain|lose|get|have|save) if /i;
export const hypothetical = text => compareArea.test(text.trim()) || /^(?:what if|what would (?:it|that|this) look like if|how about|show me (?:what|a version)|preview|let['’]?s try|try|suppose)\b/i.test(text.trim());

export function instantReading(text, config, view = {}) {
  let s = tidy(text);
  const chosen = chooseOption(s, view.options);
  if (chosen) {
    const result = optionReading(chosen, config, view);
    if (result) return result;
    s = tidy(chosen.text);
  }
  // Keep exploratory heights separate from direct edits and measurements
  // of equipment. A bare "15 feet" here could refer to any dimension.
  const tall = s.match(/^what happens (?:when|if) (?:we|i|you) (?:go|went) (?:up )?to (?:a )?(\d+(?:\.\d+)?)[ -]?(?:ft|feet|foot|')(?:[- ](?:height|high|tall|tall cage))$/);
  if (tall && Number(tall[1]) > 0) return { ...editAccess(config,{height:Number(tall[1])}), trial:true };
  const plan = areaRequest(s, config);
  if (plan) return { ...plan, informational:!plan.trial };
  const gates = gateList(config);
  const active = view.activeGate || gates.length || 1;
  if (/^(?:open|close|shut) (?:both|all)$/.test(s)) s += " gates";
  if (gates.length === 2 && /^(?:no,? |show me )?(?:the )?other (?:one|gate|door)$/.test(s)) s = "show me the other gate";
  const motion = s.match(/^(?:(?:can you|could you|please) )?(open|close|shut) (?:up )?(?:the |my |our )?(?:(first|second|third|fourth|new|other|last|front|back|rear|left|right|both|all) )?(gates?|doors?|it|them)$/)
    || s.match(/^(?:show me |show |let me see )?(?:how (?:does |do )?)(?:the |my |our )?(?:(first|second|third|fourth|new|other|last|front|back|rear|left|right|both|all) )?(gates?|doors?|it|they) (?:opens?|work|works)$/);
  if (motion) {
    const [action,name,noun] = motion.length === 4 ? motion.slice(1) : ["open",...motion.slice(1)];
    if ((noun === "it" || noun === "them" || noun === "they") && !view.gateFocused) return null;
    const all = name === "both" || name === "all" || ["gates","doors","them","they"].includes(noun);
    const target = all ? 0 : lookup(gates,name,active) || -1;
    if (name === "both" && gates.length !== 2) return question("Which two gates do you mean? You can name their walls.");
    return motionReading(config,action === "open" ? "open" : "close",target);
  }
  const reference = view.original ?? view.previous;
  if (reference && /^(?:what(?:'s| is) (?:different|the difference)|what (?:changed|did (?:we|you) change)|how does (?:this|it) compare)(?: (?:from|to|with) (?:before|the original))?$/.test(s))
    return { ...question(comparison(reference,config)), compare:true };
  const sizeAnswer = sizeQuestion(s, config);
  if (sizeAnswer) return { ...sizeAnswer, informational:true, cageFocus:true };
  const camera = s.match(/^(?:(?:can you |please )?(?:show me |show |switch to |go to |let me see |look at |view (?:it )?from ))?(?:the |a )?(top|overhead|above|plan|front|back|rear|left|right|3d)(?: side| wall)? (?:view|angle)$/)
    || s.match(/^(?:show me|show|let me see|look at|switch to|go to|view from) (?:the |it from )?(top|overhead|above|plan|front|back|rear|left|right|3d)(?: side| wall)?$/);
  if (camera) {
    const angle = ({ above:"top", overhead:"top", plan:"top", rear:"back" })[camera[1]] || camera[1];
    return { ...question(`Showing the ${angle === "3d" ? "3D" : angle} view.`), camera: angle };
  }
  const inspect = s.match(/^(?:show me|focus on|select|where is|where's|let me see) (?:the )?(first|second|third|fourth|new|other|last|front|back|rear|left|right) (?:gate|door)$/);
  if (inspect) {
    const number = lookup(gates, inspect[1], active);
    const gate = gates[number-1];
    if (!gate) return question("I can’t find that gate in the current design. Which wall do you mean?");
    return { ...question(`Gate ${number} is on the ${gate.gateWall} wall. It’s ${formatFeet(gate.gateWidth)} wide.`), select: number };
  }
  if (/^(?:how (?:big|large) is (?:this|it|the cage)|what (?:are|were) (?:the |my |its )?(?:current )?(?:sizes|dimensions|measurements))$/.test(s))
    return { ...question(summaryLines(config)[1] + ". " + (quantities(config)?.footprint ? quantities(config).footprint + " sq ft of floor space." : "")), cageFocus:true };
  const room = s.match(/^how much (?:of the wall|room|space|clearance|wall) (?:is |is there )?(?:to |on )?(?:the )?(left|right) (?:side )?of (?:the )?(?:(front|back|right|left|first|second|third|fourth) )?(?:gate|door)$/);
  if (room && quantities(config)) {
    const gate = gateFacts(config)[lookup(gates,room[2],active)-1];
    if (!gate) return question("Which opening do you mean?");
    return { ...question(`Facing the ${gate.gateWall} wall from outside, there’s ${formatFeet(gate[room[1]+"Gap"])} between the gate and the ${room[1]} end.`),focus:gate.number };
  }
  const measure = s.replace(/^(?:what's|what is) (?:the )?(?:gate|door) width$/, "how wide is the gate").match(/^(?:how wide is|where is|what(?:'s| is) (?:the )?(?:width|position) of) (?:the |my |our )?(?:(first|second|third|fourth|new|other|last|front|back|rear|left|right) )?(?:gate|door|opening)$/);
  if (measure) {
    const number = lookup(gates, measure[1], active);
    if (!gates[number-1]) return question("Which gate do you mean? You can name its wall.");
    return { ...question("You have a " + describeGate(config, gates[number-1]) + "."), focus:number };
  }
  const fit = s.match(/^(?:will|would|can|could|does) (?:my |our |a |an )?(\d+(?:\.\d+)?)[ -]?(inches|inch|in|"|ft|foot|feet|')[- ](?:wide )?[a-z -]{0,35}?(?:fit|get|pass|go|roll|clear)(?: through| into| past)? (?:the |that |my )?(?:(first|second|third|fourth|new|other|last|front|back|rear|left|right) )?(?:door|gate|opening)$/);
  if (fit && !/\b(?:high|tall|long|deep|height|length|by|and|or)\b/.test(s)) return clearance(config, lookup(gates, fit[3], active), Number(fit[1]) * (/^(?:ft|foot|feet|')$/.test(fit[2]) ? 12 : 1));

  const equipment = s.match(/^(?:(?:my|the|our|a|an) [a-z -]{1,32} (?:is|measures) |(?:will|can|would) (?:a|my|our|an) )(\d+(?:\.\d+)?)[ -]?(inches|inch|in|"|ft|foot|feet|')[- ]wide(?: (?:cart|pallet|box|cabinet|bin|rack|toolbox))?[., ]+(?:(?:will|can|would|does) (?:that|this|it) )?(?:fit|get|pass|roll)(?: through (?:it|the door|the gate))?$/);
  if (equipment && !/\b(?:cage|door|gate|wall|space|room|area|enclosure)\b.*\d/.test(s))
    return clearance(config,active,Number(equipment[1]) * (/^(?:ft|foot|feet|')$/.test(equipment[2]) ? 12 : 1));

  const trial = hypothetical(s);
  const phrase = s.replace(compareArea, "what if ").replace(/^actually,? /,"").replace(/^(?:what if|how about|preview|try|let['’]?s try|what would (?:it|that|this) look like if) (?:we |i |you )?/, "")
    .replace(/^made /, "make ").replace(/^added /, "add ").replace(/^removed /, "remove ").replace(/^moved /, "move ");
  const named = phrase.match(/^(make|move|shift|slide|set|switch|turn|change|put|remove|delete|center) (?:the )?(first|second|third|fourth|new|other|last|front|back|rear|left|right) (gate|door|one)( .*)?$/);
  if (named && (named[3] !== "one" || view.gateFocused || gates.length > 1)) {
    const number = lookup(gates,named[2],active);
    const short = named[1] + " the gate" + (named[4] ?? "");
    const target = {...view,activeGate:number};
    if (gates[number-1]) {
      const result = directEdit(short,config,target) || measuredEdit(short,config,target);
      if (result) return { ...result,trial };
    }
  }
  const instant = directEdit(phrase, config, view) || measuredEdit(phrase, config, view);
  if (instant) return { ...instant, trial };

  // Bind short follow-ups to the selected door. Do not interpret a number
  // describing an object as a requested opening width.
  const subject = view.gateFocused ? phrase.replace(/^(make |set |change |widen )?(it|that one|this one) /, "make the gate ") : phrase;
  if (view.gateFocused && gates[active-1]) {
    const absolute = subject.match(/^(?:(?:actually|no)[,]? )?(?:(?:make|set) (?:the )?(?:gate|it)(?: to)? )?(.+?(?:ft|feet|foot|inches|inch|in|"|'))(?: instead)?$/);
    const width = absolute && parseLength(absolute[1]);
    if (width && !/[-/]/.test(absolute[1]))
      return { ...editAccess(config, {}, [{action:"edit",width}], view), trial };
  }
  const size = subject.match(/^(?:please )?(?:make|set|change|widen) (?:the )?(?:(first|second|third|fourth|new|other|last|front|back|rear|left|right) )?(?:gate|door|opening|one) (?:to )?(.+?) (wide|wider|narrower)$/);
  if (size) {
    const number = lookup(gates, size[1], active);
    const amount = parseLength(size[2]);
    if (!amount) return null;
    if (!gates[number-1]) return question("Which wall should the gate be on?");
    const width = size[3] === "wide" ? amount : gates[number-1].gateWidth + (size[3] === "wider" ? amount : -amount);
    return { ...editAccess(config, {}, [{ action:"edit", target:number, width }], view), trial };
  }
  // Limit the shortcut to exact requests. Complex descriptions belong to the model.
  if (view.gateFocused && /^(?:make )?it .+ (wider|narrower)$/.test(phrase)) return null;
  if (/^(?:make )?(?:(?:the )?(?:cage|enclosure|it) )?[\w.' "]+ (?:wider|narrower|deeper|shallower|taller|shorter|higher)$/.test(phrase)
      && !/\b(door|gate|opening|person|worker)\b/.test(phrase)) {
    const parsed = parse(phrase.replace("enclosure","cage"), config);
    if (!parsed.unclear.length && Object.keys(parsed.patch).length === 1) {
      const result = editAccess(config, parsed.patch, [], view);
      return { ...result, trial };
    }
  }
  return null;
}
