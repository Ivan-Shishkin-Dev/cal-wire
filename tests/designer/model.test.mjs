import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { figure } from "../../src/scripts/designer/model.js";

const size = object => new THREE.Box3().setFromObject(object, true);

test("the person stands on the floor and is 6 ft tall", () => {
  const box = size(figure());
  assert.ok(Math.abs(box.min.y) < 0.005, `feet at ${box.min.y}`);
  assert.ok(Math.abs(box.max.y - 6) < 0.005, `head at ${box.max.y}`);
});

test("the person is a solid body, not a flat picture", () => {
  const person = figure();
  const box = size(person);
  assert.ok(box.max.z - box.min.z > 0.5, "has depth");
  let sprites = 0;
  person.traverse(part => { if (part.isSprite) sprites++; });
  assert.equal(sprites, 0);
});

test("the person can be drawn at another height", () => {
  const box = size(figure(5.5));
  assert.ok(Math.abs(box.min.y) < 0.005, `feet at ${box.min.y}`);
  assert.ok(Math.abs(box.max.y - 5.5) < 0.005, `head at ${box.max.y}`);
});
