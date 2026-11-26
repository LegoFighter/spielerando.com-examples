import assert from "node:assert/strict";
import test from "node:test";
import { chance, forAll, pick, real } from "../../proofs/property.ts";
import { type Affinity, DEFAULT_PARAMS, type DamageType, type Params, type Part, type State, initialState, resolve, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const hit = (...parts: Part[]) => ({ parts });
const fire = (amount: number): Part => ({ type: "fire", amount });
const physical = (amount: number): Part => ({ type: "physical", amount });
const frost = (amount: number): Part => ({ type: "frost", amount });
const against = (kind: DamageType, affinity: Affinity, params: Params = P) => initialState(params, { [kind]: affinity });

test("weak-takes-more", () => {
  assert.equal(step(against("fire", "weak"), hit(fire(20)), P).dealt, 30);
});

test("resist-takes-less", () => {
  assert.equal(step(against("fire", "resist"), hit(fire(20)), P).dealt, 10);
});

test("normal-takes-the-plain-amount", () => {
  const s = step(initialState(P), hit(fire(20)), P);
  assert.equal(s.dealt, 20);
  assert.equal(s.health, 80);
});

test("immune-takes-nothing-and-gets-no-chip", () => {
  const s = step(against("fire", "immune"), hit(fire(50)), P);
  assert.equal(s.dealt, 0);
  assert.equal(s.health, 100);
});

test("absorb-heals-instead-of-hurting", () => {
  const s = step({ ...against("fire", "absorb"), health: 50 }, hit(fire(40)), P);
  assert.equal(s.dealt, 0);
  assert.equal(s.healed, 20);
  assert.equal(s.health, 70);
});

test("healing-stops-at-the-full-health", () => {
  const s = step({ ...against("fire", "absorb"), health: 95 }, hit(fire(40)), P);
  assert.equal(s.health, P.maxHealth);
});

test("armour-only-takes-off-physical-damage", () => {
  assert.equal(step(initialState(P), hit(physical(20)), P).dealt, 15);
  assert.equal(step(initialState(P), hit(fire(20)), P).dealt, 20);
});

test("armour-comes-off-before-the-multiplier", () => {
  const s = step(against("physical", "weak"), hit(physical(20)), P);
  assert.equal(s.dealt, 23);
});

test("armour-never-turns-a-hit-into-nothing", () => {
  assert.equal(step(initialState(P), hit(physical(3)), P).dealt, P.minChip);
  const none = { ...P, minChip: 0 };
  assert.equal(step(initialState(none), hit(physical(3)), none).dealt, 0);
});

test("a-mixed-hit-adds-its-parts-by-kind", () => {
  const s = step(against("fire", "weak"), hit(physical(10), fire(10)), P);
  assert.equal(s.dealt, 5 + 15);
});

test("the-total-is-rounded-once-and-not-part-by-part", () => {
  const none = { ...P, minChip: 0 };
  assert.equal(step(initialState(none), hit(fire(0.4), frost(0.4)), none).dealt, 1);
  assert.equal(step(initialState(none), hit(fire(0.4)), none).dealt, 0);
});

test("healing-and-damage-in-one-hit-are-settled-together", () => {
  const s = step({ ...initialState(P, { frost: "absorb" }), health: 10 }, hit(physical(25), frost(40)), P);
  assert.equal(s.dealt, 20);
  assert.equal(s.healed, 20);
  assert.equal(s.health, 10);
});

test("an-immune-part-does-not-count-for-the-chip", () => {
  const s = step(against("fire", "immune"), hit(fire(30), physical(2)), P);
  assert.equal(s.dealt, P.minChip);
});

test("a-kind-without-an-entry-counts-as-normal", () => {
  assert.equal(step(initialState(P), hit(frost(12)), P).dealt, 12);
});

test("empty-zero-and-negative-parts-do-nothing", () => {
  const s = step(initialState(P), hit(fire(0), fire(-30), { type: "frost", amount: Number.NaN }), P);
  assert.equal(s.dealt, 0);
  assert.equal(s.health, 100);
  assert.equal(step(initialState(P), hit(), P).health, 100);
});

test("edge: an endless part does nothing, like a part that is not a number", () => {
  // Endless times an absorb share of 0, or endless damage and endless healing in one hit, is not a
  // number, and health would become not-a-number with them.
  const none = { ...P, absorbShare: 0 };
  const absorbing = initialState(none, { fire: "absorb" });
  assert.equal(step(absorbing, hit(fire(Number.POSITIVE_INFINITY)), none).health, 100);
  const s = step(initialState(P, { fire: "absorb" }), hit(fire(Number.POSITIVE_INFINITY), { type: "physical", amount: Number.POSITIVE_INFINITY }), P);
  assert.equal(s.health, 100);
  assert.equal(s.dealt, 0);
  assert.equal(s.healed, 0);
});

test("health-stops-at-zero", () => {
  assert.equal(step(initialState(P), hit(fire(900)), P).health, 0);
});

const TYPES: DamageType[] = ["physical", "fire", "frost", "shock"];
const AFFINITIES: Affinity[] = ["weak", "normal", "resist", "immune", "absorb"];

function anyParams(r: () => number): Params {
  return {
    maxHealth: real(r, 20, 500),
    armor: real(r, 0, 50),
    weakMultiplier: real(r, 1.1, 3),
    resistMultiplier: real(r, 0.1, 0.9),
    absorbShare: real(r, 0, 1),
    minChip: pick(r, [0, 1, 2, 3, 4, 5]),
  };
}

function anyHit(r: () => number): Part[] {
  const n = pick(r, [0, 1, 2, 3, 4]);
  return Array.from({ length: n }, () => ({ type: pick(r, TYPES), amount: chance(r, 0.1) ? real(r, -20, 0) : real(r, 0, 120) }));
}

function anyAffinities(r: () => number): State["affinities"] {
  return Object.fromEntries(TYPES.filter(() => chance(r, 0.8)).map((t) => [t, pick(r, AFFINITIES)]));
}

test("property: health stays between zero and the maximum", (t) => {
  forAll(t, 601, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params, anyAffinities(r));
    for (let i = 0; i < 50; i++) {
      s = step(s, { parts: anyHit(r) }, params);
      assert.ok(s.health >= 0 && s.health <= params.maxHealth);
      assert.ok(Number.isInteger(s.dealt) && Number.isInteger(s.healed) && s.dealt >= 0 && s.healed >= 0);
    }
  });
});

test("property: a hit against an immune character does nothing, and a clean hit never does less than the chip", (t) => {
  forAll(t, 602, 500, (r) => {
    const params = anyParams(r);
    const parts = anyHit(r);
    const immune = initialState(params, { physical: "immune", fire: "immune", frost: "immune", shock: "immune" });
    assert.deepEqual(resolve(immune, { parts }, params), { dealt: 0, healed: 0 });
    const plain = initialState(params);
    const positive = parts.some((p) => p.amount > 0);
    const { dealt } = resolve(plain, { parts }, params);
    if (positive) assert.ok(dealt >= params.minChip);
    else assert.equal(dealt, 0);
  });
});

test("property: weak takes at least as much as normal, normal as resist, resist as immune", (t) => {
  forAll(t, 603, 500, (r) => {
    const params = anyParams(r);
    const parts = anyHit(r);
    const take = (affinity: Affinity) => resolve(initialState(params, { physical: affinity, fire: affinity, frost: affinity, shock: affinity }), { parts }, params).dealt;
    assert.ok(take("weak") >= take("normal"));
    assert.ok(take("normal") >= take("resist"));
    assert.ok(take("resist") >= take("immune"));
    assert.equal(take("absorb"), 0);
  });
});

test("property: more damage in a part never means less damage in total", (t) => {
  forAll(t, 604, 500, (r) => {
    const params = anyParams(r);
    const base = initialState(params, anyAffinities(r));
    const parts = anyHit(r);
    if (parts.length === 0) return;
    const bigger = parts.map((p, i) => (i === 0 ? { ...p, amount: p.amount + real(r, 0, 50) } : p));
    const a = resolve(base, { parts }, params);
    const b = resolve(base, { parts: bigger }, params);
    if (parts[0] && base.affinities[parts[0].type] !== "absorb") assert.ok(b.dealt >= a.dealt);
    else assert.ok(b.healed >= a.healed);
  });
});
