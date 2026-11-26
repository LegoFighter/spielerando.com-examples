import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULTS, type Point, type Point3, solveReach, solveReach3D } from "./code.ts";

const close = (actual: number, expected: number, within = 1e-6) => assert.ok(Math.abs(actual - expected) <= within, `${actual} is not ${expected}`);
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const gap3 = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const root = { x: 10, y: 20 };

function randomUnit(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 8) / 16777216;
  };
}

test("a reachable target is reached, and both bones keep their length", () => {
  const roll = randomUnit(1);
  for (let i = 0; i < 2000; i++) {
    const upper = 20 + roll() * 60;
    const lower = 20 + roll() * 60;
    const angle = roll() * 2 * Math.PI;
    const distance = Math.abs(upper - lower) + 0.01 + roll() * (upper + lower - Math.abs(upper - lower) - 0.02);
    const target = { x: root.x + distance * Math.cos(angle), y: root.y + distance * Math.sin(angle) };
    const limb = solveReach(root, target, upper, lower);
    assert.equal(limb.reached, true);
    close(limb.end.x, target.x);
    close(limb.end.y, target.y);
    close(gap(root, limb.joint), upper);
    close(gap(limb.joint, limb.end), lower);
  }
});

test("the angles rebuild the limb, for rotating sprites", () => {
  const limb = solveReach(root, { x: 60, y: 45 }, 40, 35);
  const joint = { x: root.x + 40 * Math.cos(limb.upperAngle), y: root.y + 40 * Math.sin(limb.upperAngle) };
  close(joint.x, limb.joint.x);
  close(joint.y, limb.joint.y);
  close(joint.x + 35 * Math.cos(limb.lowerAngle), limb.end.x);
  close(joint.y + 35 * Math.sin(limb.lowerAngle), limb.end.y);
});

test("a known triangle comes out right", () => {
  // Sides 3, 4 and 5: the joint is a right angle.
  const limb = solveReach({ x: 0, y: 0 }, { x: 5, y: 0 }, 3, 4);
  const toRoot = { x: -limb.joint.x, y: -limb.joint.y };
  const toEnd = { x: limb.end.x - limb.joint.x, y: limb.end.y - limb.joint.y };
  close(toRoot.x * toEnd.x + toRoot.y * toEnd.y, 0);
  close(limb.joint.x, 1.8);
  close(Math.abs(limb.joint.y), 2.4);
});

test("bend picks the side, and the two sides mirror each other", () => {
  const right = solveReach({ x: 0, y: 0 }, { x: 5, y: 0 }, 3, 4, { bend: 1 });
  const left = solveReach({ x: 0, y: 0 }, { x: 5, y: 0 }, 3, 4, { bend: -1 });
  assert.ok(right.joint.y > 0);
  assert.ok(left.joint.y < 0);
  close(right.joint.x, left.joint.x);
  close(right.joint.y, -left.joint.y);
  close(right.end.x, left.end.x);
});

test("the bend stays on the same side as the target moves around", () => {
  // The cross product of the two bones keeps its sign.
  for (let i = 0; i < 360; i += 5) {
    const angle = (i * Math.PI) / 180;
    const limb = solveReach({ x: 0, y: 0 }, { x: 50 * Math.cos(angle), y: 50 * Math.sin(angle) }, 40, 40);
    const a = limb.joint;
    const b = { x: limb.end.x - limb.joint.x, y: limb.end.y - limb.joint.y };
    assert.ok(a.x * b.y - a.y * b.x < 0, String(i));
  }
});

test("a target out of reach makes the limb point straight at it", () => {
  const limb = solveReach({ x: 0, y: 0 }, { x: 300, y: 400 }, 30, 20);
  assert.equal(limb.reached, false);
  close(gap({ x: 0, y: 0 }, limb.end), 50);
  close(limb.end.x / limb.end.y, 3 / 4);
  close(limb.joint.x, 18);
  close(limb.joint.y, 24);
});

test("a target closer than the limb can fold keeps the bones whole", () => {
  const limb = solveReach({ x: 0, y: 0 }, { x: 2, y: 0 }, 30, 20);
  assert.equal(limb.reached, false);
  close(gap({ x: 0, y: 0 }, limb.joint), 30);
  close(gap(limb.joint, limb.end), 20);
  close(gap({ x: 0, y: 0 }, limb.end), 10);
});

test("a target on the root itself gives no broken numbers", () => {
  const even = solveReach({ x: 0, y: 0 }, { x: 0, y: 0 }, 25, 25);
  close(gap({ x: 0, y: 0 }, even.joint), 25);
  close(gap(even.joint, even.end), 25);
  for (const value of [even.joint.x, even.joint.y, even.end.x, even.upperAngle, even.lowerAngle]) assert.ok(Number.isFinite(value));
  assert.ok(Number.isFinite(solveReach({ x: 0, y: 0 }, { x: 0, y: 0 }, 30, 20).joint.x));
});

test("softness eases the last stretch instead of popping", () => {
  const settings = { softness: 10 };
  const reachAt = (distance: number) => gap({ x: 0, y: 0 }, solveReach({ x: 0, y: 0 }, { x: distance, y: 0 }, 50, 50, settings).end);
  // Well short of the soft zone nothing changes.
  close(reachAt(60), 60);
  // It never goes past the full length, and keeps rising towards it.
  let last = 0;
  for (let d = 85; d < 200; d += 1) {
    const reach = reachAt(d);
    assert.ok(reach >= last - 1e-9 && reach <= 100);
    last = reach;
  }
  assert.ok(last > 99.99);
  // The speed of the joint stays calm near the end, where a hard limb would jump.
  const jointY = (distance: number, softness: number) => solveReach({ x: 0, y: 0 }, { x: distance, y: 0 }, 50, 50, { softness }).joint.y;
  const hardJump = Math.abs(jointY(99.9, 0) - jointY(100, 0));
  const softJump = Math.abs(jointY(99.9, 10) - jointY(100, 10));
  assert.ok(softJump < hardJump / 5, `${softJump} ${hardJump}`);
  assert.equal(DEFAULTS.softness, 0);
});

test("the soft zone starts exactly where it says", () => {
  const limb = (distance: number) => gap({ x: 0, y: 0 }, solveReach({ x: 0, y: 0 }, { x: distance, y: 0 }, 50, 50, { softness: 10 }).end);
  close(limb(90), 90);
  assert.ok(limb(95) < 95);
});

test("a bone of no length is refused", () => {
  assert.throws(() => solveReach(root, root, 0, 5), /length above 0/);
  assert.throws(() => solveReach3D({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, 5, -1), /length above 0/);
});

test("in 3D the target is reached and the bones keep their length", () => {
  const roll = randomUnit(2);
  const shoulder = { x: 1, y: 2, z: 3 };
  for (let i = 0; i < 2000; i++) {
    const upper = 1 + roll() * 3;
    const lower = 1 + roll() * 3;
    const direction = { x: roll() - 0.5, y: roll() - 0.5, z: roll() - 0.5 };
    const size = Math.hypot(direction.x, direction.y, direction.z);
    const distance = Math.abs(upper - lower) + 0.01 + roll() * (upper + lower - Math.abs(upper - lower) - 0.02);
    const target = { x: shoulder.x + (direction.x / size) * distance, y: shoulder.y + (direction.y / size) * distance, z: shoulder.z + (direction.z / size) * distance };
    const pole = { x: roll() * 10, y: roll() * 10, z: roll() * 10 };
    const arm = solveReach3D(shoulder, target, pole, upper, lower);
    assert.equal(arm.reached, true);
    close(arm.end.x, target.x);
    close(arm.end.z, target.z);
    close(gap3(shoulder, arm.joint), upper);
    close(gap3(arm.joint, arm.end), lower);
  }
});

test("in 3D the joint leans towards the pole, and moving the pole moves it", () => {
  const origin = { x: 0, y: 0, z: 0 };
  const hand = { x: 3, y: 0, z: 0 };
  const up = solveReach3D(origin, hand, { x: 0, y: 5, z: 0 }, 2, 2);
  const back = solveReach3D(origin, hand, { x: 0, y: 0, z: -5 }, 2, 2);
  assert.ok(up.joint.y > 1);
  close(up.joint.z, 0);
  assert.ok(back.joint.z < -1);
  close(back.joint.y, 0);
});

test("in 3D the hard cases give no broken numbers", () => {
  const origin = { x: 0, y: 0, z: 0 };
  const far = solveReach3D(origin, { x: 0, y: 100, z: 0 }, { x: 1, y: 0, z: 0 }, 3, 2);
  assert.equal(far.reached, false);
  close(far.end.y, 5);
  close(far.joint.y, 3);
  // A pole right on the line to the target tells it nothing, so another side is chosen.
  const line = solveReach3D(origin, { x: 3, y: 0, z: 0 }, { x: 9, y: 0, z: 0 }, 2, 2);
  close(gap3(origin, line.joint), 2);
  close(gap3(line.joint, line.end), 2);
  const onRoot = solveReach3D(origin, origin, origin, 2, 2);
  assert.ok(Number.isFinite(onRoot.joint.x + onRoot.joint.y + onRoot.joint.z));
});
