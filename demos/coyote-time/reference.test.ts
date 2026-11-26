import assert from "node:assert/strict";
import test from "node:test";
import { chance, forAll, int, real } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, step } from "./reference.ts";

const DT = 1 / 60;
const LEDGE = 5;
const PIT = 0;
/** The last tick after leaving the ground on which the default window is still open. */
const WINDOW = Math.ceil(DEFAULT_PARAMS.coyoteTime / DT);

/** Walks off the ledge and presses on the given tick after leaving, 1 being the first tick in the air. */
function walkOffThenPress(pressTick: number, params: Params = DEFAULT_PARAMS): { fired: boolean; state: State } {
  let s = initialState(params, LEDGE);
  s = step(s, { pressed: false, floor: LEDGE }, params, DT);
  for (let tick = 1; tick <= pressTick; tick++) {
    const vy = s.vy;
    s = step(s, { pressed: tick === pressTick, floor: PIT }, params, DT);
    if (tick === pressTick) return { fired: s.vy > vy && s.vy > 0, state: s };
  }
  return { fired: false, state: s };
}

test("jump-on-the-ground", () => {
  const s = step(initialState(DEFAULT_PARAMS), { pressed: true, floor: 0 }, DEFAULT_PARAMS, DT);
  assert.ok(s.vy > 0);
  assert.equal(s.grounded, false);
});

test("late-press-still-jumps", () => {
  assert.equal(walkOffThenPress(1).fired, true);
  assert.equal(walkOffThenPress(WINDOW).fired, true);
});

test("press-after-the-window-does-nothing", () => {
  assert.equal(walkOffThenPress(WINDOW + 1).fired, false);
});

test("a-jump-closes-the-window", () => {
  let s = step(initialState(DEFAULT_PARAMS), { pressed: true, floor: 0 }, DEFAULT_PARAMS, DT);
  assert.equal(s.coyoteLeft, 0);
  const before = s.vy;
  s = step(s, { pressed: true, floor: 0 }, DEFAULT_PARAMS, DT);
  assert.ok(s.vy < before);
});

test("coyote-jump-closes-the-window", () => {
  const { state } = walkOffThenPress(2);
  assert.equal(state.coyoteLeft, 0);
  const again = step(state, { pressed: true, floor: PIT }, DEFAULT_PARAMS, DT);
  assert.ok(again.vy < state.vy);
});

test("landing-refills-the-window", () => {
  const s = step({ y: 0.01, vy: -5, grounded: false, coyoteLeft: 0 }, { pressed: false, floor: 0 }, DEFAULT_PARAMS, DT);
  assert.equal(s.grounded, true);
  assert.equal(s.coyoteLeft, DEFAULT_PARAMS.coyoteTime);
});

test("landing-at-an-edge-keeps-the-extra-moment", () => {
  let s = step({ y: 0.01, vy: -5, grounded: false, coyoteLeft: 0 }, { pressed: false, floor: 0 }, DEFAULT_PARAMS, DT);
  assert.equal(s.grounded, true);
  s = step(s, { pressed: true, floor: -LEDGE }, DEFAULT_PARAMS, DT);
  assert.ok(s.vy > 0);
  assert.equal(s.coyoteLeft, 0);
});

test("zero-window-turns-it-off", () => {
  const params = { ...DEFAULT_PARAMS, coyoteTime: 0 };
  assert.equal(walkOffThenPress(1, params).fired, false);
});

test("a window that is a whole number of ticks is not one tick long by rounding", () => {
  // 0.1 is not exact in binary: without the epsilon the seventh tick would still fire at 60 Hz.
  const params = { ...DEFAULT_PARAMS, coyoteTime: 0.1 };
  assert.equal(walkOffThenPress(6, params).fired, true);
  assert.equal(walkOffThenPress(7, params).fired, false);
});

test("property: a jump fires only with the ground or the window open, and at most once per airtime", (t) => {
  forAll(t, 21, 400, (r) => {
    const params = { ...DEFAULT_PARAMS, coyoteTime: real(r, 0, 0.3) };
    let s = initialState(params, LEDGE);
    let airborne = 0;
    let jumps = 0;
    for (let tick = 0; tick < 240; tick++) {
      const floor = s.grounded && !chance(r, 0.1) ? s.y : PIT;
      const input: Input = { pressed: chance(r, 0.2), floor };
      const before = s;
      const next = step(s, input, params, DT);
      const fired = input.pressed && next.vy > before.vy && next.vy > 0;
      if (fired) {
        jumps++;
        assert.ok(before.grounded || (airborne - 1) * DT < params.coyoteTime + 1e-9, `fired ${airborne} ticks after leaving`);
        assert.equal(next.coyoteLeft, 0);
      }
      assert.ok(jumps <= 1 || before.grounded);
      if (next.grounded) {
        airborne = 0;
        jumps = 0;
      } else airborne++;
      s = next;
    }
  });
});

test("property: the timer stays within zero and the window", (t) => {
  forAll(t, 22, 400, (r) => {
    const params = { ...DEFAULT_PARAMS, coyoteTime: real(r, 0, 0.4) };
    let s = initialState(params);
    for (let tick = 0; tick < int(r, 20, 200); tick++) {
      s = step(s, { pressed: chance(r, 0.2), floor: chance(r, 0.7) ? 0 : -3 }, params, real(r, 1 / 240, 1 / 20));
      assert.ok(s.coyoteLeft >= 0 && s.coyoteLeft <= params.coyoteTime);
    }
  });
});
