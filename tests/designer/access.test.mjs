import assert from "node:assert/strict";
import test from "node:test";
import { applyPatch, DEFAULTS, drawable, gateList, summaryLines } from "../../src/scripts/designer/config.js";
import { directEdit, editAccess, gateFacts } from "../../src/scripts/designer/access.js";
import { localReading } from "../../src/scripts/designer/conversation.js";
import { readAnswer } from "../../src/scripts/designer/assist.js";
import { createState, detailsText, reasons, submitReading } from "../../src/scripts/designer/state.js";
import { restore } from "../../src/scripts/designer/profiles.js";

const start = { ...DEFAULTS, width: 12 };
const apply = (config, intent) => applyPatch(config, intent.patch);
const turn = (config, input) => apply(config, localReading(input, config));
const pair = turn(turn(start, "put the door beside the worker"), "add another gate on the opposite wall");
const ai = (config, settings, gateEdits, reply = "", view) =>
  readAnswer({ settings, gateEdits, reply, needsPerson: [] }, config, view);

test("misspellings, worker-relative placement, opposite addition and repetition", () => {
  let config = start;
  for (const text of ["sure les do cieling pannels", "move the gate to the right side of the person", "other side add another door"]) {
    const result = directEdit(text, config);
    assert.deepEqual(result.unclear, []);
    config = apply(config, result);
  }
  assert.equal(config.ceiling, true);
  assert.deepEqual(gateFacts(config).map(g => [g.gateWall,g.leftGap,g.rightGap]), [["front",0,9],["back",9,0]]);
  assert.deepEqual(turn(config, "go ahead and add a second door on the other side"), config);
  assert.deepEqual(start, { ...DEFAULTS, width: 12 });
});

test("the opposite of a side wall is the other side wall, using depth", () => {
  const side = { ...start, gateWall:"right", gateWidth:4, gateOffset:2 };
  const list = gateFacts(turn(side, "add a second door on the other side"));
  assert.deepEqual(list.map(g => [g.gateWall,g.leftGap,g.rightGap]), [["right",5,1],["left",1,5]]);
});

test("the visible worker corner is used when looking at the left wall", () => {
  const view = { byPerson:{gateWall:"left",position:"right"} };
  const result = ai(start, {}, [{action:"edit", wall:"by-person"}], "It was on the far right already.", view);
  assert.doesNotMatch(result.reply, /already/);
  assert.equal(result.patch.gateWall, "left");
  assert.equal(result.patch.gateOffset, 3.5);
});

test("a compound update changes the active opening and preserves all other settings", () => {
  const result = ai(pair, {depth:14,ceiling:true}, [{action:"edit",type:"sliding",width:4,position:"right",feet:1}], "Added panels. The gate was already far right.", {activeGate:2});
  const next = apply(pair, result);
  assert.deepEqual(gateList(next)[0], gateList(pair)[0]);
  assert.deepEqual(gateList(next)[1], {gate:"sliding",gateWidth:4,gateWall:"back",gateOffset:3});
  assert.equal(next.ceiling, true);
  assert.equal(next.depth, 14);
  assert.match(result.reply, /1 ft from the right/);
  assert.doesNotMatch(result.reply, /already/);
  const resized = apply(next, ai(next, {width:18}, []));
  assert.deepEqual(gateFacts(resized).map(g=>g.rightGap), [15,1]);
});

test("additions, a change to all and single removals update independent gates", () => {
  const full = apply(pair, ai(pair, {}, [{action:"add",wall:"left"}, {action:"add",wall:"right"}]));
  assert.equal(gateList(full).length,4);
  const centered = apply(full, ai(full, {}, [{action:"edit",target:0,position:"center",type:"sliding"}]));
  assert.ok(gateList(centered).every(g => !g.gateOffset && g.gate === "sliding"));
  const firstGone = turn(centered, "delete the front door");
  assert.deepEqual(gateList(firstGone).map(g=>g.gateWall), ["back","left","right"]);
  assert.equal(gateList(turn(firstGone, "remove all gates")).length, 0);
});

test("a rejected plan never silently deletes or overlaps a gate", () => {
  for (const [settings, edits] of [
    [{walls:3}, []], [{}, [{action:"add",wall:"front"}]],
    [{}, [{action:"edit",target:2,wall:"front"}]],
    [{}, [{action:"edit",target:1,position:"left",feet:40}]],
    [{}, [{action:"add",wall:"right"}, {action:"edit",target:1,width:40}]],
    [{}, [{action:"edit",target:2,type:"double-swing"}]],
    [{}, [{action:"remove",target:6}]],
  ]) {
    const result = ai(pair, settings, edits, "I moved your door.");
    assert.deepEqual(apply(pair,result),pair);
    assert.doesNotMatch(result.reply,/I moved/);
  }
  assert.deepEqual(turn({...start,walls:1},"add another gate on the opposite wall"), {...start,walls:1});
  assert.equal(directEdit("can you add another door and make the cage bigger?",pair),null);
});

test("selecting and nudging the second gate keeps the first in place", () => {
  const next = apply(pair, directEdit("move it 18 inches left",pair,{activeGate:2}));
  assert.equal(next.gateOffset,-4.5);
  assert.equal(next.extraGates[0].gateOffset,3);
  assert.deepEqual(drawable(next),next);
});

test("saved profiles, quote and special-job review keep both openings", () => {
  const state = submitReading({ ...createState(), config:start }, "add another gate", editAccess(start,{},[{action:"add",wall:"opposite"}]));
  const loaded = restore(JSON.parse(JSON.stringify({state,chat:[]})));
  assert.deepEqual(loaded.state.config,state.config);
  assert.match(summaryLines(state.config)[3], /front wall.*back wall/);
  assert.match(detailsText(state), /front wall.*back wall/);
  assert.equal(reasons(state)[0].why,"multiple-gates");
  const single = submitReading(state,"remove second door",localReading("remove second door",state.config));
  assert.deepEqual(single.config,start);
  assert.deepEqual(reasons(single),[]);
  assert.deepEqual(restore({state:createState(),chat:[]}).state.config, DEFAULTS);
});

test("profiles ignore invalid and duplicate extra gates", () => {
  const invalid = { ...pair, extraGates:[null, {gate:"swing",gateWall:"roof",gateWidth:4}, ...pair.extraGates,...pair.extraGates] };
  const saved = restore({state:{ ...createState(),config:invalid }, chat:[]});
  assert.deepEqual(saved.state.config,pair);
});

test("a gap from the person's corner is reported at its actual position", () => {
  const request = { action:"edit", wall:"by-person" };
  assert.match(editAccess(start, {}, [request]).reply, /front wall beside the person/);
  const moved = editAccess(start, {}, [{...request,feet:7}]);
  assert.match(moved.reply, /2 ft from the right end/);
  assert.doesNotMatch(moved.reply, /beside the person/);
});
