import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real } from "../../proofs/property.ts";
import { type Action, type Catalog, type Params, DEFAULT_PARAMS, count, holds, initialState, isOn, reduce, restore, unknownNames } from "./reference.ts";

const CATALOG: Catalog = {
  flags: ["bridge-down", "met-the-smith", "lamp-lit", "storm-over"],
  counters: { "keys-found": 3, "moths-caught": 10 },
};
const set = (flag: string): Action => ({ kind: "set", flag });
const clear = (flag: string): Action => ({ kind: "clear", flag });
const add = (counter: string, by: number): Action => ({ kind: "add", counter, by });
const P = DEFAULT_PARAMS;
const fresh = () => initialState(P);

test("setting-a-flag-turns-it-on", () => {
  const s = reduce(fresh(), set("bridge-down"), CATALOG, P);
  assert.equal(isOn(s, "bridge-down"), true);
  assert.equal(isOn(s, "lamp-lit"), false);
  assert.equal(s.result, "changed");
});

test("setting-twice-changes-nothing", () => {
  const once = reduce(fresh(), set("bridge-down"), CATALOG, P);
  const twice = reduce(once, set("bridge-down"), CATALOG, P);
  assert.equal(twice.result, "unchanged");
  assert.deepEqual(twice.flags, ["bridge-down"]);
  assert.equal(twice.history.length, 1);
});

test("clearing-turns-it-off", () => {
  let s = reduce(fresh(), set("lamp-lit"), CATALOG, P);
  s = reduce(s, clear("lamp-lit"), CATALOG, P);
  assert.equal(isOn(s, "lamp-lit"), false);
  assert.deepEqual(s.flags, []);
  assert.equal(reduce(s, clear("lamp-lit"), CATALOG, P).result, "unchanged");
});

test("unknown-name-is-refused", () => {
  const before = reduce(fresh(), set("bridge-down"), CATALOG, P);
  const after = reduce(before, set("bridge-dwon"), CATALOG, P);
  assert.equal(after.result, "unknown-name");
  assert.deepEqual(after.flags, before.flags);
  assert.deepEqual(after.history, before.history);
  assert.equal(reduce(before, add("keys-fund", 1), CATALOG, P).result, "unknown-name");
});

test("counters-stop-at-their-ends", () => {
  let s = reduce(fresh(), add("keys-found", 5), CATALOG, P);
  assert.equal(count(s, "keys-found"), 3);
  s = reduce(s, add("keys-found", -10), CATALOG, P);
  assert.equal(count(s, "keys-found"), 0);
  assert.equal(reduce(s, add("keys-found", -1), CATALOG, P).result, "unchanged");
});

test("empty-condition-always-holds", () => {
  const s = fresh();
  assert.equal(holds(s, {}), true);
  assert.equal(holds(s, { all: [], any: [], none: [] }), true);
});

test("condition-needs-all-any-and-none", () => {
  let s = reduce(fresh(), set("bridge-down"), CATALOG, P);
  assert.equal(holds(s, { all: ["bridge-down", "lamp-lit"] }), false);
  assert.equal(holds(s, { any: ["lamp-lit", "bridge-down"] }), true);
  assert.equal(holds(s, { any: ["lamp-lit", "storm-over"] }), false);
  assert.equal(holds(s, { none: ["lamp-lit"] }), true);
  s = reduce(s, set("lamp-lit"), CATALOG, P);
  assert.equal(holds(s, { all: ["bridge-down", "lamp-lit"] }), true);
  assert.equal(holds(s, { none: ["lamp-lit"] }), false);
});

test("counter-condition-needs-enough", () => {
  let s = reduce(fresh(), add("keys-found", 2), CATALOG, P);
  assert.equal(holds(s, { atLeast: { "keys-found": 3 } }), false);
  s = reduce(s, add("keys-found", 1), CATALOG, P);
  assert.equal(holds(s, { atLeast: { "keys-found": 3 } }), true);
  assert.equal(holds(fresh(), { atLeast: { "moths-caught": 1 } }), false);
});

test("history-keeps-only-the-latest", () => {
  const params = { ...P, historyLimit: 3 };
  let s = initialState(params);
  for (const flag of CATALOG.flags) s = reduce(s, set(flag), CATALOG, params);
  s = reduce(s, add("moths-caught", 4), CATALOG, params);
  assert.deepEqual(s.history, [
    { name: "lamp-lit", value: true },
    { name: "storm-over", value: true },
    { name: "moths-caught", value: 4 },
  ]);
});

test("a-mistyped-name-in-a-condition-is-found-and-fails", () => {
  const s = reduce(fresh(), set("bridge-down"), CATALOG, P);
  const typo = { all: ["bridge-dwon"], atLeast: { "keys-fnd": 1 } };
  assert.equal(holds(s, typo), false);
  assert.deepEqual(unknownNames(CATALOG, typo), ["bridge-dwon", "keys-fnd"]);
  assert.deepEqual(unknownNames(CATALOG, { all: ["bridge-down"], none: ["lamp-lit"] }), []);
});

test("an-old-save-is-brought-in-line-with-the-game", () => {
  const saved = { flags: ["storm-over", "ghost-seen", "bridge-down", "bridge-down"], counters: { "keys-found": 9, "old-coins": 4, "moths-caught": 0 } };
  const s = restore(saved, CATALOG, P);
  assert.deepEqual(s.flags, ["bridge-down", "storm-over"]);
  assert.deepEqual(s.counters, { "keys-found": 3 });
  assert.equal(count(s, "old-coins"), 0);
});

test("a-count-that-is-not-a-whole-number-is-refused", () => {
  for (const by of [1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const s = reduce(fresh(), add("keys-found", by), CATALOG, P);
    assert.equal(s.result, "bad-amount");
    assert.equal(count(s, "keys-found"), 0);
  }
});

test("a-name-that-every-object-has-is-still-unknown", () => {
  // "toString" and "constructor" are not in the catalog, but every object in JavaScript answers to
  // them. They were taken for counters: the store grew a counter that is not a number.
  const s = reduce(fresh(), add("toString", 1), CATALOG, P);
  assert.equal(s.result, "unknown-name");
  assert.deepEqual(s.counters, {});
  assert.equal(count(fresh(), "constructor"), 0);
  assert.deepEqual(unknownNames(CATALOG, { atLeast: { constructor: 1 } }), ["constructor"]);
  assert.equal(holds(fresh(), { atLeast: { toString: 1 } }), false);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

test("property: names stay known, counters stay in range, history stays short", (t) => {
  forAll(t, 71, 400, (r) => {
    const params = Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, max)])])) as unknown as Params;
    let s = initialState(params);
    for (let i = 0; i < 150; i++) {
      const before = s;
      const name = pick(r, [...CATALOG.flags, "typo-a", "typo-b"]);
      const counter = pick(r, ["keys-found", "moths-caught", "typo-c"]);
      const action: Action = pick<Action>(r, [set(name), clear(name), add(counter, pick(r, [int(r, -12, 12), real(r, -3, 3)]))]);
      s = reduce(s, action, CATALOG, params);
      for (const f of s.flags) assert.ok(CATALOG.flags.includes(f), `unknown flag ${f}`);
      assert.deepEqual(s.flags, [...new Set(s.flags)].sort());
      for (const [c, v] of Object.entries(s.counters)) assert.ok(Number.isInteger(v) && v > 0 && v <= CATALOG.counters[c], `counter ${c} is ${v}`);
      assert.ok(s.history.length <= params.historyLimit);
      if (s.result !== "changed") {
        assert.deepEqual(s.flags, before.flags);
        assert.deepEqual(s.counters, before.counters);
        assert.deepEqual(s.history, before.history);
      }
    }
  });
});
