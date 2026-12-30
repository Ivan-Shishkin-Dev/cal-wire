import assert from "node:assert/strict";
import test from "node:test";
import { createState, submitSentence, detailsText } from "../../src/scripts/designer/state.js";
import { DEFAULTS, gateList, drawable, applyPatch, check } from "../../src/scripts/designer/config.js";
import { restore } from "../../src/scripts/designer/profiles.js";
import { gateFacts } from "../../src/scripts/designer/access.js";
import { readAnswer } from "../../src/scripts/designer/assist.js";
import { floorOptions } from "../../src/scripts/designer/options.js";
import { quickReading, finishTurn } from "../../src/scripts/designer/turn.js";
import { viewContext, readHistory, designSettings } from "../../dev/design-assist.mjs";

function session(config = DEFAULTS) {
  let state = { ...createState(),config }, view = {activeGate:1};
  return {
    get config() { return state.config; },
    get state() { return state; },
    get view() { return view; },
    say(text, provider) {
      const said = submitSentence(state,text).sentences.at(-1);
      const instant = quickReading(text,state.config,view);
      if (provider) assert.equal(instant,null, "compound request should reach the provider");
      const reading = instant ?? (provider && readAnswer({ settings:{}, gateEdits:[], reply:"", needsPerson:[], ...provider },state.config,view));
      assert.ok(reading,"expected a reading for " + text);
      const r = finishTurn(state,said,reading,view);
      if (r.trial) view.original ??= state.config;
      if (r.changed) view.previous = state.config;
      state = r.state;
      view = {...view,activeGate:r.activeGate+1,gateFocused:r.gateFocused,options:r.options};
      return r;
    }
  };
}

test("replay a three-turn provider sketch, what-if and correction against the starting footprint", () => {
  const c = session();
  c.say("We're squeezing a tool crib against one warehouse wall, 12 feet across, 8 feet front to back, one 4 ft slider 2 ft in from the left. Leave the top open.",
    {intent:"edit",settings:{walls:3,width:12,depth:8,ceiling:false},gateEdits:[{action:"edit",wall:"front",type:"sliding",width:4,position:"left",feet:2}]});
  const front = gateList(c.config)[0];
  const preview = c.say("What if we bumped the depth out by half and gave it a matching entrance on the right-hand wall? Leave the original where it is.",
    {intent:"preview",settings:{depth:12},gateEdits:[{action:"add",wall:"right"}],reply:"That keeps the aisle width unchanged."});
  assert.equal(preview.trial,true);
  assert.equal(c.view.activeGate,2);
  assert.match(preview.lines.join(" "),/144 sq ft, 48 more/);
  assert.doesNotMatch(preview.lines.join(" "),/front wall/);
  assert.match(preview.lines.join(" "),/aisle width/);
  assert.equal(c.view.original.depth,8);
  const final = c.say("Actually leave the floor like the original but keep that new door and give it a lid. Make only the new one a three-foot swing.",
    {intent:"edit",settings:{depth:8,ceiling:true},gateEdits:[{action:"edit",target:2,type:"swing",width:3}]});
  assert.ok(final.trial);
  assert.equal(c.view.original.ceiling,false);
  assert.equal(c.config.ceiling,true);
  assert.deepEqual(gateList(c.config),[front,{gateWall:"right",gateWidth:3,gateOffset:0,gate:"swing"}]);
  assert.match(c.say("what changed?").lines.join(" "),/right wall.*|Added ceiling/);
  assert.deepEqual(c.config,drawable(c.config));
});

test("the dog cage follow-ups work locally including selecting, nudging and matching", () => {
  const c = session();
  c.say("12 x 10 x 8");
  c.say("sure les do cieling pannels");
  c.say("move the gate to the right side of the person");
  c.say("other side add another door");
  c.say("go ahead and add a second door on the other side");
  c.say("make it one foot wider");
  assert.equal(c.view.activeGate,2);
  assert.deepEqual(gateFacts(c.config).map(g=>[g.gateWidth,g.leftGap,g.rightGap]),[[3,0,9],[4,8,0]]);
  c.say("show me the first gate");
  c.say("move it 18 inches from the left corner");
  c.say("make both doors sliders");
  assert.deepEqual(gateFacts(c.config).map(g=>[g.gate,g.leftGap]),[["sliding",1.5],["sliding",8]]);
  assert.equal(c.config.ceiling,true);
});

test("area targets offer two actual layouts and respond to ordinal or fixed-axis choices", () => {
  for (const [text,expected] of [["first one",[10,15]],["keep the width",[10,15]],["the second one",[15,10]],["keep depth",[15,10]]]) {
    const c = session();
    const r = c.say("I need 150 square feet");
    assert.equal(r.changed,false);
    assert.deepEqual(r.options.map(o=>o.label),["10 ft × 15 ft","15 ft × 10 ft"]);
    assert.ok(c.say(text).trial);
    assert.deepEqual([c.config.width,c.config.depth],expected);
  }
  const c = session();
  c.say("I need at least 150 sq ft without going wider");
  assert.equal(c.config.depth,15);
  assert.equal(c.config.width,10);
  assert.equal(c.say("I need at least 110 sq ft").changed,false);
});

test("geometry options stay in range and avoid introducing an overhanging track", () => {
  assert.deepEqual(floorOptions({...DEFAULTS,walls:1},120),[]);
  assert.deepEqual(floorOptions(DEFAULTS,800),[]);
  const c = {...DEFAULTS,gate:"sliding",gateWidth:3};
  const options = floorOptions(c,80);
  assert.deepEqual(options.map(o=>o.patch),[{depth:8}]);
  for (const width of [5,7.5,12,30,60]) for (const depth of [5,11,45]) {
    const config = {...DEFAULTS,width,depth};
    for (const target of [15,48,100,192,361,720]) {
      for (const option of floorOptions(config,target)) {
        const next = applyPatch(config,option.patch);
        assert.ok(next.width*next.depth >= target - 1e-8);
        assert.deepEqual(next,drawable(next));
        assert.deepEqual(check(next),[]);
      }
    }
  }
});

test("offering a larger gate does not silently apply it, even on a saved profile", () => {
  const c = session();
  c.say("Add another gate on the opposite side");
  const fit = c.say("Would a 42-inch cart fit through the front gate?");
  assert.equal(fit.changed,false);
  assert.equal(fit.options[0].label,"Try 4 ft wide");
  assert.ok(c.say("sure").trial);
  assert.deepEqual(gateList(c.config).map(g=>g.gateWidth),[4,3]);
  const other = c.say("Would a 42-inch cart fit through the back door?");
  assert.equal(other.options.length,2);
  c.say(other.options[1].text);
  assert.equal(c.view.activeGate,1);
  const saved = restore(JSON.parse(JSON.stringify({state:c.state,chat:[]})));
  assert.doesNotMatch(detailsText(saved.state),/42-inch|show me/i);
  assert.match(detailsText(saved.state),/4 ft wide/);
});

test("a question cannot turn the customer's equipment dimensions into an edit", () => {
  const c = session();
  for (const text of ["Will my 12 by 8 trailer fit?", "Does a 48 inch cart have room?", "Can we make it a little wider but keep the first door?",
    "12 x 8 or 15 x 6?", "We need 12 by 8 but the forklift needs a 6 ft aisle", "How much more space could we get with a different layout?",
    "Don't put a 4 ft gate there", "Can I get a second gate?", "Add a gate on the right and make both 4 ft wide"]) {
    assert.equal(quickReading(text,c.config,c.view),null,text);
  }
  c.say("Can a 7 ft tall cabinet go inside?", {intent:"answer",settings:{height:7},needsPerson:["cabinet"],reply:"Changed it."});
  assert.deepEqual(c.config,DEFAULTS);
  assert.doesNotMatch(detailsText(c.state),/cabinet/);
});

test("explicit specifications, corrections and gate options are immediate", () => {
  const c = session();
  c.say("I need a 12x8 cage with a 4 ft sliding door and a roof");
  assert.deepEqual(c.config,{...DEFAULTS,width:12,depth:8,gate:"sliding",gateWidth:4,ceiling:true});
  c.say("Actually, 14 ft by 8 ft 6 in");
  assert.equal(c.config.depth,8.5);
  assert.equal(c.config.width,14);
  const choices = c.say("What gate types are available?").options;
  assert.equal(choices.length,2);
  assert.ok(c.say(choices[0].text).trial);
  assert.equal(c.config.gate,"swing");
  assert.equal(c.say("how tall is it?").changed,false);
});

test("the assistant sees the original brief and recent turns but no unrelated profile fields", () => {
  const history = Array.from({length:18},(_,i)=>({role:i%2 ? "assistant":"user",text:"turn " + i}));
  assert.deepEqual(readHistory(history).map(t=>t.content),[0,1,10,11,12,13,14,15,16,17].map(i=>"turn "+i));
  assert.deepEqual(readHistory([history[0]]),[]);
  const original = {...DEFAULTS, email:"sensitive", profile:"sensitive"};
  assert.deepEqual(designSettings(original),DEFAULTS);
  const view = viewContext({original,previous:original,activeGate:999,visibleWalls:["left","roof"],options:[{text:"Try 12 ft",name:"sensitive"}]},DEFAULTS);
  assert.equal(view.previous,undefined);
  assert.deepEqual(view.visibleWalls,["left"]);
  assert.equal(view.activeGate,1);
  assert.deepEqual(view.options,["Try 12 ft"]);
  assert.doesNotMatch(JSON.stringify(view),/sensitive/);
});

test("reload regenerates the customer's options and selected wall from validated settings", async () => {
  const {resumeFocus} = await import("../../src/scripts/designer/turn.js");
  const c = session();
  c.say("add another door");
  const question = "Would a 40 inch cart fit through the back gate?";
  const offer = c.say(question);
  const chat = [{kind:"you",lines:[question],sentence:2},{kind:"reply",lines:offer.lines,sentence:2}];
  const saved = restore({state:c.state,chat,focus:{wall:"back",gateFocused:true,offer:true,options:[{patch:{width:1200}}]}});
  const result = resumeFocus(saved);
  assert.equal(result.activeGate,1);
  assert.equal(result.gateFocused,true);
  assert.deepEqual(result.options,offer.options);
  assert.deepEqual(resumeFocus({...saved,focus:null}).options,[]);
});

test("manual and guided resizes preserve the same corner gaps as chat", async () => {
  const {revise} = await import("../../src/scripts/designer/guide.js");
  const {setControl} = await import("../../src/scripts/designer/state.js");
  const c = session();
  c.say("Move the gate 2 ft from the left corner");
  c.say("Add another gate on the other side");
  const start = c.state;
  const manual = setControl(start,"width","16 ft");
  const guided = revise(start.config,{width:16});
  c.say("Make the cage six feet wider");
  assert.deepEqual(manual.config,c.config);
  assert.deepEqual(guided,c.config);
  assert.equal(gateFacts(c.config)[1].rightGap,2);
  assert.equal(gateFacts(c.config)[0].leftGap,2);
  assert.equal(start.config.width,10);
});

test("the other option swaps footprints instead of combining both increases", () => {
  const c = session();
  c.say("We need 150 sq ft");
  c.say("first one");
  assert.deepEqual([c.config.width,c.config.depth],[10,15]);
  c.say("what about the other one?");
  assert.deepEqual([c.config.width,c.config.depth],[15,10]);
  c.say("try the other layout");
  assert.deepEqual([c.config.width,c.config.depth],[10,15]);
  assert.deepEqual(c.view.original,DEFAULTS);
});

test("ambiguous wall follow-ups retain add versus move and never replace an existing gate", () => {
  for (const command of ["add a matching gate on the opposite wall","move the gate to the back"]) {
    const c = session({...DEFAULTS,walls:3});
    const offer = c.say(command);
    assert.equal(offer.changed,false);
    assert.deepEqual(offer.options.map(o=>o.label),["Left wall","Right wall"]);
    const reply = c.say("right");
    assert.equal(reply.trial,true);
    assert.deepEqual(gateList(c.config).map(g=>g.gateWall),command.startsWith("add") ? ["front","right"] : ["right"]);
  }
  const c = session({...DEFAULTS,depth:4,gateWidth:4});
  assert.deepEqual(c.say("Add another gate on the front wall").options.map(o=>o.label),["Back wall"]);
});

test("named gate corrections, fallback deletes and wall changes preserve unrelated openings", async () => {
  const {localReading} = await import("../../src/scripts/designer/conversation.js");
  const c = session();
  c.say("Could you add the 2nd door?");
  c.say("make the first one a slider");
  c.say("move the second one 18 inches to the right");
  assert.equal(c.view.activeGate,2);
  assert.equal(gateList(c.config)[1].gateOffset,1.5);
  assert.equal(gateList(c.config)[0].gate,"sliding");
  for (const request of ["change to 3 walls", "make the right one a slider", "no, just the back one"])
    assert.deepEqual(localReading(request,c.config,c.view).patch,{});
  c.say("remove that door");
  assert.equal(gateList(c.config).length,1);
  assert.equal(c.config.gate,"sliding");
});

test("equipment, wall gaps and square footage are measurements, never edits or prices", async () => {
  const {localReading,priceQuestion} = await import("../../src/scripts/designer/conversation.js");
  const c = session();
  for (const text of ["my cart is 42 inches wide. will that fit?", "Would a 42 inch wide cart fit?", "My dolly is 42\" wide, will it fit?"]) {
    const r = c.say(text);
    assert.equal(r.changed,false);
    assert.match(r.lines[0], /6 in narrower/);
  }
  for (const text of ["how much room would that leave?", "how much of the wall is to the left of the gate?",
    "how much is this in square feet?", "I have a pickup 6 feet wide, would it fit in this cage?", "Would a 7 ft tall cabinet fit through the gate?"]) {
    assert.equal(priceQuestion(text),false);
    const r = quickReading(text,c.config,c.view) || localReading(text,c.config,c.view);
    assert.deepEqual(r.patch,{});
    assert.doesNotMatch(r.reply,/narrower|wider|dollars|quote/);
  }
  assert.match(c.say("How much of the wall is to the left of the gate?").lines[0],/3 ft 6 in/);
});

test("layout previews compare mesh wall length and preserve gates even when their wall would disappear", () => {
  const c = session();
  const p = c.say("What if we put it against a wall?");
  assert.ok(p.trial);
  assert.match(p.lines[0],/100 sq ft of floor space with 10 ft less wall/);
  assert.equal(c.config.walls,3);
  const d = session({...DEFAULTS,gateWall:"back"});
  assert.equal(d.say("What if we put it against a wall?").changed,false);
  assert.equal(d.config.gateWall,"back");
});

test("the final structured answer passes through the installed SDK schema without a network call", async () => {
  const {answerSchema} = await import("../../dev/design-assist.mjs");
  const {z} = await import("zod");
  const {zodOutputFormat} = await import("@anthropic-ai/sdk/helpers/zod");
  const schema = answerSchema(z);
  assert.ok(zodOutputFormat(schema).schema.properties.motion);
  const answer = schema.parse({
    intent:"answer",reply:"",gateEdits:[],needsPerson:[],camera:null,motion:"open",selectGate:1,checkWidthInches:null,
    settings:{system:null,weave:null,width:null,depth:null,height:null,walls:null,ceiling:null,finish:null,person:null},
  });
  assert.deepEqual(readAnswer(answer,DEFAULTS).motion,{action:"open",walls:["front"]});
  assert.equal(schema.safeParse({...answer,motion:"unrecognized"}).success,false);
});

test("an occupied corner offers both nearby walls without moving the wrong gate", () => {
  const c = session();
  c.say("Add another door on the right");
  const r = c.say("move the gate to the right side of the person");
  assert.equal(r.changed,false);
  assert.deepEqual(r.options.map(o=>o.alternateWall),["front","left"]);
  c.say("front");
  assert.equal(gateFacts(c.config)[0].leftGap,0);
  assert.equal(gateFacts(c.config)[1].gateWall,"right");
});

test("successive what-if edits compare floor area with the same original as the preview", () => {
  const c = session();
  c.say("I need 150 sq ft");
  c.say("keep the width");
  assert.match(c.say("make the cage 12 feet wide").lines[0], /180 sq ft, 80 more than the original/);
  assert.match(c.say("make the cage 10 feet wide").lines[0], /150 sq ft, 50 more than the original/);
  assert.match(c.say("make the cage 10 feet deep").lines[0], /back to the original 100 sq ft/);
});
