import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, EXAMPLE_SPOTS, type Params, type State, cost, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const travel = (to: string): Action => ({ type: "travel", to });
const discover = (id: string): Action => ({ type: "discover", id });
const danger = (on: boolean): Action => ({ type: "danger", on });
const earn = (coins: number): Action => ({ type: "earn", coins });
const tick = (dt: number): Action => ({ type: "tick", dt });
const run = (s: State, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, P), s);
const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);
/** A player who has stood at the mill, with the default 100 coins. */
const withMill = () => run(initialState(P), discover("mill"));

test("traveling-to-a-known-place-moves-the-player-after-the-fade", () => {
  let s = run(withMill(), travel("mill"));
  assert.equal(s.here, "hearth");
  assert.equal(phase(s), "fading");
  s = run(s, tick(1.19));
  assert.equal(s.here, "hearth");
  s = run(s, tick(0.02));
  assert.equal(s.here, "mill");
  assert.equal(s.to, null);
});

test("the-journey-is-paid-when-it-starts", () => {
  const s = run(withMill(), travel("mill"));
  assert.equal(s.coins, 85);
  assert.equal(s.paid, 15);
});

test("the-price-grows-with-the-distance-up-to-a-ceiling", () => {
  assert.equal(cost(EXAMPLE_SPOTS, "hearth", "mill", P), 15);
  assert.equal(cost(EXAMPLE_SPOTS, "hearth", "harbour", P), 29);
  assert.equal(cost(EXAMPLE_SPOTS, "harbour", "lighthouse", P), 40);
});

test("a-place-the-player-has-not-been-to-is-refused", () => {
  const s = run(initialState(P), travel("harbour"));
  assert.equal(s.outcome, "refused");
  assert.equal(s.coins, 100);
  assert.equal(phase(s), "ready");
});

test("too-few-coins-refuses-and-pays-nothing", () => {
  const s = run(initialState(P, EXAMPLE_SPOTS, 14), discover("mill"), travel("mill"));
  assert.equal(s.outcome, "refused");
  assert.equal(s.coins, 14);
  assert.equal(s.to, null);
});

test("no-travel-during-a-fight", () => {
  const s = run(withMill(), danger(true), travel("mill"));
  assert.equal(s.outcome, "refused");
  assert.equal(s.coins, 100);
  assert.equal(phase(s), "blocked");
  assert.equal(phase(run(s, danger(false))), "ready");
});

test("a-second-journey-cannot-start-while-one-is-running", () => {
  const s = run(withMill(), discover("harbour"), travel("mill"), travel("harbour"));
  assert.equal(s.outcome, "refused");
  assert.equal(s.coins, 85);
  assert.equal(s.to, "mill");
});

test("the-wait-after-arriving-blocks-the-next-journey", () => {
  let s = run(withMill(), travel("mill"), tick(1.2));
  assert.equal(phase(s), "cooling");
  near(s.waitLeft, 8);
  s = run(s, tick(7.9), travel("hearth"));
  assert.equal(s.outcome, "refused");
  s = run(s, tick(0.2), travel("hearth"));
  assert.equal(s.outcome, "ok");
  assert.equal(s.to, "hearth");
});

test("standing-at-a-place-makes-it-known", () => {
  let s = run(initialState(P), discover("harbour"));
  assert.deepEqual(s.known, ["hearth", "harbour"]);
  s = run(s, discover("harbour"));
  assert.equal(s.outcome, "ignored");
  assert.deepEqual(s.known, ["hearth", "harbour"]);
});

test("traveling-to-where-you-are-is-ignored-and-free", () => {
  const s = run(initialState(P), travel("hearth"));
  assert.equal(s.outcome, "ignored");
  assert.equal(s.coins, 100);
  assert.equal(phase(s), "ready");
});

test("edge-a-long-step-ends-the-fade-and-eats-into-the-wait", () => {
  const s = run(withMill(), travel("mill"), tick(5));
  assert.equal(s.here, "mill");
  near(s.waitLeft, 8 - 3.8);
});

test("edge-a-fight-that-starts-during-the-fade-is-waiting-at-the-arrival", () => {
  let s = run(withMill(), travel("mill"), danger(true));
  assert.equal(phase(s), "fading");
  s = run(s, tick(2));
  assert.equal(s.here, "mill");
  assert.equal(phase(s), "blocked");
});

test("edge-no-wait-when-the-cooldown-is-zero", () => {
  const free = { ...P, cooldown: 0 };
  let s = reduce(reduce(initialState(free), discover("mill"), free), travel("mill"), free);
  s = reduce(s, tick(1.2), free);
  assert.equal(phase(s), "ready");
  assert.equal(reduce(s, travel("hearth"), free).to, "hearth");
});

test("edge-the-price-never-passes-the-ceiling-or-goes-below-zero", () => {
  assert.equal(cost(EXAMPLE_SPOTS, "hearth", "mill", { ...P, baseCost: 50, maxCost: 5 }), 5);
  assert.equal(cost(EXAMPLE_SPOTS, "hearth", "mill", { ...P, baseCost: 0, costPerUnit: 0 }), 0);
});

test("edge-a-place-that-is-not-on-the-map-is-refused", () => {
  const s = run(initialState(P), travel("nowhere"));
  assert.equal(s.outcome, "refused");
  assert.equal(s.coins, 100);
});

test("edge-a-bad-step-does-not-move-the-journey", () => {
  const s = run(withMill(), travel("mill"));
  assert.equal(reduce(s, tick(-3), P).fadeLeft, 1.2);
  assert.equal(reduce(s, tick(Number.NaN), P).fadeLeft, 1.2);
});

test("edge-the-wait-counts-from-the-arrival-not-the-departure", () => {
  const s = run(withMill(), travel("mill"), tick(0.6));
  assert.equal(s.waitLeft, 0);
  near(s.fadeLeft, 0.6);
});

test("edge-exactly-enough-coins-is-enough", () => {
  const s = run(initialState(P, EXAMPLE_SPOTS, 15), discover("mill"), travel("mill"));
  assert.equal(s.outcome, "ok");
  assert.equal(s.coins, 0);
});

test("edge-a-gift-of-nothing-or-less-adds-nothing", () => {
  const s = run(initialState(P), earn(-50), earn(Number.NaN), earn(0));
  assert.equal(s.coins, 100);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])]);
  return Object.fromEntries(values);
}

const IDS = [...EXAMPLE_SPOTS.map((p) => p.id), "nowhere"];

function anyAction(r: Rng, maxDt = 3): Action {
  const roll = r();
  if (roll < 0.3) return travel(pick(r, IDS));
  if (roll < 0.45) return discover(pick(r, IDS));
  if (roll < 0.55) return danger(r() < 0.5);
  if (roll < 0.65) return earn(pick(r, [-5, 10, 50]));
  return tick(real(r, 0, maxDt));
}

test("property: coins are only spent on a journey that starts, and never go below zero", (t) => {
  forAll(t, 161, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let earned = 0;
    let spent = 0;
    for (let n = 0; n < 200; n++) {
      const before = s;
      const action = anyAction(r);
      s = reduce(s, action, params);
      if (action.type === "earn" && s.outcome === "ok") earned += action.coins;
      if (s.to !== null && before.to === null) spent += s.paid;
      assert.ok(s.coins >= 0);
      assert.ok(Math.abs(s.coins - (100 + earned - spent)) < 1e-6);
    }
  });
});

test("property: the player is only ever at a place they know, and only starts from a calm moment", (t) => {
  forAll(t, 162, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      const before = s;
      s = reduce(s, anyAction(r), params);
      assert.ok(s.known.includes(s.here));
      assert.equal(new Set(s.known).size, s.known.length);
      if (s.to !== null && before.to === null) {
        assert.equal(phase(before), "ready");
        assert.ok(before.known.includes(s.to));
        assert.notEqual(s.to, before.here);
      }
    }
  });
});

test("property: the price stays between zero and the ceiling", (t) => {
  forAll(t, 163, 300, (r) => {
    const params = anyParams(r);
    for (const a of EXAMPLE_SPOTS) {
      for (const b of EXAMPLE_SPOTS) {
        const c = cost(EXAMPLE_SPOTS, a.id, b.id, params);
        assert.ok(c >= 0 && c <= params.maxCost && Number.isInteger(c));
      }
    }
  });
});

test("property: the fade and the wait only run down, and the wait starts only at an arrival", (t) => {
  forAll(t, 164, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      const before = s;
      s = reduce(s, anyAction(r), params);
      assert.ok(s.fadeLeft >= 0 && s.waitLeft >= 0);
      if (s.to !== null && before.to !== null) assert.ok(s.fadeLeft <= before.fadeLeft);
      if (s.waitLeft > before.waitLeft + 1e-9) {
        assert.ok(before.to !== null && s.to === null, "a wait started without an arrival");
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
  for (let episode = 0; episode < 80; episode++) {
    let s = initialState(params);
    seen.add(phase(s));
    for (let n = 0; n < 100; n++) {
      const before = phase(s);
      s = reduce(s, anyAction(r, 6), params);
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
    const { changes, seen } = observe(params, 900 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
