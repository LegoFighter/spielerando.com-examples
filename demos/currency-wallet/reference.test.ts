import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const earn = (amount: number): Action => ({ type: "earn", amount });
const spend = (price: number): Action => ({ type: "spend", price });
const sell = (price: number): Action => ({ type: "sell", price });

function wallet(balance: number, params: Params = P): State {
  return { ...initialState(params), balance, full: balance >= params.capacity };
}

test("earning-adds-coins", () => {
  const s = reduce(wallet(0), earn(30), P);
  assert.equal(s.balance, 30);
  assert.equal(s.earned, 30);
  assert.equal(s.change, 30);
});

test("spending-subtracts", () => {
  const s = reduce(wallet(100), spend(40), P);
  assert.equal(s.balance, 60);
  assert.equal(s.spent, 40);
  assert.equal(s.change, -40);
});

test("cannot-spend-more-than-held", () => {
  const s = reduce(wallet(30), spend(40), P);
  assert.equal(s.balance, 30);
  assert.equal(s.outcome, "refused");
  assert.equal(s.spent, 0);
});

test("exact-price-empties-the-wallet", () => {
  const s = reduce(wallet(40), spend(40), P);
  assert.equal(s.balance, 0);
  assert.equal(s.outcome, "ok");
  assert.equal(phase(s), "empty");
});

test("cap-stops-earning", () => {
  const s = reduce(wallet(9990), earn(50), P);
  assert.equal(s.balance, 9999);
  assert.equal(s.lost, 41);
  assert.equal(s.earned, 9);
  assert.equal(phase(s), "full");
});

test("bonus-rounds-down", () => {
  const params: Params = { ...P, incomeBonus: 1.5 };
  assert.equal(reduce(wallet(0, params), earn(5), params).balance, 7);
  assert.equal(reduce(wallet(0, params), earn(1), params).balance, 1);
});

test("sell-returns-part-of-the-price", () => {
  assert.equal(reduce(wallet(0), sell(25), P).balance, 12);
  assert.equal(reduce(wallet(0), sell(100), P).balance, 50);
});

test("buy-and-sell-never-profits", () => {
  for (const sellRatio of [0.1, 0.5, 0.99, 1]) {
    const params: Params = { ...P, sellRatio };
    for (const price of [1, 2, 3, 7, 25, 99, 101]) {
      let s = wallet(1000, params);
      s = reduce(reduce(s, spend(price), params), sell(price), params);
      assert.ok(s.balance <= 1000, `ratio ${sellRatio}, price ${price}: ${s.balance}`);
    }
  }
});

test("broken-amounts-do-nothing", () => {
  for (const amount of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, 0.4]) {
    // A price of 0.4 is rounded up to one coin and is a real purchase; the others are not.
    for (const action of amount === 0.4 ? [earn(amount), sell(amount)] : [earn(amount), spend(amount), sell(amount)]) {
      const s = reduce(wallet(30), action, P);
      assert.equal(s.balance, 30, JSON.stringify(action));
      assert.equal(s.outcome, "ignored");
    }
  }
});

test("fractional-price-rounds-up", () => {
  const s = reduce(wallet(100), spend(9.5), P);
  assert.equal(s.balance, 90);
  assert.equal(reduce(wallet(10), spend(10.2), P).outcome, "refused");
});

// The cases from edgeCases.

test("edge-coins-stay-whole", () => {
  let s = wallet(0);
  for (let i = 0; i < 100; i++) s = reduce(s, earn(0.1 + 0.2 + i), P);
  assert.ok(Number.isInteger(s.balance));
});

test("edge-a-negative-price-does-not-pay-the-player", () => {
  const s = reduce(wallet(30), spend(-50), P);
  assert.equal(s.balance, 30);
});

test("edge-what-does-not-fit-is-reported", () => {
  const s = reduce(wallet(9999), earn(10), P);
  assert.equal(s.lost, 10);
  assert.equal(s.change, 0);
});

test("edge-a-smaller-cap-than-the-coins-held", () => {
  const small: Params = { ...P, capacity: 100 };
  const s = reduce(wallet(500), earn(1), small);
  assert.equal(s.balance, 100);
  assert.equal(s.full, true);
});

test("edge-a-smaller-cap-reports-the-coins-it-cuts", () => {
  // Coins cut off by a lowered cap vanished unseen, and the change said 0 while the balance fell
  // by 400. The TLA+ check in proof/ keeps this as a planted mistake (CurrencyWallet.cut.cfg).
  const small: Params = { ...P, capacity: 100 };
  const s = reduce(wallet(500), spend(Number.NaN), small);
  assert.equal(s.balance, 100);
  assert.equal(s.change, -400);
  assert.equal(s.lost, 400);
  const e = reduce(wallet(500), earn(1), small);
  assert.equal(e.change, -400);
  assert.equal(e.lost, 401);
});

test("edge-a-share-with-decimals-rounds-down-to-the-right-coin", () => {
  // 100 * 0.29 is 28.999999999999996 in a computer, and 100 * 1.15 is 114.99999999999999.
  assert.equal(reduce(wallet(0), sell(100), { ...P, sellRatio: 0.29 }).balance, 29);
  assert.equal(reduce(wallet(0), earn(100), { ...P, incomeBonus: 1.15 }).balance, 115);
});

test("edge-selling-for-nothing-is-not-a-sale", () => {
  const s = reduce(wallet(5), sell(1), P);
  assert.equal(s.balance, 5);
  assert.equal(s.outcome, "ignored");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyAction(r: Rng, params: Params): Action {
  const amount = pick(r, [real(r, -10, 50), real(r, 0, params.capacity * 0.3), Math.floor(real(r, 1, 40)), Number.NaN, params.capacity, real(r, 0, params.capacity * 2)]);
  return pick<Action>(r, [earn(amount), spend(amount), sell(amount)]);
}

test("property: the balance is a whole number between zero and the cap", (t) => {
  forAll(t, 101, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 300; n++) {
      s = reduce(s, anyAction(r, params), params);
      assert.ok(Number.isInteger(s.balance) && s.balance >= 0 && s.balance <= Math.floor(params.capacity), `balance ${s.balance}`);
      assert.equal(s.full, s.balance === Math.floor(params.capacity));
    }
  });
});

test("property: spending is all or nothing, and the change adds up", (t) => {
  forAll(t, 102, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 300; n++) {
      const before = s;
      const action = anyAction(r, params);
      s = reduce(s, action, params);
      assert.equal(s.balance, before.balance + s.change);
      if (action.type === "spend") {
        assert.ok(s.change <= 0);
        if (s.outcome === "ok") assert.equal(s.change, -Math.ceil(action.price));
        else assert.equal(s.change, 0);
      } else {
        assert.ok(s.change >= 0);
        if (s.outcome !== "ok") assert.equal(s.change, 0);
      }
    }
  });
});

test("property: buying and then selling the same thing never leaves the player richer", (t) => {
  forAll(t, 103, 500, (r) => {
    const params = anyParams(r);
    const start = Math.floor(real(r, 0, params.capacity));
    const price = Math.floor(real(r, 1, params.capacity));
    const bought = reduce(wallet(start, params), spend(price), params);
    if (bought.outcome !== "ok") return;
    assert.ok(reduce(bought, sell(price), params).balance <= start);
  });
});

/* The diagram in mechanic.json. Moves that stay in the same state are not moves, so only changes are
   compared. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const cap = Math.floor(params.capacity);
  const script: Action[] = [
    earn(5), // empty to some
    spend(5), // some to empty
    earn(cap * 10), // empty to full
    spend(cap), // full to empty
    earn(cap - 1),
    earn(1), // some to full
    spend(1), // full to some
    spend(cap), // some to empty
    earn(cap), // empty to full
    spend(1), // full to some
  ];
  let s = initialState(params);
  const changes = new Set<string>();
  const seen = new Set([phase(s)]);
  const feed = (action: Action) => {
    const before = phase(s);
    s = reduce(s, action, params);
    const after = phase(s);
    seen.add(after);
    if (after !== before) changes.add(`${before}>${after}`);
  };
  script.forEach(feed);
  for (let n = 0; n < 3000; n++) feed(anyAction(r, params));
  return { changes, seen };
}

test("model-matches-code", () => {
  assert.equal(phase(initialState()), MODEL.states.find((s) => s.start)?.id);
  const listed = new Set(MODEL.moves.map((m) => `${m.from}>${m.to}`));
  const ids = new Set(MODEL.states.map((s) => s.id));
  const cases: Params[] = [P];
  for (const { name, min, max } of LISTED) for (const value of [min, max]) cases.push({ ...P, [name]: value });
  const allChanges = new Set<string>();
  const allSeen = new Set<string>();
  cases.forEach((params, i) => {
    const { changes, seen } = observe(params, 300 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
