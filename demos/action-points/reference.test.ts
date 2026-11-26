import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const spend = (cost: number): Action => ({ type: "spend", cost });
const undo = (cost: number): Action => ({ type: "undo", cost });
const endTurn = (modifier?: number): Action => ({ type: "endTurn", modifier });

function turn(points: number, spent = 0, over: Partial<State> = {}): State {
  return { turn: 1, points, allowance: points + spent, spent, outcome: "ok", change: 0, ...over };
}

test("new-turn-gives-points", () => {
  const s = initialState(P);
  assert.equal(s.points, 3);
  assert.equal(s.turn, 1);
  assert.equal(phase(s), "fresh");
});

test("spending-lowers-points", () => {
  const s = reduce(initialState(P), spend(2), P);
  assert.equal(s.points, 1);
  assert.equal(s.spent, 2);
  assert.equal(s.change, -2);
  assert.equal(phase(s), "mid");
});

test("refuses-when-short", () => {
  const s = reduce(turn(1, 2), spend(2), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.points, 1);
  assert.equal(s.spent, 2);
});

test("free-action-always-works", () => {
  const s = reduce(turn(0, 3), spend(0), P);
  assert.equal(s.outcome, "ok");
  assert.equal(s.points, 0);
  assert.equal(s.change, 0);
});

test("end-turn-carries-the-leftover", () => {
  const s = reduce(turn(2, 1), endTurn(), P);
  assert.equal(s.points, 4);
  assert.equal(s.turn, 2);
  assert.equal(s.spent, 0);
  assert.equal(s.allowance, 4);
});

test("carry-is-limited", () => {
  assert.equal(reduce(turn(3), endTurn(), P).points, 4);
  assert.equal(reduce(turn(7), endTurn(), P).points, 4);
});

test("heavy-action-takes-the-whole-turn", () => {
  const s = reduce(initialState(P), spend(6), P);
  assert.equal(s.outcome, "ok");
  assert.equal(s.points, 0);
  assert.equal(s.spent, 3);
  assert.equal(phase(s), "out");
});

test("heavy-action-needs-a-fresh-turn", () => {
  const s = reduce(reduce(initialState(P), spend(1), P), spend(6), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.points, 2);
});

test("undo-gives-back-only-what-was-spent", () => {
  const s = reduce(reduce(initialState(P), spend(1), P), undo(5), P);
  assert.equal(s.points, 3);
  assert.equal(s.spent, 0);
  assert.equal(s.change, 1);
  assert.equal(reduce(initialState(P), undo(2), P).outcome, "ignored");
});

test("slow-effect-keeps-a-minimum", () => {
  assert.equal(reduce(turn(0), endTurn(-5), P).points, 1);
  assert.equal(reduce(turn(0), endTurn(-5), { ...P, minPoints: 0 }).points, 0);
});

test("haste-is-capped", () => {
  assert.equal(reduce(turn(3), endTurn(20), P).points, 8);
  assert.equal(reduce(turn(3), endTurn(2), P).points, 6);
});

test("broken-costs-do-nothing", () => {
  for (const cost of [-2, Number.NaN, Number.POSITIVE_INFINITY]) {
    for (const action of [spend(cost), undo(cost)]) {
      const s = reduce(turn(2, 1), action, P);
      assert.equal(s.points, 2, JSON.stringify(action));
      assert.equal(s.spent, 1);
      assert.equal(s.outcome, "ignored");
    }
  }
});

// The cases from edgeCases.

test("edge-points-do-not-pile-up", () => {
  let s = initialState(P);
  for (let i = 0; i < 50; i++) s = reduce(s, endTurn(), P);
  assert.equal(s.points, 4);
  assert.equal(s.turn, 51);
});

test("edge-a-big-action-is-never-out-of-reach", () => {
  // Costs 10 against a turn of 3 and a carry of 1: still possible on an untouched turn.
  for (const cost of [4, 5, 10, 1000]) assert.equal(reduce(initialState(P), spend(cost), P).outcome, "ok");
});

test("edge-undo-cannot-mint-points", () => {
  let s = reduce(initialState(P), spend(1), P);
  for (let i = 0; i < 10; i++) s = reduce(s, undo(1), P);
  assert.equal(s.points, 3);
});

test("edge-a-slow-effect-does-not-freeze-the-character", () => {
  let s = initialState(P);
  for (let i = 0; i < 10; i++) s = reduce(s, endTurn(-100), P);
  assert.ok(s.points >= 1);
});

test("edge-a-negative-cost-does-not-pay-points", () => {
  const s = reduce(initialState(P), spend(-3), P);
  assert.equal(s.points, 3);
  assert.equal(s.outcome, "ignored");
});

test("edge-a-fractional-cost-is-rounded-up", () => {
  const s = reduce(initialState(P), spend(1.2), P);
  assert.equal(s.points, 1);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, max), int(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyAction(r: Rng, params: Params): Action {
  const cost = pick(r, [0, 1, 1, 2, 3, int(r, 0, 12), -1, Number.NaN, 1.5, params.pointsPerTurn + params.carryLimit + 1]);
  return pick<Action>(r, [spend(cost), spend(cost), spend(cost), undo(cost), endTurn(), endTurn(pick(r, [0, -1, 1, -50, 50, Number.NaN]))]);
}

test("property: points stay whole and within the floor and ceiling of a turn", (t) => {
  forAll(t, 111, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 300; n++) {
      s = reduce(s, anyAction(r, params), params);
      assert.ok(Number.isInteger(s.points) && s.points >= 0 && s.points <= Math.max(0, params.maxPoints), `points ${s.points}`);
      assert.ok(Number.isInteger(s.spent) && s.spent >= 0);
      assert.equal(s.points + s.spent, s.allowance);
    }
  });
});

test("property: a turn never starts with fewer than the floor or more than the ceiling", (t) => {
  forAll(t, 112, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    const floor = Math.min(params.minPoints, params.maxPoints);
    for (let n = 0; n < 200; n++) {
      const before = s;
      s = reduce(s, anyAction(r, params), params);
      if (s.turn > before.turn) {
        assert.ok(s.allowance >= floor && s.allowance <= params.maxPoints);
      }
    }
  });
});

test("property: nothing is spent beyond the points, except by a heavy action that takes the rest", (t) => {
  forAll(t, 113, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 300; n++) {
      const before = s;
      const action = anyAction(r, params);
      s = reduce(s, action, params);
      if (action.type === "spend" && s.outcome === "ok" && s.change < 0) {
        assert.ok(-s.change <= before.points);
        if (-s.change < Math.ceil(action.cost)) assert.equal(s.points, 0);
      }
      if (s.outcome !== "ok") assert.equal(s.change, 0);
    }
  });
});

/* The diagram in mechanic.json. Moves that stay in the same state are not moves, so only changes are
   compared. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const script: Action[] = [
    spend(1), // fresh to mid
    undo(1), // mid to fresh
    spend(1),
    spend(100), // refused
    endTurn(), // mid to fresh
    spend(100), // fresh to out (heavy)
    undo(1), // out to mid
    spend(100),
    endTurn(), // out to fresh
    endTurn(-100), // fresh to out when the floor is zero
    spend(1),
    endTurn(),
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
  // A floor of zero and a slowing effect leave a character with no points at the start of a turn.
  cases.push({ ...P, minPoints: 0 });
  const allChanges = new Set<string>();
  const allSeen = new Set<string>();
  cases.forEach((params, i) => {
    const { changes, seen } = observe(params, 400 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
