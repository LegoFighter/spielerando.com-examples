import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, chanceAt, costFor, initialState, phase, powerAt, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const upgrade = (roll: number): Action => ({ type: "upgrade", roll });
const earn = (amount: number): Action => ({ type: "earn", amount });

function item(over: Partial<State> = {}): State {
  const level = over.level ?? 0;
  return { level, materials: 1000, streak: 0, power: powerAt(level, P), maxed: level >= P.maxLevel, outcome: "ok", spent: 0, ...over };
}

test("upgrading-pays-the-cost-and-raises-the-level", () => {
  const s = reduce(item({ materials: 100 }), upgrade(0.1), P);
  assert.equal(s.outcome, "upgraded");
  assert.equal(s.level, 1);
  assert.equal(s.materials, 60);
  assert.equal(s.spent, 40);
  assert.equal(s.power, 4);
});

test("the-cost-rises-with-each-level", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((l) => costFor(l, P)), [40, 64, 102, 164, 262]);
});

test("the-price-shown-is-the-price-charged", () => {
  for (let level = 0; level < P.maxLevel; level++) {
    const s = reduce(item({ level }), upgrade(0), P);
    assert.equal(s.spent, costFor(level, P));
  }
});

test("a-failed-try-still-costs-and-keeps-the-level", () => {
  const s = reduce(item({ level: 2, materials: 500 }), upgrade(0.9), P);
  assert.equal(s.outcome, "failed");
  assert.equal(s.level, 2);
  assert.equal(s.materials, 500 - 102);
  assert.equal(s.streak, 1);
});

test("the-roll-must-be-below-the-chance", () => {
  assert.equal(reduce(item(), upgrade(0.75), P).outcome, "failed");
  assert.equal(reduce(item(), upgrade(0.7499), P).outcome, "upgraded");
});

test("every-miss-raises-the-chance", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => chanceAt(n, P)).map((c) => Math.round(c * 100) / 100), [0.75, 0.85, 0.95, 1, 1]);
});

test("a-run-of-misses-ends-in-a-success", () => {
  let s = item({ materials: 10000 });
  const worst = 0.9999;
  const outcomes: string[] = [];
  for (let n = 0; n < 4; n++) {
    s = reduce(s, upgrade(worst), P);
    outcomes.push(s.outcome);
  }
  assert.deepEqual(outcomes, ["failed", "failed", "failed", "upgraded"]);
  assert.equal(s.streak, 0);
});

test("short-on-materials-is-refused-and-the-streak-stays", () => {
  const s = reduce(item({ materials: 39, streak: 2 }), upgrade(0.1), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.materials, 39);
  assert.equal(s.streak, 2);
  assert.equal(s.level, 0);
  assert.equal(reduce(item({ materials: 40 }), upgrade(0.1), P).outcome, "upgraded");
});

test("a-maxed-item-charges-nothing", () => {
  const top = item({ level: 5 });
  const s = reduce(top, upgrade(0), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.materials, 1000);
  assert.equal(s.level, 5);
  assert.equal(phase(s), "maxed");
});

test("a-roll-outside-zero-to-one-is-ignored", () => {
  for (const roll of [-0.1, 1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const s = reduce(item({ streak: 1 }), upgrade(roll), P);
    assert.equal(s.outcome, "ignored", `${roll}`);
    assert.equal(s.materials, 1000);
    assert.equal(s.streak, 1);
  }
});

test("earning-adds-whole-materials-only", () => {
  assert.equal(reduce(initialState(P), earn(30), P).materials, 30);
  for (const amount of [0, -5, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(reduce(initialState(P), earn(amount), P).outcome, "ignored");
});

test("a-chance-of-one-cannot-miss", () => {
  const sure = { ...P, successChance: 1 };
  assert.equal(reduce(item(), upgrade(0.999999), sure).outcome, "upgraded");
});

test("a-chance-that-adds-up-to-one-cannot-miss-either", () => {
  // 0.1 + 0.3 * 3 is 1, but summed in floating point it is 0.9999999999999999, which the highest
  // roll a game can draw (1 - 2^-53) does not beat. Found by the Z3 check in proof/.
  const help = { ...P, successChance: 0.1, pityBonus: 0.3 };
  assert.equal(chanceAt(3, help), 1);
  assert.equal(reduce(item({ streak: 3 }), upgrade(1 - 2 ** -53), help).outcome, "upgraded");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => {
    const whole = name === "maxLevel" || name === "baseCost" || name === "powerPerLevel";
    const between = () => (whole ? int(r, min, max) : real(r, min, max));
    return [name, pick(r, [min, max, between(), between()])];
  });
  return Object.fromEntries(values);
}

function anyAction(r: Rng, params: Params): Action {
  const need = costFor(0, params);
  return pick<Action>(r, [upgrade(r()), upgrade(r()), upgrade(r()), upgrade(pick(r, [0, 0.9999, -1, 1])), earn(int(r, 1, need * 3)), earn(pick(r, [0, -2, 1.5]))]);
}

test("property: the level only goes up, by one, and only on a success", (t) => {
  forAll(t, 241, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 300; n++) {
      const before = s;
      s = reduce(s, anyAction(r, params), params);
      assert.ok(s.level >= before.level && s.level <= before.level + 1);
      assert.ok(s.level <= params.maxLevel);
      assert.equal(s.level === before.level + 1, s.outcome === "upgraded");
      assert.equal(s.power, powerAt(s.level, params));
      assert.equal(s.maxed, s.level >= params.maxLevel);
    }
  });
});

test("property: materials are whole, never negative, and a charge is exactly the shown price", (t) => {
  forAll(t, 242, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 300; n++) {
      const before = s;
      const action = anyAction(r, params);
      s = reduce(s, action, params);
      assert.ok(Number.isInteger(s.materials) && s.materials >= 0);
      if (s.outcome === "upgraded" || s.outcome === "failed") {
        assert.equal(s.spent, costFor(before.level, params));
        assert.equal(s.materials, before.materials - s.spent);
      } else {
        assert.equal(s.spent, 0);
        if (action.type === "upgrade") {
          assert.equal(s.materials, before.materials);
          assert.equal(s.streak, before.streak);
        }
      }
    }
  });
});

test("property: prices never fall and the chance never passes one", (t) => {
  forAll(t, 243, 400, (r) => {
    const params = anyParams(r);
    for (let level = 1; level <= params.maxLevel; level++) assert.ok(costFor(level, params) >= costFor(level - 1, params));
    for (let streak = 0; streak < 50; streak++) {
      const c = chanceAt(streak, params);
      assert.ok(c > 0 && c <= 1);
    }
  });
});

test("property: with any pity, a run of misses always ends", (t) => {
  forAll(t, 244, 400, (r) => {
    const params = anyParams(r);
    if (params.pityBonus === 0) return;
    const longest = Math.ceil((1 - params.successChance) / params.pityBonus) + 1;
    let s: State = { ...initialState(params), materials: 1e9 };
    let misses = 0;
    // The worst roll there is, just under 1.
    while (!s.maxed && s.outcome !== "upgraded") {
      s = reduce(s, upgrade(1 - Number.EPSILON), params);
      misses += 1;
      assert.ok(misses <= longest, `${misses} tries without a success`);
    }
  });
});

/* The diagram in mechanic.json. Moves that stay in the same state are not moves, so only changes are
   compared. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const script: Action[] = [
    earn(1e9),
    upgrade(0.9999), // a miss, no change of state
    upgrade(0), // base to upgraded, or straight to maxed when there is one level
    upgrade(0),
    upgrade(0),
    upgrade(0),
    upgrade(0),
    upgrade(0),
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
    const { changes, seen } = observe(params, 700 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
