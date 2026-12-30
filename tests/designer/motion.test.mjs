import assert from "node:assert/strict";
import test from "node:test";
import { leafPose, motionReading, trackOption } from "../../src/scripts/designer/motion.js";
import { DEFAULTS, gateList, GATES, applyPatch } from "../../src/scripts/designer/config.js";
import { instantReading } from "../../src/scripts/designer/explore.js";
import { travelNote } from "../../src/scripts/designer/placement.js";
import { readAnswer } from "../../src/scripts/designer/assist.js";

const pair = applyPatch(DEFAULTS,instantReading("add another door on the opposite side",DEFAULTS).patch);

test("actual hinge pivots are fixed and both leaves swing outward", () => {
  for (const gate of ["swing","double-swing"]) {
    const door = {gate,gateOffset:1,gateWidth:4};
    const double = gate === "double-swing";
    for (const i of double ? [0,1] : [0]) {
      const start = leafPose(door,i,0);
      const end = leafPose(door,i,1);
      assert.equal(start.x,i ? 3 : -1);
      assert.equal(start.x,end.x);
      assert.equal(start.x + Math.cos(start.yaw)*(double ? 2 : 4),double ? 1 : 3);
      assert.equal(-Math.sin(end.yaw),1);
    }
  }
});

test("sliders travel by their panel width along the track toward available space", () => {
  const g = {gate:"sliding",gateOffset:-2,gateWidth:4};
  assert.equal(leafPose(g,0,1).x,0);
  assert.equal(leafPose({...g,gateOffset:2},0,1).x,-4);
  const double = {...g,gate:"double-sliding",gateOffset:0};
  assert.equal(leafPose(double,0,1).x,-4);
  assert.equal(leafPose(double,1,1).x,4);
});

test("gate demonstrations have no design patch and never treat an unknown wall as all", () => {
  for (const [text,walls] of [["Show me how both doors open",["front","back"]],["Open the back gate",["back"]],["close both gates",["front","back"]],["Show me how the first gate opens",["front"]]]) {
    const reading = instantReading(text,pair);
    assert.deepEqual(reading.motion.walls,walls);
    assert.deepEqual(reading.patch,{});
    assert.equal(reading.informational,true);
  }
  assert.equal(instantReading("Open the right gate",pair).motion,undefined);
  assert.equal(instantReading("open the top",pair),null);
  assert.equal(instantReading("open both doors and add a roof",pair),null);
  assert.equal(motionReading({...DEFAULTS,gate:"none"},"open",1).motion,undefined);
});

test("the assistant can request a demonstration without changing the design", () => {
  const ask = { settings:{},reply:"",needsPerson:[],gateEdits:[],intent:"answer",motion:"open",selectGate:0 };
  const result = readAnswer(ask,pair);
  assert.deepEqual(result.motion,{action:"open",walls:["front","back"]});
  assert.deepEqual(result.patch,{});
  assert.equal(readAnswer({...ask,motion:"install"},pair).motion,undefined);
});

test("a blocked track gets a reversible, geometrically valid alternative", () => {
  for (const gate of GATES["type-101"].filter(t=>t.includes("sliding"))) {
    for (const width of [5,8,9,10,12,14,20]) for (const gateWidth of [3,4,5,6,8]) {
      if (gateWidth > width-1) continue;
      for (const sign of [-1,0,1]) {
        const gateOffset = sign*(width-gateWidth)/2;
        const config = {...DEFAULTS,gate,width,gateWidth,gateOffset};
        const result = instantReading("Open the gate",config);
        if (!travelNote(config)) {
          assert.equal(trackOption(config,1),null);
          assert.ok(result.motion);
          continue;
        }
        assert.equal(result.motion,undefined);
        assert.deepEqual(result.patch,{});
        const choice = instantReading(result.options[0].text,config,{options:result.options});
        assert.equal(choice.trial,true);
        const next = applyPatch(config,choice.patch);
        assert.equal(travelNote(next),"");
        assert.equal(gateList(next)[0].gateWidth,gateWidth);
      }
    }
  }
});
