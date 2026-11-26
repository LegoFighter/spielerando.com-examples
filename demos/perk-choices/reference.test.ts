import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, EXAMPLE_PERKS, type Params, type Perk, type State, draw, eligible, initialState, phase, reduce, stacksOf } from "./reference.ts";

const P = DEFAULT_PARAMS;
const ZERO = [0, 0, 0];
const HIGH = [0.99, 0.99, 0.99];
const levelUp = (rolls: number[] = ZERO): Action => ({ type: "levelUp", rolls });
const open = (rolls: number[] = ZERO): Action => ({ type: "open", rolls });
const choose = (perk: string): Action => ({ type: "pick", perk });
const reroll = (rolls: number[] = ZERO): Action => ({ type: "reroll", rolls });
const skip: Action = { type: "skip" };

function withTaken(taken: Record<string, number>, pool: Perk[] = EXAMPLE_PERKS, params: Params = P): State {
  return { ...initialState(params, pool), taken };
}

test("level-up-opens-a-hand", () => {
  const s = reduce(initialState(P), levelUp(), P);
  assert.deepEqual(s.offer, ["sturdy", "swift", "keen-eye"]);
  assert.equal(s.level, 1);
  assert.equal(s.owed, 1);
  assert.equal(phase(s), "choosing");
});

test("same-rolls-same-hand", () => {
  assert.deepEqual(reduce(initialState(P), levelUp(HIGH), P).offer, ["lucky", "keen-eye", "swift"]);
  assert.deepEqual(reduce(initialState(P), levelUp(HIGH), P).offer, reduce(initialState(P), levelUp(HIGH), P).offer);
  assert.deepEqual(reduce(initialState(P), levelUp(ZERO), P).offer, reduce(initialState(P), levelUp(ZERO), P).offer);
});

test("heavier-perks-show-more-often", () => {
  const one = { ...P, offerSize: 1 };
  const count: Record<string, number> = {};
  for (let i = 0; i < 320; i++) {
    const [id] = draw(eligible(initialState(one)), 1, [i / 320]);
    count[id] = (count[id] ?? 0) + 1;
  }
  assert.deepEqual(count, { sturdy: 100, swift: 100, "keen-eye": 80, lucky: 40 });
});

test("pick-keeps-one-and-closes-the-hand", () => {
  const s = reduce(reduce(initialState(P), levelUp(), P), choose("swift"), P);
  assert.equal(stacksOf(s, "swift"), 1);
  assert.equal(stacksOf(s, "sturdy"), 0);
  assert.deepEqual(s.offer, []);
  assert.equal(s.owed, 0);
  assert.equal(phase(s), "idle");
});

test("maxed-perk-is-never-offered", () => {
  const big = { ...P, offerSize: 6 };
  const s = reduce(withTaken({ lucky: 1 }, EXAMPLE_PERKS, big), levelUp([0, 0.2, 0.4, 0.6, 0.8, 0.99]), big);
  assert.equal(s.offer.length, 4);
  assert.ok(!s.offer.includes("lucky"));
  assert.ok(s.offer.includes("jackpot"));
});

test("locked-perk-waits-for-its-need", () => {
  const big = { ...P, offerSize: 6 };
  const before = reduce(initialState(big), levelUp([0, 0.2, 0.4, 0.6, 0.8, 0.99]), big);
  for (const id of ["thorns", "second-wind", "jackpot"]) assert.ok(!before.offer.includes(id), id);
  const after = reduce(withTaken({ sturdy: 1 }, EXAMPLE_PERKS, big), levelUp([0, 0.2, 0.4, 0.6, 0.8, 0.99]), big);
  assert.ok(after.offer.includes("thorns"));
});

test("small-pool-shows-fewer-cards", () => {
  const pool: Perk[] = [{ id: "a", weight: 1, maxStacks: 1 }, { id: "b", weight: 1, maxStacks: 1 }];
  const s = reduce(initialState(P, pool), levelUp(), P);
  assert.deepEqual([...s.offer].sort(), ["a", "b"]);
});

test("level-ups-queue-up", () => {
  let s = initialState(P);
  for (let n = 0; n < 3; n++) s = reduce(s, levelUp(n === 0 ? ZERO : HIGH), P);
  assert.equal(s.owed, 3);
  assert.deepEqual(s.offer, ["sturdy", "swift", "keen-eye"]);
  s = reduce(s, choose("sturdy"), P);
  assert.equal(s.owed, 2);
  assert.deepEqual(s.offer, []);
  assert.equal(phase(s), "waiting");
  s = reduce(s, open(HIGH), P);
  assert.equal(phase(s), "choosing");
  assert.equal(s.offer.length, 3);
});

test("reroll-swaps-the-hand-and-costs-one", () => {
  let s = reduce(withTaken({ sturdy: 1, swift: 1 }), levelUp(), P);
  assert.deepEqual(s.offer, ["sturdy", "swift", "keen-eye"]);
  s = reduce(s, reroll(), P);
  assert.deepEqual(s.offer, ["lucky", "thorns", "second-wind"]);
  assert.equal(s.rerolls, 1);
  assert.equal(s.outcome, "ok");
});

test("reroll-is-refused-when-nothing-new-can-show", () => {
  const pool: Perk[] = [{ id: "a", weight: 1, maxStacks: 1 }, { id: "b", weight: 1, maxStacks: 1 }];
  const hand = reduce(initialState(P, pool), levelUp(), P);
  const s = reduce(hand, reroll(), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.rerolls, 2);
  assert.deepEqual(s.offer, hand.offer);
  const none = reduce(reduce(initialState({ ...P, startingRerolls: 0 }), levelUp(), { ...P, startingRerolls: 0 }), reroll(), P);
  assert.equal(none.outcome, "refused");
});

test("skip-gives-a-reroll-back", () => {
  const s = reduce(reduce(initialState(P), levelUp(), P), skip, P);
  assert.equal(s.rerolls, 3);
  assert.deepEqual(s.offer, []);
  assert.equal(s.owed, 0);
  assert.equal(Object.keys(s.taken).length, 0);
});

test("pick-outside-the-hand-is-ignored", () => {
  const hand = reduce(initialState(P), levelUp(), P);
  const s = reduce(hand, choose("thorns"), P);
  assert.equal(s.outcome, "ignored");
  assert.deepEqual(s.offer, hand.offer);
  assert.equal(stacksOf(s, "thorns"), 0);
  assert.equal(reduce(initialState(P), choose("sturdy"), P).outcome, "ignored");
});

test("edge-maxed-upgrades-keep-showing", () => {
  let s = initialState(P);
  for (let n = 0; n < 3; n++) s = reduce(reduce(s, levelUp([0, 0, 0]), P), choose("sturdy"), P);
  assert.equal(stacksOf(s, "sturdy"), 3);
  const next = reduce(s, levelUp([0, 0, 0]), P);
  assert.ok(!next.offer.includes("sturdy"));
});

test("edge-a-locked-upgrade-shows-up-too-early", () => {
  assert.equal(eligible(initialState(P)).some((p) => p.requires !== undefined), false);
  assert.ok(eligible(withTaken({ lucky: 1 })).some((p) => p.id === "jackpot"));
});

test("edge-fewer-upgrades-than-cards", () => {
  const pool: Perk[] = [{ id: "only", weight: 5, maxStacks: 1 }];
  const s = reduce(initialState(P, pool), levelUp(), P);
  assert.deepEqual(s.offer, ["only"]);
});

test("edge-nothing-left-but-a-choice-opens", () => {
  const all: Record<string, number> = Object.fromEntries(EXAMPLE_PERKS.map((p) => [p.id, p.maxStacks]));
  const s = reduce(withTaken(all), levelUp(), P);
  assert.deepEqual(s.offer, []);
  assert.equal(s.owed, 0);
  assert.equal(s.level, 1);
  assert.equal(phase(s), "full");
});

test("edge-the-last-pick-clears-the-queue", () => {
  const nearly: Record<string, number> = Object.fromEntries(EXAMPLE_PERKS.map((p) => [p.id, p.maxStacks]));
  nearly.jackpot = 0;
  let s = reduce(reduce(withTaken(nearly), levelUp(), P), levelUp(), P);
  assert.equal(s.owed, 2);
  s = reduce(s, choose("jackpot"), P);
  assert.equal(s.owed, 0);
  assert.equal(phase(s), "full");
});

test("edge-a-reroll-shows-the-same-hand", () => {
  const s = reduce(withTaken({ sturdy: 1, swift: 1 }), levelUp(HIGH), P);
  const again = reduce(s, reroll(HIGH), P);
  for (const id of again.offer) assert.ok(!s.offer.includes(id), id);
});

test("edge-a-reroll-shrinks-the-hand", () => {
  const pool: Perk[] = ["a", "b", "c", "d"].map((id) => ({ id, weight: 1, maxStacks: 1 }));
  const s = reduce(reduce(initialState(P, pool), levelUp(), P), reroll(), P);
  assert.equal(s.offer.length, 3);
  assert.equal(new Set(s.offer).size, 3);
});

test("edge-a-bad-roll-breaks-the-draw", () => {
  const s = reduce(initialState(P), levelUp([Number.NaN, 5, -3]), P);
  assert.equal(s.offer.length, 3);
  assert.equal(new Set(s.offer).size, 3);
  const empty = reduce(initialState(P), levelUp([]), P);
  assert.equal(empty.offer.length, 3);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, max), int(r, min, max)])]);
  return Object.fromEntries(values);
}

function rolls(r: Rng): number[] {
  return Array.from({ length: 6 }, () => pick(r, [0, 0.999999, real(r, 0, 1), real(r, 0, 1), Number.NaN]));
}

function anyAction(r: Rng, s: State): Action {
  const id = s.offer.length > 0 && r() < 0.8 ? pick(r, s.offer) : pick(r, s.pool).id;
  return pick<Action>(r, [levelUp(rolls(r)), levelUp(rolls(r)), open(rolls(r)), choose(id), choose(id), choose(id), reroll(rolls(r)), skip]);
}

test("property: a hand holds different perks that are all allowed", (t) => {
  forAll(t, 121, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      s = reduce(s, anyAction(r, s), params);
      assert.equal(new Set(s.offer).size, s.offer.length);
      const allowed = new Set(eligible(s).map((p) => p.id));
      for (const id of s.offer) assert.ok(allowed.has(id), `${id} is not allowed`);
      assert.ok(s.offer.length <= Math.max(1, params.offerSize));
    }
  });
});

test("property: no perk goes past its limit and every need is taken first", (t) => {
  forAll(t, 122, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 300; n++) {
      s = reduce(s, anyAction(r, s), params);
      for (const p of s.pool) {
        assert.ok(stacksOf(s, p.id) <= p.maxStacks);
        if (p.requires && stacksOf(s, p.id) > 0) assert.ok(stacksOf(s, p.requires) >= 1);
      }
    }
  });
});

test("property: a choice is owed only while something can be offered, and rerolls stay whole", (t) => {
  forAll(t, 123, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 300; n++) {
      const before = s;
      s = reduce(s, anyAction(r, s), params);
      if (s.owed > 0) assert.ok(eligible(s).length > 0, "owed with nothing to offer");
      assert.ok(Number.isInteger(s.rerolls) && s.rerolls >= 0);
      assert.ok(s.owed >= 0 && s.level >= before.level);
      if (s.offer.length > 0) assert.ok(s.owed >= 1);
    }
  });
});

/* The diagram in mechanic.json. Staying in the same state is not a move, so only changes count. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  const seen = new Set<string>();
  for (let episode = 0; episode < 12; episode++) {
    let s = initialState(params);
    seen.add(phase(s));
    for (let n = 0; n < 250; n++) {
      const before = phase(s);
      s = reduce(s, anyAction(r, s), params);
      const after = phase(s);
      seen.add(after);
      if (after !== before) changes.add(`${before}>${after}`);
    }
  }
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
