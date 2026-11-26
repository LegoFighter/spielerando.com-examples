import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, launchSpeed, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const none = { pressed: false, held: false, cancel: false, floor: 0 };
const press: Input = { ...none, pressed: true, held: true };
const hold: Input = { ...none, held: true };
const letGo: Input = { ...none };

function close(actual: number, expected: number, message?: string): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, message ?? `${actual} is not ${expected}`);
}

/** Press, hold for `seconds`, let go. Returns the state on the tick of the launch. */
function chargeAndRelease(seconds: number, dt = DT, params: Params = P): State {
  let s = step(initialState(params), press, params, dt);
  const ticks = Math.round(seconds / dt);
  for (let i = 0; i < ticks; i++) s = step(s, hold, params, dt);
  return step(s, letGo, params, dt);
}

/** The speed a launch set, before gravity took its first tick off it. */
const launchedWith = (s: State, params: Params = P, dt = DT) => s.vy + params.gravity * dt;

test("tap-gives-the-smallest-jump", () => {
  const s = step(initialState(P), { ...none, pressed: true, held: false }, P, DT);
  assert.equal(s.grounded, false);
  close(launchedWith(s), P.minJumpSpeed);
});

test("longer-hold-gives-a-stronger-jump", () => {
  const short = chargeAndRelease(0.2);
  const long = chargeAndRelease(0.4);
  assert.ok(launchedWith(short) > P.minJumpSpeed);
  assert.ok(launchedWith(long) > launchedWith(short));
  close(launchedWith(long), launchSpeed(0.4, P));
});

test("full-charge-gives-the-biggest-jump", () => {
  const s = chargeAndRelease(P.chargeTime);
  close(launchedWith(s), P.maxJumpSpeed);
});

test("holding-longer-than-full-adds-nothing", () => {
  const s = chargeAndRelease(5);
  close(launchedWith(s), P.maxJumpSpeed);
});

test("holding-does-not-launch-by-itself", () => {
  let s = step(initialState(P), press, P, DT);
  for (let i = 0; i < 300; i++) s = step(s, hold, P, DT);
  assert.equal(s.grounded, true);
  assert.equal(s.y, 0);
  assert.equal(s.full, true);
});

test("leaving-the-ground-loses-the-charge", () => {
  let s = step(initialState(P, 0), press, P, DT);
  for (let i = 0; i < 20; i++) s = step(s, hold, P, DT);
  assert.equal(phase(s), "charging");
  s = step(s, { ...hold, floor: -5 }, P, DT);
  assert.equal(phase(s), "air");
  assert.equal(s.charging, false);
  assert.equal(s.charge, 0);
  assert.ok(s.vy <= 0, "the character falls, it does not jump");
});

test("button-held-from-the-air-does-not-charge-on-landing", () => {
  let s: State = { y: 1, vy: -4, grounded: false, charging: false, charge: 0, full: false };
  for (let i = 0; i < 200 && !s.grounded; i++) s = step(s, hold, P, DT);
  assert.equal(s.grounded, true);
  for (let i = 0; i < 60; i++) {
    s = step(s, hold, P, DT);
    assert.equal(s.charging, false);
  }
  s = step(s, letGo, P, DT);
  assert.equal(s.grounded, true, "letting go after a held landing does not jump");
});

test("press-in-the-air-does-nothing", () => {
  const before: State = { y: 3, vy: -2, grounded: false, charging: false, charge: 0, full: false };
  const s = step(before, press, P, DT);
  assert.equal(s.charging, false);
  assert.ok(s.vy < before.vy);
});

test("cancel-throws-the-charge-away", () => {
  let s = step(initialState(P), press, P, DT);
  for (let i = 0; i < 15; i++) s = step(s, hold, P, DT);
  s = step(s, { ...hold, cancel: true }, P, DT);
  assert.equal(phase(s), "ready");
  assert.equal(s.charge, 0);
  s = step(s, letGo, P, DT);
  assert.equal(s.grounded, true, "the release after a cancel does not jump");
});

test("edge: the charge counts seconds, so the frame rate does not matter", () => {
  const slow = chargeAndRelease(0.3, 1 / 30);
  const fast = chargeAndRelease(0.3, 1 / 120);
  close(launchedWith(slow, P, 1 / 30), launchedWith(fast, P, 1 / 120));
});

test("edge: a hold of exactly the charge time is full on its last tick, though adding up dt rounds", () => {
  // 12 ticks of 1/60 s add up to a little less than 0.2 in floating point.
  for (const [chargeTime, fps] of [[0.2, 60], [2, 60], [1, 30]]) {
    const params = { ...P, chargeTime };
    let s = step(initialState(params), press, params, 1 / fps);
    const ticks = Math.round(chargeTime * fps);
    for (let i = 0; i < ticks; i++) s = step(s, hold, params, 1 / fps);
    assert.equal(phase(s), "full", `${chargeTime} s at ${fps} ticks a second`);
    assert.equal(s.charge, chargeTime);
  }
});

test("edge: a tap still jumps", () => {
  const s = chargeAndRelease(0);
  assert.ok(launchedWith(s) >= P.minJumpSpeed);
});

test("edge: a landing with the button held, then a fresh press, charges normally", () => {
  let s: State = { y: 1, vy: -4, grounded: false, charging: false, charge: 0, full: false };
  for (let i = 0; i < 200 && !s.grounded; i++) s = step(s, hold, P, DT);
  s = step(s, letGo, P, DT);
  s = step(s, press, P, DT);
  assert.equal(phase(s), "charging");
});

test("edge: a floor that rises while charging keeps the charge", () => {
  let s = step(initialState(P, 0), press, P, DT);
  for (let i = 0; i < 10; i++) s = step(s, hold, P, DT);
  s = step(s, { ...hold, floor: 0.5 }, P, DT);
  assert.equal(s.y, 0.5);
  assert.equal(phase(s), "charging");
});

test("property: a launch is never weaker than a tap or stronger than a full charge", (t) => {
  forAll(t, 61, 400, (r) => {
    const params = { ...P, minJumpSpeed: real(r, 3, 8), maxJumpSpeed: real(r, 8, 30), chargeTime: real(r, 0.2, 2) };
    const dt = real(r, 1 / 240, 1 / 30);
    const s = chargeAndRelease(real(r, 0, 4), dt, params);
    const speed = launchedWith(s, params, dt);
    assert.ok(speed >= params.minJumpSpeed - 1e-9 && speed <= params.maxJumpSpeed + 1e-9, `speed ${speed}`);
  });
});

test("property: holding longer never gives a weaker jump", (t) => {
  forAll(t, 62, 400, (r) => {
    const a = real(r, 0, 3);
    const b = a + real(r, 0, 3);
    assert.ok(launchSpeed(b, P) >= launchSpeed(a, P));
    assert.ok(launchedWith(chargeAndRelease(b)) >= launchedWith(chargeAndRelease(a)) - 1e-9);
  });
});

test("property: the charge stays between nothing and full", (t) => {
  forAll(t, 63, 300, (r) => {
    let s = initialState(P);
    for (let i = 0; i < 400; i++) {
      s = step(s, { pressed: chance(r, 0.1), held: chance(r, 0.7), cancel: chance(r, 0.01), floor: chance(r, 0.02) ? -2 : 0 }, P, real(r, 1 / 240, 1 / 30));
      assert.ok(s.charge >= 0 && s.charge <= P.chargeTime);
      if (!s.charging) assert.equal(s.charge, 0);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const model = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model as {
  states: { id: string }[];
  moves: { from: string; to: string }[];
};
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  let down = false;
  let floor = 0;
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    let pressed = false;
    if (!down && chance(r, 0.05)) {
      pressed = true;
      down = !chance(r, 0.1);
    } else if (down && chance(r, 0.03)) down = false;
    if (chance(r, 0.01)) floor = floor === 0 ? -3 : 0;
    const before = phase(s);
    s = step(s, { pressed, held: down, cancel: chance(r, 0.004), floor }, params, DT);
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
  }
}

test("model-matches-code", () => {
  const specs = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters as { name: keyof Params; min: number; max: number }[];
  const variants: Params[] = [P];
  for (const p of specs) for (const v of [p.min, p.max]) variants.push({ ...P, [p.name]: v });
  const moves = new Set<string>();
  const visited = new Set<string>();
  variants.forEach((params, n) => {
    const here = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) drive(params, n * 100 + seed, 4000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
