import assert from "node:assert/strict";
import test from "node:test";
import { forAll, int, pick, real, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, initialState, reduce, total } from "./reference.ts";

const P = DEFAULT_PARAMS;
const ITEMS = ["wood", "stone", "rope"];

function holding(...stacks: ([string, number] | null)[]): State {
  const s = initialState(P);
  return { ...s, slots: s.slots.map((_, i) => (stacks[i] ? { item: stacks[i]![0], count: stacks[i]![1] } : null)) };
}

const totals = (s: State) => ITEMS.map((item) => total(s.slots, item));

test("move-onto-empty-slot", () => {
  const s = reduce(holding(["wood", 5]), { type: "move", from: 0, to: 3 }, P);
  assert.equal(s.slots[0], null);
  assert.deepEqual(s.slots[3], { item: "wood", count: 5 });
});

test("move-onto-other-stack-swaps", () => {
  const s = reduce(holding(["wood", 5], ["stone", 2]), { type: "move", from: 0, to: 1 }, P);
  assert.deepEqual(s.slots[0], { item: "stone", count: 2 });
  assert.deepEqual(s.slots[1], { item: "wood", count: 5 });
});

test("slot-paired-with-itself-does-nothing", () => {
  const start = holding(["wood", 5]);
  assert.equal(reduce(start, { type: "move", from: 0, to: 0 }, P), start);
  assert.equal(reduce(start, { type: "merge", from: 0, to: 0 }, P), start);
  assert.equal(reduce(start, { type: "split", from: 0, to: 0, count: 2 }, P), start);
});

test("slot-off-the-end-does-nothing", () => {
  const start = holding(["wood", 5]);
  for (const to of [-1, P.slots, 2.5]) assert.equal(reduce(start, { type: "move", from: 0, to }, P), start);
});

test("split-leaves-something-behind", () => {
  const s = reduce(holding(["wood", 5]), { type: "split", from: 0, to: 1, count: 2 }, P);
  assert.deepEqual(s.slots[0], { item: "wood", count: 3 });
  assert.deepEqual(s.slots[1], { item: "wood", count: 2 });
  const start = holding(["wood", 5]);
  assert.equal(reduce(start, { type: "split", from: 0, to: 1, count: 5 }, P), start);
  assert.equal(reduce(start, { type: "split", from: 0, to: 1, count: 0 }, P), start);
});

test("split-needs-an-empty-slot", () => {
  const start = holding(["wood", 5], ["stone", 1]);
  assert.equal(reduce(start, { type: "split", from: 0, to: 1, count: 2 }, P), start);
});

test("merge-stops-at-the-cap", () => {
  const s = reduce(holding(["wood", 15], ["wood", 10]), { type: "merge", from: 0, to: 1 }, P);
  assert.deepEqual(s.slots[0], { item: "wood", count: 5 });
  assert.deepEqual(s.slots[1], { item: "wood", count: 20 });
});

test("merge-empties-the-slot-it-pours-out", () => {
  const s = reduce(holding(["wood", 4], ["wood", 10]), { type: "merge", from: 0, to: 1 }, P);
  assert.equal(s.slots[0], null);
  assert.deepEqual(s.slots[1], { item: "wood", count: 14 });
});

test("merge-of-different-items-does-nothing", () => {
  const start = holding(["wood", 4], ["stone", 10]);
  assert.equal(reduce(start, { type: "merge", from: 0, to: 1 }, P), start);
});

test("add-fills-stacks-then-empty-slots-and-reports-the-rest", () => {
  const params: Params = { slots: 2, maxStack: 10 };
  let s: State = { slots: [{ item: "wood", count: 8 }, null], rejected: 0 };
  s = reduce(s, { type: "add", item: "wood", count: 20 }, params);
  assert.deepEqual(s.slots, [{ item: "wood", count: 10 }, { item: "wood", count: 10 }]);
  assert.equal(s.rejected, 8);
});

test("remove-is-all-or-nothing", () => {
  const start = holding(["wood", 3], ["wood", 3]);
  const refused = reduce(start, { type: "remove", item: "wood", count: 7 }, P);
  assert.deepEqual(refused.slots, start.slots);
  assert.equal(refused.rejected, 7);
  const taken = reduce(start, { type: "remove", item: "wood", count: 4 }, P);
  assert.equal(total(taken.slots, "wood"), 2);
  assert.ok(taken.slots.every((s) => s === null || s.count > 0));
});

function anyAction(r: Rng, params: Params): Action {
  const slot = () => (r() < 0.1 ? int(r, -2, params.slots + 2) : int(r, 0, params.slots - 1));
  return pick<Action>(r, [
    { type: "move", from: slot(), to: slot() },
    { type: "split", from: slot(), to: slot(), count: int(r, -1, 30) },
    { type: "merge", from: slot(), to: slot() },
  ]);
}

function filled(r: Rng, params: Params): State {
  let s = initialState(params);
  for (let i = 0; i < 12; i++) s = reduce(s, { type: "add", item: pick(r, ITEMS), count: int(r, 1, 40) }, params);
  return s;
}

const anyParams = (r: Rng): Params => ({ slots: int(r, 1, 16), maxStack: int(r, 1, 40) });

test("property: move, split and merge never change any item's total", (t) => {
  forAll(t, 81, 500, (r) => {
    const params = anyParams(r);
    let s = filled(r, params);
    const before = totals(s);
    for (let i = 0; i < 100; i++) {
      s = reduce(s, anyAction(r, params), params);
      assert.deepEqual(totals(s), before);
    }
  });
});

test("property: no stack is ever empty or over the cap", (t) => {
  forAll(t, 82, 500, (r) => {
    const params = anyParams(r);
    let s = filled(r, params);
    for (let i = 0; i < 100; i++) {
      s = reduce(s, anyAction(r, params), params);
      for (const slot of s.slots) if (slot) assert.ok(slot.count > 0 && slot.count <= params.maxStack);
      assert.equal(s.slots.length, params.slots);
    }
  });
});

test("property: an add accounts for everything", (t) => {
  forAll(t, 83, 500, (r) => {
    const params = anyParams(r);
    const s = filled(r, params);
    const item = pick(r, ITEMS);
    const count = Math.floor(real(r, 1, 200));
    const next = reduce(s, { type: "add", item, count }, params);
    assert.equal(total(next.slots, item) + next.rejected, total(s.slots, item) + count);
  });
});

test("property: a remove takes the amount or nothing", (t) => {
  forAll(t, 84, 500, (r) => {
    const params = anyParams(r);
    const s = filled(r, params);
    const item = pick(r, ITEMS);
    const count = int(r, 1, 120);
    const next = reduce(s, { type: "remove", item, count }, params);
    const have = total(s.slots, item);
    assert.equal(total(next.slots, item), have >= count ? have - count : have);
  });
});
