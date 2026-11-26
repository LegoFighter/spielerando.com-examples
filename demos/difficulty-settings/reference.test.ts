import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, LEVELS, type Level, type Params, damageTaken, enemyHealth, initialState, lootAmount, multipliers, phase, reduce, rescaleHealth } from "./reference.ts";

const P = DEFAULT_PARAMS;

function close(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);
}

test("normal-changes-nothing", () => {
  assert.equal(damageTaken(10, "normal", P), 10);
  assert.equal(enemyHealth(80, "normal", P), 80);
  assert.equal(lootAmount(4, "normal", 0.5, P), 4);
  assert.deepEqual(multipliers("normal", P), { damage: 1, health: 1, loot: 1 });
  close(multipliers("hard", P).loot, 0.75);
});

test("relaxed-takes-less-damage", () => {
  assert.equal(damageTaken(10, "relaxed", P), 5);
  assert.equal(enemyHealth(80, "relaxed", P), 60);
});

test("hard-takes-more-damage", () => {
  assert.equal(damageTaken(10, "hard", P), 15);
  assert.equal(enemyHealth(80, "hard", P), 100);
});

test("a-hit-never-rounds-to-nothing", () => {
  // With the steepest cut a hit of 1 is worth 0.1, which rounds to 0 without the floor.
  const p = { ...P, damageStep: 0.9 };
  assert.equal(damageTaken(1, "relaxed", p), 1);
  assert.equal(damageTaken(3, "relaxed", p), 1);
  assert.equal(damageTaken(0, "relaxed", p), 0);
});

test("enemy-health-never-reaches-zero", () => {
  const p = { ...P, healthStep: 0.9 };
  assert.equal(enemyHealth(1, "relaxed", p), 1);
  assert.equal(enemyHealth(4, "relaxed", p), 1);
});

test("loot-averages-out", () => {
  // 3 * 1.25 = 3.75: low rolls give 3, the top quarter of rolls gives 4, so the average is 3.75.
  let total = 0;
  for (let k = 0; k < 100; k++) total += lootAmount(3, "relaxed", k / 100, P);
  close(total / 100, 3.75, 1e-9);
  let hard = 0;
  for (let k = 0; k < 100; k++) hard += lootAmount(3, "hard", k / 100, P);
  close(hard / 100, 2.25, 1e-9);
});

test("choosing-another-level-changes-the-numbers", () => {
  let s = initialState(P);
  assert.equal(s.level, "normal");
  s = reduce(s, { type: "choose", level: "hard" }, P);
  assert.equal(damageTaken(10, s.level, P), 15);
  assert.equal(s.changes, 1);
});

test("choosing-the-same-level-changes-nothing", () => {
  const s = initialState(P);
  assert.equal(reduce(s, { type: "choose", level: "normal" }, P), s);
});

test("lock-stops-changes", () => {
  let s = reduce(initialState(P), { type: "choose", level: "hard" }, P);
  s = reduce(s, { type: "lock" }, P);
  const after = reduce(s, { type: "choose", level: "relaxed" }, P);
  assert.equal(after.level, "hard");
  assert.equal(phase(after), "locked");
});

test("changing-mid-fight-keeps-the-share-of-health", () => {
  // An enemy on 30 of 60 health, and the new maximum is 90: it is on 45 of 90.
  assert.equal(rescaleHealth(30, 60, 90), 45);
  assert.equal(rescaleHealth(30, 60, 45), 23);
});

test("edge: a nearly dead enemy stays alive after the change", () => {
  assert.equal(rescaleHealth(1, 100, 10), 1);
  assert.equal(rescaleHealth(0, 100, 150), 0);
});

test("edge: a broken level name is ignored", () => {
  const s = initialState(P);
  assert.equal(reduce(s, { type: "choose", level: "nightmare" as Level }, P), s);
});

test("edge: locking twice is the same as locking once", () => {
  const once = reduce(initialState(P), { type: "lock" }, P);
  assert.equal(reduce(once, { type: "lock" }, P), once);
});

test("edge: a hit of zero stays zero on every level", () => {
  for (const level of LEVELS) assert.equal(damageTaken(0, level, P), 0);
});

test("property: relaxed is never harder than normal, and normal never harder than hard", (t) => {
  forAll(t, 71, 500, (r) => {
    const params: Params = { damageStep: real(r, 0, 0.9), healthStep: real(r, 0, 0.9), lootStep: real(r, 0, 0.9), minDamage: int(r, 0, 3) };
    const base = int(r, 1, 200);
    assert.ok(damageTaken(base, "relaxed", params) <= damageTaken(base, "normal", params));
    assert.ok(damageTaken(base, "normal", params) <= damageTaken(base, "hard", params));
    assert.ok(enemyHealth(base, "relaxed", params) <= enemyHealth(base, "hard", params));
    const roll = r();
    assert.ok(lootAmount(base, "relaxed", roll, params) >= lootAmount(base, "hard", roll, params));
    assert.ok(damageTaken(base, "relaxed", params) >= params.minDamage);
  });
});

test("property: a rescaled enemy keeps its share of health within one point", (t) => {
  forAll(t, 72, 500, (r) => {
    const oldMax = int(r, 1, 500);
    const newMax = int(r, 1, 500);
    const current = int(r, 1, oldMax);
    const now = rescaleHealth(current, oldMax, newMax);
    assert.ok(now >= 1 && now <= newMax);
    assert.ok(Math.abs(now / newMax - current / oldMax) <= 1 / newMax + 1e-9 || now === 1);
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, steps: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  visited.add(phase(s));
  for (let i = 0; i < steps; i++) {
    const before = phase(s);
    const action: Action = chance(r, 0.12) ? { type: "lock" } : { type: "choose", level: pick(r, LEVELS) };
    s = reduce(s, action, params);
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
    if (s.locked) {
      // A locked choice never changes, whatever comes next.
      assert.equal(reduce(s, { type: "choose", level: pick(r, LEVELS) }, params), s);
      s = initialState(params);
      visited.add(phase(s));
    }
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
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 200, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
