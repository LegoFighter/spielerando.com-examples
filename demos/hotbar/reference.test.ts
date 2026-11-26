import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, heldOf, initialState, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const bar = (slots: (string | null)[], selected = 0, held: Record<string, number> = {}): State => ({ slots, selected, held, outcome: "ok", used: null });
const scroll = (s: State, delta: number, p: Params = P) => reduce(s, { type: "scroll", delta }, p);

test("number-key-selects-that-slot", () => {
  const s = reduce(initialState(P), { type: "select", slot: 4 }, P);
  assert.equal(s.selected, 4);
  assert.equal(s.outcome, "ok");
});

test("number-key-out-of-range-ignored", () => {
  const before = bar(["a", null, null], 1);
  for (const slot of [3, -1, 99, 1.5, Number.NaN]) {
    const s = reduce(before, { type: "select", slot }, P);
    assert.equal(s.selected, 1, `slot ${slot}`);
    assert.equal(s.outcome, "ignored");
  }
});

test("scroll-wraps-around-both-ways", () => {
  const p = { ...P, skipEmpty: 0 };
  const all = bar(new Array(9).fill(null), 8);
  assert.equal(scroll(all, 1, p).selected, 0);
  assert.equal(scroll({ ...all, selected: 0 }, -1, p).selected, 8, "backwards from the first slot");
  assert.equal(scroll({ ...all, selected: 0 }, -10, p).selected, 8, "ten clicks back is one step back plus a full lap");
});

test("scroll-stops-at-the-end-without-wrap", () => {
  const p = { ...P, wrap: 0, skipEmpty: 0 };
  const end = bar(new Array(9).fill(null), 7);
  assert.equal(scroll(end, 5, p).selected, 8);
  assert.equal(scroll({ ...end, selected: 1 }, -5, p).selected, 0);
});

test("scroll-skips-empty-slots", () => {
  const s = bar(["a", null, null, "b", null], 0);
  assert.equal(scroll(s, 1).selected, 3);
  assert.equal(scroll({ ...s, selected: 3 }, 1).selected, 0, "wraps over the empty ones");
  assert.equal(scroll({ ...s, selected: 0 }, -1).selected, 3);
  assert.equal(scroll({ ...s, selected: 1 }, 1).selected, 3, "from an empty slot the next filled one");
  assert.equal(scroll(bar([null, null, null], 1), 1).selected, 1, "an empty bar has nowhere to go");
});

test("scroll-by-several-steps", () => {
  const s = bar(["a", "b", "c", null], 0);
  assert.equal(scroll(s, 2).selected, 2);
  assert.equal(scroll(s, 4).selected, 1, "four steps over three filled slots is one past the start");
});

test("assign-moves-item-never-copies", () => {
  const s = reduce(bar(["sword", "bow", null]), { type: "assign", slot: 2, item: "sword" }, P);
  assert.deepEqual(s.slots, [null, "bow", "sword"]);
  const swap = reduce(bar(["sword", "bow", null]), { type: "assign", slot: 1, item: "sword" }, P);
  assert.deepEqual(swap.slots, ["bow", "sword", null], "dropped on a filled slot the two trade places");
  assert.deepEqual(reduce(swap, { type: "assign", slot: 1, item: "sword" }, P).slots, swap.slots, "same slot again changes nothing");
  assert.deepEqual(reduce(swap, { type: "assign", slot: 0, item: null }, P).slots, [null, "sword", null]);
});

test("use-spends-one-from-held", () => {
  let s = bar(["potion"], 0, { potion: 2 });
  s = reduce(s, { type: "use" }, P);
  assert.equal(s.outcome, "used");
  assert.equal(s.used, "potion");
  assert.equal(heldOf(s, "potion"), 1);
});

test("shortcut-stays-when-none-left", () => {
  let s = bar(["potion"], 0, { potion: 1 });
  s = reduce(reduce(s, { type: "use" }, P), { type: "use" }, P);
  assert.equal(s.outcome, "none-left");
  assert.equal(s.used, null);
  assert.equal(s.slots[0], "potion", "the shortcut is still there");
  s = reduce(s, { type: "give", item: "potion", count: 3 }, P);
  assert.equal(reduce(s, { type: "use" }, P).outcome, "used");
});

test("edge: using an empty slot does nothing", () => {
  const s = reduce(bar([null, "a"], 0, { a: 5 }), { type: "use" }, P);
  assert.equal(s.outcome, "ignored");
  assert.equal(heldOf(s, "a"), 5);
});

test("edge: a wheel value with a fraction or zero is ignored", () => {
  const before = bar(["a", "b"], 0);
  for (const delta of [0, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(scroll(before, delta).outcome, "ignored", `delta ${delta}`);
});

test("edge: an item with an odd name is not mistaken for something already held", () => {
  const s = bar(["constructor"], 0);
  assert.equal(heldOf(s, "constructor"), 0);
  assert.equal(reduce(s, { type: "use" }, P).outcome, "none-left");
});

test("edge: the huge wheel value ends", () => {
  const s = scroll(bar(["a", "b", "c"], 0), 1_000_000);
  assert.ok(s.selected >= 0 && s.selected < 3);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, max)])])) as unknown as Params;
}

const ITEMS = ["a", "b", "c", "d"];
function anyAction(r: Rng, p: Params): Action {
  return pick<Action>(r, [
    { type: "select", slot: int(r, -1, p.slots) },
    { type: "scroll", delta: int(r, -12, 12) },
    { type: "assign", slot: int(r, -1, p.slots), item: pick<string | null>(r, [...ITEMS, null]) },
    { type: "give", item: pick(r, ITEMS), count: int(r, -1, 3) },
    { type: "use" },
    { type: "use" },
  ]);
}

test("property: the selection is always a real slot, items appear once, and nothing goes below zero", (t) => {
  forAll(t, 91, 500, (r) => {
    const p = anyParams(r);
    let s = initialState(p);
    for (let i = 0; i < 200; i++) {
      const a = anyAction(r, p);
      const next = reduce(s, a, p);
      assert.ok(next.selected >= 0 && next.selected < p.slots, `selected ${next.selected}`);
      assert.equal(next.slots.length, p.slots);
      const filled = next.slots.filter((x): x is string => x !== null);
      assert.equal(new Set(filled).size, filled.length, "an item is on the bar twice");
      for (const item of ITEMS) assert.ok(heldOf(next, item) >= 0);
      if (a.type === "use" && next.outcome === "used") assert.equal(heldOf(next, next.used as string), heldOf(s, next.used as string) - 1);
      if (a.type === "scroll" && p.skipEmpty === 1 && s.slots[next.selected] === null) assert.equal(next.selected, s.selected, "never lands on an empty slot unless it was already there");
      s = next;
    }
  });
});
