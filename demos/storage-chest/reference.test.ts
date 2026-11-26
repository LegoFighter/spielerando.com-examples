import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, countOf, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const unlock = (hasKey: boolean): Action => ({ type: "unlock", hasKey });
const lock = (hasKey: boolean): Action => ({ type: "lock", hasKey });
const open: Action = { type: "open" };
const close: Action = { type: "close" };
const deposit = (item: string, count: number): Action => ({ type: "deposit", item, count });
const withdraw = (item: string, count: number): Action => ({ type: "withdraw", item, count });

function run(state: State, actions: Action[], params: Params = P): State {
  return actions.reduce((s, a) => reduce(s, a, params), state);
}

/** A chest that is open, with the given contents. */
function opened(bag: State["bag"], chest: State["chest"], params: Params = P): State {
  return run({ ...initialState(params), bag, chest }, [unlock(true), open], params);
}

test("unlocking-needs-the-key", () => {
  const without = reduce(initialState(P), unlock(false), P);
  assert.equal(without.status, "locked");
  assert.equal(without.outcome, "refused");
  assert.equal(without.reason, "no-key");
  assert.equal(reduce(initialState(P), unlock(true), P).status, "closed");
  assert.equal(reduce(reduce(initialState(P), unlock(true), P), lock(false), P).status, "closed");
});

test("a-locked-chest-cannot-be-opened", () => {
  const s = run(initialState(P), [open, deposit("gem", 2)]);
  assert.equal(s.status, "locked");
  assert.deepEqual(s.chest, {});
  assert.equal(s.bag.gem, 6);
});

test("depositing-moves-items-into-the-chest", () => {
  const s = reduce(opened({ gem: 6, rope: 4 }, {}), deposit("gem", 2), P);
  assert.equal(s.outcome, "ok");
  assert.deepEqual(s.bag, { gem: 4, rope: 4 });
  assert.deepEqual(s.chest, { gem: 2 });
  assert.equal(s.moved, 2);
  assert.equal(s.left, 0);
  // Taking the whole stack out of the bag leaves no empty entry behind.
  assert.deepEqual(reduce(s, deposit("rope", 4), P).bag, { gem: 4 });
});

test("withdrawing-moves-items-into-the-bag", () => {
  const s = reduce(opened({ rope: 1 }, { gem: 5 }), withdraw("gem", 3), P);
  assert.deepEqual(s.bag, { rope: 1, gem: 3 });
  assert.deepEqual(s.chest, { gem: 2 });
  assert.equal(s.moved, 3);
});

test("a-closed-chest-takes-and-gives-nothing", () => {
  const closed = reduce(opened({ gem: 4 }, { rope: 2 }), close, P);
  for (const action of [deposit("gem", 1), withdraw("rope", 1)]) {
    const s = reduce(closed, action, P);
    assert.equal(s.outcome, "refused");
    assert.equal(s.reason, "shut");
    assert.deepEqual(s.bag, { gem: 4 });
    assert.deepEqual(s.chest, { rope: 2 });
  }
});

test("contents-survive-closing-and-opening", () => {
  const s = run(opened({ gem: 4 }, {}), [deposit("gem", 3), close, lock(true), unlock(true), open]);
  assert.equal(s.status, "open");
  assert.deepEqual(s.chest, { gem: 3 });
  assert.deepEqual(s.bag, { gem: 1 });
});

test("a-full-chest-takes-what-fits-and-reports-the-rest", () => {
  const params = { ...P, chestLimit: 5 };
  const s = reduce(opened({ gem: 8 }, { rope: 2 }, params), deposit("gem", 8), params);
  assert.equal(s.outcome, "ok");
  assert.equal(s.moved, 3);
  assert.equal(s.left, 5);
  assert.deepEqual(s.bag, { gem: 5 });
  assert.deepEqual(s.chest, { rope: 2, gem: 3 });
  assert.equal(phase(s), "full");
  // With no room left at all, the move is refused outright.
  const none = reduce(s, deposit("gem", 1), params);
  assert.equal(none.outcome, "refused");
  assert.equal(none.reason, "no-room");
  assert.equal(none.moved, 0);
});

test("a-full-bag-takes-what-fits-from-the-chest", () => {
  const params = { ...P, bagLimit: 4 };
  const s = reduce(opened({ rope: 3 }, { gem: 6 }, params), withdraw("gem", 6), params);
  assert.equal(s.moved, 1);
  assert.equal(s.left, 5);
  assert.deepEqual(s.bag, { rope: 3, gem: 1 });
  assert.deepEqual(s.chest, { gem: 5 });
});

test("moving-more-than-you-have-is-refused", () => {
  const start = opened({ gem: 2 }, { rope: 1 });
  const a = reduce(start, deposit("gem", 3), P);
  const b = reduce(start, withdraw("rope", 2), P);
  for (const s of [a, b]) {
    assert.equal(s.reason, "not-held");
    assert.deepEqual(s.bag, { gem: 2 });
    assert.deepEqual(s.chest, { rope: 1 });
  }
});

test("a-bad-amount-is-ignored", () => {
  const start = opened({ gem: 2 }, { rope: 1 });
  for (const count of [0, -2, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    for (const action of [deposit("gem", count), withdraw("rope", count)]) {
      const s = reduce(start, action, P);
      assert.equal(s.outcome, "ignored", `count ${count}`);
      assert.deepEqual(s.bag, { gem: 2 });
      assert.deepEqual(s.chest, { rope: 1 });
    }
  }
});

test("an-item-with-a-strange-name-is-just-an-item", () => {
  const s = reduce(opened({ constructor: 2 }, {}), deposit("constructor", 1), P);
  assert.deepEqual(s.chest, { constructor: 1 });
  assert.equal(reduce(opened({}, {}), deposit("toString", 1), P).reason, "not-held");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, Math.min(max, 25)), int(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyAction(r: Rng): Action {
  const item = pick(r, ["gem", "rope", "key"]);
  const count = pick(r, [1, 1, 2, 3, 7, 40, 0, -1, 1.5]);
  return pick<Action>(r, [unlock(true), unlock(false), lock(true), lock(false), open, close, open, deposit(item, count), withdraw(item, count), deposit(item, count), withdraw(item, count)]);
}

function everything(state: State, item: string): number {
  return (state.bag[item] ?? 0) + (state.chest[item] ?? 0);
}

test("property: no item appears or vanishes, whatever is done", (t) => {
  forAll(t, 211, 400, (r) => {
    const params = anyParams(r);
    let s: State = { ...initialState(params), bag: { gem: int(r, 0, 12), rope: int(r, 0, 12) } };
    const items = ["gem", "rope", "key"];
    const total = items.map((i) => everything(s, i));
    for (let n = 0; n < 200; n++) {
      s = reduce(s, anyAction(r), params);
      items.forEach((item, i) => assert.equal(everything(s, item), total[i], item));
    }
  });
});

test("property: neither side goes over its limit, and a shut chest never changes", (t) => {
  forAll(t, 212, 400, (r) => {
    const params = anyParams(r);
    let s: State = { ...initialState(params), bag: { gem: Math.min(params.bagLimit, int(r, 0, 12)) } };
    for (let n = 0; n < 200; n++) {
      const before = s;
      const action = anyAction(r);
      s = reduce(s, action, params);
      assert.ok(countOf(s.chest) <= params.chestLimit && countOf(s.bag) <= params.bagLimit);
      assert.equal(s.full, countOf(s.chest) >= params.chestLimit);
      if (before.status !== "open" && (action.type === "deposit" || action.type === "withdraw")) {
        assert.deepEqual(s.bag, before.bag);
        assert.deepEqual(s.chest, before.chest);
      }
      if (s.outcome === "ok") assert.ok(s.moved >= 0 && s.left >= 0);
      else assert.equal(s.moved, 0);
    }
  });
});

test("property: a locked chest opens only after an unlock with the key", (t) => {
  forAll(t, 213, 400, (r) => {
    let s = initialState(P);
    for (let n = 0; n < 200; n++) {
      const before = s;
      const action = anyAction(r);
      s = reduce(s, action, P);
      if (before.status === "locked" && s.status !== "locked") assert.ok(action.type === "unlock" && action.hasKey);
      if (before.status === "closed" && s.status === "locked") assert.ok(action.type === "lock" && action.hasKey);
    }
  });
});

/* The diagram in mechanic.json. Moves that stay in the same state are not moves, so only changes are
   compared. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const script: Action[] = [
    unlock(true), // locked to closed
    open, // closed to open
    deposit("gem", 100), // fills the chest when it is small
    close, // open or full to closed
    open, // closed to open, or to full
    withdraw("gem", 100),
    deposit("rope", 100),
    close,
    lock(true), // closed to locked
    unlock(true),
    open,
    close,
  ];
  let s: State = { ...initialState(params), bag: { gem: params.bagLimit } };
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
  for (let n = 0; n < 4000; n++) feed(anyAction(r));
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
    const { changes, seen } = observe(params, 500 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
