// The same turn pipeline runs in chat and in the conversation tests.
// Only a fully understood request skips free-form language understanding.
import { heightNote } from "./frame.js";
import { gateList, applyPatch, check } from "./config.js";
import { submitReading, replyLines } from "./state.js";
import { instantReading, hypothetical } from "./explore.js";
import { localQuestion, priceQuestion, pricingReply, scopeText } from "./conversation.js";
import { trackOption } from "./motion.js";
import { typeOptions } from "./options.js";
import { describeChanges, designDiff, geometryNote } from "./feedback.js";

export function quickReading(text, config, view) {
  return instantReading(text, config, view) || (!hypothetical(text) && localQuestion(text, config)) || null;
}

export function finishTurn(before, said, reading, view) {
  const price = priceQuestion(said.text);
  const config = applyPatch(before.config, reading.patch);
  const diff = designDiff(before.config,config);
  const trial = diff.any && (!!view.original || reading.trial || hypothetical(said.text));
  const informational = !diff.any && !!(reading.informational || price || reading.camera || reading.select);
  const state = submitReading(before,said.text,{ ...reading, informational, notes: informational ? [] : reading.notes ?? said.notes });
  const gates = gateList(config);
  const original = gateList(before.config);
  const selected = original[view.activeGate-1];
  // An anchored gate's numeric offset can change on a resize even when
  // the customer hasn't selected it. Preserve focus by wall after deletes.
  const edited = diff.changed.filter(g => {
    const old = original.find(item => item.gateWall === g.gateWall);
    return !old || g.gate !== old.gate || g.gateWidth !== old.gateWidth ||
      (!diff.fields.includes("width") && !diff.fields.includes("depth"));
  });
  const inspect = reading.select ?? reading.focus;
  const chosen = gates[inspect-1] || (edited.length === 1 && edited[0]) ||
    gates.find(g => g.gateWall === selected?.gateWall) || gates.at(-1);
  const activeGate = Math.max(0,gates.findIndex(g => g.gateWall === chosen?.gateWall));
  const gateFocused = !!(chosen && !reading.cageFocus && (inspect || edited.length === 1 || (!diff.any && view.gateFocused)));
  const options = reading.gateChoices ? typeOptions(config, activeGate+1) : reading.options ?? [];
  let lines;
  if (reading.compare) lines = [describeChanges(view.original ?? view.previous, config, !!view.original)];
  else if (trial) lines = [describeChanges(before.config, config, true, view.original), reading.guidance].filter(Boolean);
  else if (diff.any && (!reading.reply || price) && !reading.unclear.length && !state.sentences.at(-1).notes.length)
    lines = [describeChanges(before.config,config)];
  else if (price && !diff.any) lines = [scopeText(config)];
  else lines = reading.reply ? [reading.reply] : replyLines(before,state);
  const changedHeight = diff.fields.includes("height");
  const outside = changedHeight && check(config).some(issue => issue.field === "height");
  if (outside) {
    // Neither a generated confirmation nor provider copy should imply that
    // the requested height is visible when the canvas is clamped.
    const other = { ...config, height:before.config.height };
    lines = [heightNote(config)];
    if (designDiff(before.config,other).any) lines.push(describeChanges(before.config,other,trial,view.original));
  } else if (changedHeight && heightNote(config) && !lines.some(line => /confirm post sizes/i.test(line))) {
    lines.push(heightNote(config));
  }
  if (price) lines.push(pricingReply);
  const note = diff.any && geometryNote(before.config,config);
  if (note && options.length === 0) {
    const fix = gates.map((g,i) => trackOption(config,i+1)).find(Boolean);
    if (fix) options.push(fix);
  }
  if (note && !outside && !lines.some(line => /outside|preview range|drawing limits|special job/i.test(line))) lines.push(note);
  return { state, lines, options, activeGate, gateFocused, trial, changed:diff.any,
    face: (reading.select || reading.motion?.walls.length === 1 || edited.length === 1) ? chosen?.gateWall : null };
}

// Only remember which gate and whether choices were visible. Recreate
// choices from the saved question and validated geometry, never from a
// serialized command, arbitrary patch or remote reply.
export function resumeFocus({state,chat,focus}) {
  const config = state.config;
  const gates = gateList(config);
  const i = gates.findIndex(g => g.gateWall === focus?.wall);
  const activeGate = i < 0 ? Math.max(0,gates.length-1) : i;
  const gateFocused = i >= 0 && focus?.gateFocused === true;
  const text = chat.at(-2)?.kind === "you" && chat.at(-2).lines[0];
  const reading = focus?.offer && text ? quickReading(text,config,{ activeGate:activeGate+1,gateFocused }) : null;
  const options = reading?.motion ? [] : reading?.gateChoices ? typeOptions(config,activeGate+1) : reading?.options ?? [];
  if (focus?.offer && !options.length && !reading?.motion) {
    const repair = trackOption(config,activeGate+1);
    if (repair) options.push(repair);
  }
  return {activeGate,gateFocused,options};
}
