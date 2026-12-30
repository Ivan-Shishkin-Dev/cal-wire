// Fast path for exact measurements. If we can't account for every word,
// leave the whole message to the assistant, including mixed instructions.
import { parse, parseLength } from "./parse.js";
import { gateList, formatFeet, drawable } from "./config.js";
import { editAccess } from "./access.js";

const length = String.raw`\d+(?:\.\d+)?(?:\s*(?:ft|feet|foot|['′])(?:\s*\d+\s*(?:inches|in|["″]))?|\s*(?:inches|inch|in|["″]))?`;
const dimensions = new RegExp(`^${length}(?:\\s*(?:x|×|by)\\s*${length}){1,2}$`);
const namedHeight = new RegExp(`^(?:(?:set|make|change|raise|increase|drop|lower) )?(?:the )?(?:(?:cage|partition|enclosure|wall) )?height(?: set)?(?: to| of|:)? (${length})(?: high| tall)?$`);
const single = new RegExp(`^(${length}) (wide|deep|high|tall|long)$`);
const gap = new RegExp(`^(?:move|slide|shift|put|place|set) (?:the )?(?:door|gate|it) (?:to )?(${length}) (?:away )?(?:from|off) (?:the )?(left|right)(?: side| corner| end| edge)?$`);
const type = /^(?:(?:change|switch|make|turn) )?(?:(?:the )?(both|all|these|those|this|that|it|gate|door)(?: gates?| doors?)? )?(?:(?:to|into) )?(?:a )?(single |double )?(sliding|slider|swing|swinging|hinged)(?: gates?| doors?|s)?$/;

export function measuredEdit(phrase, config, view) {
  const s = phrase.replace(/^(?:please |actually,? |no,? |can you |could you |let['’]?s )+/,"").replace(/ (?:instead|please)$/,"");
  const normalized = s.replace(/(\d)-(foot|ft|feet)\b/g,"$1 $2");
  const height = normalized.match(namedHeight);
  if (height && parseLength(height[1])) return editAccess(config, {height:parseLength(height[1])});
  const doors = gateList(config);
  const active = view.activeGate ?? (doors.length || 1);
  const door = doors[active-1];
  const layout = s.match(/^(?:(?:put|place|move|make) (?:it|the cage|the enclosure) )?(?:use )?(against (?:a|one|the) (?:building )?wall|in (?:a|the) corner|freestanding|free standing|[234] walls)$/);
  if (layout) {
    const walls = /^in /.test(layout[1]) ? 2 : /^against /.test(layout[1]) ? 3 : Number(layout[1][0]) || 4;
    return editAccess(config, {walls});
  }
  const position = s.match(gap);
  if (position && door) {
    const feet = parseLength(position[1]);
    if (feet === null) return null;
    return editAccess(config, {}, [{action:"edit",position:position[2],feet}], view);
  }
  const kind = s.match(type);
  if (kind && door) {
    const group = ["all","both","these","those"].includes(kind[1]);
    if ((kind[1] === "both" && doors.length !== 2) || (!group && /(?:gates|doors|sliders)$/.test(s) && doors.length > 1)) return null;
    const gate = (kind[2] === "double " ? "double-" : "") + (kind[3].startsWith("slid") ? "sliding" : "swing");
    return editAccess(config, {}, [{ action:"edit", type:gate, target:group ? 0 : active }], view);
  }
  const raw = normalized.replace(/^(?:(?:make|set|change|resize|draw|build) )?(?:(?:the |a )?(?:cage|enclosure|it) )?(?:to )?/, "");
  if (dimensions.test(raw)) {
    const parts = raw.split(/\s*(?:x|×|by)\s*/).map(parseLength);
    if (parts.some(n => !n) || (config.walls === 1 && parts.length === 3)) return null;
    const [width,depth,height] = parts;
    return editAccess(config, config.walls === 1 ? {width,height:depth} : {width,depth,...(height ? {height} : {})});
  }
  const axis = raw.match(single);
  if (axis) {
    const value = parseLength(axis[1]);
    if (!value) return null;
    if (view.gateFocused && axis[2] === "wide" && !/\b(cage|enclosure)\b/.test(s))
      return editAccess(config, {}, [{action:"edit",width:value}], view);
    const field = {wide:"width",long:"width",deep:"depth",high:"height",tall:"height"}[axis[2]];
    if (field === "depth" && config.walls === 1) return null;
    return editAccess(config, {[field]:value});
  }
  // The existing parser handles combinations such as "12 by 8 in a corner
  // with a sliding gate and a roof". Use it only for literal specifications.
  if (!/^(?:(?:i |we )?(?:want|need|build|draw|make|create|design) )?(?:me )?(?:a |an |it )?\d/.test(s) ||
      !/\d\s*(?:feet|ft|')?\s*(?:by|x|×)\s*\d/.test(s) ||
      /\b(?:or|but|if|not|no|without|just|my|our|from|move|right|left|rear|front|back|opening|add|another|second|gates|doors|about|around|roughly|instead|more|less|inches|inch)\b|[-/"]/.test(s)) return null;
  const {patch,unclear,notes} = parse(s,config);
  if (unclear.length || notes.length || !patch.width || !patch.depth) return null;
  const {gate,gateWidth,...settings} = patch;
  const edits = gate || gateWidth ? [{ action:door ? "edit" : "add", type:gate, width:gateWidth }] : [];
  if (edits.length && doors.length > 1) return null;
  return editAccess(config,settings,edits,view);
}

export function sizeQuestion(text, config) {
  const field = text.match(/^(?:how (wide|tall|high|deep|long) is (?:it|this|(?:the |my |our )?(?:cage|enclosure|partition))|what(?:'s| is) (?:the |its )?(width|height|depth|length))$/);
  if (!field) return null;
  const key = {wide:"width",tall:"height",high:"height",deep:"depth",long:"width",length:"width"}[field[1] || field[2]] || field[2];
  if (key === "height" && drawable(config).height !== config.height) {
    return {patch:{}, unclear:[], reply:`You requested ${formatFeet(config.height)}. The preview shows ${formatFeet(drawable(config).height)}.`};
  }
  const reply = key === "depth" && config.walls === 1 ? "A straight partition has no enclosed floor area." :
    `The ${config.walls === 1 ? "partition" : "cage"} is ${formatFeet(config[key])} ${{width:"wide",height:"high",depth:"deep"}[key]}.`;
  return { patch:{}, unclear:[], reply };
}
