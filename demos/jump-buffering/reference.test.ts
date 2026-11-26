import assert from "node:assert/strict";
import test from "node:test";
import { chance, forAll, int, real } from "../../proofs/property.ts";
import { type CutRule, DEFAULT_PARAMS, type Input, type Params, type State, initialState, step, stepWith } from "./reference.ts";

const DT = 1 / 60;
const FLOOR = 0;
const HIGH = 3;
const BUFFER_TICKS = Math.ceil(DEFAULT_PARAMS.bufferTime / DT);
const COYOTE_TICKS = Math.ceil(DEFAULT_PARAMS.coyoteTime / DT);
/** A height the body falls from within the default buffer. */
const NEAR = 0.1;

/** A body falling from `height` towards the floor. */
function falling(height: number, params: Params = DEFAULT_PARAMS): State {
  return { ...initialState(params, height), grounded: false, coyoteLeft: 0 };
}

const air = (over: Partial<Input> = {}): Input => ({ pressed: false, held: false, floor: FLOOR, ...over });

/** Runs the body until it lands, then ticks on with the button as `held` says, and returns the apex. */
function apexAfter(rule: CutRule, start: State, held: boolean, params: Params = DEFAULT_PARAMS): number {
  let s = start;
  let apex = FLOOR;
  let flying = false;
  for (let tick = 0; tick < 300; tick++) {
    s = stepWith(rule, s, air({ held }), params, DT);
    if (!flying && !s.grounded && s.vy > 0) flying = true;
    if (flying) apex = Math.max(apex, s.y);
    if (flying && s.grounded) break;
  }
  return apex;
}

/** The launch-story case: pressed in the air, released in the air, the jump fires on landing. */
function pressAndReleaseInTheAir(rule: CutRule, params: Params = DEFAULT_PARAMS): State {
  let s = falling(NEAR, params);
  s = stepWith(rule, s, air({ pressed: true, held: true }), params, DT);
  s = stepWith(rule, s, air({ released: true }), params, DT);
  return s;
}

/** The apex of a rise that starts at `speed`: what the discrete steps add up to. */
function arc(speed: number, params: Params = DEFAULT_PARAMS): number {
  let y = 0;
  for (let v = speed; v > 0; v -= params.gravity * DT) y += v * DT;
  return y;
}

test("press-before-landing-fires-on-landing", () => {
  let s = falling(NEAR);
  s = step(s, air({ pressed: true, held: true }), DEFAULT_PARAMS, DT);
  assert.ok(s.bufferLeft > 0);
  for (let tick = 0; tick < BUFFER_TICKS && !s.grounded; tick++) s = step(s, air({ held: true }), DEFAULT_PARAMS, DT);
  assert.equal(s.grounded, true);
  s = step(s, air({ held: true }), DEFAULT_PARAMS, DT);
  assert.ok(s.vy > 0);
  assert.equal(s.bufferLeft, 0);
});

test("kept-press-survives-landing-at-an-edge", () => {
  let s = step(falling(NEAR), air({ pressed: true, held: true }), DEFAULT_PARAMS, DT);
  while (!s.grounded) s = step(s, air({ held: true }), DEFAULT_PARAMS, DT);
  assert.ok(s.bufferLeft > 0);
  s = step(s, air({ held: true, floor: -HIGH }), DEFAULT_PARAMS, DT);
  assert.ok(s.vy > 0);
  assert.equal(s.bufferLeft, 0);
});

test("press-too-early-is-forgotten", () => {
  let s = falling(HIGH);
  s = step(s, air({ pressed: true, held: true }), DEFAULT_PARAMS, DT);
  for (let tick = 0; tick <= BUFFER_TICKS; tick++) s = step(s, air({ held: true }), DEFAULT_PARAMS, DT);
  assert.equal(s.bufferLeft, 0);
  while (!s.grounded) s = step(s, air({ held: true }), DEFAULT_PARAMS, DT);
  s = step(s, air({ held: true }), DEFAULT_PARAMS, DT);
  assert.equal(s.grounded, true);
  assert.equal(s.vy, 0);
});

test("buffered-press-held-reaches-full-height", () => {
  const start = stepWith("level-after-jump", falling(NEAR), air({ pressed: true, held: true }), DEFAULT_PARAMS, DT);
  const apex = apexAfter("level-after-jump", start, true);
  assert.ok(Math.abs(apex - arc(DEFAULT_PARAMS.jumpSpeed)) < 1e-9);
});

test("buffered-short-press-gives-short-jump", () => {
  const start = pressAndReleaseInTheAir("level-after-jump");
  const apex = apexAfter("level-after-jump", start, false);
  assert.ok(Math.abs(apex - arc(DEFAULT_PARAMS.cutSpeed)) < 1e-9);
});

test("naive-ordering-gives-a-short-press-the-full-height", () => {
  // The bug as code: a quick press in the air gets the full height under the naive order.
  const start = pressAndReleaseInTheAir("edge-before-jump");
  const apex = apexAfter("edge-before-jump", start, false);
  assert.ok(Math.abs(apex - arc(DEFAULT_PARAMS.jumpSpeed)) < 1e-9);
});

test("reordering-alone-does-not-fix-it", () => {
  const start = pressAndReleaseInTheAir("edge-after-jump");
  const apex = apexAfter("edge-after-jump", start, false);
  assert.ok(Math.abs(apex - arc(DEFAULT_PARAMS.jumpSpeed)) < 1e-9);
});

test("naive-ordering-still-cuts-a-late-release", () => {
  // Why "always" overstates it: a release that comes after take-off is seen by every rule.
  let s = stepWith("edge-before-jump", falling(NEAR), air({ pressed: true, held: true }), DEFAULT_PARAMS, DT);
  for (let tick = 0; tick < 30 && !(s.vy > DEFAULT_PARAMS.cutSpeed); tick++) s = stepWith("edge-before-jump", s, air({ held: true }), DEFAULT_PARAMS, DT);
  assert.ok(s.vy > DEFAULT_PARAMS.cutSpeed);
  s = stepWith("edge-before-jump", s, air({ released: true }), DEFAULT_PARAMS, DT);
  assert.ok(s.vy < DEFAULT_PARAMS.cutSpeed);
});

test("tap-on-the-take-off-tick-is-short-under-the-fix", () => {
  const tapped = step(initialState(DEFAULT_PARAMS), air({ pressed: true, released: true }), DEFAULT_PARAMS, DT);
  assert.ok(tapped.vy < DEFAULT_PARAMS.cutSpeed);
  const naive = stepWith("edge-before-jump", initialState(DEFAULT_PARAMS), air({ pressed: true, released: true }), DEFAULT_PARAMS, DT);
  assert.ok(naive.vy > DEFAULT_PARAMS.cutSpeed);
});

test("one-press-one-jump", () => {
  let s = falling(NEAR);
  let takeoffs = 0;
  for (let tick = 0; tick < 200; tick++) {
    const before = s.vy;
    s = step(s, air({ pressed: tick === 0, held: true }), DEFAULT_PARAMS, DT);
    if (s.vy > before && s.vy > 0) takeoffs++;
  }
  assert.equal(takeoffs, 1);
});

test("buffer-and-coyote-do-not-stack", () => {
  let s = initialState(DEFAULT_PARAMS, HIGH);
  s = step(s, { pressed: false, held: false, floor: HIGH }, DEFAULT_PARAMS, DT);
  s = step(s, air({ pressed: true, held: true }), DEFAULT_PARAMS, DT);
  assert.ok(s.vy > 0);
  assert.equal(s.coyoteLeft, 0);
  assert.equal(s.bufferLeft, 0);
  const again = step(s, air({ pressed: true, held: true }), DEFAULT_PARAMS, DT);
  assert.ok(again.vy < s.vy);
});

test("zero-buffer-turns-it-off", () => {
  const params = { ...DEFAULT_PARAMS, bufferTime: 0 };
  let s = falling(0.02, params);
  s = step(s, air({ pressed: true, held: true }), params, DT);
  assert.equal(s.bufferLeft, 0);
  s = step(s, air({ held: true }), params, DT);
  s = step(s, air({ held: true }), params, DT);
  assert.equal(s.vy, 0);
  assert.equal(s.grounded, true);
});

/** A random run under the fixed rule, with ledges to walk off. */
function randomRun(r: () => number, params: Params, ticks: number, visit: (before: State, input: Input, after: State) => void): void {
  let s = initialState(params, HIGH);
  let held = false;
  for (let tick = 0; tick < ticks; tick++) {
    const nowHeld = chance(r, held ? 0.7 : 0.25);
    const floor = s.grounded ? (chance(r, 0.1) ? FLOOR : s.y) : s.y >= HIGH && chance(r, 0.5) ? HIGH : FLOOR;
    const input: Input = { pressed: !held && nowHeld, released: held && !nowHeld, held: nowHeld, floor };
    const after = step(s, input, params, DT);
    visit(s, input, after);
    s = after;
    held = nowHeld;
  }
}

test("property: with the button up a rising jump is never faster than the cut", (t) => {
  forAll(t, 31, 500, (r) => {
    randomRun(r, DEFAULT_PARAMS, 240, (_, input, after) => {
      if (after.jumping && !input.held) assert.ok(after.vy <= DEFAULT_PARAMS.cutSpeed);
    });
  });
});

test("property: nothing fires outside its window", (t) => {
  forAll(t, 32, 500, (r) => {
    const params = { ...DEFAULT_PARAMS, bufferTime: int(r, 0, 12) * DT, coyoteTime: int(r, 0, 12) * DT };
    let sincePress = Infinity;
    let sinceGround = 0;
    randomRun(r, params, 240, (before, input, after) => {
      sincePress = input.pressed ? 0 : sincePress + 1;
      sinceGround = after.grounded || (before.grounded && input.floor >= before.y) ? 0 : sinceGround + 1;
      const fired = after.vy > before.vy && after.vy > 0;
      if (fired) {
        assert.ok(sincePress * DT <= params.bufferTime + 1e-9, `press ${sincePress} ticks old`);
        assert.ok(sinceGround * DT <= params.coyoteTime + 1e-9, `ground ${sinceGround} ticks old`);
      }
    });
  });
});

test("property: one airtime holds one take-off", (t) => {
  forAll(t, 33, 500, (r) => {
    let takeoffs = 0;
    randomRun(r, DEFAULT_PARAMS, 240, (before, _, after) => {
      if (after.grounded) takeoffs = 0;
      else if (after.vy > before.vy && after.vy > 0) takeoffs++;
      assert.ok(takeoffs <= 1);
    });
  });
});

test("property: the fix never lowers a jump held from take-off to the apex", (t) => {
  forAll(t, 34, 300, (r) => {
    const params = { ...DEFAULT_PARAMS, jumpSpeed: real(r, 8, 16), cutSpeed: real(r, 2, 6) };
    const height = real(r, 0.02, NEAR);
    const start = stepWith("level-after-jump", falling(height, params), air({ pressed: true, held: true }), params, DT);
    const fixed = apexAfter("level-after-jump", start, true, params);
    const naive = apexAfter("edge-before-jump", start, true, params);
    assert.ok(Math.abs(fixed - naive) < 1e-9);
  });
});

test("property: the fix agrees with the naive rule unless the button is up at take-off", (t) => {
  forAll(t, 35, 400, (r) => {
    let fixed = initialState(DEFAULT_PARAMS, FLOOR);
    let naive = fixed;
    let held = false;
    for (let tick = 0; tick < 200; tick++) {
      // Press and hold on the ground only, release once: a plain jump, no buffering.
      const pressed: boolean = !held && fixed.grounded && naive.grounded && chance(r, 0.2);
      const nowHeld: boolean = pressed || (held && chance(r, 0.85));
      const input: Input = { pressed, released: held && !nowHeld, held: nowHeld, floor: FLOOR };
      fixed = stepWith("level-after-jump", fixed, input, DEFAULT_PARAMS, DT);
      naive = stepWith("edge-before-jump", naive, input, DEFAULT_PARAMS, DT);
      assert.ok(Math.abs(fixed.y - naive.y) < 1e-9 && Math.abs(fixed.vy - naive.vy) < 1e-9);
      held = nowHeld;
    }
  });
});

test("property: the coyote window is usable up to its last tick", (t) => {
  forAll(t, 36, 200, (r) => {
    const late = int(r, 1, COYOTE_TICKS);
    let s = initialState(DEFAULT_PARAMS, HIGH);
    s = step(s, { pressed: false, held: false, floor: HIGH }, DEFAULT_PARAMS, DT);
    for (let tick = 1; tick < late; tick++) s = step(s, air(), DEFAULT_PARAMS, DT);
    s = step(s, air({ pressed: true, held: true }), DEFAULT_PARAMS, DT);
    assert.ok(s.vy > 0);
  });
});
