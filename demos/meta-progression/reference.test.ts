import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Outcome, type Params, type State, UPGRADES, bonus, cost, initialState, phase, reduce, reward, spentOn } from "./reference.ts";

const P = DEFAULT_PARAMS;

function close(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);
}

/** A whole run: start, score, end. Leaves the game on the summary. */
function play(s: State, score: number, outcome: Outcome = "died", params: Params = P): State {
  s = reduce(s, { type: "startRun" }, params);
  s = reduce(s, { type: "score", points: score }, params);
  return reduce(s, { type: "endRun", outcome }, params);
}

const rich = (shards: number): State => ({ ...initialState(P), shards, earnedTotal: shards });

test("run-end-banks-shards", () => {
  // 3 base + 450 / 100 = 7.5, whole shards: 7.
  const s = play(initialState(P), 450);
  assert.equal(s.shards, 7);
  assert.equal(s.lastReward, 7);
  assert.equal(phase(s), "summary");
});

test("a-win-pays-more", () => {
  // (3 + 4.5) * 1.5 = 11.25, whole shards: 11.
  assert.equal(play(initialState(P), 450, "won").shards, 11);
  assert.ok(play(initialState(P), 450, "won").shards > play(initialState(P), 450, "died").shards);
});

test("giving-up-keeps-a-share", () => {
  // 7.5 * 0.5 = 3.75, whole shards: 3.
  assert.equal(play(initialState(P), 450, "quit").shards, 3);
});

test("ending-twice-pays-once", () => {
  let s = play(initialState(P), 450);
  s = reduce(s, { type: "endRun", outcome: "died" }, P);
  s = reduce(s, { type: "endRun", outcome: "won" }, P);
  assert.equal(s.shards, 7);
  assert.equal(s.runs, 1);
});

test("an-empty-run-pays-nothing", () => {
  const s = play(initialState(P), 0);
  assert.equal(s.shards, 0);
  assert.equal(s.runs, 1);
  assert.equal(reward(-5, "won", P), 0);
  assert.equal(reward(Number.NaN, "won", P), 0);
});

test("buying-spends-shards-and-raises-the-level", () => {
  const s = reduce(rich(25), { type: "buy", upgrade: "vigor" }, P);
  assert.equal(s.levels.vigor, 1);
  assert.equal(s.shards, 15);
  close(bonus(s, "vigor", P), 1.1);
  close(bonus(s, "might", P), 1);
});

test("cost-grows-each-level", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((l) => cost(l, P)), [10, 15, 23, 34, 51]);
  // Level three costs what level two costs times the growth, rounded to a whole shard.
  assert.equal(spentOn(3, P), 10 + 15 + 23);
});

test("too-few-shards-buys-nothing", () => {
  const s = rich(9);
  assert.equal(reduce(s, { type: "buy", upgrade: "vigor" }, P), s);
});

test("the-top-level-cannot-be-passed", () => {
  const p = { ...P, maxLevel: 2 };
  let s = rich(1000);
  for (let i = 0; i < 5; i++) s = reduce(s, { type: "buy", upgrade: "might" }, p);
  assert.equal(s.levels.might, 2);
  assert.equal(s.shards, 1000 - 10 - 15);
});

test("no-buying-during-a-run", () => {
  const s = reduce(rich(100), { type: "startRun" }, P);
  assert.equal(reduce(s, { type: "buy", upgrade: "vigor" }, P), s);
});

test("upgrades-stay-after-a-run", () => {
  let s = reduce(rich(25), { type: "buy", upgrade: "swiftness" }, P);
  s = play(s, 300, "died");
  s = reduce(s, { type: "leave" }, P);
  s = play(s, 50, "died");
  assert.equal(s.levels.swiftness, 1);
});

test("edge: a run started again from the summary pays its own reward", () => {
  let s = play(initialState(P), 450);
  s = play(s, 450);
  assert.equal(s.shards, 14);
  assert.equal(s.runs, 2);
});

test("edge: score outside a run, or a bad score, is ignored", () => {
  const s = initialState(P);
  assert.equal(reduce(s, { type: "score", points: 500 }, P), s);
  const running = reduce(s, { type: "startRun" }, P);
  assert.equal(reduce(running, { type: "score", points: -10 }, P).runScore, 0);
  assert.equal(reduce(running, { type: "score", points: Number.POSITIVE_INFINITY }, P).runScore, 0);
});

test("edge: a tiny score still pays the base reward", () => {
  // 3 + 0.01 = 3.01, whole shards: 3.
  assert.equal(play(initialState(P), 1).shards, 3);
});

test("edge: buying an upgrade that does not exist does nothing", () => {
  const s = rich(100);
  assert.equal(reduce(s, { type: "buy", upgrade: "nothing" as never }, P), s);
});

function randomAction(r: () => number): Action {
  const t = pick(r, ["startRun", "score", "score", "endRun", "buy", "buy", "leave"] as const);
  if (t === "score") return { type: "score", points: real(r, -50, 900) };
  if (t === "endRun") return { type: "endRun", outcome: pick(r, ["won", "died", "quit"] as const) };
  if (t === "buy") return { type: "buy", upgrade: pick(r, UPGRADES) };
  return { type: t };
}

test("property: no shard appears or vanishes", (t) => {
  forAll(t, 61, 400, (r) => {
    const params: Params = { ...P, baseCost: int(r, 1, 40), costGrowth: real(r, 1, 2.5), maxLevel: int(r, 1, 8), baseReward: int(r, 0, 10) };
    let s = initialState(params);
    for (let i = 0; i < 300; i++) {
      s = reduce(s, randomAction(r), params);
      const bought = UPGRADES.reduce((sum, u) => sum + spentOn(s.levels[u], params), 0);
      assert.equal(s.shards + bought, s.earnedTotal);
      assert.ok(s.shards >= 0);
      for (const u of UPGRADES) assert.ok(s.levels[u] >= 0 && s.levels[u] <= params.maxLevel);
    }
  });
});

test("property: levels and the bank only change between runs", (t) => {
  forAll(t, 62, 300, (r) => {
    let s = initialState(P);
    for (let i = 0; i < 300; i++) {
      const before = s;
      s = reduce(s, randomAction(r), P);
      if (before.phase === "run" && s.phase === "run") {
        assert.equal(s.shards, before.shards);
        assert.deepEqual(s.levels, before.levels);
      }
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, steps: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  visited.add(phase(s));
  for (let i = 0; i < steps; i++) {
    const before = phase(s);
    s = reduce(s, randomAction(r), params);
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
  }
}

test("model-matches-code", () => {
  const specs = mechanic.spec.parameters as { name: keyof Params; min: number; max: number }[];
  const variants: Params[] = [P];
  for (const p of specs) for (const v of [p.min, p.max]) variants.push({ ...P, [p.name]: v });
  const moves = new Set<string>();
  const visited = new Set<string>();
  variants.forEach((params, n) => {
    const here = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 500, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
