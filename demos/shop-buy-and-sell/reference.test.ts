import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, bagCount, initialState, reduce, sellValue } from "./reference.ts";

const P = DEFAULT_PARAMS;
const buy = (item: string, count: number): Action => ({ type: "buy", item, count });
const sell = (item: string, count: number): Action => ({ type: "sell", item, count });

function shop(over: Partial<State> = {}): State {
  return { ...initialState(P), ...over };
}

test("buying-takes-coins-and-gives-items", () => {
  const s = reduce(initialState(P), buy("potion", 2), P);
  assert.equal(s.outcome, "ok");
  assert.equal(s.coins, 40);
  assert.equal(s.change, -60);
  assert.deepEqual(s.bag, { potion: 2 });
  assert.equal(s.stock.potion, 3);
});

test("buying-is-refused-when-coins-are-short", () => {
  const s = reduce(initialState(P), buy("potion", 4), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.reason, "no-coins");
  assert.equal(s.coins, 100);
  assert.deepEqual(s.bag, {});
  assert.equal(s.stock.potion, 5);
});

test("buying-is-refused-when-the-shelf-is-short", () => {
  const s = reduce(initialState(P), buy("lantern", 2), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.reason, "no-stock");
  assert.equal(s.coins, 100);
  assert.equal(s.stock.lantern, 1);
});

test("buying-is-refused-when-the-bag-has-no-room", () => {
  const params = { ...P, bagLimit: 3 };
  const full = shop({ bag: { rope: 2 } });
  const s = reduce(full, buy("rope", 2), params);
  assert.equal(s.reason, "no-room");
  assert.equal(s.coins, 100);
  assert.deepEqual(s.bag, { rope: 2 });
  // One fewer fits exactly.
  assert.equal(reduce(full, buy("rope", 1), params).outcome, "ok");
});

test("selling-pays-a-share-of-the-price", () => {
  const held = shop({ coins: 0, bag: { potion: 2 }, stock: { potion: 3, rope: 3, lantern: 1 } });
  const s = reduce(held, sell("potion", 2), P);
  assert.equal(s.coins, 24);
  assert.equal(s.change, 24);
  assert.deepEqual(s.bag, {});
  assert.equal(s.stock.potion, 5);
});

test("selling-rounds-down-for-each-item", () => {
  // A rope costs 12, so one sells for floor(4.8) = 4, and ten sell for 40 and not for floor(48).
  const held = shop({ coins: 0, bag: { rope: 10 } });
  assert.equal(sellValue(12, P), 4);
  assert.equal(reduce(held, sell("rope", 10), P).coins, 40);
  let one = held;
  for (let n = 0; n < 10; n++) one = reduce(one, sell("rope", 1), P);
  assert.equal(one.coins, 40);
});

test("a-worthless-item-is-refused-not-taken", () => {
  const s0 = shop({ prices: { pebble: 2 }, stock: { pebble: 9 }, bag: { pebble: 3 }, coins: 5 });
  const s = reduce(s0, sell("pebble", 1), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.reason, "worthless");
  assert.deepEqual(s.bag, { pebble: 3 });
  assert.equal(s.coins, 5);
  assert.equal(s.stock.pebble, 9);
});

test("selling-more-than-you-hold-is-refused", () => {
  const s = reduce(shop({ bag: { rope: 1 } }), sell("rope", 2), P);
  assert.equal(s.reason, "not-held");
  assert.deepEqual(s.bag, { rope: 1 });
  assert.equal(s.coins, 100);
});

test("buying-and-selling-back-loses-coins", () => {
  let s = reduce(initialState(P), buy("potion", 3), P);
  s = reduce(s, sell("potion", 3), P);
  assert.equal(s.coins, 100 - 90 + 36);
  assert.deepEqual(s.stock, initialState(P).stock);
  // Even at a share of 1 nothing is gained.
  const full = { ...P, sellShare: 1 };
  let t = reduce(initialState(full), buy("potion", 3), full);
  t = reduce(t, sell("potion", 3), full);
  assert.equal(t.coins, 100);
});

test("an-item-the-shop-does-not-trade-is-refused", () => {
  const s = reduce(shop({ bag: { feather: 2 } }), sell("feather", 1), P);
  assert.equal(s.reason, "not-traded");
  assert.deepEqual(s.bag, { feather: 2 });
  assert.equal(reduce(initialState(P), buy("toString", 1), P).reason, "not-traded");
});

test("a-bad-amount-is-ignored", () => {
  for (const count of [0, -3, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    for (const action of [buy("potion", count), sell("potion", count)]) {
      const s = reduce(shop({ bag: { potion: 4 } }), action, P);
      assert.equal(s.outcome, "ignored", `count ${count}`);
      assert.equal(s.coins, 100);
      assert.deepEqual(s.bag, { potion: 4 });
    }
  }
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, name === "bagLimit" ? int(r, min, max) : real(r, min, max), name === "bagLimit" ? int(r, min, 30) : real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyAction(r: Rng): Action {
  const item = pick(r, ["potion", "rope", "lantern", "feather"]);
  const count = pick(r, [1, 1, 2, 3, 5, 12, 0, -1, 1.5]);
  return pick<Action>(r, [buy(item, count), sell(item, count)]);
}

function held(state: State, item: string): number {
  return (state.bag[item] ?? 0) + (state.stock[item] ?? 0);
}

test("property: no item appears or vanishes", (t) => {
  forAll(t, 201, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      const before = s;
      s = reduce(s, anyAction(r), params);
      for (const item of ["potion", "rope", "lantern", "feather"]) assert.equal(held(s, item), held(before, item));
    }
  });
});

test("property: coins stay whole, never below zero, and circles never make coins", (t) => {
  forAll(t, 202, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    const start = s.coins;
    for (let n = 0; n < 200; n++) {
      s = reduce(s, anyAction(r), params);
      assert.ok(Number.isInteger(s.coins) && s.coins >= 0, `coins ${s.coins}`);
      assert.ok(s.coins <= start, `coins ${s.coins} above the start ${start}`);
    }
  });
});

test("property: the bag never holds more than its limit, and a refused action changes nothing", (t) => {
  forAll(t, 203, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      const before = s;
      s = reduce(s, anyAction(r), params);
      assert.ok(bagCount(s.bag) <= params.bagLimit);
      if (s.outcome !== "ok") {
        assert.deepEqual(s.bag, before.bag);
        assert.deepEqual(s.stock, before.stock);
        assert.equal(s.coins, before.coins);
        assert.equal(s.change, 0);
      }
    }
  });
});
