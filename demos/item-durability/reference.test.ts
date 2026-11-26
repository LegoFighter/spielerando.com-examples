import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const use = (cost: number): Action => ({ type: "use", cost });
const repair = (amount: number | "full"): Action => ({ type: "repair", amount });

function item(durability: number, over: Partial<State> = {}): State {
  const ceiling = over.ceiling ?? 100;
  return { durability, ceiling, worn: durability > 0 && durability < Math.min(P.wornBelow, ceiling), outcome: "ok", change: 0, ...over };
}

test("using-wears-the-item-down", () => {
  const s = reduce(initialState(P), use(10), P);
  assert.equal(s.outcome, "ok");
  assert.equal(s.durability, 90);
  assert.equal(s.change, -10);
  assert.equal(phase(s), "sound");
});

test("the-last-use-still-works", () => {
  const s = reduce(item(5), use(12), P);
  assert.equal(s.outcome, "ok");
  assert.equal(s.durability, 0);
  assert.equal(s.change, -5);
  assert.equal(phase(s), "broken");
});

test("a-broken-item-does-nothing", () => {
  const s = reduce(item(0), use(1), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.durability, 0);
  assert.equal(s.change, 0);
});

test("the-item-is-worn-only-below-the-warning-level", () => {
  assert.equal(phase(reduce(item(30), use(5), P)), "sound"); // 25: not below
  assert.equal(phase(reduce(item(30), use(6), P)), "worn"); // 24
  assert.equal(phase(item(0)), "broken");
});

test("repair-adds-durability-and-lowers-the-ceiling", () => {
  const s = reduce(item(40), repair(30), P);
  assert.equal(s.ceiling, 92);
  assert.equal(s.durability, 70);
  assert.equal(s.change, 30);
});

test("repair-never-goes-above-the-ceiling", () => {
  const s = reduce(item(85), repair(50), P);
  assert.equal(s.ceiling, 92);
  assert.equal(s.durability, 92);
  assert.equal(reduce(item(10), repair("full"), P).durability, 92);
});

test("each-repair-lowers-the-ceiling", () => {
  let s = initialState(P);
  const ceilings: number[] = [];
  for (let n = 0; n < 3; n++) {
    s = reduce(reduce(s, use(50), P), repair("full"), P);
    ceilings.push(s.ceiling);
  }
  assert.deepEqual(ceilings, [92, 84, 76]);
});

test("the-ceiling-stops-at-the-floor", () => {
  let s = initialState(P);
  for (let n = 0; n < 30; n++) s = reduce(reduce(s, use(100), P), repair("full"), P);
  assert.equal(s.ceiling, 30);
  assert.equal(s.durability, 30);
  // At the floor a repair still works and costs no more.
  assert.equal(reduce(reduce(s, use(10), P), repair("full"), P).ceiling, 30);
});

test("repairing-an-item-that-is-not-hurt-costs-nothing", () => {
  const s = reduce(initialState(P), repair("full"), P);
  assert.equal(s.outcome, "ignored");
  assert.equal(s.ceiling, 100);
  const worn = item(60, { ceiling: 60 });
  assert.equal(reduce(worn, repair(5), P).ceiling, 60);
});

test("a-repair-that-would-not-help-is-skipped", () => {
  const s = reduce(item(95), repair("full"), P);
  assert.equal(s.outcome, "ignored");
  assert.equal(s.durability, 95);
  assert.equal(s.ceiling, 100);
  // One point lower and the repair helps, at the price of the ceiling.
  const helped = reduce(item(91), repair("full"), P);
  assert.equal(helped.durability, 92);
  assert.equal(helped.ceiling, 92);
});

test("a-broken-item-can-be-repaired", () => {
  const s = reduce(item(0), repair(20), P);
  assert.equal(s.outcome, "ok");
  assert.equal(s.durability, 20);
  assert.equal(phase(s), "worn");
  assert.equal(reduce(s, use(5), P).outcome, "ok");
});

test("a-bad-cost-or-amount-is-ignored", () => {
  const start = item(50);
  for (const n of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
    for (const action of [use(n), repair(n)]) {
      const s = reduce(start, action, P);
      assert.equal(s.outcome, "ignored", `${n}`);
      assert.equal(s.durability, 50);
      assert.equal(s.ceiling, 100);
    }
  }
});

test("dust-does-not-keep-an-item-alive", () => {
  let s = item(1);
  for (let n = 0; n < 10; n++) s = reduce(s, use(0.1), P);
  assert.equal(s.durability, 0);
  assert.equal(phase(s), "broken");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyAction(r: Rng, params: Params): Action {
  const cost = pick(r, [0, -3, real(r, 0.01, 3), real(r, 1, params.maxDurability / 2), params.maxDurability * 2]);
  return pick<Action>(r, [use(cost), use(cost), use(real(r, 0.5, 15)), repair(cost), repair("full")]);
}

test("property: durability stays between zero and the ceiling, and the ceiling only shrinks to the floor", (t) => {
  forAll(t, 231, 500, (r) => {
    const params = anyParams(r);
    const floor = Math.min(params.lowestMax, params.maxDurability);
    let s = initialState(params);
    for (let n = 0; n < 300; n++) {
      const before = s;
      s = reduce(s, anyAction(r, params), params);
      assert.ok(s.durability >= 0 && s.durability <= s.ceiling, `${s.durability} of ${s.ceiling}`);
      assert.ok(s.ceiling <= before.ceiling && s.ceiling >= floor && s.ceiling <= params.maxDurability);
      assert.equal(s.worn, s.durability > 0 && s.durability < Math.min(params.wornBelow, s.ceiling));
      assert.ok(Math.abs(s.change - (s.durability - before.durability)) < 1e-9);
    }
  });
});

test("property: a use never adds durability, a repair never takes it away, and refused or ignored changes nothing", (t) => {
  forAll(t, 232, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 300; n++) {
      const before = s;
      const action = anyAction(r, params);
      s = reduce(s, action, params);
      if (action.type === "use") assert.ok(s.durability <= before.durability);
      else assert.ok(s.durability >= before.durability);
      if (s.outcome !== "ok") {
        assert.equal(s.durability, before.durability);
        assert.equal(s.ceiling, before.ceiling);
      }
      if (before.durability === 0 && action.type === "use" && Number.isFinite(action.cost) && action.cost > 0) assert.equal(s.outcome, "refused");
    }
  });
});

test("property: with no repair, every item breaks after enough uses", (t) => {
  forAll(t, 233, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    const step = real(r, 0.5, 5);
    const most = Math.ceil(params.maxDurability / step) + 2;
    for (let n = 0; n < most; n++) s = reduce(s, use(step), params);
    assert.equal(s.durability, 0);
  });
});

/* The diagram in mechanic.json. Moves that stay in the same state are not moves, so only changes are
   compared. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const big = params.maxDurability * 2;
  const script: Action[] = [
    use(params.maxDurability * 0.8), // sound to worn, if the warning level is above what is left
    use(big), // worn to broken
    repair("full"), // broken to sound or worn
    use(big), // sound to broken
    repair(1), // broken to worn
    repair("full"), // worn to sound
    use(1),
    repair("full"),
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
  for (let n = 0; n < 4000; n++) feed(anyAction(r, params));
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
    const { changes, seen } = observe(params, 600 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
