import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, awayPay, initialState, phase, ratePerSecond, reduce, upgradeCost } from "./reference.ts";

const P = DEFAULT_PARAMS;
const play = (s: State, now: number, params: Params = P): State => reduce(s, { type: "play", now }, params);
const leave = (s: State, now: number, params: Params = P): State => reduce(s, { type: "leave", now }, params);
const back = (s: State, now: number, params: Params = P): State => reduce(s, { type: "return", now }, params);
const upgrade = (s: State, now: number, params: Params = P): State => reduce(s, { type: "upgrade", now }, params);
const HOUR = 3600;

function close(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);
}

test("live-play-earns-full-rate", () => {
  const s = play(initialState(P), 4);
  assert.equal(s.coins, 8);
  assert.equal(s.earned, 8);
});

test("small-ticks-add-up", () => {
  let s = initialState(P);
  for (let i = 1; i <= 600; i++) s = play(s, i / 60);
  close(s.coins, 20, 1e-9);
});

test("away-pays-the-reduced-rate", () => {
  const s = back(leave(initialState(P), 0), HOUR);
  assert.equal(s.coins, 3600);
  assert.equal(s.welcome, 3600);
  assert.equal(s.away, false);
  assert.equal(7200 / 2, s.coins);
});

test("away-stops-at-the-cap", () => {
  assert.equal(back(leave(initialState(P), 0), 20 * HOUR).coins, 28800);
  assert.equal(back(leave(initialState(P), 0), 8 * HOUR).coins, 28800);
  assert.equal(back(leave(initialState(P), 0), 8 * HOUR - 1).coins, 28799);
  assert.equal(back(leave(initialState(P), 0), 24 * 30 * HOUR).coins, 28800);
});

test("sleeping-app-counts-as-away", () => {
  const s = play(initialState(P), 600);
  assert.equal(s.coins, 600);
  // Five seconds is still playing; six is not.
  assert.equal(play(initialState(P), 5).coins, 10);
  assert.equal(play(initialState(P), 6).coins, 6);
});

test("clock-going-back-pays-nothing", () => {
  const at100 = play(initialState(P, 100), 100);
  const earlier = play(at100, 40);
  assert.equal(earlier.coins, at100.coins);
  assert.equal(earlier.earned, 0);
  // Leaving and returning at an earlier time pays nothing either.
  const gone = leave(at100, 100);
  const home = back(gone, 30);
  assert.equal(home.coins, at100.coins);
  assert.equal(home.welcome, 0);
});

test("upgrade-pays-old-time-first", () => {
  const rich: State = { ...initialState(P), coins: 50 };
  const s = upgrade(rich, 4);
  assert.equal(s.level, 2);
  assert.equal(s.coins, 8);
});

test("upgrade-too-dear-is-refused", () => {
  const poor: State = { ...initialState(P), coins: 49 };
  const s = upgrade(poor, 0);
  assert.equal(s.level, 1);
  assert.equal(s.coins, 49);
});

test("upgrade-costs-grow", () => {
  assert.equal(upgradeCost(1, P), 50);
  assert.equal(upgradeCost(2, P), 63);
  assert.equal(upgradeCost(3, P), 79);
  // Rounding up alone would give these the same price.
  const slow = { ...P, baseUpgradeCost: 1, costGrowth: 1.01 };
  assert.deepEqual([1, 2, 3, 4].map((level) => upgradeCost(level, slow)), [1, 2, 3, 4]);
});

test("no-upgrade-while-away", () => {
  const gone = leave({ ...initialState(P), coins: 1000 }, 0);
  const s = upgrade(gone, 10);
  assert.equal(s.level, 1);
  assert.equal(s.coins, 1000);
  assert.equal(s.away, true);
});

test("edge: a time that is not a number changes nothing", () => {
  const s = play(initialState(P), 3);
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
    const after = reduce(s, { type: "play", now: bad }, P);
    assert.equal(after.coins, s.coins);
    assert.equal(after.now, s.now);
  }
});

test("edge: leaving pays the time since the last update at the playing rate", () => {
  const s = leave(initialState(P), 3);
  assert.equal(s.coins, 6);
  assert.equal(s.leftAt, 3);
});

test("edge: an earlier clock cannot lift the cap while away", () => {
  let s = leave(initialState(P), 0);
  s = play(s, 9 * HOUR);
  assert.equal(phase(s), "full");
  s = play(s, 10);
  assert.equal(phase(s), "full");
  assert.equal(back(s, 9 * HOUR).coins, 28800);
});

test("edge: no efficiency pays nothing while away, and a full efficiency pays like playing", () => {
  const none = { ...P, offlineEfficiency: 0 };
  assert.equal(back(leave(initialState(none), 0, none), HOUR, none).coins, 0);
  const full = { ...P, offlineEfficiency: 1 };
  assert.equal(back(leave(initialState(full), 0, full), HOUR, full).coins, 7200);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: () => number): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

function nextTime(r: () => number, now: number, params: Params): number {
  return now + pick(r, [0, 0.016, 0.016, 0.5, params.liveGap, params.liveGap + 1, 60, HOUR, params.offlineCapHours * HOUR + 5, -30]);
}

function anyAction(r: () => number, now: number): Action {
  return { type: pick(r, ["play", "play", "play", "leave", "return", "upgrade"] as const), now };
}

test("property: coins never go below zero and income is never negative", (t) => {
  forAll(t, 91, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let now = 0;
    for (let i = 0; i < 300; i++) {
      now = nextTime(r, now, params);
      s = reduce(s, anyAction(r, now), params);
      assert.ok(s.coins >= 0, `coins ${s.coins}`);
      assert.ok(s.earned >= 0 && s.welcome >= 0);
    }
  });
});

test("property: a time away never pays more than the cap or more than playing would", (t) => {
  forAll(t, 92, 400, (r) => {
    const params = anyParams(r);
    const level = int(r, 1, 20);
    const base = { capSeconds: params.offlineCapHours * HOUR };
    for (let i = 0; i < 20; i++) {
      const seconds = pick(r, [real(r, -100, 100), real(r, 0, 1e6), real(r, 0, 1e9)]);
      const pay = awayPay(level, seconds, base, params);
      const cap = ratePerSecond(level, params) * base.capSeconds * params.offlineEfficiency;
      assert.ok(pay >= 0 && pay <= cap + 1e-6);
      assert.ok(pay <= ratePerSecond(level, params) * Math.max(seconds, 0) + 1e-6);
    }
    const gone = leave(initialState(params), 0, params);
    const home = back(gone, real(r, 0, 1e7), params);
    assert.ok(home.welcome <= ratePerSecond(1, params) * base.capSeconds * params.offlineEfficiency + 1e-6);
  });
});

test("property: each upgrade is paid in full and costs more than the one before", (t) => {
  forAll(t, 93, 400, (r) => {
    const params = anyParams(r);
    for (let level = 1; level < 40; level++) assert.ok(upgradeCost(level + 1, params) > upgradeCost(level, params) || !Number.isFinite(upgradeCost(level, params)), `level ${level}`);
    let s = initialState(params);
    let now = 0;
    for (let i = 0; i < 200; i++) {
      now += 1;
      const before = settleOnly(s, now, params);
      s = upgrade(s, now, params);
      if (s.level > before.level) {
        assert.equal(s.level, before.level + 1);
        close(s.coins, before.coins - upgradeCost(before.level, params), 1e-6 * Math.max(1, before.coins));
      } else assert.equal(s.coins, before.coins);
    }
  });
});

/** What a play at this time would leave, for comparing an upgrade against. */
function settleOnly(s: State, now: number, params: Params): State {
  return play(s, now, params);
}

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  let now = 0;
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    now = Math.max(0, nextTime(r, now, params));
    const before = phase(s);
    s = reduce(s, anyAction(r, now), params);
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
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 3000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
