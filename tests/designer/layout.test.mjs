import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, check, drawable, gateList, gatePatch, WALLS, GATES, applyPatch } from "../../src/scripts/designer/config.js";
import { quickReading, finishTurn } from "../../src/scripts/designer/turn.js";
import { wallFrame, postExample, heightNote } from "../../src/scripts/designer/frame.js";
import { readLayout, layoutHash, wallSchedule } from "../../src/scripts/designer/layout.js";
import { createState, submitSentence } from "../../src/scripts/designer/state.js";
import { buildRequest } from "../../src/scripts/designer/send.js";
import { limits, revise } from "../../src/scripts/designer/guide.js";
import { restore } from "../../src/scripts/designer/profiles.js";

test("walkthrough heights agree in guided setup, chat, saved settings and actual drawing", () => {
  assert.deepEqual(limits(DEFAULTS,"height"),[7,20]);
  for (const [text,height] of [["height set to 15",15],["make it 15-foot tall",15],["what if we made it 20 ft high?",20]]) {
    const start = createState();
    const answer = quickReading(text,start.config,{gateFocused:true,activeGate:1});
    const result = finishTurn(start,{text},answer,{});
    assert.equal(!!result.trial,text.startsWith("what if"));
    const profile = restore({state:result.state,chat:[]});
    const config = revise(DEFAULTS,{height});
    assert.deepEqual(profile.state.config,config);
    assert.equal(drawable(config).height,height);
    assert.deepEqual(check(config),[]);
    assert.match(result.lines.join(" "),/confirm post sizes/);
  }
  const high = {...DEFAULTS,height:24};
  assert.match(heightNote(high),/Requested 24 ft.*drawing shows 20 ft/);
  assert.equal(layoutHash(high),"");
  assert.equal(wallSchedule(high).length,0);
});

test("post examples and parts questions stay separate from fabrication rules", () => {
  assert.deepEqual(postExample(8),[2,2]);
  assert.deepEqual(postExample(15),[2,4]);
  for (const h of [9,12,14.5,16,20]) assert.equal(postExample(h),null);
  assert.match(quickReading("What size are the posts?",{...DEFAULTS,height:15},{}).reply,/2 × 4 in/);
  assert.match(quickReading("What size are the posts?",{...DEFAULTS,height:20},{}).reply,/illustrative/);
  assert.match(quickReading("Can I get a parts list?",DEFAULTS,{}).reply,/Cal Wire confirms/);
});

test("wall rails, posts and mesh stay clear across heights and opening positions", () => {
  for (const length of [4,10,22,60]) for (const height of [7,8,12,14,15,20]) {
    for (const width of [3,Math.min(10,length-1)]) for (const move of [-1,-.4,0,.75,1]) {
      const f = wallFrame(length,height,{gateWidth:width,gateOffset:(length-width)/2*move});
      assert.equal(f.middle,height/2);
      assert.ok(f.posts.length <= 18);
      assert.ok(f.posts.every(x => x <= f.left || x >= f.right));
      assert.ok(f.spans.every(([a,b]) => a < b && (b <= f.left || a >= f.right)));
      assert.ok(f.rails.every(([a,b]) => f.middle > f.gateTop || b <= f.left || a >= f.right));
      assert.ok(Math.abs(f.spans.reduce((sum,[a,b])=>sum+b-a,width)-length)<1e-8);
    }
  }
  assert.deepEqual(wallFrame(22,15,null).rails,[[-11,11]]);
});

test("the spoken request keeps the original 10 ft opening and mirrors its position", () => {
  const start = {...DEFAULTS,width:22,height:15,gate:"double-sliding",gateOffset:2,gateWidth:10,ceiling:true};
  const text = "Let's make 2 gates with one being where it is and duplicate the other on the other side.";
  const config = applyPatch(start,quickReading(text,start,{}).patch);
  assert.deepEqual(gateList(config).map(g=>[g.gateWall,g.gate,g.gateWidth,g.gateOffset]),[
    ["front","double-sliding",10,2],["back","double-sliding",10,-2]]);
  assert.match(wallSchedule(config)[0].description,/8 ft left · 4 ft right/);
  assert.match(wallSchedule(config)[1].description,/4 ft left · 8 ft right/);
  assert.deepEqual(readLayout(layoutHash(config)),config);
});

test("round trips geometry only, across all systems, wall counts and gate combinations", () => {
  for (const [system,types] of Object.entries(GATES)) for (const walls of [1,2,3,4]) {
    for (const type of types) for (let count=0;count<=walls;count++) {
      const openings = WALLS[walls].slice(0,count).map((gateWall,i)=>({gateWall,gate:type,gateWidth:3+i/12,gateOffset:i/3}));
      const config = applyPatch(DEFAULTS,{system,walls,finish:"powder",width:22,height:20,ceiling:walls>1,...gatePatch(openings)});
      const link = layoutHash({...config,person:7,name:"Hidden",email:"sensitive",chat:["private"]});
      assert.ok(link && !/Hidden|sensitive|private/.test(link));
      assert.deepEqual(readLayout(link),config);
      assert.equal(wallSchedule(config).length,walls);
    }
  }
});

test("malformed links never load corrected or partial designs", () => {
  const hash = layoutHash(DEFAULTS);
  for (const bad of [hash.slice(0,-1),hash+"/front/swing/3/0",hash.replace("swing","illegal"),
    hash.replace("/4/","/1/")+"/back/swing/3/0",hash.replace("/8/","/21/"),hash+"9",hash+"/x",
    hash.replace("101","__proto__"),hash.replace("square","unknown"),hash.replace("/8/","/NaN/"),"#cw1/"+"1".repeat(501)])
    assert.equal(readLayout(bad),null);
});

test("quote carries the complete link and height review ahead of long notes under the Worker limit", () => {
  let state = {...createState(), config:{...DEFAULTS,height:15}};
  for(let i=0;i<20;i++) state=submitSentence(state,"I need lockers " + "a".repeat(280));
  const data = buildRequest({state,email:"test@example.com",titles:{"type-101":"Test"},origin:"https://example.com"});
  const text = data.get("details");
  assert.ok(text.replaceAll("\n","\r\n").length<=1400);
  assert.match(text,/confirm post sizes/);
  const url = new URL(text.match(/https:\/\/example.com\/design\/\S+/)[0]);
  assert.deepEqual(readLayout(url.hash),state.config);
});

test("a 24 ft request stays in the quote without claiming that it was drawn", () => {
  const state = createState();
  const text = "set height to 24";
  const result = finishTurn(state,{text},quickReading(text,state.config,{}),{});
  assert.deepEqual(result.lines,[heightNote(result.state.config)]);
  assert.match(quickReading("how tall is it?",result.state.config,{}).reply,/requested 24 ft.*shows 20 ft/);
  const form = buildRequest({state:result.state,titles:{"type-101":"Test"},origin:"https://example.com"});
  assert.match(form.get("details"),/24 ft high/);
  assert.doesNotMatch(form.get("details"),/#cw1/);
  const trial = quickReading("What happens when you go to 15-foot height?",state.config,{});
  assert.ok(trial.trial);
  assert.equal(trial.patch.height,15);
  assert.equal(quickReading("What happens when you go to 15-foot width?",state.config,{}),null);
});
