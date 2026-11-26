import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, initialState, phase, reduce, tierReached } from "./reference.ts";

const P = DEFAULT_PARAMS;
const earn = (s: State, xp: number, day = 1, params: Params = P): State => reduce(s, { type: "earn", day, xp }, params);
const claim = (s: State, tier: number, lane: "free" | "paid" = "free", day = 1, params: Params = P): State => reduce(s, { type: "claim", day, tier, lane }, params);
const buy = (s: State, day = 1, params: Params = P): State => reduce(s, { type: "buy", day }, params);

test("xp-makes-tiers", () => {
  const s = earn(initialState(), 2500);
  assert.equal(tierReached(s, P), 2);
  assert.equal(s.xp - tierReached(s, P) * P.xpPerTier, 500);
});

test("big-gain-crosses-many-tiers", () => {
  const s = earn(initialState(), 7300);
  assert.equal(tierReached(s, P), 7);
  assert.equal(claim(s, 3).paid, 50);
  assert.equal(claim(s, 7).paid, 50);
  assert.equal(claim(s, 8).paid, 0);
});

test("xp-stops-at-the-top", () => {
  const s = earn(initialState(), 100000);
  assert.equal(s.xp, 30000);
  assert.equal(tierReached(s, P), 30);
  assert.equal(phase(s), "top");
  assert.equal(earn(s, 5).xp, 30000);
});

test("free-reward-pays-once", () => {
  const ready = earn(initialState(), 1000);
  const first = claim(ready, 1);
  assert.equal(first.paid, 50);
  const second = claim(first, 1);
  assert.equal(second.paid, 0);
  assert.equal(second.coins, 50);
});

test("unreached-tier-is-refused", () => {
  const s = earn(initialState(), 2000);
  for (const tier of [3, 0, 31, -1, 1.5, Number.NaN]) assert.equal(claim(s, tier).paid, 0, `tier ${tier}`);
  assert.equal(claim(s, 2).paid, 50);
});

test("paid-lane-needs-the-pass", () => {
  const s = earn(initialState(), 4000);
  const refused = claim(s, 2, "paid");
  assert.equal(refused.paid, 0);
  assert.equal(refused.claimedPremium[1], false);
});

test("buying-late-unlocks-old-tiers", () => {
  const s = buy(earn(initialState(), 5000));
  const taken = claim(s, 2, "paid");
  assert.equal(taken.paid, 100);
  assert.equal(claim(taken, 2, "paid").paid, 0);
  // The free reward of the same tier is a separate reward.
  assert.equal(claim(taken, 2, "free").paid, 50);
});

test("claims-in-any-order", () => {
  let s = earn(initialState(), 6000);
  for (const tier of [5, 1, 3]) s = claim(s, tier);
  assert.equal(s.coins, 150);
});

test("no-earning-after-the-end", () => {
  const s = earn(initialState(), 1000, 10);
  assert.equal(earn(s, 500, 56).xp, 1000);
  assert.equal(earn(s, 500, 55).xp, 1500);
});

test("claim-window-then-closed", () => {
  let s = earn(initialState(), 3000, 40);
  s = claim(s, 1, "free", 62);
  assert.equal(s.paid, 50);
  assert.equal(phase(s), "claiming");
  s = claim(s, 2, "free", 63);
  assert.equal(s.paid, 0);
  assert.equal(phase(s), "closed");
  assert.equal(s.coins, 50);
});

test("no-buying-after-the-end", () => {
  const s = buy(earn(initialState(), 1000, 5), 56);
  assert.equal(s.premium, false);
});

test("bad-numbers-change-nothing", () => {
  const s = earn(initialState(), 1500);
  for (const bad of [-50, 0, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(earn(s, bad).xp, 1500, `award ${bad}`);
});

test("edge: awards with fractions that add up to a tier reach it", () => {
  // Found by Z3 (proof/season-track.smt2): 0.1 + 64.1 + 35.8 adds up to 99.99999999999999 in
  // floating point, one hair short of a tier of 100, so the tier the player earned stayed locked.
  const params = { ...P, xpPerTier: 100 };
  let s = initialState(params);
  for (const xp of [0.1, 64.1, 35.8]) s = earn(s, xp, 1, params);
  assert.equal(tierReached(s, params), 1);
  assert.equal(claim(s, 1, "free", 1, params).paid, 50);
});

test("edge: a second purchase changes nothing", () => {
  const once = buy(initialState());
  assert.deepEqual(buy(once), { ...once, paid: 0 });
});

test("edge: the day never goes back, and a broken day changes nothing", () => {
  const s = earn(initialState(), 1000, 54);
  assert.equal(earn(s, 10, 3).day, 54);
  assert.equal(reduce(s, { type: "look", day: Number.NaN }, P).day, 54);
  // Turning the clock back cannot reopen a season that ended.
  const ended = reduce(s, { type: "look", day: 60 }, P);
  assert.equal(earn(ended, 100, 1).xp, 1000);
});

test("edge: a season with no grace days goes straight from running to closed", () => {
  const params = { ...P, claimGraceDays: 0 };
  const s = reduce(initialState(params), { type: "look", day: 56 }, params);
  assert.equal(phase(s), "closed");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: () => number): Params {
  const values = LISTED.map(({ name, min, max }) => {
    const whole = name !== "premiumMultiplier";
    return [name, pick(r, [min, max, whole ? int(r, min, max) : real(r, min, max)])];
  });
  return Object.fromEntries(values);
}

function anyAction(r: () => number, params: Params, day: number): Action {
  return pick<Action>(r, [
    { type: "look", day },
    { type: "earn", day, xp: pick(r, [real(r, -100, params.xpPerTier * 3), real(r, 0, params.xpPerTier), params.xpPerTier * params.tiers]) },
    { type: "buy", day },
    { type: "claim", day, tier: int(r, 0, params.tiers + 1), lane: pick(r, ["free", "paid"] as const) },
    { type: "claim", day, tier: int(r, 1, Math.max(1, params.tiers)), lane: pick(r, ["free", "paid"] as const) },
  ]);
}

function nextDay(r: () => number, day: number, params: Params): number {
  return Math.max(0, day + pick(r, [0, 0, 1, 1, 2, 3, Math.ceil(params.seasonLength / 4), -2]));
}

test("property: experience stays in range and never goes down", (t) => {
  forAll(t, 81, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let day = 0;
    for (let i = 0; i < 300; i++) {
      day = nextDay(r, day, params);
      const before = s;
      s = reduce(s, anyAction(r, params, day), params);
      assert.ok(s.xp >= before.xp && s.xp <= s.topXp);
      assert.ok(s.day >= before.day);
    }
  });
});

test("property: every reward is taken at most once and only when reached", (t) => {
  forAll(t, 82, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let day = 0;
    for (let i = 0; i < 400; i++) {
      day = nextDay(r, day, params);
      const before = s;
      s = reduce(s, anyAction(r, params, day), params);
      if (s.paid > 0) {
        const free = s.claimedFree.filter((v, k) => v && !before.claimedFree[k]).length;
        const paid = s.claimedPremium.filter((v, k) => v && !before.claimedPremium[k]).length;
        assert.equal(free + paid, 1);
        assert.ok(phase(s) !== "closed");
      }
      for (const lane of [s.claimedFree, s.claimedPremium]) lane.forEach((v, k) => v && assert.ok(k < tierReached(s, params), "taken above the tier reached"));
      s.claimedFree.forEach((v, k) => assert.ok(!before.claimedFree[k] || v, "a taken reward came back"));
    }
  });
});

test("property: the paid lane pays nothing without the pass, and the total matches the claims", (t) => {
  forAll(t, 83, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let day = 0;
    for (let i = 0; i < 400; i++) {
      day = nextDay(r, day, params);
      s = reduce(s, anyAction(r, params, day), params);
      if (!s.premium) assert.ok(s.claimedPremium.every((v) => !v));
      const sum = s.claimedFree.filter(Boolean).length * params.rewardPerTier + s.claimedPremium.filter(Boolean).length * params.rewardPerTier * params.premiumMultiplier;
      assert.ok(Math.abs(s.coins - sum) < 1e-6, `coins ${s.coins} against ${sum}`);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  const scale = pick(r, [0.2, 1, 6]);
  const total = params.seasonLength + params.claimGraceDays;
  let s = initialState(params);
  let day = 0;
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    day += pick(r, [0, 0, 0, 1, 1, 2, Math.ceil(params.seasonLength / 5), Math.ceil(params.seasonLength / 5), total + 2]);
    const action = anyAction(r, params, day);
    const before = phase(s);
    s = reduce(s, action.type === "earn" ? { ...action, xp: Math.abs(action.xp) * scale } : action, params);
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
    // A closed season is over for good; the next one is a fresh start and not a move.
    if (after === "closed") {
      s = initialState(params);
      day = 0;
    }
  }
}

test("model-matches-code", () => {
  const variants: Params[] = [P];
  for (const p of LISTED) for (const v of [p.min, p.max]) variants.push({ ...P, [p.name]: v });
  const moves = new Set<string>();
  const visited = new Set<string>();
  variants.forEach((params, n) => {
    const here = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 3000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
