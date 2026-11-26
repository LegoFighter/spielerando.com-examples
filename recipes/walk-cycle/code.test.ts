import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULTS, type Support, type WalkSample, advance, checkWalk, footAt, framePhases, supportAt, walkPose } from "./code.ts";

const close = (actual: number, expected: number, within = 1e-9) => assert.ok(Math.abs(actual - expected) <= within, `${actual} is not ${expected}`);
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const phases = Array.from({ length: 2000 }, (_, i) => i / 2000);

test("the phase follows the distance: one stride is one full cycle, and it wraps both ways", () => {
  assert.equal(DEFAULTS.stride, 16);
  close(advance(0, 4), 0.25);
  close(advance(0.9, 4), 0.15);
  close(advance(0.25, 16), 0.25);
  close(advance(0.1, -4), 0.85);
  close(advance(0, 5, { stride: 20 }), 0.25);
  assert.equal(advance(0.3, 0), 0.3);
});

test("a foot on the ground goes from in front of the hip to behind it, then swings forward in the air", () => {
  // with the defaults a foot is on the ground for 0.6 of the cycle and reaches 4.8 pixels each way
  const reach = (DEFAULTS.groundShare * DEFAULTS.stride) / 2;
  close(reach, 4.8);
  assert.deepEqual(footAt(0, "left"), { x: reach, height: 0, onGround: true });
  close(footAt(0.3, "left").x, 0);
  close(footAt(0.6 - 1e-12, "left").x, -reach, 1e-9);
  assert.equal(footAt(0.6, "left").onGround, false);
  close(footAt(0.6, "left").height, 0);
  close(footAt(0.8, "left").x, 0);
  close(footAt(0.8, "left").height, DEFAULTS.stepHeight);
  for (const p of phases) {
    const foot = footAt(p, "left");
    assert.ok(foot.height >= 0 && foot.height <= DEFAULTS.stepHeight + 1e-12, `height at ${p}`);
    assert.ok(Math.abs(foot.x) <= reach + 1e-12, `reach at ${p}`);
    assert.equal(foot.onGround, foot.height === 0 && p < 0.6, `on the ground at ${p}`);
  }
});

test("a foot never jumps: its path is one closed curve, and the right foot is the left half a cycle later", () => {
  for (const settings of [{}, { groundShare: 0.4 }, { groundShare: 0.5, stride: 30, stepHeight: 6 }]) {
    for (let i = 0; i < phases.length; i++) {
      const a = footAt(phases[i], "left", settings);
      const b = footAt(phases[(i + 1) % phases.length], "left", settings);
      assert.ok(Math.abs(a.x - b.x) < 0.05 && Math.abs(a.height - b.height) < 0.05, `from ${phases[i]}`);
      assert.deepEqual(footAt(phases[i], "right", settings), footAt(phases[i] + 0.5, "left", settings));
    }
  }
  assert.deepEqual(footAt(1.25, "left"), footAt(0.25, "left"));
  assert.deepEqual(footAt(-0.75, "left"), footAt(0.25, "left"));
});

/** A walk as a game would record it: the figure moves, and the phase follows the distance. */
function record(speeds: number[], settings = {}, facing = 1): WalkSample[] {
  let x = 100;
  let phase = 0.37;
  const samples: WalkSample[] = [{ x, phase, facing }];
  for (const speed of speeds) {
    x += speed * facing;
    phase = advance(phase, speed, settings);
    samples.push({ x, phase, facing });
  }
  return samples;
}

test("driven by distance, a foot on the ground does not move: at any speed, stopping, and backward", () => {
  const next = random(11);
  // speeds in pixels a frame: steady, slowing to a stop, standing, speeding up, backward, and at random
  const speeds = [
    ...Array.from({ length: 120 }, () => 1),
    ...Array.from({ length: 60 }, (_, i) => 1 - i / 60),
    ...Array.from({ length: 30 }, () => 0),
    ...Array.from({ length: 60 }, (_, i) => i / 20),
    ...Array.from({ length: 80 }, () => -0.7),
    ...Array.from({ length: 400 }, () => next() * 4 - 1),
  ];
  for (const settings of [{}, { groundShare: 0.4 }, { groundShare: 0.5 }, { stride: 40, groundShare: 0.7 }]) {
    for (const facing of [1, -1]) {
      const report = checkWalk(record(speeds, settings, facing), settings);
      assert.equal(report.ok, true, report.text);
      assert.ok(report.worstSlide < 1e-9, `the worst was ${report.worstSlide}`);
      assert.equal(report.text, "Checked 751 frames. No foot slides.");
    }
  }
});

test("planted: a cycle driven by the clock slides as soon as the speed does not match it", () => {
  // 60 frames a second, a cycle every half second, so the phase gains 1/30 a frame whatever the speed
  const byClock = (speed: number) => Array.from({ length: 121 }, (_, i) => ({ x: i * speed, phase: (i / 30) % 1 }));
  // 16 pixels a cycle and 30 frames a cycle: only 16/30 of a pixel a frame keeps the feet still
  const matched = checkWalk(byClock(16 / 30));
  assert.equal(matched.ok, true, matched.text);
  // at one pixel a frame the figure outruns its feet by 1 - 16/30 = 0.47 pixels every frame
  const fast = checkWalk(byClock(1));
  assert.equal(fast.ok, false);
  close(fast.worstSlide, 1 - 16 / 30, 1e-9);
  // in a walk some foot is on the ground from every frame to the next, so every one of the 120 steps slides
  assert.match(fast.text, /^Checked 121 frames\. A foot on the ground moves in 120 of them\. The worst is frame \d+: the (left|right) foot stands on the ground and moves 0\.47 pixels/);
  // standing still while the cycle keeps playing: the feet moonwalk by 0.53 pixels a frame
  const still = checkWalk(byClock(0));
  close(still.worstSlide, 16 / 30, 1e-9);
  assert.match(still.text, /moves 0\.53 pixels/);
  // walking backward while the cycle plays forward: the feet slide by the sum of both, 1.53 pixels a frame
  const moonwalk = checkWalk(byClock(-1));
  close(moonwalk.worstSlide, 1 + 16 / 30, 1e-9);
  assert.match(moonwalk.text, /moves 1\.53 pixels/);
  // a little slide can be allowed
  assert.equal(checkWalk(byClock(1), { slideTolerance: 0.5 }).ok, true);
});

test("a step taken between two frames is not called a slide", () => {
  // a fast figure: 13 pixels a frame is most of a cycle, so a foot lands in a new place each frame
  const report = checkWalk(record(Array.from({ length: 50 }, () => 13)));
  assert.equal(report.ok, true, report.text);
});

/** The moves between "which feet carry the figure" that a cycle may make. */
const MOVES: [Support, Support][] = [
  ["both", "left"], ["left", "both"], ["both", "right"], ["right", "both"],
  ["left", "none"], ["none", "right"], ["right", "none"], ["none", "left"],
  ["left", "right"], ["right", "left"],
];

test("which feet carry the figure follows the cycle: a walk has both down, a run has both in the air", () => {
  const order = (settings: object, backward = false) => {
    const seen: Support[] = [];
    const list = backward ? [...phases].reverse() : phases;
    for (const p of list) {
      const now = supportAt(p, settings);
      if (seen[seen.length - 1] !== now) seen.push(now);
    }
    return seen;
  };
  assert.deepEqual(order({}), ["both", "left", "both", "right"]);
  assert.deepEqual(order({ groundShare: 0.4 }), ["left", "none", "right", "none"]);
  assert.deepEqual(order({ groundShare: 0.5 }), ["left", "right"]);
  assert.deepEqual(order({}, true), ["right", "both", "left", "both"]);
  // every change, at every ground share and both ways round, is one of the moves listed
  for (let share = 0.05; share < 1; share += 0.05) {
    for (const backward of [false, true]) {
      const seen = order({ groundShare: share }, backward);
      seen.forEach((now, i) => {
        const before = seen[(i + seen.length - 1) % seen.length];
        assert.ok(MOVES.some(([a, b]) => a === before && b === now), `${before} to ${now} at ground share ${share}`);
      });
    }
  }
});

test("the body is highest over a standing foot, and the arms swing against the legs", () => {
  close(DEFAULTS.bob, 1);
  for (const p of phases) {
    const pose = walkPose(p);
    assert.ok(Math.abs(pose.bob) <= DEFAULTS.bob + 1e-12);
    assert.ok(Math.abs(pose.armSwing) <= DEFAULTS.armSwing + 1e-12);
    assert.deepEqual(pose.left, footAt(p, "left"));
    assert.deepEqual(pose.right, footAt(p, "right"));
    close(walkPose(p + 0.5).bob, pose.bob, 1e-9);
    close(walkPose(p + 0.5).armSwing, -pose.armSwing, 1e-9);
  }
  // the left foot is under the hip at 0.3, the right at 0.8: the body is at its highest there
  close(footAt(0.3, "left").x, 0);
  close(walkPose(0.3).bob, 1);
  close(walkPose(0.8).bob, 1);
  close(walkPose(0.05).bob, -1);
  // the left foot comes down in front at 0: the left arm is all the way back, and forward half a cycle later
  close(walkPose(0).armSwing, -DEFAULTS.armSwing);
  close(walkPose(0.5).armSwing, DEFAULTS.armSwing);
  assert.deepEqual(walkPose(1.25), walkPose(0.25));
});

test("evenly spaced frames make a loop: one more step after the last frame is the first frame again", () => {
  assert.deepEqual(framePhases(4), [0, 0.25, 0.5, 0.75]);
  for (const frames of [2, 4, 6, 8, 12]) {
    const list = framePhases(frames);
    assert.equal(list.length, frames);
    const after = walkPose(list[frames - 1] + 1 / frames);
    const first = walkPose(list[0]);
    for (const foot of ["left", "right"] as const) {
      close(after[foot].x, first[foot].x);
      close(after[foot].height, first[foot].height);
      assert.equal(after[foot].onGround, first[foot].onGround);
    }
    close(after.bob, first.bob);
    close(after.armSwing, first.armSwing);
    // and the frames are evenly spaced, so the loop plays at one pace
    for (let i = 1; i < frames; i++) close(list[i] - list[i - 1], 1 / frames);
  }
  for (const bad of [1, 0, 2.5]) assert.throws(() => framePhases(bad), /whole number of frames, at least 2/);
});

test("settings that make no walk are refused", () => {
  for (const stride of [0, -5, Number.NaN]) assert.throws(() => advance(0, 1, { stride }), /stride has to be more than 0/);
  for (const groundShare of [0, 1, 1.2, -0.1]) assert.throws(() => walkPose(0, { groundShare }), /ground share has to be between 0 and 1/);
});
