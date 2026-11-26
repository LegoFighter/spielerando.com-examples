import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, initialState, multiplier, pendingGain, phase, pointsWorth, reduce, toNextPoint, upgradePrice } from "./reference.ts";

const P = DEFAULT_PARAMS;
const earn = (amount: number): Action => ({ type: "earn", amount });
const buy: Action = { type: "buy" };
const prestige: Action = { type: "prestige" };
const run = (s: State, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, P), s);
const fresh = () => initialState(P);

test("earning-adds-to-the-run", () => {
  const s = run(fresh(), earn(100));
  assert.deepEqual([s.coins, s.runEarned, s.lifetime], [100, 100, 100]);
  assert.equal(phase(s, P), "building");
});

test("upgrades-multiply-earnings", () => {
  const s = run(fresh(), earn(10), buy);
  assert.equal(s.upgrades, 1);
  assert.equal(s.coins, 0);
  assert.equal(run(s, earn(100)).coins, 200);
});

test("upgrade-cost-grows", () => {
  assert.deepEqual([0, 1, 2, 3].map((upgrades) => upgradePrice({ upgrades }, P)), [10, 15, 23, 34]);
});

test("a-buy-without-enough-coins-is-refused", () => {
  const s = reduce(run(fresh(), earn(9)), buy, P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.coins, 9);
  assert.equal(s.upgrades, 0);
});

test("points-follow-the-square-root", () => {
  assert.deepEqual([999, 1000, 3999, 4000, 9000, 16000].map((l) => pointsWorth(l, P)), [0, 1, 1, 2, 3, 4]);
});

test("prestige-is-refused-when-the-gain-is-too-small", () => {
  const before = run(fresh(), earn(999));
  const s = reduce(before, prestige, P);
  assert.equal(s.outcome, "refused");
  assert.deepEqual({ ...s, outcome: "ok" }, before);
});

test("prestige-resets-the-run-and-keeps-the-rest", () => {
  const s = run(fresh(), earn(4000), buy, prestige);
  assert.deepEqual([s.coins, s.runEarned, s.upgrades], [0, 0, 0]);
  assert.deepEqual([s.points, s.lifetime, s.resets, s.lastGain], [2, 4000, 1, 2]);
  assert.equal(phase(s, P), "fresh");
});

test("prestige-twice-pays-once", () => {
  const once = run(fresh(), earn(4000), prestige);
  const twice = reduce(once, prestige, P);
  assert.equal(twice.outcome, "refused");
  assert.equal(twice.points, 2);
  assert.equal(twice.resets, 1);
});

test("points-raise-earnings", () => {
  const s = run(fresh(), earn(4000), prestige);
  assert.equal(multiplier(s, P), 1.2);
  assert.equal(run(s, earn(1000)).coins, 1200);
});

test("leftover-progress-carries-over", () => {
  let s = run(fresh(), earn(1500), prestige);
  assert.equal(s.points, 1);
  s = run(s, earn(2500));
  assert.equal(s.lifetime, 4250);
  assert.equal(pendingGain(s, P), 1);
  assert.equal(phase(s, P), "ready");
  assert.equal(toNextPoint(s, P), 4750);
});

test("the-preview-matches-the-payout", () => {
  const s = run(fresh(), earn(9500));
  const shown = pendingGain(s, P);
  assert.equal(shown, 3);
  assert.equal(reduce(s, prestige, P).lastGain, shown);
});

test("spending-does-not-lower-the-payout", () => {
  const s = run(fresh(), earn(1000), buy);
  assert.equal(s.coins, 990);
  assert.equal(pendingGain(s, P), 1);
});

test("bad-amounts-are-ignored", () => {
  const base = run(fresh(), earn(50));
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -5, 0]) {
    const s = reduce(base, earn(bad), P);
    assert.equal(s.outcome, "ignored");
    assert.equal(s.coins, 50);
  }
});

test("edge-the-same-coins-pay-twice", () => {
  const s = run(fresh(), earn(4000), prestige, prestige, prestige);
  assert.equal(s.points, 2);
  assert.equal(s.resets, 1);
});

test("edge-a-reset-wipes-the-permanent-bonus", () => {
  let s = fresh();
  for (let n = 0; n < 3; n++) s = run(s, earn(5000), buy, prestige);
  assert.ok(s.points >= 3);
  assert.equal(s.resets, 3);
  assert.ok(s.lifetime > 0);
});

test("edge-a-reset-for-almost-nothing", () => {
  const picky = { ...P, minGain: 3 };
  const s = reduce(run(fresh(), earn(4000)), prestige, picky);
  assert.equal(s.outcome, "refused");
  assert.equal(reduce(run(fresh(), earn(9000)), prestige, picky).outcome, "ok");
});

test("edge-more-effort-pays-in-proportion", () => {
  assert.equal(pointsWorth(4000, P), 2 * pointsWorth(1000, P));
  assert.equal(pointsWorth(16000, P), 2 * pointsWorth(4000, P));
  assert.equal(pointsWorth(100000, P), 10);
});

test("edge-bonuses-compound", () => {
  assert.equal(multiplier({ points: 3 }, P), 1.3);
  assert.equal(multiplier({ points: 10 }, P), 2);
});

test("edge-a-number-too-big-to-hold", () => {
  const s = reduce(fresh(), earn(1e308), P);
  assert.equal(s.outcome, "ignored");
  assert.equal(s.lifetime, 0);
});

test("edge-the-leftover-progress-is-thrown-away", () => {
  const s = run(fresh(), earn(3000), prestige, earn(1000));
  assert.equal(s.lifetime, 4100);
  assert.equal(pendingGain(s, P), 1);
});

test("edge-an-accidental-click-wipes-a-good-run", () => {
  // The screen can show the payout before the player confirms, and a bad time to reset shows zero.
  const s = run(fresh(), earn(900));
  assert.equal(pendingGain(s, P), 0);
  assert.equal(reduce(s, prestige, P).outcome, "refused");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyAction(r: Rng, params: Params): Action {
  const t = params.threshold;
  const amount = pick(r, [1, 10, 100, t * 0.3, t, t * 5, t * 50, real(r, 0, t * 3), -3, Number.NaN]);
  return pick<Action>(r, [earn(amount), earn(amount), earn(amount), buy, buy, prestige, prestige]);
}

test("property: nothing owned goes negative and the run never earns less than it spent", (t) => {
  forAll(t, 161, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 250; n++) {
      s = reduce(s, anyAction(r, params), params);
      assert.ok(s.coins >= 0 && s.coins <= s.runEarned + 1e-6);
      assert.ok(s.runEarned <= s.lifetime + 1e-6);
      assert.ok(Number.isFinite(s.lifetime) && Number.isInteger(s.points));
    }
  });
});

test("property: points and lifetime only grow, and never run ahead of what was earned", (t) => {
  forAll(t, 162, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 250; n++) {
      const before = s;
      s = reduce(s, anyAction(r, params), params);
      assert.ok(s.points >= before.points && s.lifetime >= before.lifetime && s.resets >= before.resets);
      assert.ok(s.points <= pointsWorth(s.lifetime, params));
    }
  });
});

test("property: a reset pays exactly what was shown, empties the run and leaves nothing to claim", (t) => {
  forAll(t, 163, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 250; n++) {
      const before = s;
      const shown = pendingGain(before, params);
      const action = anyAction(r, params);
      s = reduce(s, action, params);
      if (action.type !== "prestige") continue;
      if (s.outcome === "ok") {
        assert.ok(shown >= Math.max(1, params.minGain));
        assert.equal(s.points, before.points + shown);
        assert.deepEqual([s.coins, s.runEarned, s.upgrades, s.lifetime], [0, 0, 0, before.lifetime]);
        assert.equal(pendingGain(s, params), 0);
      } else {
        assert.ok(shown < Math.max(1, params.minGain));
        assert.deepEqual({ ...s, outcome: "ok" }, { ...before, outcome: "ok" });
      }
    }
  });
});

/* The diagram in mechanic.json. Staying in the same state is not a move, so only changes count. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  const seen = new Set<string>();
  for (let episode = 0; episode < 100; episode++) {
    let s = initialState(params);
    seen.add(phase(s, params));
    for (let n = 0; n < 60; n++) {
      const before = phase(s, params);
      s = reduce(s, anyAction(r, params), params);
      const after = phase(s, params);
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
    const { changes, seen } = observe(params, 900 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
