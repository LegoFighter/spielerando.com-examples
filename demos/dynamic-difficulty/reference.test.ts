import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, initialState, phase, reduce, strength } from "./reference.ts";

const P = DEFAULT_PARAMS;

function close(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);
}

function results(s: State, won: boolean, count: number, params: Params = P): State {
  for (let i = 0; i < count; i++) s = reduce(s, { type: "result", won }, params);
  return s;
}

test("few-results-change-nothing", () => {
  const s = results(initialState(P), false, 5);
  assert.equal(s.level, 0);
  assert.equal(phase(s, P), "settling");
});

test("a-losing-streak-eases-the-game", () => {
  // 0.7 * 0.8^6 = 0.18, far under the 0.5 line: the sixth loss moves one step down.
  const s = results(initialState(P), false, 6);
  assert.equal(s.level, -1);
});

test("a-winning-streak-toughens-the-game", () => {
  // 1 - 0.3 * 0.8^6 = 0.92, over the 0.9 line.
  const s = results(initialState(P), true, 6);
  assert.equal(s.level, 1);
});

test("after-a-change-the-game-waits", () => {
  let s = results(initialState(P), false, 6);
  close(s.average, P.target);
  assert.equal(s.samples, 0);
  s = results(s, false, 5);
  assert.equal(s.level, -1);
  s = results(s, false, 1);
  assert.equal(s.level, -2);
});

test("steady-play-changes-nothing", () => {
  // Seven wins in ten stays between the lines (0.5 and 0.9) the whole way.
  const pattern = [true, true, false, true, true, false, true, true, true, false];
  let s = initialState(P);
  let low = 1;
  let high = 0;
  for (let i = 0; i < 300; i++) {
    s = reduce(s, { type: "result", won: pattern[i % pattern.length] }, P);
    if (i > 30) {
      low = Math.min(low, s.average);
      high = Math.max(high, s.average);
    }
  }
  assert.equal(s.level, 0);
  assert.ok(low > 0.5 && high < 0.9, `the average went from ${low} to ${high}`);
});

test("stops-at-the-easiest", () => {
  const s = results(initialState(P), false, 200);
  assert.equal(s.level, -P.maxEase);
  assert.equal(phase(s, P), "easiest");
});

test("stops-at-the-hardest", () => {
  const s = results(initialState(P), true, 200);
  assert.equal(s.level, P.maxToughen);
  assert.equal(phase(s, P), "hardest");
});

test("the-easiest-level-still-rises-after-a-winning-streak", () => {
  let s = results(initialState(P), false, 200);
  s = results(s, true, 30);
  assert.ok(s.level > -P.maxEase);
});

test("returning-keeps-the-level-and-forgets-the-streak", () => {
  let s = results(initialState(P), false, 6);
  s = results(s, false, 4);
  s = reduce(s, { type: "resume" }, P);
  assert.equal(s.level, -1);
  assert.equal(s.samples, 0);
  close(s.average, P.target);
});

test("enemy-strength-follows-the-level", () => {
  assert.equal(strength(0, P), 1);
  close(strength(1, P), 1.1);
  close(strength(-1, P), 1 / 1.1);
  close(strength(2, P), 1.21);
});

test("edge: a change never moves more than one step", () => {
  let s = initialState(P);
  for (let i = 0; i < 100; i++) {
    const before = s.level;
    s = reduce(s, { type: "result", won: false }, P);
    assert.ok(Math.abs(s.level - before) <= 1);
  }
});

test("edge: at the easiest level the average keeps following the results", () => {
  const s = results(initialState(P), false, 200);
  assert.ok(s.average < 0.01);
});

test("edge: with no room to move up or down, the level never changes", () => {
  const p = { ...P, maxEase: 0, maxToughen: 0 };
  const s = results(initialState(p), false, 50, p);
  assert.equal(s.level, 0);
});

test("property: the level stays within the limits and moves slowly", (t) => {
  forAll(t, 81, 500, (r) => {
    const params: Params = { target: real(r, 0.3, 0.75), tolerance: real(r, 0.05, 0.2), alpha: real(r, 0.05, 0.5), minResults: int(r, 1, 30), maxEase: int(r, 0, 6), maxToughen: int(r, 0, 6), stepSize: real(r, 0.01, 0.3) };
    let s = initialState(params);
    let sinceChange = 0;
    let p = real(r, 0, 1);
    for (let i = 0; i < 600; i++) {
      if (chance(r, 0.05)) p = real(r, 0, 1);
      const before = s.level;
      s = reduce(s, { type: "result", won: chance(r, p) }, params);
      sinceChange++;
      assert.ok(s.level >= -params.maxEase && s.level <= params.maxToughen);
      assert.ok(s.average >= 0 && s.average <= 1);
      if (s.level !== before) {
        assert.ok(sinceChange >= params.minResults, `changed after ${sinceChange} results, needs ${params.minResults}`);
        sinceChange = 0;
      }
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, steps: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  let p = 0.7;
  visited.add(phase(s, params));
  for (let i = 0; i < steps; i++) {
    if (i % 90 === 0) p = pick(r, [0.05, 0.5, 0.7, 0.95]);
    const before = phase(s, params);
    const action: Action = chance(r, 0.01) ? { type: "resume" } : { type: "result", won: chance(r, p) };
    s = reduce(s, action, params);
    const after = phase(s, params);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
  }
}

test("model-matches-code", () => {
  const specs = mechanic.spec.parameters as { name: keyof Params; min: number; max: number }[];
  const variants: Params[] = [P];
  for (const p of specs) for (const v of [p.min, p.max]) variants.push({ ...P, [p.name]: v });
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
