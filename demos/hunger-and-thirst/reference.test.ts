import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, NOTHING, type Input, type Params, type State, initialState, lowLevel, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const near = (a: number, b: number, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);
const at = (food: number, water: number): State => ({ food, water, damage: 0 });

test("needs-drain-with-time", () => {
  const s = step(initialState(P), NOTHING, P, 100);
  near(s.food, 92);
  near(s.water, 85);
  assert.equal(s.damage, 0);
});

test("thirst-comes-before-hunger", () => {
  let s = initialState(P);
  let thirsty = -1;
  let hungry = -1;
  for (let t = 1; t <= 1500 && (thirsty < 0 || hungry < 0); t++) {
    s = step(s, NOTHING, P, 1);
    if (thirsty < 0 && s.water <= lowLevel(P)) thirsty = t;
    if (hungry < 0 && s.food <= lowLevel(P)) hungry = t;
  }
  assert.ok(thirsty > 0 && hungry > thirsty, `thirst ${thirsty} s, hunger ${hungry} s`);
});

test("eating-and-drinking-stop-at-full", () => {
  const s = step(at(90, 95), { eat: 50, drink: 50, effort: 0 }, P, 1);
  assert.equal(s.food, P.maxNeed);
  assert.equal(s.water, P.maxNeed);
});

test("an-empty-need-hurts-by-the-second", () => {
  const s = step(at(0, 50), NOTHING, P, 1);
  near(s.damage, P.starveDamage);
  const half = step(at(0, 50), NOTHING, P, 0.5);
  near(half.damage, P.starveDamage * 0.5);
});

test("two-empty-needs-hurt-twice-as-much", () => {
  const s = step(at(0, 0), NOTHING, P, 1);
  near(s.damage, 2 * P.starveDamage);
});

test("only-the-time-spent-empty-counts", () => {
  // 0.5 food at 0.08 per second lasts 6.25 s, so 3.75 s of a 10 s stretch are spent empty.
  const s = step(at(0.5, 90), NOTHING, P, 10);
  near(s.damage, 3.75 * P.starveDamage);
  assert.equal(s.food, 0);
});

test("eating-in-time-saves-you", () => {
  const s = step(at(0, 50), { eat: 10, drink: 0, effort: 1 }, P, 1);
  assert.equal(s.damage, 0);
  assert.ok(s.food > 9);
});

test("effort-makes-needs-drain-faster", () => {
  const normal = step(initialState(P), NOTHING, P, 10);
  const hard = step(initialState(P), { ...NOTHING, effort: 2 }, P, 10);
  near(P.maxNeed - hard.food, 2 * (P.maxNeed - normal.food));
  const resting = step(initialState(P), { ...NOTHING, effort: 0 }, P, 10);
  assert.equal(resting.food, P.maxNeed);
});

test("a-long-sleep-costs-the-same-as-waiting-it-out", () => {
  const whole = step(at(20, 10), NOTHING, P, 600);
  let parts = at(20, 10);
  let damage = 0;
  for (let i = 0; i < 600; i++) {
    parts = step(parts, NOTHING, P, 1);
    damage += parts.damage;
  }
  near(whole.damage, damage, 1e-6);
  near(whole.food, parts.food, 1e-9);
  near(whole.water, parts.water, 1e-9);
});

test("edge: Damage that depends on the frame rate", () => {
  const fast = step(at(0, 50), NOTHING, P, 1 / 120);
  const slow = step(at(0, 50), NOTHING, P, 1 / 30);
  near(slow.damage, fast.damage * 4, 1e-9);
});

test("edge: A long sleep skips the hunger", () => {
  const s = step(at(10, 10), NOTHING, P, 3600);
  assert.ok(s.damage > 0, "an hour without food hurt nothing");
  near(s.damage, P.starveDamage * (3600 - 10 / P.foodDrain + (3600 - 10 / P.waterDrain)), 1e-6);
});

test("edge: Eating more than fits", () => {
  const s = step(at(95, 50), { eat: 500, drink: 0, effort: 0 }, P, 1);
  assert.equal(s.food, P.maxNeed);
});

test("edge: A need that goes below zero", () => {
  const s = step(at(0.01, 0.01), NOTHING, P, 100);
  assert.equal(s.food, 0);
  assert.equal(s.water, 0);
  assert.ok(Object.is(s.food, 0));
});

test("edge: Eating in the same moment as starving", () => {
  const late = step(at(0, 0), { eat: 5, drink: 5, effort: 1 }, P, 1);
  assert.equal(late.damage, 0);
});

test("edge: Food that drains the need", () => {
  for (const bad of [-20, Number.NaN, Number.NEGATIVE_INFINITY]) {
    const s = step(at(50, 50), { eat: bad, drink: bad, effort: 0 }, P, 1);
    assert.equal(s.food, 50);
    assert.equal(s.water, 50);
  }
  const wild = step(at(50, 50), { eat: 0, drink: 0, effort: Number.NaN }, P, 10);
  near(wild.food, 50 - P.foodDrain * 10);
});

function randomInput(r: Rng): Input {
  return {
    eat: chance(r, 0.05) ? pick(r, [5, 40, 1000, -3, Number.NaN]) : 0,
    drink: chance(r, 0.05) ? pick(r, [5, 40, 1000, -3, Number.NaN]) : 0,
    effort: chance(r, 0.2) ? pick(r, [0, 0.5, 2, 3, -1]) : 1,
  };
}

function randomParams(r: Rng): Params {
  return { maxNeed: int(r, 10, 1000), foodDrain: real(r, 0.001, 5), waterDrain: real(r, 0.001, 5), lowFraction: real(r, 0.01, 0.9), starveDamage: real(r, 0, 20) };
}

test("property: needs stay in range and damage is never negative", (t) => {
  forAll(t, 101, 300, (r) => {
    const params = randomParams(r);
    let s = initialState(params);
    for (let i = 0; i < 300; i++) {
      s = step(s, randomInput(r), params, pick(r, [1 / 60, 1, 30, 600]));
      assert.ok(s.food >= 0 && s.food <= params.maxNeed, `food ${s.food}`);
      assert.ok(s.water >= 0 && s.water <= params.maxNeed, `water ${s.water}`);
      assert.ok(s.damage >= 0 && Number.isFinite(s.damage), `damage ${s.damage}`);
    }
  });
});

test("property: splitting a stretch of time in two changes nothing", (t) => {
  forAll(t, 102, 500, (r) => {
    const params = randomParams(r);
    const start = at(real(r, 0, params.maxNeed), real(r, 0, params.maxNeed));
    const input = { eat: 0, drink: 0, effort: pick(r, [0, 1, 2.5]) };
    const total = real(r, 0.01, 2000);
    const cut = real(r, 0, total);
    const whole = step(start, input, params, total);
    const first = step(start, input, params, cut);
    const second = step(first, input, params, total - cut);
    assert.ok(Math.abs(whole.damage - (first.damage + second.damage)) < 1e-6 * (1 + whole.damage), "damage differs");
    assert.ok(Math.abs(whole.food - second.food) < 1e-6 && Math.abs(whole.water - second.water) < 1e-6, "levels differ");
  });
});

test("property: damage appears only while a need is empty", (t) => {
  forAll(t, 103, 300, (r) => {
    const params = randomParams(r);
    let s = initialState(params);
    for (let i = 0; i < 200; i++) {
      const before = s;
      const input = randomInput(r);
      const dtUsed = pick(r, [1 / 60, 1, 30]);
      s = step(before, input, params, dtUsed);
      if (s.damage > 0) assert.ok(s.food === 0 || s.water === 0, "damage with no empty need");
      if (before.food === 0 && input.eat <= 0 && params.starveDamage > 0 && input.effort !== 0) assert.ok(s.damage > 0 || !(dtUsed > 0), "an empty need caused no damage");
      if (params.starveDamage === 0) assert.equal(s.damage, 0);
    }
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
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>([start]);
  sets.forEach((params, k) => {
    for (let run = 0; run < 60; run++) {
      const r = seeded(k * 1000 + run);
      let s = initialState(params);
      for (let i = 0; i < 300; i++) {
        const before = phase(s, params);
        s = step(s, randomInput(r), params, pick(r, [1 / 60, 1, 30, 600]));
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
