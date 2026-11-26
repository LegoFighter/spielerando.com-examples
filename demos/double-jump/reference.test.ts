import assert from "node:assert/strict";
import test from "node:test";
import { chance, forAll, int, real } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, step } from "./reference.ts";

const DT = 1 / 60;
const FLOOR = 0;
const air = (pressed = false): Input => ({ pressed, floor: FLOOR });

function inTheAir(over: Partial<State> = {}, params: Params = DEFAULT_PARAMS): State {
  return { y: 3, vy: -2, grounded: false, airJumpsLeft: params.airJumps, ...over };
}

test("ground-jump-does-not-spend-an-air-jump", () => {
  const s = step(initialState(DEFAULT_PARAMS), air(true), DEFAULT_PARAMS, DT);
  assert.equal(s.airJumpsLeft, DEFAULT_PARAMS.airJumps);
  assert.ok(s.vy > 0);
});

test("press-in-the-air-jumps-again", () => {
  const s = step(inTheAir(), air(true), DEFAULT_PARAMS, DT);
  assert.ok(s.vy > 0);
  assert.equal(s.airJumpsLeft, 0);
});

test("no-air-jumps-left-does-nothing", () => {
  const before = inTheAir({ airJumpsLeft: 0 });
  const s = step(before, air(true), DEFAULT_PARAMS, DT);
  assert.ok(s.vy < before.vy);
});

test("air-jump-sets-the-speed-it-does-not-add", () => {
  const falling = step(inTheAir({ vy: -15 }), air(true), DEFAULT_PARAMS, DT);
  const rising = step(inTheAir({ vy: 9 }), air(true), DEFAULT_PARAMS, DT);
  assert.equal(falling.vy, rising.vy);
});

test("landing-refills-air-jumps", () => {
  const landed = step(inTheAir({ y: 0.01, vy: -5, airJumpsLeft: 0 }), air(), DEFAULT_PARAMS, DT);
  assert.equal(landed.grounded, true);
  assert.equal(landed.airJumpsLeft, DEFAULT_PARAMS.airJumps);
});

test("walking-off-a-ledge-keeps-the-air-jump", () => {
  let s = initialState(DEFAULT_PARAMS, 5);
  s = step(s, { pressed: false, floor: FLOOR }, DEFAULT_PARAMS, DT);
  assert.equal(s.grounded, false);
  assert.equal(s.airJumpsLeft, DEFAULT_PARAMS.airJumps);
});

test("zero-air-jumps-turns-it-off", () => {
  const params = { ...DEFAULT_PARAMS, airJumps: 0 };
  const before = inTheAir({}, params);
  const s = step(before, air(true), params, DT);
  assert.ok(s.vy < before.vy);
});

test("property: an airtime never holds more jumps than allowed", (t) => {
  forAll(t, 41, 500, (r) => {
    const params = { ...DEFAULT_PARAMS, airJumps: int(r, 0, 4) };
    let s = initialState(params);
    let spent = 0;
    for (let tick = 0; tick < 240; tick++) {
      const input = air(chance(r, 0.3));
      const before = s;
      s = step(s, input, params, DT);
      if (!before.grounded && !s.grounded && input.pressed && s.vy > before.vy) spent++;
      assert.ok(spent <= params.airJumps, `spent ${spent} of ${params.airJumps}`);
      assert.ok(s.airJumpsLeft >= 0 && s.airJumpsLeft <= params.airJumps);
      if (s.grounded) spent = 0;
    }
  });
});

test("property: no burst of presses rises faster than one air jump", (t) => {
  forAll(t, 42, 500, (r) => {
    const params = { ...DEFAULT_PARAMS, airJumps: int(r, 1, 5), airJumpSpeed: real(r, 4, 16), jumpSpeed: real(r, 6, 16) };
    let s = initialState(params);
    for (let tick = 0; tick < 120; tick++) {
      s = step(s, air(chance(r, 0.8)), params, real(r, 1 / 240, 1 / 30));
      assert.ok(s.vy <= Math.max(params.jumpSpeed, params.airJumpSpeed));
    }
  });
});

test("property: the air jump's lift does not depend on the speed before it", (t) => {
  forAll(t, 43, 500, (r) => {
    const a = step(inTheAir({ vy: real(r, -20, 20) }), air(true), DEFAULT_PARAMS, DT);
    const b = step(inTheAir({ vy: real(r, -20, 20) }), air(true), DEFAULT_PARAMS, DT);
    assert.equal(a.vy, b.vy);
  });
});
