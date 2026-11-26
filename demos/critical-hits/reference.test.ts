import assert from "node:assert/strict";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, chanceOf, critDamage, initialState, multiplierOf, normalDamage, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const hit = (damage: number, roll: number, over: Partial<Input> = {}): Input => ({ damage, roll, bonusChance: 0, bonusMultiplier: 0, guaranteed: false, ...over });

test("roll-below-chance-is-a-crit", () => {
  const s = reduce(initialState(), hit(10, 0.05), P);
  assert.equal(s.lastDamage, 20);
  assert.equal(s.lastWasCrit, true);
  assert.equal(s.crits, 1);
  assert.equal(s.hits, 1);
});

test("roll-at-or-above-chance-is-a-normal-hit", () => {
  for (const roll of [0.1, 0.5, 0.999]) {
    const s = reduce(initialState(), hit(10, roll), P);
    assert.equal(s.lastDamage, 10, `roll ${roll}`);
    assert.equal(s.lastWasCrit, false);
    assert.equal(s.crits, 0);
    assert.equal(s.hits, 1);
  }
});

test("crit-multiplies-the-damage", () => {
  const params = { ...P, critMultiplier: 2.5 };
  assert.equal(reduce(initialState(), hit(30, 0), params).lastDamage, 75);
  assert.equal(reduce(initialState(), hit(7, 0), params).lastDamage, 18);
});

test("crit-is-always-at-least-one-more", () => {
  const params = { ...P, critMultiplier: 1.25 };
  assert.equal(reduce(initialState(), hit(1, 0), params).lastDamage, 2);
  assert.equal(reduce(initialState(), hit(2, 0), params).lastDamage, 3);
  assert.equal(reduce(initialState(), hit(100, 0), params).lastDamage, 125);
});

test("chance-zero-never-crits", () => {
  const params = { ...P, critChance: 0 };
  assert.equal(reduce(initialState(), hit(10, 0), params).lastWasCrit, false);
  for (let roll = 0; roll < 1; roll += 0.01) assert.equal(reduce(initialState(), hit(10, roll), params).crits, 0);
});

test("chance-is-capped", () => {
  const input = (roll: number) => hit(10, roll, { bonusChance: 0.9 });
  assert.equal(chanceOf(P, 0.9), P.chanceCap);
  assert.equal(reduce(initialState(), input(0.74), P).lastWasCrit, true);
  assert.equal(reduce(initialState(), input(0.76), P).lastWasCrit, false);
});

test("bonus-multiplier-adds-not-multiplies", () => {
  // Two pieces of gear of +0.5 each are added by the caller to +1: 2 + 1 = 3, not 2 * 1.5 * 1.5.
  assert.equal(multiplierOf(P, 1), 3);
  assert.equal(reduce(initialState(), hit(10, 0, { bonusMultiplier: 1 }), P).lastDamage, 30);
});

test("multiplier-is-capped", () => {
  assert.equal(multiplierOf(P, 10), P.maxMultiplier);
  assert.equal(reduce(initialState(), hit(10, 0, { bonusMultiplier: 10 }), P).lastDamage, 40);
});

test("guaranteed-hit-always-crits", () => {
  const params = { ...P, critChance: 0 };
  const s = reduce(initialState(), hit(10, 0.999, { guaranteed: true }), params);
  assert.equal(s.lastWasCrit, true);
  assert.equal(s.lastDamage, 20);
});

test("no-damage-no-roll-spent", () => {
  const before = reduce(initialState(), hit(10, 0.5), P);
  for (const damage of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
    const s = reduce(before, hit(damage, 0), P);
    assert.equal(s.hits, before.hits);
    assert.equal(s.crits, before.crits);
    assert.equal(s.lastDamage, 0);
    assert.equal(s.lastWasCrit, false);
  }
});

test("same-roll-same-result", () => {
  const a = reduce(initialState(), hit(13, 0.07, { bonusChance: 0.1 }), P);
  const b = reduce(initialState(), hit(13, 0.07, { bonusChance: 0.1 }), P);
  assert.deepEqual(a, b);
  assert.equal(reduce(a, hit(13, 0.07, { bonusChance: 0.1 }), P).lastDamage, a.lastDamage);
});

test("share-of-crits-matches-the-chance", () => {
  const r = seeded(7);
  let s = initialState();
  for (let i = 0; i < 20000; i++) s = reduce(s, hit(10, r()), P);
  const share = s.crits / s.hits;
  assert.ok(share > 0.09 && share < 0.11, `share ${share}`);
});

test("edge: bonuses can push the chance past 100 percent and the cap holds", () => {
  const params = { ...P, chanceCap: 1 };
  assert.equal(chanceOf(params, 5), 1);
  assert.equal(reduce(initialState(), hit(10, 0.999999, { bonusChance: 5 }), params).lastWasCrit, true);
  assert.equal(chanceOf(P, 5), P.chanceCap);
});

test("edge: a debuff cannot make the chance negative", () => {
  assert.equal(chanceOf(P, -1), 0);
  assert.equal(reduce(initialState(), hit(10, 0, { bonusChance: -1 }), P).lastWasCrit, false);
});

test("edge: a debuff cannot make a crit worse than a normal hit", () => {
  assert.equal(multiplierOf(P, -5), 1);
  const s = reduce(initialState(), hit(10, 0, { bonusMultiplier: -5 }), P);
  assert.equal(s.lastDamage, 11);
});

test("edge: a roll of exactly the chance is no crit", () => {
  assert.equal(reduce(initialState(), hit(10, P.critChance), P).lastWasCrit, false);
  assert.equal(reduce(initialState(), hit(10, 0), { ...P, critChance: 0 }).lastWasCrit, false);
});

test("edge: tiny and fractional hits still do whole damage of at least one", () => {
  assert.equal(normalDamage(0.4), 1);
  assert.equal(normalDamage(2.5), 3);
  assert.equal(critDamage(0.4, 2), 2);
  assert.equal(reduce(initialState(), hit(0.4, 0.9), P).lastDamage, 1);
});

test("edge: broken bonus numbers count as zero", () => {
  assert.equal(chanceOf(P, Number.NaN), P.critChance);
  assert.equal(multiplierOf(P, Number.POSITIVE_INFINITY), P.critMultiplier);
});

test("property: a crit is a crit exactly when the roll is below the chance", (t) => {
  forAll(t, 301, 500, (r) => {
    const params: Params = { critChance: real(r, 0, 1), critMultiplier: real(r, 1.25, 4), chanceCap: real(r, 0.1, 1), maxMultiplier: real(r, 1.25, 10) };
    const input = hit(int(r, 1, 200), r(), { bonusChance: real(r, -1, 1), bonusMultiplier: real(r, -2, 5), guaranteed: chance(r, 0.1) });
    const s = reduce(initialState(), input, params);
    assert.equal(s.lastWasCrit, input.guaranteed || input.roll < chanceOf(params, input.bonusChance));
  });
});

test("property: a crit does more than a normal hit and never more than the cap allows", (t) => {
  forAll(t, 302, 500, (r) => {
    const params: Params = { critChance: real(r, 0, 1), critMultiplier: real(r, 1.25, 4), chanceCap: real(r, 0.1, 1), maxMultiplier: real(r, 1.25, 10) };
    const damage = pick(r, [real(r, 0.01, 5), int(r, 1, 500)]);
    const normal = reduce(initialState(), hit(damage, 0.999999, { bonusChance: -1 }), params).lastDamage;
    const crit = reduce(initialState(), hit(damage, 0, { guaranteed: true, bonusMultiplier: real(r, -3, 12) }), params).lastDamage;
    assert.ok(crit >= normal + 1, `${crit} against ${normal}`);
    assert.ok(crit <= Math.max(normal + 1, Math.round(normal * params.maxMultiplier)));
    assert.ok(Number.isInteger(crit) && Number.isInteger(normal));
  });
});

test("property: the counters never run backwards and crits never outnumber hits", (t) => {
  forAll(t, 303, 300, (r) => {
    let s = initialState();
    for (let i = 0; i < 100; i++) {
      const before = s;
      s = reduce(s, hit(pick(r, [0, -1, Number.NaN, real(r, 0.1, 50)]), r(), { bonusChance: real(r, -0.5, 0.5) }), P);
      assert.ok(s.hits >= before.hits && s.crits >= before.crits && s.crits <= s.hits);
      assert.ok(s.hits - before.hits <= 1);
    }
  });
});
