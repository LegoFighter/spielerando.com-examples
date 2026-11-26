import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, IDLE, type Input, type Params, type State, effectiveCost, initialState, phase, step, withMaxMana } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const cast = (cost: number): Input => ({ cost, resting: false });
const at = (mana: number, spent = 0): State => ({ mana, spent });

/** Runs idle ticks for the given seconds. */
function wait(state: State, seconds: number, resting = false, params: Params = P): State {
  let s = state;
  for (let i = 0; i < Math.round(seconds / DT); i++) s = step(s, { cost: 0, resting }, params, DT);
  return s;
}

test("a-spell-takes-its-full-price", () => {
  const s = step(initialState(P), cast(30), P, DT);
  assert.equal(s.mana, 70);
  assert.equal(s.spent, 30);
});

test("a-spell-you-cannot-afford-does-not-happen", () => {
  const s = step(at(20), cast(30), P, DT);
  assert.equal(s.spent, 0);
  assert.ok(s.mana >= 20, "the pool dropped");
  assert.ok(s.mana < 20 + P.regenRate * DT + 1e-9, "the pool jumped");
});

test("the-exact-price-empties-the-pool", () => {
  const s = step(at(30), cast(30), P, DT);
  assert.equal(s.mana, 0);
  assert.equal(s.spent, 30);
  assert.equal(phase(s, P), "empty");
});

test("pool-refills-at-its-rate", () => {
  const s = wait(at(10), 2);
  assert.ok(Math.abs(s.mana - (10 + 2 * P.regenRate)) < 1e-6, `got ${s.mana}`);
});

test("standing-still-refills-faster", () => {
  const moving = wait(at(10), 2, false);
  const still = wait(at(10), 2, true);
  assert.ok(Math.abs(still.mana - 10 - (moving.mana - 10) * P.restBonus) < 1e-6);
});

test("refill-stops-at-full", () => {
  const s = wait(at(99), 3);
  assert.equal(s.mana, P.maxMana);
  assert.equal(phase(s, P), "full");
});

test("no-refill-in-the-tick-of-a-spell", () => {
  const s = step(at(50), { cost: 10, resting: true }, P, 5);
  assert.equal(s.mana, 40);
});

test("discounts-never-make-spells-free", () => {
  assert.equal(effectiveCost(20, 1, P), P.minCost);
  assert.equal(effectiveCost(20, 5, P), P.minCost);
  assert.equal(effectiveCost(20, 0.5, P), 10);
  const s = step(initialState(P), cast(effectiveCost(20, 1, P)), P, DT);
  assert.equal(s.spent, P.minCost);
});

test("shrinking-the-pool-cuts-the-mana-growing-it-does-not", () => {
  assert.equal(withMaxMana(at(80), 50).mana, 50);
  assert.equal(withMaxMana(at(80), 200).mana, 80);
});

test("edge: A spell you cannot pay for still goes off", () => {
  const s = step(at(5), cast(30), P, DT);
  assert.equal(s.spent, 0);
  assert.ok(s.mana > 0, "the pool was drained by a spell that should have been refused");
});

test("edge: Discounts make spells free", () => {
  const s = step(initialState(P), cast(0.0001), P, DT);
  assert.equal(s.spent, P.minCost);
  let pool = initialState(P);
  for (let i = 0; i < 100; i++) pool = step(pool, cast(effectiveCost(10, 1.5, P)), P, DT);
  assert.ok(pool.mana < P.maxMana, "spells stayed free");
});

test("edge: A bigger pool starts out full", () => {
  const grown = withMaxMana(at(30), 300);
  assert.equal(grown.mana, 30);
});

test("edge: The pool holds more than its top", () => {
  const shrunk = withMaxMana(at(150), 100);
  assert.equal(shrunk.mana, 100);
  const stale = step(at(150), IDLE, P, DT);
  assert.ok(stale.mana <= P.maxMana, "refill left the pool above its top");
});

test("edge: Refilling and spending in the same moment", () => {
  const s = step(at(10), { cost: 10, resting: true }, P, DT);
  assert.equal(s.mana, 0);
  assert.equal(phase(s, P), "empty");
});

test("edge: A price of zero or below", () => {
  for (const bad of [0, -10, Number.NaN, Number.NEGATIVE_INFINITY]) {
    const s = step(at(50), cast(bad), P, DT);
    assert.equal(s.spent, 0);
    assert.ok(s.mana >= 50 && s.mana <= 50 + P.regenRate * DT + 1e-9);
  }
  assert.equal(step(at(50), cast(Number.POSITIVE_INFINITY), P, DT).spent, 0);
});

function randomInput(r: Rng, params: Params): Input {
  return {
    cost: chance(r, 0.25) ? pick(r, [0.2, params.minCost, 5, 30, params.maxMana, params.maxMana * 2, -3]) : 0,
    resting: chance(r, 0.5),
  };
}

function randomParams(r: Rng): Params {
  return { maxMana: int(r, 10, 1000), regenRate: real(r, 0.1, 50), restBonus: real(r, 1, 5), minCost: real(r, 0.1, 10) };
}

test("property: mana stays between zero and full and spending is exact", (t) => {
  forAll(t, 71, 300, (r) => {
    const params = randomParams(r);
    let s = initialState(params);
    for (let i = 0; i < 400; i++) {
      const before = s;
      s = step(before, randomInput(r, params), params, real(r, 0.001, 0.5));
      assert.ok(s.mana >= 0 && s.mana <= params.maxMana, `mana ${s.mana} out of range`);
      assert.ok(s.spent === 0 || s.spent <= before.mana, "spent more than there was");
      assert.ok(s.spent === 0 || s.spent >= params.minCost, "a spell cost less than the minimum");
      if (s.spent > 0) assert.equal(s.mana, before.mana - s.spent, "mana changed other than by the price");
      else assert.ok(s.mana >= before.mana, "mana fell without a spell");
    }
  });
});

test("property: the pool always refills to full", (t) => {
  forAll(t, 72, 200, (r) => {
    const params = randomParams(r);
    let s = at(0);
    for (let i = 0; i < Math.ceil(params.maxMana / (params.regenRate * 0.1)) + 5; i++) s = step(s, IDLE, params, 0.1);
    assert.equal(s.mana, params.maxMana);
  });
});

test("model-matches-code", () => {
  const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
  const states = new Set<string>(spec.model.states.map((s: { id: string }) => s.id));
  const listed = new Set<string>(spec.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = spec.model.states.find((s: { start?: boolean }) => s.start).id;
  assert.equal(phase(initialState(P), P), start);

  const sets: Params[] = [P];
  for (const p of spec.spec.parameters as { name: keyof Params; min: number; max: number }[]) {
    sets.push({ ...P, [p.name]: p.min }, { ...P, [p.name]: p.max });
  }
  // The smallest pool with the fastest refill, where a whole pool can come back in one tick.
  sets.push({ maxMana: 10, regenRate: 50, restBonus: 5, minCost: 0.1 });
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>([start]);
  sets.forEach((params, k) => {
    for (let run = 0; run < 40; run++) {
      const r = seeded(k * 1000 + run);
      let s = initialState(params);
      for (let i = 0; i < 300; i++) {
        const before = phase(s, params);
        s = step(s, randomInput(r, params), params, pick(r, [DT, DT, 0.05, 0.3]));
        const after = phase(s, params);
        seenStates.add(after);
        seenMoves.add(`${before}>${after}`);
      }
    }
  });
  for (const move of seenMoves) assert.ok(listed.has(move), `the code does ${move}, the model does not list it`);
  for (const move of listed) assert.ok(seenMoves.has(move), `the model lists ${move}, the code never does it`);
  for (const id of states) assert.ok(seenStates.has(id), `state ${id} never happens`);
  for (const id of seenStates) assert.ok(states.has(id), `state ${id} is not in the model`);
});
