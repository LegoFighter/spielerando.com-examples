import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type Slot, type State, initialState, limitFor, reduce, total } from "./reference.ts";

const P = DEFAULT_PARAMS;
const stack = (item: string, count: number, limit = 16): Slot => ({ item, count, limit });
const bag = (...slots: Slot[]): State => ({ slots: [...slots, ...new Array<Slot>(Math.max(0, P.slots - slots.length)).fill(null)], rejected: 0 });
const counts = (s: State) => s.slots.map((x) => (x ? x.count : 0));

test("add-tops-up-before-new-stack", () => {
  const s = reduce(bag(stack("arrow", 38, 40), null, stack("arrow", 10, 40)), { type: "add", item: "arrow", count: 5, limit: 40 }, P);
  assert.deepEqual(counts(s).slice(0, 3), [40, 0, 13]);
  assert.equal(s.rejected, 0);
});

test("add-reports-leftover", () => {
  let s = initialState({ ...P, slots: 2 });
  s = reduce(s, { type: "add", item: "ore", count: 30, limit: 10 }, { ...P, slots: 2 });
  assert.deepEqual(counts(s), [10, 10]);
  assert.equal(s.rejected, 10);
  assert.equal(total(s.slots, "ore") + s.rejected, 30);
});

test("unstackable-never-share", () => {
  let s = reduce(initialState(P), { type: "add", item: "sword", count: 3, limit: 1 }, P);
  assert.deepEqual(counts(s).slice(0, 4), [1, 1, 1, 0]);
  s = reduce(s, { type: "merge", from: 0, to: 1 }, P);
  assert.deepEqual(counts(s).slice(0, 3), [1, 1, 1]);
});

test("merge-moves-only-what-fits", () => {
  const s = reduce(bag(stack("herb", 10), stack("herb", 10)), { type: "merge", from: 0, to: 1 }, P);
  assert.deepEqual(counts(s).slice(0, 2), [4, 16]);
});

test("merge-different-items-refused", () => {
  const before = bag(stack("herb", 3), stack("rope", 3));
  assert.equal(reduce(before, { type: "merge", from: 0, to: 1 }, P), before);
});

test("split-needs-room-to-spare", () => {
  const before = bag(stack("herb", 5), stack("herb", 2));
  assert.equal(reduce(before, { type: "split", from: 0, to: 1, count: 2 }, P), before, "target slot is taken");
  const whole5 = bag(stack("herb", 5), null);
  assert.equal(reduce(whole5, { type: "split", from: 0, to: 1, count: 5 }, P), whole5, "taking everything is a move, not a split");
  const one = bag(stack("herb", 1), null);
  assert.equal(reduce(one, { type: "splitHalf", from: 0, to: 1 }, P), one, "a single item cannot be split");
});

test("split-half-rounds-up", () => {
  const s = reduce(bag(stack("herb", 7), null), { type: "splitHalf", from: 0, to: 1 }, P);
  assert.deepEqual(counts(s).slice(0, 2), [3, 4]);
});

test("tidy-keeps-every-item", () => {
  const before = bag(stack("herb", 10), null, stack("rope", 3), stack("herb", 10), stack("herb", 5));
  const s = reduce(before, { type: "tidy" }, P);
  assert.deepEqual(s.slots.slice(0, 4), [stack("herb", 16), stack("rope", 3), stack("herb", 9), null]);
  assert.equal(total(s.slots, "herb"), 25);
  assert.deepEqual(reduce(s, { type: "tidy" }, P).slots, s.slots, "a second tidy changes nothing");
});

test("fractional-count-refused", () => {
  const before = bag(stack("herb", 3));
  for (const count of [2.5, 0, -4, Number.NaN]) {
    const s = reduce(before, { type: "add", item: "herb", count }, P);
    assert.deepEqual(s.slots, before.slots, `count ${count}`);
  }
  const split = bag(stack("herb", 6), null);
  assert.equal(reduce(split, { type: "split", from: 0, to: 1, count: 1.5 }, P), split);
});

test("edge: a stack dropped onto itself or off the end does nothing", () => {
  const before = bag(stack("herb", 3));
  assert.equal(reduce(before, { type: "merge", from: 0, to: 0 }, P), before);
  assert.equal(reduce(before, { type: "merge", from: 0, to: 99 }, P), before);
  assert.equal(reduce(before, { type: "split", from: -1, to: 2, count: 1 }, P), before);
});

test("edge: a stack above a lowered limit is left alone and takes no more", () => {
  const before = bag(stack("herb", 30, 16));
  const s = reduce(before, { type: "add", item: "herb", count: 4, limit: 16 }, P);
  assert.equal(s.slots[0]?.count, 30);
  assert.equal(s.slots[1]?.count, 4);
  assert.equal(reduce(bag(stack("herb", 30, 16), stack("herb", 2)), { type: "merge", from: 1, to: 0 }, P).slots[1]?.count, 2);
});

test("edge: a bad limit falls back to the default", () => {
  for (const limit of [0, -3, 2.5, Number.NaN, undefined]) assert.equal(limitFor(limit, P), P.defaultLimit);
  assert.equal(limitFor(40, P), 40);
  const s = reduce(initialState(P), { type: "add", item: "x", count: 20, limit: 0 }, P);
  assert.deepEqual(counts(s).slice(0, 2), [16, 4]);
});

test("edge: a partial pickup keeps the rest outside", () => {
  const p = { ...P, slots: 1 };
  const s = reduce(initialState(p), { type: "add", item: "arrow", count: 30, limit: 20 }, p);
  assert.equal(s.slots[0]?.count, 20);
  assert.equal(s.rejected, 10);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, Math.min(max, 40))])])) as unknown as Params;
}

const ITEMS = ["a", "b", "c"];
function anyAction(r: Rng, p: Params): Action {
  const slot = () => int(r, -1, p.slots);
  return pick<Action>(r, [
    { type: "add", item: pick(r, ITEMS), count: int(r, -2, 60), limit: pick(r, [1, 5, 16, undefined, 0]) },
    { type: "merge", from: slot(), to: slot() },
    { type: "split", from: slot(), to: slot(), count: int(r, 0, 20) },
    { type: "splitHalf", from: slot(), to: slot() },
    { type: "tidy" },
  ]);
}

test("property: moving, merging, splitting and tidying never change what the bag holds", (t) => {
  forAll(t, 71, 400, (r) => {
    const p = anyParams(r);
    let s = initialState(p);
    for (let i = 0; i < 150; i++) {
      const a = anyAction(r, p);
      const before = ITEMS.map((x) => total(s.slots, x));
      const next = reduce(s, a, p);
      const after = ITEMS.map((x) => total(next.slots, x));
      if (a.type === "add") {
        const gained = after.reduce((x, y) => x + y, 0) - before.reduce((x, y) => x + y, 0);
        const wanted = Number.isInteger(a.count) && a.count > 0 ? a.count : 0;
        assert.equal(gained + next.rejected, wanted, "everything offered is either in the bag or reported back");
      } else assert.deepEqual(after, before, a.type);
      assert.equal(next.slots.length, p.slots);
      for (const slot of next.slots) if (slot) assert.ok(Number.isInteger(slot.count) && slot.count >= 1 && slot.count <= slot.limit, `count ${slot.count} limit ${slot.limit}`);
      s = next;
    }
  });
});

test("property: tidy leaves at most one unfinished stack per item", (t) => {
  forAll(t, 72, 300, (r) => {
    const p = anyParams(r);
    let s = initialState(p);
    for (let i = 0; i < 60; i++) s = reduce(s, anyAction(r, p), p);
    const tidy = reduce(s, { type: "tidy" }, p);
    for (const item of ITEMS) {
      const open = tidy.slots.filter((x) => x && x.item === item && x.count < x.limit);
      assert.ok(open.length <= 1, `${open.length} unfinished stacks of ${item}`);
    }
    const firstEmpty = tidy.slots.indexOf(null);
    if (firstEmpty >= 0) assert.ok(tidy.slots.slice(firstEmpty).every((x) => x === null), "empty slots are at the back");
  });
});
