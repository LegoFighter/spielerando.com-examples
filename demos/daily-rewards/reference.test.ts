import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Params, type State, initialState, phase, placeInCycle, rewardFor, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const claim = (s: State, day: number, params: Params = P): State => step(s, { day, claim: true }, params);
const look = (s: State, day: number, params: Params = P): State => step(s, { day, claim: false }, params);

/** A player who claimed on each of these days. */
function claimedOn(days: number[], params: Params = P): State {
  let s = initialState();
  for (const day of days) s = claim(s, day, params);
  return s;
}

test("first-claim-pays-day-one", () => {
  const s = claim(initialState(), 100);
  assert.equal(s.paid, 20);
  assert.equal(s.streak, 1);
});

test("next-day-pays-more", () => {
  const s = claim(claimedOn([1]), 2);
  assert.equal(s.paid, 30);
  assert.equal(s.streak, 2);
});

test("same-day-claim-pays-nothing", () => {
  const before = claimedOn([4, 5]);
  const s = claim(before, 5);
  assert.equal(s.paid, 0);
  assert.equal(s.streak, 2);
  assert.deepEqual({ ...s, paid: 0 }, { ...before, paid: 0 });
});

test("one-missed-day-is-forgiven", () => {
  const s = claim(claimedOn([1]), 3);
  assert.equal(s.streak, 2);
  assert.equal(s.paid, 30);
  // Two missed days in a row are one too many.
  assert.equal(claim(claimedOn([1]), 4).streak, 1);
});

test("long-gap-starts-over", () => {
  const s = claim(claimedOn([1, 2, 3]), 7);
  assert.equal(s.streak, 1);
  assert.equal(s.paid, 20);
});

test("last-day-pays-the-prize", () => {
  const six = claimedOn([1, 2, 3, 4, 5, 6]);
  assert.equal(phase(six), "claimed");
  const s = claim(six, 7);
  assert.equal(s.paid, 240);
  assert.equal(s.finale, true);
  assert.equal(phase(s), "finale");
});

test("cycle-restarts-but-streak-counts-on", () => {
  const s = claim(claimedOn([1, 2, 3, 4, 5, 6, 7]), 8);
  assert.equal(s.paid, 20);
  assert.equal(s.streak, 8);
  assert.equal(s.finale, false);
});

test("clock-going-back-is-ignored", () => {
  const before = claimedOn([10]);
  const s = claim(before, 5);
  assert.equal(s.today, 10);
  assert.equal(s.paid, 0);
  assert.equal(look(before, 3).today, 10);
});

test("half-days-and-broken-numbers", () => {
  const before = claimedOn([10]);
  const half = claim(before, 10.9);
  assert.equal(half.paid, 0);
  assert.equal(half.today, 10);
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const s = claim(before, bad);
    assert.equal(s.paid, 0);
    assert.equal(s.today, 10);
    assert.equal(s.streak, 1);
  }
  // 11.9 is day 11.
  assert.equal(claim(before, 11.9).streak, 2);
});

test("edge: the streak keeps counting through the cycle and the place wraps", () => {
  assert.equal(placeInCycle(1, P), 1);
  assert.equal(placeInCycle(7, P), 7);
  assert.equal(placeInCycle(8, P), 1);
  assert.equal(placeInCycle(15, P), 1);
  assert.equal(rewardFor(14, P), 240);
});

test("edge: a long absence pays nothing for the missed days", () => {
  const s = claim(claimedOn([1, 2, 3]), 93);
  assert.equal(s.paid, 20);
  assert.equal(phase(look(claimedOn([1, 2, 3]), 93)), "lapsed");
});

test("edge: a strict game forgives nothing", () => {
  const strict = { ...P, graceDays: 0 };
  assert.equal(claim(claimedOn([1], strict), 2, strict).streak, 2);
  assert.equal(claim(claimedOn([1], strict), 3, strict).streak, 1);
});

test("edge: a step of zero pays the same on every day", () => {
  const flat = { ...P, rewardStep: 0, finaleMultiplier: 1 };
  const amounts = [1, 2, 3, 4, 5, 6, 7, 8].map((day) => claimedOn(Array.from({ length: day }, (_, i) => i + 1), flat).paid);
  assert.deepEqual(new Set(amounts), new Set([20]));
});

/** Days that mostly go forward, now and then stand still, jump far or go back. */
function nextDay(r: () => number, day: number): number {
  return Math.max(0, day + pick(r, [0, 0, 0, 1, 1, 1, 1, 2, 3, 10, -4]));
}

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: () => number): Params {
  const values = LISTED.map(({ name, min, max }) => {
    const whole = name === "cycleLength" || name === "graceDays";
    const any = whole ? int(r, min, max) : real(r, min, max);
    return [name, pick(r, [min, max, any])];
  });
  return Object.fromEntries(values);
}

test("property: a day pays at most once and time never goes back", (t) => {
  forAll(t, 71, 400, (r) => {
    const params = anyParams(r);
    let s = initialState();
    let day = int(r, 0, 50);
    const paidOn = new Map<number, number>();
    for (let i = 0; i < 300; i++) {
      day = nextDay(r, day);
      const before = s;
      s = step(s, { day, claim: chance(r, 0.6) }, params);
      assert.ok(s.today >= before.today);
      if (s.paid > 0) paidOn.set(s.today, (paidOn.get(s.today) ?? 0) + 1);
    }
    for (const [d, times] of paidOn) assert.equal(times, 1, `day ${d} paid ${times} times`);
  });
});

test("property: a payment stays between the base reward and the prize", (t) => {
  forAll(t, 72, 400, (r) => {
    const params = anyParams(r);
    const top = (params.baseReward + params.rewardStep * (params.cycleLength - 1)) * params.finaleMultiplier;
    let s = initialState();
    let day = 0;
    for (let i = 0; i < 300; i++) {
      day = nextDay(r, day);
      s = step(s, { day, claim: chance(r, 0.7) }, params);
      if (s.paid > 0) assert.ok(s.paid >= params.baseReward - 1e-9 && s.paid <= top + 1e-9, `paid ${s.paid}`);
    }
  });
});

test("property: a claim raises the streak by one or sets it to one, and idle days change nothing", (t) => {
  forAll(t, 73, 400, (r) => {
    const params = anyParams(r);
    let s = initialState();
    let day = 0;
    for (let i = 0; i < 300; i++) {
      day = nextDay(r, day);
      const before = s;
      s = step(s, { day, claim: chance(r, 0.6) }, params);
      if (s.paid > 0) assert.ok(s.streak === before.streak + 1 || s.streak === 1);
      else assert.equal(s.streak, before.streak);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState();
  let day = 0;
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    day = nextDay(r, day);
    const before = phase(s);
    s = step(s, { day, claim: chance(r, 0.55) }, params);
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
  }
}

test("model-matches-code", () => {
  const variants: Params[] = [P];
  for (const p of LISTED) for (const v of [p.min, p.max]) variants.push({ ...P, [p.name]: v });
  const moves = new Set<string>();
  const visited = new Set<string>();
  variants.forEach((params, n) => {
    const here = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 4000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
