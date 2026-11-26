import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, freshness, initialState, need, phase, reduce, relevance } from "./reference.ts";

const P = DEFAULT_PARAMS;

function close(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);
}

const use = (s: State, challenge: number, params: Params = P): State => reduce(s, { type: "use", challenge }, params);
const rest = (s: State, dt: number, params: Params = P): State => reduce(s, { type: "tick", dt }, params);
const at = (level: number, xp = 0, tiredness = 0): State => ({ level, xp, tiredness });

test("a-use-adds-experience", () => {
  const s = use(initialState(P), 0);
  close(s.xp, 1);
  close(s.tiredness, 0.15);
  assert.equal(s.level, 0);
});

test("enough-use-levels-up", () => {
  let s = initialState(P);
  for (let i = 0; i < 10; i++) s = use(rest(s, 10), 0);
  assert.equal(s.level, 1);
  close(s.xp, 0);
  assert.equal(need(0, P), 10);
  assert.deepEqual([0, 1, 2, 3].map((l) => need(l, P)), [10, 13, 17, 22]);
});

test("spamming-teaches-less", () => {
  const first = use(initialState(P), 0);
  const second = use(first, 0);
  close(second.xp - first.xp, 0.85);
  assert.ok(second.xp - first.xp < first.xp);
});

test("resting-restores-the-gain", () => {
  let s = use(initialState(P), 0);
  s = rest(s, 2);
  close(s.tiredness, 0);
  const before = s.xp;
  s = use(s, 0);
  close(s.xp - before, 1);
});

test("a-worn-skill-still-learns-a-little", () => {
  const worn = at(0, 0, 1);
  assert.equal(phase(worn, P), "worn");
  close(use(worn, 0).xp, 0.1);
  close(freshness(1, P), 0.1);
});

test("easy-tasks-teach-nothing", () => {
  const s = at(5, 2, 0.3);
  assert.equal(use(s, 2), s);
  assert.equal(use(s, -10), s);
});

test("slightly-easy-tasks-teach-less", () => {
  // One level under a skill at level 3, with a gap of 3: two thirds of a full gain.
  close(use(at(3), 2).xp, 2 / 3);
  close(relevance(1, 3, P), 1 / 3);
});

test("harder-tasks-do-not-teach-extra", () => {
  close(use(at(3), 9).xp, use(at(3), 3).xp);
  close(use(at(3), 9).xp, 1);
});

test("leftover-experience-carries-over", () => {
  const s = use(at(0, 9.5), 0);
  assert.equal(s.level, 1);
  close(s.xp, 0.5);
});

test("the-top-level-stops-gaining", () => {
  const top = at(P.maxLevel);
  assert.equal(use(top, P.maxLevel), top);
  assert.equal(phase(top, P), "mastered");
});

test("edge: one big gain can raise more than one level", () => {
  const p = { ...P, baseXp: 1, xpGrowth: 1, baseGain: 10 };
  const s = use(initialState(p), 0, p);
  assert.equal(s.level, 10);
  assert.equal(s.xp, 0);
});

test("edge: a broken challenge or time changes nothing", () => {
  const s = at(2, 1, 0.5);
  assert.equal(use(s, Number.NaN), s);
  assert.equal(rest(s, -1), s);
  assert.equal(rest(s, Number.NaN), s);
  assert.equal(rest(s, 0), s);
});

test("edge: tiredness never goes below 0 or above 1", () => {
  let s = initialState(P);
  for (let i = 0; i < 50; i++) s = use(s, 0);
  assert.equal(s.tiredness, 1);
  assert.equal(rest(s, 1000).tiredness, 0);
});

test("edge: practice at the right level beats grinding below it", () => {
  const fair = use(rest(at(4), 10), 4).xp;
  const grind = use(rest(at(4), 10), 3).xp;
  assert.ok(fair > grind);
});

test("property: the level never drops and experience stays below the next level", (t) => {
  forAll(t, 101, 500, (r) => {
    const params: Params = { baseXp: int(r, 1, 40), xpGrowth: real(r, 1, 2), maxLevel: int(r, 1, 15), baseGain: real(r, 0.1, 10), easyGap: int(r, 1, 6), tirePerUse: real(r, 0, 0.5), recovery: real(r, 0.05, 3), minFreshness: real(r, 0, 0.5) };
    let s = initialState(params);
    for (let i = 0; i < 300; i++) {
      const before = s;
      s = reduce(s, r() < 0.7 ? { type: "use", challenge: int(r, -3, params.maxLevel + 2) } : { type: "tick", dt: real(r, 0, 3) }, params);
      assert.ok(s.level >= before.level && s.level <= params.maxLevel);
      assert.ok(s.xp >= 0 && (s.level >= params.maxLevel ? s.xp === 0 : s.xp < need(s.level, params)));
      assert.ok(s.tiredness >= 0 && s.tiredness <= 1);
    }
  });
});

test("property: a use never gives more than a fresh use at the skill's level", (t) => {
  forAll(t, 102, 500, (r) => {
    const level = int(r, 0, 9);
    const s = at(level, 0, real(r, 0, 1));
    const next = use(s, int(r, -3, 14));
    // A gain that lifts the skill over a level is left out: its experience carries into the next level.
    if (next.level === s.level) assert.ok(next.xp - s.xp <= P.baseGain + 1e-9);
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, steps: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  visited.add(phase(s, params));
  for (let i = 0; i < steps; i++) {
    const before = phase(s, params);
    // Bursts of use with no rest between, then rest: both tiredness and recovery happen.
    const action: Action = chance(r, 0.6) ? { type: "use", challenge: s.level + int(r, -4, 1) } : { type: "tick", dt: real(r, 0, chance(r, 0.2) ? 4 : 0.2) };
    s = reduce(s, action, params);
    const after = phase(s, params);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
    // A mastered skill has nothing left to learn: start another one.
    if (after === "mastered") s = initialState(params);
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
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 4000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
