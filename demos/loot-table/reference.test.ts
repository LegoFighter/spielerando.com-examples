import assert from "node:assert/strict";
import test from "node:test";
import { forAll, int, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, DEFAULT_TABLE, type Entry, initialState, pickIndex, probability, reduce, totalWeight, uniformBelow, validateTable } from "./reference.ts";

function anyTable(r: Rng): Entry[] {
  const size = int(r, 1, 12);
  const table = Array.from({ length: size }, (_, i) => ({ id: `e${i}`, weight: int(r, 0, 60) }));
  if (totalWeight(table) === 0) table[int(r, 0, size - 1)].weight = int(r, 1, 60);
  return table;
}

/** A sum of fractions in exact arithmetic. */
function sumFractions(table: Entry[]): { num: bigint; den: bigint } {
  let num = BigInt(0);
  let den = BigInt(1);
  table.forEach((_, i) => {
    const p = probability(table, i);
    num = num * BigInt(p.den) + BigInt(p.num) * den;
    den = den * BigInt(p.den);
  });
  return { num, den };
}

test("roll-lands-on-the-entry-the-weights-say", () => {
  const table = [{ id: "a", weight: 2 }, { id: "b", weight: 3 }, { id: "c", weight: 1 }];
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((roll) => pickIndex(table, roll)), [0, 0, 1, 1, 1, 2]);
});

test("zero-weight-never-drops", () => {
  const table = [{ id: "a", weight: 0 }, { id: "b", weight: 2 }, { id: "c", weight: 0 }];
  assert.deepEqual([0, 1].map((roll) => pickIndex(table, roll)), [1, 1]);
});

test("probabilities-are-exact-and-sum-to-one", () => {
  const thirds = [{ id: "a", weight: 1 }, { id: "b", weight: 1 }, { id: "c", weight: 1 }];
  assert.deepEqual(probability(thirds, 0), { num: 1, den: 3 });
  const sum = sumFractions(thirds);
  assert.equal(sum.num, sum.den);
  assert.deepEqual(probability(DEFAULT_TABLE, 3), { num: 1, den: 20 });
});

test("same-seed-same-drops", () => {
  const params = { ...DEFAULT_PARAMS, rollsPerOpening: 5 };
  const a = reduce(initialState(params), { type: "open" }, params);
  const b = reduce(initialState(params), { type: "open" }, params);
  assert.deepEqual(a, b);
  const other = reduce(initialState({ ...params, seed: 2 }), { type: "open" }, params);
  assert.notDeepEqual(a.drops, other.drops);
});

test("every-roll-in-range-lands", () => {
  const total = totalWeight(DEFAULT_TABLE);
  for (let roll = 0; roll < total; roll++) assert.ok(pickIndex(DEFAULT_TABLE, roll) >= 0);
});

test("roll-past-the-total-lands-nowhere", () => {
  assert.equal(pickIndex(DEFAULT_TABLE, totalWeight(DEFAULT_TABLE)), -1);
});

test("empty-table-drops-nothing", () => {
  const empty = reduce(initialState(DEFAULT_PARAMS, []), { type: "open" }, DEFAULT_PARAMS);
  assert.deepEqual(empty.drops, []);
  assert.equal(empty.opened, 1);
  const zero = reduce(initialState(DEFAULT_PARAMS, [{ id: "a", weight: 0 }]), { type: "open" }, DEFAULT_PARAMS);
  assert.deepEqual(zero.drops, []);
});

test("rejection-removes-modulo-bias", () => {
  // A limit just over half the range: plain modulo would make the low values twice as likely.
  const limit = 0xaaaaaaab;
  let rng = 5;
  let low = 0;
  const draws = 40000;
  for (let i = 0; i < draws; i++) {
    const roll = uniformBelow(rng, limit);
    rng = roll.rng;
    if (roll.value < limit / 2) low++;
  }
  assert.ok(Math.abs(low / draws - 0.5) < 0.01, `share of the low half: ${low / draws}`);
});

test("validate-finds-bad-tables", () => {
  assert.deepEqual(validateTable(DEFAULT_TABLE), []);
  assert.ok(validateTable([{ id: "a", weight: 0.5 }]).length > 0);
  assert.ok(validateTable([{ id: "a", weight: -1 }]).length > 0);
  assert.ok(validateTable([{ id: "a", weight: 1 }, { id: "a", weight: 1 }]).length > 0);
  // a total past 2^32 leaves the draw no number to keep, so it would never end
  assert.deepEqual(validateTable([{ id: "a", weight: 2 ** 32 }]), []);
  assert.ok(validateTable([{ id: "a", weight: 2 ** 32 }, { id: "b", weight: 1 }]).length > 0);
  assert.ok(validateTable([]).length > 0);
});

test("a-table-that-skipped-the-check-stops-instead-of-freezing", () => {
  // Found while writing the symptom page on the freeze (content/fixes/game-freezes-when-loot-drops):
  // validateTable refused such a table, but opening it without that check still drew for ever.
  for (const table of [[{ id: "a", weight: 2 ** 32 }, { id: "b", weight: 1 }], [{ id: "a", weight: Number.NaN }]]) {
    assert.throws(() => reduce(initialState(DEFAULT_PARAMS, table), { type: "open" }, DEFAULT_PARAMS), RangeError);
  }
});

test("property: of all rolls, exactly the weight land on each entry", (t) => {
  forAll(t, 71, 500, (r) => {
    const table = anyTable(r);
    const hits = table.map(() => 0);
    for (let roll = 0; roll < totalWeight(table); roll++) hits[pickIndex(table, roll)]++;
    assert.deepEqual(hits, table.map((e) => e.weight));
  });
});

test("property: the probabilities sum to exactly one", (t) => {
  forAll(t, 72, 500, (r) => {
    const sum = sumFractions(anyTable(r));
    assert.equal(sum.num, sum.den);
  });
});

test("property: every drop is an entry that can drop", (t) => {
  forAll(t, 73, 300, (r) => {
    const table = anyTable(r);
    const params = { seed: int(r, 0, 1 << 30), rollsPerOpening: int(r, 1, 8) };
    let s = initialState(params, table);
    for (let i = 0; i < 50; i++) {
      s = reduce(s, { type: "open" }, params);
      assert.equal(s.drops.length, params.rollsPerOpening);
      for (const id of s.drops) assert.ok(table.some((e) => e.id === id && e.weight > 0));
    }
  });
});

test("property: drop shares come near the exact chances", (t) => {
  forAll(t, 74, 30, (r) => {
    const table = anyTable(r);
    const params = { seed: int(r, 0, 1 << 30), rollsPerOpening: 20000 };
    const { drops } = reduce(initialState(params, table), { type: "open" }, params);
    const total = totalWeight(table);
    for (const e of table) {
      const share = drops.filter((id) => id === e.id).length / drops.length;
      assert.ok(Math.abs(share - e.weight / total) < 0.02, `${e.id}: ${share} against ${e.weight / total}`);
    }
  });
});

test("property: a roll is always below its limit", (t) => {
  forAll(t, 75, 2000, (r) => {
    const limit = int(r, 1, 0x7fffffff);
    const roll = uniformBelow(int(r, 0, 0x7fffffff), limit);
    assert.ok(Number.isInteger(roll.value) && roll.value >= 0 && roll.value < limit);
  });
});
