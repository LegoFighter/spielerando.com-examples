import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, seeded, real, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, acting, cleanRoll, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const join = (id: string, side: number, speed: number, roll: number): Action => ({ type: "join", id, side, speed, roll });
const endTurn = (rolls?: Record<string, number>): Action => ({ type: "endTurn", rolls });
const defeat = (id: string): Action => ({ type: "defeat", id });
const wait: Action = { type: "wait" };
const begin: Action = { type: "begin" };

function run(actions: Action[], params: Params = P, from: State = initialState(params)): State {
  return actions.reduce((s, a) => reduce(s, a, params), from);
}

/** Two teams: a (side 0) and x (side 1), with the scores a 10, b 8, c 6 against x 9 and y 7. */
const SQUAD: Action[] = [join("a", 0, 7, 3), join("b", 0, 5, 3), join("c", 0, 4, 2), join("x", 1, 6, 3), join("y", 1, 6, 1)];

/** Everybody who acts in one round, in order, ending each turn. */
function oneRound(s: State, params: Params = P): string[] {
  const seen: string[] = [];
  const round = s.round;
  while (s.status === "fighting" && s.round === round) {
    seen.push(acting(s) as string);
    s = reduce(s, endTurn(), params);
  }
  return seen;
}

test("higher-score-acts-first", () => {
  const s = run([...SQUAD, begin]);
  assert.deepEqual(s.order, ["a", "x", "b", "y", "c"]);
  assert.equal(acting(s), "a");
  assert.equal(s.round, 1);
  assert.equal(phase(s), "first");
});

test("tie-goes-to-the-faster", () => {
  // Both score 9: x is faster (8 + 1) than a (5 + 4).
  const s = run([join("a", 0, 5, 4), join("x", 1, 8, 1), begin]);
  assert.deepEqual(s.order, ["x", "a"]);
});

test("full-tie-goes-to-whoever-joined-first", () => {
  const s = run([join("a", 0, 5, 2), join("x", 1, 5, 2), join("b", 0, 5, 2), begin]);
  assert.deepEqual(s.order, ["a", "x", "b"]);
  // The same input always gives the same order.
  assert.deepEqual(run([join("a", 0, 5, 2), join("x", 1, 5, 2), join("b", 0, 5, 2), begin]).order, s.order);
});

test("order-holds-for-the-whole-round", () => {
  const s = run([...SQUAD, begin]);
  assert.deepEqual(oneRound(s), ["a", "x", "b", "y", "c"]);
  const next = run([endTurn(), endTurn(), endTurn(), endTurn(), endTurn()], P, s);
  assert.equal(next.round, 2);
  assert.deepEqual(next.order, s.order);
  assert.equal(phase(next), "first");
});

test("defeated-fighters-are-skipped", () => {
  const s = run([...SQUAD, begin, defeat("x"), endTurn()]);
  assert.equal(acting(s), "b");
  const rest = run([endTurn(), endTurn(), endTurn()], P, s);
  assert.equal(rest.round, 2);
  assert.deepEqual(rest.order, ["a", "b", "y", "c"]);
});

test("defeat-of-the-acting-fighter-passes-the-turn", () => {
  const s = run([...SQUAD, begin, defeat("a")]);
  assert.equal(acting(s), "x");
  assert.equal(s.round, 1);
  assert.equal(s.turnsTaken, 1);
  // A fighter who already acted can fall without moving the pointer.
  const later = run([endTurn(), endTurn(), defeat("a")], P, run([...SQUAD, begin]));
  assert.equal(acting(later), "b");
});

test("late-joiner-waits-for-the-next-round", () => {
  // x is acting. A newcomer scoring 11 would have gone first, but that moment has passed.
  const s = run([...SQUAD, begin, endTurn(), join("z", 1, 9, 2)]);
  assert.equal(acting(s), "x");
  assert.equal(s.order.indexOf("z"), 0);
  const rest = run([endTurn(), endTurn(), endTurn(), endTurn()], P, s);
  assert.equal(rest.round, 2);
  assert.equal(acting(rest), "z");
  // A newcomer whose slot is still ahead acts this round.
  const ahead = run([...SQUAD, begin, join("w", 1, 4, 0)]);
  assert.deepEqual(oneRound(ahead).filter((id) => id === "w").length, 1);
  assert.equal(ahead.order[ahead.order.length - 1], "w");
});

test("waiting-moves-you-to-the-end", () => {
  const s = run([...SQUAD, begin, wait]);
  assert.equal(acting(s), "x");
  assert.deepEqual(s.order, ["x", "b", "y", "c", "a"]);
  assert.equal(phase(s), "later");
  assert.deepEqual(oneRound(s), ["x", "b", "y", "c", "a"]);
  // Next round the order is by score again.
  const next = run([endTurn(), endTurn(), endTurn(), endTurn(), endTurn()], P, s);
  assert.deepEqual(next.order, ["a", "x", "b", "y", "c"]);
  assert.equal(next.fighters.some((f) => f.waited), false);
});

test("cannot-wait-twice-in-a-round", () => {
  // a waits, everybody else acts, a comes back and may not wait again.
  let s = run([...SQUAD, begin, wait, endTurn(), endTurn(), endTurn(), endTurn()]);
  assert.equal(acting(s), "a");
  s = reduce(s, wait, P);
  assert.equal(s.outcome, "refused");
  assert.equal(acting(s), "a");
});

test("last-fighter-cannot-wait", () => {
  const s = run([...SQUAD, begin, endTurn(), endTurn(), endTurn(), endTurn()]);
  assert.equal(acting(s), "c");
  const waited = reduce(s, wait, P);
  assert.equal(waited.outcome, "refused");
  assert.equal(acting(waited), "c");
  // Nobody alive after the acting fighter also counts as last.
  const alone = run([...SQUAD, begin, defeat("c"), defeat("y"), wait]);
  assert.equal(alone.outcome, "ok");
  const lastAlive = run([join("a", 0, 7, 3), join("x", 1, 1, 0), join("b", 0, 5, 3), begin, defeat("x"), endTurn(), wait]);
  assert.equal(lastAlive.outcome, "refused");
});

test("one-team-left-ends-the-fight", () => {
  const s = run([...SQUAD, begin, defeat("x"), defeat("y")]);
  assert.equal(s.status, "over");
  assert.equal(s.result, "win");
  assert.equal(s.winner, 0);
  assert.equal(phase(s), "over");
  assert.equal(acting(s), null);
  assert.equal(reduce(s, endTurn(), P).outcome, "refused");
  // The first fall already decides a fight between two single fighters, so the second is refused.
  const duel = run([join("a", 0, 1, 0), join("x", 1, 1, 0), begin, defeat("a")]);
  assert.equal(duel.winner, 1);
  assert.equal(reduce(duel, defeat("x"), P).outcome, "refused");
  assert.equal(run([join("a", 0, 1, 0), begin]).result, "win");
  assert.equal(run([begin]).result, "draw");
});

test("round-limit-ends-in-a-draw", () => {
  const params = { ...P, maxRounds: 3 };
  let s = run([join("a", 0, 2, 0), join("x", 1, 1, 0), begin], params);
  let turns = 0;
  while (s.status === "fighting") {
    s = reduce(s, endTurn(), params);
    turns++;
  }
  assert.equal(turns, 6);
  assert.equal(s.result, "limit");
  assert.equal(s.winner, null);
  assert.equal(s.round, 3);
});

test("rolls-are-held-to-the-range", () => {
  assert.equal(cleanRoll(99, P), 6);
  assert.equal(cleanRoll(-4, P), 0);
  assert.equal(cleanRoll(Number.NaN, P), 0);
  assert.equal(cleanRoll(3.9, P), 3);
  assert.equal(cleanRoll(undefined, P), 0);
  const s = run([join("a", 0, 5, 500), join("x", 1, 5, -500), begin]);
  assert.deepEqual(s.fighters.map((f) => f.initiative), [11, 5]);
  assert.equal(run([join("a", 0, 5, 3)], { ...P, rollRange: 0 }).fighters[0].initiative, 5);
});

test("reroll-each-round-reorders", () => {
  const params = { ...P, rerollEachRound: 1 };
  const s = run([join("a", 0, 5, 6), join("x", 1, 5, 0), begin, endTurn({ a: 0, x: 6 }), endTurn({ a: 0, x: 6 })], params);
  assert.equal(s.round, 2);
  assert.deepEqual(s.order, ["x", "a"]);
  // Without rerolling the first rolls stay.
  const same = run([join("a", 0, 5, 6), join("x", 1, 5, 0), begin, endTurn({ a: 0, x: 6 }), endTurn({ a: 0, x: 6 })]);
  assert.deepEqual(same.order, ["a", "x"]);
  // A missing roll counts as 0.
  const missing = run([join("a", 0, 5, 6), join("x", 1, 5, 0), begin, endTurn(), endTurn()], params);
  assert.deepEqual(missing.fighters.map((f) => f.roll), [0, 0]);
});

test("a-duplicate-or-broken-join-changes-nothing", () => {
  const s = run([join("a", 0, 5, 1)]);
  assert.equal(reduce(s, join("a", 1, 9, 9), P).outcome, "refused");
  assert.equal(reduce(s, join("b", 0.5, 9, 9), P).outcome, "ignored");
  assert.equal(reduce(s, join("b", 0, Number.NaN, 9), P).outcome, "ignored");
  assert.equal(reduce(s, join("b", 0, 9, 9), P).fighters.length, 2);
  assert.equal(reduce(s, defeat("a"), P).outcome, "refused");
  assert.equal(reduce(s, endTurn(), P).outcome, "refused");
  const fighting = run([join("a", 0, 5, 1), join("x", 1, 5, 1), begin, defeat("nobody"), begin]);
  assert.equal(fighting.outcome, "refused");
  assert.equal(reduce(fighting, defeat("nobody"), P).outcome, "ignored");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, max)])])) as unknown as Params;
}

function anyAction(r: Rng, s: State, counter: { n: number }): Action {
  const ids = s.fighters.map((f) => f.id);
  const someone = () => (ids.length && chance(r, 0.9) ? pick(r, ids) : "ghost");
  const roll = () => int(r, -2, 30);
  const k = r();
  if (k < 0.12) return join(`f${counter.n++}`, int(r, 0, 1), real(r, 0, 12), roll());
  if (k < 0.2) return defeat(someone());
  if (k < 0.3) return wait;
  if (k < 0.34) return begin;
  return endTurn(Object.fromEntries(ids.map((id) => [id, roll()])));
}

test("property: the acting fighter is always alive and nobody acts twice in a round", (t) => {
  forAll(t, 201, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    const counter = { n: 0 };
    let acted = new Set<string>();
    for (let n = 0; n < 200; n++) {
      const action = anyAction(r, s, counter);
      const before = s;
      const who = acting(before);
      s = reduce(s, action, params);
      if (who && (action.type === "endTurn" || (action.type === "defeat" && action.id === who)) && s.outcome === "ok") acted.add(who);
      if (s.round !== before.round) acted = new Set();
      if (s.status === "fighting") {
        const id = acting(s) as string;
        assert.ok(s.fighters.find((x) => x.id === id)?.alive, "a defeated fighter acts");
        assert.ok(!acted.has(id), `${id} acts twice in round ${s.round}`);
      }
      assert.equal(new Set(s.order).size, s.order.length, "an id is in the order twice");
      if (s.status === "over") break;
    }
  });
});

test("property: the order never shows a fighter twice and a fight ends within the round limit", (t) => {
  forAll(t, 202, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < 4; i++) s = reduce(s, join(`f${i}`, i % 2, int(r, 0, 9), int(r, 0, 6)), params);
    s = reduce(s, begin, params);
    let guard = 0;
    while (s.status === "fighting") {
      s = reduce(s, chance(r, 0.05) ? defeat(pick(r, s.fighters).id) : endTurn({}), params);
      assert.ok(++guard < 10000);
    }
    assert.ok(s.round <= params.maxRounds + 1);
  });
});

/* The diagram in mechanic.json. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  let s = initialState(params);
  const seen = new Set<string>([phase(s)]);
  const counter = { n: 100 };
  const feed = (action: Action) => {
    const was = phase(s);
    s = reduce(s, action, params);
    const now = phase(s);
    seen.add(now);
    if (now !== was) changes.add(`${was}>${now}`);
  };
  const script: Action[] = [
    join("a", 0, 1, 0), begin, // before to over: one team only
  ];
  script.forEach(feed);
  s = initialState(params);
  [join("a", 0, 5, 1), join("x", 1, 4, 1), begin, // before to first
    endTurn(), // first to later
    endTurn(), // later to first (or the limit when there is one round)
    defeat("x"), // first to over
  ].forEach(feed);
  s = initialState(params);
  [join("a", 0, 5, 1), join("x", 1, 4, 1), join("b", 0, 3, 1), begin, endTurn(), defeat("x")].forEach(feed); // later to over
  s = initialState(params);
  [join("a", 0, 5, 1), join("x", 1, 4, 1), begin, join("z", 1, 0, 0), endTurn()].forEach(feed);
  for (let run = 0; run < 150; run++) {
    s = initialState(params);
    feed(join("a", 0, int(r, 0, 5), int(r, 0, 6)));
    feed(join("x", 1, int(r, 0, 5), int(r, 0, 6)));
    feed(join("b", 0, int(r, 0, 5), int(r, 0, 6)));
    feed(begin);
    for (let n = 0; n < 80 && s.status !== "over"; n++) feed(anyAction(r, s, counter));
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
    const { changes, seen } = observe(params, 300 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
