import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, applyPatch, gateList } from "../../src/scripts/designer/config.js";
import { localReading, localQuestion, priceQuestion } from "../../src/scripts/designer/conversation.js";
import { describeChanges } from "../../src/scripts/designer/feedback.js";
import { createHistory, historyCommand, comparison, instantReading, clearance } from "../../src/scripts/designer/explore.js";
import { readAnswer } from "../../src/scripts/designer/assist.js";

const sketch = { ...DEFAULTS, width:12, depth:8, gateOffset:-2 };
const pair = applyPatch(sketch, instantReading("add another door on the other side", sketch).patch);
const proposal = extra => readAnswer({intent:"answer", settings:{}, gateEdits:[], needsPerson:[], reply:"", ...extra}, sketch);

test("a trial and all its refinements are a single undoable change", () => {
  const h = createHistory();
  h.record(sketch, true);
  h.record(pair);
  h.record(pair, true);
  assert.equal(h.original, sketch);
  assert.equal(h.previous, sketch);
  assert.equal(h.canRedo, false);
  h.keep();
  assert.equal(h.original, null);
  assert.equal(h.back(pair), sketch);
  assert.equal(h.canUndo, false);
  assert.equal(h.forward(sketch), pair);
  assert.equal(h.previous, sketch);
});

test("discard keeps the redo branch, accepting a new edit replaces it", () => {
  const h = createHistory();
  h.record(sketch);
  h.back(pair);
  h.record(sketch, true);
  assert.equal(h.forward(sketch), null);
  assert.equal(h.back(DEFAULTS), sketch);
  assert.equal(h.forward(sketch), pair);
  h.back(pair);
  h.record(sketch);
  assert.equal(h.canRedo, false);
  h.clear();
  assert.equal(h.canUndo, false);
});

test("the history retains at most 20 recent snapshots", () => {
  const h = createHistory();
  for (let i=0; i<21; i++) h.record({i});
  for (let i=20; i>=1; i--) assert.equal(h.back({i:i+1}).i, i);
  assert.equal(h.back({}), null);
});

test("conversation accepts or reverses exact commands, never swallows compound instructions", () => {
  assert.equal(historyCommand("keep changes!",true),"keep");
  assert.equal(historyCommand("sure",false),null);
  assert.equal(historyCommand("sure les do cieling pannels", true),null);
  assert.equal(historyCommand("keep the original",true),"undo");
  assert.equal(historyCommand("Undo that",false),"undo");
  assert.equal(historyCommand("redo",false),"redo");
  assert.equal(historyCommand("keep the original door but add a lid",true),null);
});

test("a what-if compares the real dimensions and preserves the corner gap", () => {
  const question = "How much more floor space would we gain if we made it two feet wider?";
  assert.equal(localQuestion(question,sketch),null);
  assert.equal(priceQuestion(question),false);
  const result = instantReading(question,sketch);
  assert.equal(result.trial,true);
  const wider = applyPatch(sketch,result.patch);
  assert.equal(wider.width,14);
  assert.equal(wider.gateOffset,-3);
  assert.equal(comparison(sketch,wider),"+16 sq ft · +4 ft of wall");
  assert.match(describeChanges(sketch,wider,true),/14 ft wide/);
  assert.equal(comparison(sketch,pair),"2 gates");
  assert.equal(comparison(wider,sketch),"−16 sq ft · −4 ft of wall");
  assert.equal(comparison(sketch,{...sketch,depth:100}),"Check the preview dimensions");
});

test("inspect and then resize just the selected door without disturbing the first", () => {
  assert.equal(instantReading("show me the back",pair).camera,"back");
  assert.equal(instantReading("show me the top view",pair).camera,"top");
  const inspect = instantReading("show me the second door",pair);
  assert.equal(inspect.select,2);
  assert.deepEqual(inspect.patch,{});
  const wider = instantReading("make it one foot wider",pair,{activeGate:inspect.select,gateFocused:true});
  assert.deepEqual(gateList(applyPatch(pair,wider.patch)).map(g=>g.gateWidth),[3,4]);
  assert.deepEqual(instantReading("make the left door 5 feet wide",pair).patch,{});
  assert.equal(instantReading("what if we added another gate on the opposite side?",sketch).trial,true);
  assert.equal(instantReading("make the cage one foot wider",pair,{gateFocused:true}).patch.width,13);
});

test("nominal clearance is computed from the named gate, with no fit promise", () => {
  const config = applyPatch(pair,instantReading("make the second door 4 feet wide",pair).patch);
  const fit = instantReading("Would my 42-inch cart fit through the second door?",config);
  assert.match(fit.reply,/48 in, 6 in wider/);
  assert.match(fit.reply,/confirm clear opening/);
  assert.deepEqual(fit.patch,{});
  assert.match(instantReading("will a 4 ft cart fit through the front gate?",config).reply,/12 in narrower/);
  assert.match(clearance(config,1,36).reply,/same width as/);
  assert.match(clearance(config,3,36).reply,/Which opening/);
  assert.match(clearance(config,1,-36).reply,/Check/);
  assert.match(proposal({checkWidthInches:42,selectGate:1}).reply,/6 in narrower/);
});

test("provider answers cannot silently edit a design, preview proposals are explicit", () => {
  const result = proposal({settings:{depth:20},gateEdits:[{action:"remove"}],needsPerson:["more"],camera:"top"});
  assert.deepEqual(result.patch,{});
  assert.deepEqual(result.unclear,[]);
  assert.equal(result.camera,"top");
  assert.match(result.reply,/kept your drawing/);
  const trial = proposal({intent:"preview",settings:{ceiling:true},camera:"invalid",reply:"It costs $42."});
  assert.equal(trial.reply,null);
  assert.equal(trial.camera,undefined);
  assert.equal(trial.trial,true);
  assert.equal(trial.patch.ceiling,true);
  assert.equal(proposal({intent:"save"}),null);
});

test("the fallback does not turn fit or pricing questions into changes", () => {
  assert.deepEqual(localReading("Would my 12 by 8 trailer fit inside?",sketch).patch,{});
  assert.deepEqual(localQuestion("How much would this cost?",sketch).patch,{});
  assert.equal(localQuestion("Can I get a second gate?",sketch),null);
});
