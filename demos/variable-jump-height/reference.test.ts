import assert from "node:assert/strict";
import test from "node:test";
import { chance, forAll, int, real } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, cutRise, initialState, step } from "./reference.ts";

const DT = 1 / 60;
const FLOOR = 0;
const idle: Input = { pressed: false, held: false, floor: FLOOR };

/** Presses on the first tick, keeps the button down for `hold` ticks, and returns the apex. */
function apexAfterHold(hold: number, params: Params = DEFAULT_PARAMS): number {
  let s = initialState(params);
  let apex = 0;
  for (let tick = 0; tick < 240; tick++) {
    const down = tick < hold;
    s = step(s, { pressed: tick === 0, held: down, floor: FLOOR }, params, DT);
    apex = Math.max(apex, s.y);
    if (tick > 0 && s.grounded) break;
  }
  return apex;
}

/** The apex of a rise that starts at `speed`: what the discrete steps add up to. */
function arc(speed: number, params: Params = DEFAULT_PARAMS): number {
  let y = 0;
  for (let v = speed; v > 0; v -= params.gravity * DT) y += v * DT;
  return y;
}

test("full-press-reaches-full-height", () => {
  assert.ok(Math.abs(apexAfterHold(240) - arc(DEFAULT_PARAMS.jumpSpeed)) < 1e-9);
});

test("tap-gives-short-jump", () => {
  const apex = apexAfterHold(0);
  assert.ok(Math.abs(apex - arc(DEFAULT_PARAMS.cutSpeed)) < 1e-9);
  assert.ok(apex < apexAfterHold(240) / 2);
});

test("release-mid-rise-cuts-once", () => {
  let s = initialState(DEFAULT_PARAMS);
  s = step(s, { pressed: true, held: true, floor: FLOOR }, DEFAULT_PARAMS, DT);
  s = step(s, { pressed: false, held: true, floor: FLOOR }, DEFAULT_PARAMS, DT);
  assert.ok(s.vy > DEFAULT_PARAMS.cutSpeed);
  const cut = step(s, idle, DEFAULT_PARAMS, DT);
  assert.ok(cut.vy < DEFAULT_PARAMS.cutSpeed);
  const after = step(cut, idle, DEFAULT_PARAMS, DT);
  assert.ok(Math.abs(cut.vy - after.vy - DEFAULT_PARAMS.gravity * DT) < 1e-9);
});

test("release-during-fall-changes-nothing", () => {
  const falling: State = { y: 3, vy: -5, grounded: false, jumping: true };
  const held = step(falling, { pressed: false, held: true, floor: FLOOR }, DEFAULT_PARAMS, DT);
  const released = step(falling, idle, DEFAULT_PARAMS, DT);
  assert.deepEqual(held, released);
});

test("upward-launch-is-not-cut", () => {
  const launched: State = { y: 1, vy: 18, grounded: false, jumping: false };
  const next = step(launched, idle, DEFAULT_PARAMS, DT);
  assert.ok(next.vy > DEFAULT_PARAMS.cutSpeed);
});

test("no-jump-in-the-air", () => {
  const air: State = { y: 2, vy: -1, grounded: false, jumping: false };
  const next = step(air, { pressed: true, held: true, floor: FLOOR }, DEFAULT_PARAMS, DT);
  assert.ok(next.vy < -1);
});

test("cut speed of zero ends the rise at once", () => {
  const params = { ...DEFAULT_PARAMS, cutSpeed: 0 };
  const s = step(initialState(params), { pressed: true, held: false, floor: FLOOR }, params, DT);
  assert.ok(s.vy <= 0);
});

test("property: the cut only ever lowers a speed", (t) => {
  forAll(t, 11, 2000, (r) => {
    const vy = real(r, -30, 30);
    const cut = cutRise(vy, chance(r), chance(r), { cutSpeed: real(r, 0, 20) });
    assert.ok(cut <= vy);
  });
});

test("property: a longer hold never jumps lower", (t) => {
  forAll(t, 12, 300, (r) => {
    const params = { ...DEFAULT_PARAMS, jumpSpeed: real(r, 6, 20), cutSpeed: real(r, 1, 5), gravity: real(r, 15, 60) };
    const shorter = int(r, 0, 40);
    const longer = shorter + int(r, 0, 40);
    assert.ok(apexAfterHold(longer, params) >= apexAfterHold(shorter, params) - 1e-9);
  });
});

test("property: a rising jump with the button up is never faster than the cut", (t) => {
  forAll(t, 13, 300, (r) => {
    let s = initialState(DEFAULT_PARAMS);
    for (let tick = 0; tick < 200; tick++) {
      const held = chance(r, 0.6);
      s = step(s, { pressed: chance(r, 0.2), held, floor: FLOOR }, DEFAULT_PARAMS, DT);
      if (s.jumping && !held) assert.ok(s.vy <= DEFAULT_PARAMS.cutSpeed);
    }
  });
});

test("property: the body never ends a tick below the floor or past the fall limit", (t) => {
  forAll(t, 14, 300, (r) => {
    let s = initialState(DEFAULT_PARAMS);
    for (let tick = 0; tick < 200; tick++) {
      const floor = chance(r, 0.1) ? real(r, -4, 0) : FLOOR;
      s = step(s, { pressed: chance(r, 0.3), held: chance(r), floor }, DEFAULT_PARAMS, real(r, 1 / 240, 1 / 20));
      assert.ok(s.y >= Math.min(floor, FLOOR) - 1e-9);
      assert.ok(s.vy >= -DEFAULT_PARAMS.maxFallSpeed);
    }
  });
});
