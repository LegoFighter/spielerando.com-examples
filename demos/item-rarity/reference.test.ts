import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, TIERS, type Params, chances, effectiveLuck, initialState, powerOf, reduce, tierFor } from "./reference.ts";

const P = DEFAULT_PARAMS;
const COMMON = 0;
const UNCOMMON = 1;
const RARE = 2;
const EPIC = 3;
const LEGENDARY = 4;

test("each-tier-rarer-than-the-last", () => {
  const odds = chances(0, P);
  assert.equal(odds.length, TIERS.length);
  for (let i = 1; i < odds.length; i++) assert.ok(odds[i] < odds[i - 1], `tier ${i} is not rarer than tier ${i - 1}`);
  assert.ok(Math.abs(odds[COMMON] - 0.6694) < 0.0001);
  assert.ok(Math.abs(odds[LEGENDARY] - 0.0083) < 0.0001);
  assert.ok(Math.abs(odds[UNCOMMON] / odds[COMMON] - 1 / 3) < 1e-12, "each tier is 3 times rarer");
});

test("roll-picks-the-tier", () => {
  assert.equal(tierFor(0.5, 0, P), COMMON);
  assert.equal(tierFor(0.7, 0, P), UNCOMMON);
  assert.equal(tierFor(0.9, 0, P), RARE);
  assert.equal(tierFor(0.97, 0, P), EPIC);
  assert.equal(tierFor(0.999, 0, P), LEGENDARY);
});

test("luck-lifts-the-tier", () => {
  assert.equal(tierFor(0.5, 0, P), COMMON);
  assert.equal(tierFor(0.5, 1, P), UNCOMMON);
  assert.equal(tierFor(0.9, 1, P), EPIC);
  assert.ok(chances(1, P)[LEGENDARY] > 8 * chances(0, P)[LEGENDARY], "luck at the cap makes legendary about nine times likelier");
});

test("luck-is-capped", () => {
  assert.deepEqual(chances(5, P), chances(1, P));
  assert.equal(effectiveLuck(1000, P), 1);
  assert.equal(effectiveLuck(Infinity, P), 1);
  assert.equal(tierFor(0, 1000, P), COMMON, "even at the cap, the lowest roll is still common");
});

test("bad-luck-counts-as-none", () => {
  assert.deepEqual(chances(-3, P), chances(0, P));
  assert.deepEqual(chances(NaN, P), chances(0, P));
  assert.deepEqual(chances(undefined, P), chances(0, P));
  assert.equal(tierFor(0.7, -3, P), UNCOMMON);
});

test("power-rises-with-tier", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((t) => powerOf(t, 10, P)), [10, 14, 20, 27, 38]);
  const s = reduce(initialState(P), { type: "roll", roll: 0.999, basePower: 10 }, P);
  assert.equal(s.tier, LEGENDARY);
  assert.equal(s.power, 38);
});

test("odd-rolls-stay-in-range", () => {
  assert.equal(tierFor(1, 0, P), LEGENDARY);
  assert.equal(tierFor(7, 0, P), LEGENDARY);
  assert.equal(tierFor(-0.5, 0, P), COMMON);
  assert.equal(tierFor(NaN, 0, P), COMMON);
  assert.equal(tierFor(0.9999999999999999, 0, P), LEGENDARY);
});

test("chances-add-up-to-one", () => {
  for (const luck of [0, 0.25, 0.5, 1]) {
    const total = chances(luck, P).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - 1) < 1e-12, `luck ${luck} adds up to ${total}`);
  }
});

test("drops-are-counted", () => {
  let s = initialState(P);
  for (const roll of [0.1, 0.2, 0.7, 0.999]) s = reduce(s, { type: "roll", roll }, P);
  assert.deepEqual(s.counts, [2, 1, 0, 0, 1]);
  assert.equal(s.rolls, 4);
});

test("power-comes-from-the-tier", () => {
  assert.equal(powerOf(EPIC, 0, P), 0);
  assert.equal(powerOf(EPIC, -10, P), 0);
  assert.equal(powerOf(EPIC, NaN, P), 0);
  assert.equal(powerOf(COMMON, 10, P), 10);
  const flat = { ...P, powerStep: 1 };
  assert.equal(powerOf(LEGENDARY, 10, flat), 10);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

test("property: chances are all positive and add up to one", (t) => {
  forAll(t, 101, 500, (r) => {
    const params = anyParams(r);
    const odds = chances(real(r, -2, 8), params);
    assert.ok(odds.every((o) => o > 0), "a tier became impossible");
    assert.ok(Math.abs(odds.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  });
});

test("property: while the luck cap is below the rarity step minus 1, rarer tiers stay rarer at every luck", (t) => {
  forAll(t, 105, 500, (r) => {
    const params = anyParams(r);
    if (params.luckCap >= params.rarityStep - 1) return;
    const odds = chances(real(r, 0, params.luckCap), params);
    for (let i = 1; i < odds.length; i++) assert.ok(odds[i] < odds[i - 1]);
  });
});

test("property: a higher roll never gives a lower tier, and more luck never gives a lower tier", (t) => {
  forAll(t, 102, 500, (r) => {
    const params = anyParams(r);
    const a = r();
    const b = r();
    const [lo, hi] = a < b ? [a, b] : [b, a];
    const luck = real(r, 0, params.luckCap);
    assert.ok(tierFor(lo, luck, params) <= tierFor(hi, luck, params));
    const more = real(r, luck, params.luckCap);
    if (params.rarityStep >= 1) assert.ok(tierFor(a, more, params) >= tierFor(a, luck, params), `roll ${a}: luck ${luck} to ${more}`);
  });
});

test("property: power never drops as the tier rises", (t) => {
  forAll(t, 103, 300, (r) => {
    const params = anyParams(r);
    const base = real(r, 0, 500);
    for (let tier = 1; tier < TIERS.length; tier++) assert.ok(powerOf(tier, base, params) >= powerOf(tier - 1, base, params));
  });
});

test("property: drops follow the stated chances", (t) => {
  forAll(t, 104, 6, (r, run) => {
    const luck = [0, 0.3, 1][run % 3];
    const odds = chances(luck, P);
    const rng = seeded(500 + run);
    let s = initialState(P);
    const n = 20000;
    for (let i = 0; i < n; i++) s = reduce(s, { type: "roll", roll: rng(), luck }, P);
    assert.equal(s.counts.reduce((a, b) => a + b, 0), n);
    odds.forEach((o, i) => assert.ok(Math.abs(s.counts[i] / n - o) < 0.012, `tier ${i}: ${s.counts[i] / n} against ${o}`));
  });
});
