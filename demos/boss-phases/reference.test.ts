import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, attackSpeed, floorOf, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const nothing: Input = { damage: 0, heal: 0 };
const hurt = (damage: number, heal = 0): Input => ({ damage, heal });

/** A boss in the given phase, with the given health. */
function inPhase(name: "one" | "two" | "three", health: number): State {
  return { ...initialState(), phase: name, health };
}

/** Ticks of nothing until the change is over. */
function throughChange(s: State, params: Params = P): State {
  for (let i = 0; i < 5000 && phase(s) === "changing"; i++) s = step(s, nothing, params, DT);
  return s;
}

test("damage-lowers-health", () => {
  const s = step(initialState(), hurt(30), P, DT);
  assert.equal(s.health, 270);
  assert.equal(s.taken, 30);
  assert.equal(phase(s), "one");
});

test("crossing-a-threshold-starts-the-change", () => {
  const s = step(initialState(), hurt(110), P, DT);
  assert.equal(phase(s), "changing");
  assert.equal(s.next, "two");
  assert.equal(s.health, 300 * 0.66, "held exactly at the threshold");
  assert.equal(s.taken, 300 - 300 * 0.66);
  assert.ok(s.ignored > 0, "what was left over is thrown away");
});

test("reaching-the-threshold-exactly-starts-the-change", () => {
  const s = step(initialState(), hurt(300 - 300 * 0.66), P, DT);
  assert.equal(phase(s), "changing");
  assert.equal(s.ignored, 0);
});

test("one-hit-cannot-skip-a-phase", () => {
  let s = step(initialState(), hurt(100000), P, DT);
  assert.equal(phase(s), "changing");
  s = throughChange(s);
  assert.equal(phase(s), "two");
  assert.ok(s.health > 0);
  s = step(s, hurt(100000), P, DT);
  assert.equal(phase(s), "changing");
  assert.equal(s.next, "three");
  s = throughChange(s);
  assert.equal(phase(s), "three");
  assert.ok(s.health > 0, "still alive after two huge hits");
});

test("damage-during-the-change-is-ignored", () => {
  let s = step(initialState(), hurt(110), P, DT);
  const health = s.health;
  s = step(s, hurt(50), P, DT);
  assert.equal(s.health, health);
  assert.equal(s.taken, 0);
  assert.equal(s.ignored, 50);
  assert.equal(phase(s), "changing");
});

test("change-ends-in-the-next-phase", () => {
  let s = step(initialState(), hurt(110), P, DT);
  let ticks = 0;
  while (phase(s) === "changing") {
    s = step(s, nothing, P, DT);
    ticks += 1;
  }
  assert.equal(phase(s), "two");
  assert.ok(Math.abs(ticks * DT - P.changeTime) <= DT + 1e-9, `${ticks} ticks`);
  assert.equal(s.health, 300 * 0.66);
});

test("second-threshold-works-the-same", () => {
  const s = step(inPhase("two", 150), hurt(60), P, DT);
  assert.equal(phase(s), "changing");
  assert.equal(s.next, "three");
  assert.equal(s.health, 300 * 0.33);
  assert.equal(phase(throughChange(s)), "three");
});

test("last-phase-ends-at-zero", () => {
  const s = step(inPhase("three", 20), hurt(500), P, DT);
  assert.equal(phase(s), "defeated");
  assert.equal(s.health, 0);
  assert.equal(s.taken, 20);
  assert.equal(s.ignored, 480);
});

test("healing-never-goes-back-a-phase", () => {
  let s = inPhase("two", 150);
  s = step(s, hurt(0, 1000), P, DT);
  assert.equal(s.health, P.maxHealth);
  assert.equal(phase(s), "two");
  s = step(s, hurt(10), P, DT);
  assert.equal(phase(s), "two");
});

test("staying-below-the-threshold-does-not-repeat-the-change", () => {
  let s = inPhase("two", 150);
  for (let i = 0; i < 20; i++) s = step(s, hurt(1), P, DT);
  assert.equal(phase(s), "two");
  assert.equal(s.health, 130);
  assert.equal(s.ignored, 0);
});

test("healing-is-ignored-during-the-change", () => {
  let s = step(initialState(), hurt(110), P, DT);
  const health = s.health;
  s = step(s, hurt(0, 50), P, DT);
  assert.equal(s.health, health);
});

test("hit-comes-before-healing", () => {
  const s = step(inPhase("three", 5), hurt(5, 50), P, DT);
  assert.equal(phase(s), "defeated");
  assert.equal(s.health, 0);
});

test("defeated-stays-defeated", () => {
  let s = step(inPhase("three", 1), hurt(5), P, DT);
  s = step(s, hurt(5, 100), P, DT);
  assert.equal(phase(s), "defeated");
  assert.equal(s.health, 0);
  assert.equal(s.ignored, 5);
});

test("bad-numbers-do-nothing", () => {
  for (const bad of [-5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const s = step(inPhase("two", 200), hurt(bad, bad), P, DT);
    assert.equal(s.health, 200);
    assert.equal(s.taken, 0);
    assert.equal(phase(s), "two");
  }
});

test("later-phases-attack-faster", () => {
  assert.equal(attackSpeed(inPhase("one", 300), P), 1);
  assert.equal(attackSpeed(inPhase("two", 200), P), 1.25);
  assert.equal(attackSpeed(inPhase("three", 100), P), 1.5);
  assert.equal(attackSpeed(step(initialState(), hurt(110), P, DT), P), 0, "not while changing");
  assert.equal(attackSpeed(step(inPhase("three", 1), hurt(5), P, DT), P), 0, "not when down");
});

test("edge: a hit that lands exactly on the change leaves nothing over", () => {
  const s = step(inPhase("two", 150), hurt(150 - 300 * 0.33), P, DT);
  assert.equal(phase(s), "changing");
  assert.equal(s.ignored, 0);
});

test("edge: a long tick that ends the change does not also take a hit in it", () => {
  let s = step(initialState(), hurt(110), P, DT);
  s = step(s, hurt(40), P, 10);
  assert.equal(phase(s), "two");
  assert.equal(s.health, 300 * 0.66, "the hit of that tick was ignored");
  assert.equal(step(s, hurt(10), P, DT).health, 300 * 0.66 - 10);
});

test("edge: thresholds close together still give three phases", () => {
  const params = { ...P, phase2At: 0.55, phase3At: 0.5 };
  let s = step(initialState(params), hurt(100000), params, DT);
  s = throughChange(s, params);
  assert.equal(phase(s), "two");
  s = step(s, hurt(100000), params, DT);
  s = throughChange(s, params);
  assert.equal(phase(s), "three");
});

test("edge: a tiny boss still has three phases", () => {
  const params = { ...P, maxHealth: 10 };
  let s = initialState(params);
  const seen = new Set<string>();
  for (let i = 0; i < 1000 && phase(s) !== "defeated"; i++) {
    s = step(s, hurt(100), params, DT);
    seen.add(phase(s));
  }
  assert.deepEqual([...seen].sort(), ["changing", "defeated", "three", "two"]);
});

test("property: health stays between zero and the maximum, and only the right phase has none", (t) => {
  forAll(t, 601, 400, (r) => {
    const params: Params = { maxHealth: real(r, 10, 10000), phase2At: real(r, 0.55, 0.9), phase3At: real(r, 0.1, 0.5), changeTime: real(r, 0.5, 6), speedBonus: real(r, 0, 1) };
    let s = initialState(params);
    for (let i = 0; i < 300; i++) {
      s = step(s, hurt(chance(r, 0.2) ? real(r, 0, params.maxHealth) : 0, chance(r, 0.1) ? real(r, 0, params.maxHealth / 4) : 0), params, real(r, 1 / 240, 1 / 15));
      assert.ok(s.health >= 0 && s.health <= params.maxHealth);
      assert.equal(s.health === 0, phase(s) === "defeated");
    }
  });
});

test("property: the boss never goes back a phase and never skips one", (t) => {
  forAll(t, 602, 400, (r) => {
    const params: Params = { ...P, maxHealth: real(r, 10, 1000) };
    const order = ["one", "changing", "two", "changing", "three", "defeated"];
    let s = initialState(params);
    let at = 0;
    for (let i = 0; i < 400; i++) {
      s = step(s, hurt(chance(r, 0.3) ? real(r, 0, params.maxHealth * 2) : 0, chance(r, 0.2) ? real(r, 0, params.maxHealth) : 0), params, real(r, 1 / 240, 1 / 5));
      if (phase(s) !== order[at]) {
        assert.equal(phase(s), order[at + 1], `from ${order[at]} to ${phase(s)}`);
        at += 1;
      }
    }
  });
});

test("property: nothing is taken during the change or after the end, and the health never goes below a phase floor", (t) => {
  forAll(t, 603, 400, (r) => {
    let s = initialState();
    for (let i = 0; i < 300; i++) {
      const before = s;
      s = step(s, hurt(chance(r, 0.3) ? real(r, 0, 200) : 0, chance(r, 0.1) ? real(r, 0, 30) : 0), P, DT);
      if (before.phase === "changing" || before.phase === "defeated") assert.equal(s.taken, 0);
      if (before.phase === "one" || before.phase === "two") {
        // A tick that begins in a phase never leaves its health under that phase's floor.
        assert.ok(s.health >= floorOf(before.phase, P) - 1e-9);
      }
      assert.ok(s.taken >= 0 && s.taken <= before.health);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    const before = phase(s);
    s = step(s, hurt(chance(r, 0.08) ? real(r, 1, 40) : 0, chance(r, 0.01) ? real(r, 1, 20) : 0), params, pick(r, [DT, 1 / 30, 1 / 120]));
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
    // A new boss after a while of being down.
    if (after === "defeated" && chance(r, 0.1)) s = initialState(params);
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
