import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, costOf, initialState, recoveryLevel, step } from "./reference.ts";

const DT = 1 / 60;
const rest: Input = { action: "rest" };
const sprint: Input = { action: "sprint" };
const burst = (cost: number): Input => ({ action: "burst", cost });

function at(stamina: number, over: Partial<State> = {}): State {
  return { stamina, delayLeft: 0, exhausted: false, spent: 0, ...over };
}

test("spending-lowers-stamina", () => {
  const s = step(initialState(DEFAULT_PARAMS), burst(30), DEFAULT_PARAMS, DT);
  assert.equal(s.stamina, 70);
  assert.equal(s.spent, 30);
});

test("burst-refused-when-short", () => {
  const s = step(at(20, { delayLeft: 1 }), burst(30), DEFAULT_PARAMS, DT);
  assert.equal(s.stamina, 20);
  assert.equal(s.spent, 0);
});

test("sprint-drains-to-zero-and-exhausts", () => {
  let s = at(1);
  for (let tick = 0; tick < 30 && !s.exhausted; tick++) s = step(s, sprint, DEFAULT_PARAMS, DT);
  assert.equal(s.stamina, 0);
  assert.equal(s.exhausted, true);
});

test("exhausted-cannot-spend", () => {
  const s = step(at(50, { exhausted: true, delayLeft: 1 }), burst(1), DEFAULT_PARAMS, DT);
  assert.equal(s.spent, 0);
  assert.equal(step(at(50, { exhausted: true }), sprint, DEFAULT_PARAMS, DT).spent, 0);
});

test("recovers-at-the-threshold", () => {
  let s = at(0, { exhausted: true });
  while (s.stamina < DEFAULT_PARAMS.recoverAt) {
    assert.equal(s.exhausted, true);
    s = step(s, rest, DEFAULT_PARAMS, DT);
  }
  assert.equal(s.exhausted, false);
});

test("a-full-bar-always-ends-exhaustion", () => {
  const params = { ...DEFAULT_PARAMS, maxStamina: 20, recoverAt: 25 };
  let s = step(at(20), burst(20), params, DT);
  assert.equal(s.exhausted, true);
  while (s.exhausted) {
    assert.ok(s.stamina < params.maxStamina);
    s = step(s, rest, params, DT);
  }
  assert.equal(s.stamina, params.maxStamina);
  assert.equal(step(s, burst(5), params, DT).spent, 5);
});

test("no-regen-during-delay", () => {
  let s = step(at(50), burst(10), DEFAULT_PARAMS, DT);
  const low = s.stamina;
  for (let t = DT; t < DEFAULT_PARAMS.regenDelay - DT; t += DT) {
    s = step(s, rest, DEFAULT_PARAMS, DT);
    assert.equal(s.stamina, low);
  }
  for (let tick = 0; tick < 5; tick++) s = step(s, rest, DEFAULT_PARAMS, DT);
  assert.ok(s.stamina > low);
});

test("regen-stops-at-max", () => {
  let s = at(99.9);
  for (let tick = 0; tick < 10; tick++) s = step(s, rest, DEFAULT_PARAMS, DT);
  assert.equal(s.stamina, DEFAULT_PARAMS.maxStamina);
});

test("zero-or-negative-burst-costs-nothing", () => {
  assert.equal(step(at(50, { delayLeft: 1 }), burst(0), DEFAULT_PARAMS, DT).stamina, 50);
  assert.equal(step(at(50, { delayLeft: 1 }), burst(-40), DEFAULT_PARAMS, DT).stamina, 50);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

/** Any values from the ranges mechanic.json lists, each now and then at its lowest or highest. */
function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyInput(r: Rng, params: Params): Input {
  return pick<Input>(r, [rest, sprint, burst(real(r, -20, params.maxStamina * 1.2))]);
}

test("property: stamina stays between zero and the maximum", (t) => {
  forAll(t, 61, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 300; tick++) {
      s = step(s, anyInput(r, params), params, real(r, 1 / 240, 1 / 15));
      assert.ok(s.stamina >= 0 && s.stamina <= params.maxStamina, `stamina ${s.stamina}`);
    }
  });
});

test("property: nothing is spent that is not there", (t) => {
  forAll(t, 62, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 200; tick++) {
      const input = anyInput(r, params);
      const dt = real(r, 1 / 240, 1 / 15);
      const cost = costOf(s, input, params, dt);
      assert.ok(cost >= 0 && cost <= s.stamina);
      if (s.exhausted) assert.equal(cost, 0);
      s = step(s, input, params, dt);
    }
  });
});

test("property: stamina never rises while the delay runs or on a spending tick", (t) => {
  forAll(t, 63, 500, (r) => {
    let s = initialState(DEFAULT_PARAMS);
    for (let tick = 0; tick < 200; tick++) {
      const before = s;
      s = step(s, anyInput(r, DEFAULT_PARAMS), DEFAULT_PARAMS, DT);
      if (before.delayLeft > 1e-9 || s.spent > 0) assert.ok(s.stamina <= before.stamina);
    }
  });
});

test("property: being worn out ends at every allowed value, whatever the player does", (t) => {
  forAll(t, 65, 400, (r) => {
    const params = anyParams(r);
    assert.ok(params.regenRate > 0, "a listed value lets the bar never refill");
    const dt = pick(r, [1 / 60, 1 / 15]);
    const longest = Math.ceil((params.regenDelay + recoveryLevel(params) / params.regenRate) / dt) + 2;
    let s = step(at(params.maxStamina), burst(params.maxStamina), params, dt);
    assert.equal(s.exhausted, true);
    for (let tick = 0; tick < longest && s.exhausted; tick++) s = step(s, anyInput(r, params), params, dt);
    assert.equal(s.exhausted, false, `still worn out after ${longest} ticks`);
  });
});

test("property: exhaustion lasts exactly until the recovery level", (t) => {
  forAll(t, 64, 500, (r) => {
    let s = at(int(r, 0, 10));
    for (let tick = 0; tick < 400; tick++) {
      const before = s;
      s = step(s, chance(r, 0.5) ? sprint : rest, DEFAULT_PARAMS, DT);
      if (before.exhausted && s.stamina < DEFAULT_PARAMS.recoverAt) assert.equal(s.exhausted, true);
      if (s.stamina >= DEFAULT_PARAMS.recoverAt) assert.equal(s.exhausted, false);
    }
  });
});
