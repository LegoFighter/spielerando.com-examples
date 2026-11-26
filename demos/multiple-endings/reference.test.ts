import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, ENDINGS, type Ending, type Params, type State, decide, highLine, initialState, phase, reduce, restart } from "./reference.ts";

const P = DEFAULT_PARAMS;
const add = (tally: "mercy" | "boldness", amount: number): Action => ({ type: "add", tally, amount });
const flag = (name: string): Action => ({ type: "flag", name });
const lockIn: Action = { type: "lockIn" };
const finish: Action = { type: "finish" };
const die: Action = { type: "die" };

function run(actions: Action[], params: Params = P, from: State = initialState(params)): State {
  return actions.reduce((s, a) => reduce(s, a, params), from);
}

/** A story with these tallies and marks, not yet finished. */
function at(mercy: number, boldness: number, flags: string[] = []): State {
  return { ...initialState(P), mercy, boldness, flags };
}

test("tallies-stay-in-range", () => {
  assert.equal(run([add("mercy", 4), add("mercy", 9)]).mercy, 10);
  assert.equal(run([add("mercy", 4), add("mercy", -9)]).mercy, 0);
  assert.equal(run([add("boldness", 2.9)]).boldness, 2);
  assert.equal(run([add("boldness", 3)], { ...P, tallyCap: 5 }, at(0, 4)).boldness, 5);
});

test("rarest-ending-is-checked-first", () => {
  // These tallies also fit the kind and the bold ending, but the secret ending comes first.
  assert.equal(decide(at(7, 8, ["found-secret"]), P), "true");
  assert.equal(run([add("mercy", 7), add("boldness", 8), flag("found-secret"), finish]).ending, "true");
});

test("fallback-ending-when-nothing-fits", () => {
  assert.equal(decide(at(5, 5), P), "quiet");
  assert.equal(decide(at(0, 0), P), "quiet");
  assert.equal(run([finish]).ending, "quiet");
  // Every possible tally pair gets some ending.
  for (let m = 0; m <= 10; m++) for (let b = 0; b <= 10; b++) assert.ok(ENDINGS.includes(decide(at(m, b), P)));
});

test("tie-goes-to-mercy", () => {
  assert.equal(decide(at(8, 8), P), "kind");
  assert.equal(decide(at(6, 6), P), "kind");
  assert.equal(decide(at(6, 9), P), "bold");
  assert.equal(decide(at(9, 6), P), "kind");
});

test("secret-needs-the-mark-and-both-tallies", () => {
  assert.equal(decide(at(7, 7), P), "kind");
  assert.equal(decide(at(7, 7, ["found-secret"]), P), "true");
  assert.equal(decide(at(7, 5, ["found-secret"]), P), "kind");
  assert.equal(decide(at(5, 7, ["found-secret"]), P), "bold");
  assert.equal(decide(at(5, 5, ["found-secret"]), P), "quiet");
  assert.equal(decide(at(7, 7, ["other-mark"]), P), "kind");
});

test("lock-in-fixes-the-ending", () => {
  let s = run([add("mercy", 7), lockIn]);
  assert.equal(s.ending, "kind");
  assert.equal(phase(s), "locked");
  // Later deeds change nothing, not the tallies and not the marks.
  const before = s;
  s = run([add("boldness", 9), flag("found-secret"), add("mercy", -7)], P, s);
  assert.equal(s.mercy, before.mercy);
  assert.equal(s.boldness, 0);
  assert.deepEqual(s.flags, []);
  assert.equal(s.outcome, "ignored");
  assert.equal(run([finish], P, s).ending, "kind");
  assert.equal(reduce(s, lockIn, P).outcome, "ignored");
});

test("death-overrides-everything", () => {
  assert.equal(run([add("mercy", 9), add("boldness", 9), flag("found-secret"), die]).ending, "fallen");
  const locked = run([add("mercy", 9), lockIn, die]);
  assert.equal(locked.ending, "fallen");
  assert.equal(phase(locked), "ended");
});

test("ended-stays-ended", () => {
  const s = run([add("mercy", 7), finish]);
  assert.equal(phase(s), "ended");
  for (const action of [add("boldness", 9), flag("found-secret"), lockIn, finish, die]) {
    const after = reduce(s, action, P);
    assert.equal(after.outcome, "ignored");
    assert.equal(after.ending, "kind");
    assert.deepEqual({ ...after, outcome: "ok" }, { ...s, outcome: "ok" });
  }
});

test("threshold-above-the-cap-counts-as-the-cap", () => {
  const params = { tallyCap: 5, highAt: 8 };
  assert.equal(highLine(params), 5);
  const s = run([add("mercy", 99), add("boldness", 99), flag("found-secret"), finish], params);
  assert.equal(s.ending, "true");
  assert.equal(highLine(P), 6);
});

test("seen-endings-survive-a-restart", () => {
  const first = run([add("mercy", 7), finish]);
  assert.deepEqual(first.seen, ["kind"]);
  const again = restart(first);
  assert.equal(again.mercy, 0);
  assert.equal(again.ending, null);
  assert.equal(phase(again), "playing");
  assert.deepEqual(again.seen, ["kind"]);
  const second = run([die], P, again);
  assert.deepEqual(second.seen, ["kind", "fallen"]);
  // The same ending twice is listed once.
  assert.deepEqual(run([add("mercy", 7), finish], P, restart(second)).seen, ["kind", "fallen"]);
});

test("broken-numbers-and-marks-are-ignored", () => {
  const s = at(3, 3);
  assert.equal(reduce(s, add("mercy", Number.NaN), P).outcome, "ignored");
  assert.equal(reduce(s, add("mercy", Number.POSITIVE_INFINITY), P).mercy, 3);
  assert.equal(reduce(s, flag(""), P).outcome, "ignored");
  assert.deepEqual(run([flag("a"), flag("a"), flag("b")]).flags, ["a", "b"]);
});

test("finishing-uses-the-state-at-that-moment", () => {
  const s = run([add("mercy", 7), finish]);
  assert.equal(s.ending, "kind");
  // Without a lock-in the ending follows the last deed before the end.
  assert.equal(run([add("mercy", 7), add("mercy", -5), finish]).ending, "quiet");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, max)])])) as unknown as Params;
}

function anyAction(r: Rng): Action {
  const k = r();
  if (k < 0.45) return add(pick(r, ["mercy", "boldness"] as const), int(r, -6, 12));
  if (k < 0.6) return flag(pick(r, ["found-secret", "other", ""]));
  if (k < 0.7) return lockIn;
  if (k < 0.78) return finish;
  if (k < 0.82) return die;
  return add("mercy", pick(r, [Number.NaN, 1.5, 0]));
}

test("property: tallies stay in range and every finished story has exactly one ending", (t) => {
  forAll(t, 221, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 60; n++) {
      const before = s;
      s = reduce(s, anyAction(r), params);
      assert.ok(s.mercy >= 0 && s.mercy <= params.tallyCap && s.boldness >= 0 && s.boldness <= params.tallyCap);
      if (s.finished) assert.ok(s.ending !== null && s.seen.includes(s.ending));
      if (s.locked) assert.ok(s.ending !== null);
      if (before.locked && s.ending !== before.ending) assert.ok(s.ending === "fallen", "a locked ending changed without a death");
      if (before.finished) assert.deepEqual({ ...s, outcome: "ok" }, { ...before, outcome: "ok" });
    }
  });
});

test("property: the ending depends only on the tallies and marks", (t) => {
  forAll(t, 222, 500, (r) => {
    const params = anyParams(r);
    const marks = chance(r, 0.5) ? ["found-secret"] : [];
    const a = { mercy: int(r, 0, params.tallyCap), boldness: int(r, 0, params.tallyCap), flags: marks };
    const high = highLine(params);
    const e: Ending = decide(a, params);
    if (e === "true") assert.ok(marks.length === 1 && a.mercy >= high && a.boldness >= high);
    if (e === "kind") assert.ok(a.mercy >= high && a.mercy >= a.boldness);
    if (e === "bold") assert.ok(a.boldness >= high && !(a.mercy >= high && a.mercy >= a.boldness));
    if (e === "quiet") assert.ok(a.mercy < high && a.boldness < high);
  });
});

/* The diagram in mechanic.json. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  let s = initialState(params);
  const seen = new Set<string>([phase(s)]);
  const feed = (action: Action) => {
    const was = phase(s);
    s = reduce(s, action, params);
    const now = phase(s);
    seen.add(now);
    if (now !== was) changes.add(`${was}>${now}`);
  };
  for (const walk of [[lockIn, finish], [finish], [lockIn, die], [die]]) {
    s = initialState(params);
    walk.forEach(feed);
  }
  for (let run = 0; run < 200; run++) {
    s = initialState(params);
    for (let n = 0; n < 30; n++) feed(anyAction(r));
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
    const { changes, seen } = observe(params, 600 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
