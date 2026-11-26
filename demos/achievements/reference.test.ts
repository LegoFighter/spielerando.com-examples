import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Defs, EXAMPLE_DEFS, MORE, type Params, type State, initialState, phase, reduce, unlockWhatIsMet, valueOf, view } from "./reference.ts";

const P = DEFAULT_PARAMS;
const record = (stat: string, value: number): Action => ({ type: "record", stat, value });
const check: Action = { type: "check" };
const tick = (dt: number): Action => ({ type: "tick", dt });
const run = (s: State, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, P), s);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("first-unlock-happens-once", () => {
  let s = run(initialState(P), record("jumps", 1));
  assert.deepEqual(s.unlocked, ["first-jump"]);
  assert.equal(s.toast, "first-jump");
  assert.equal(s.left, 3);
  s = run(s, record("jumps", 1), record("jumps", 1));
  assert.deepEqual(s.unlocked, ["first-jump"]);
  assert.deepEqual(s.queue, []);
});

test("reaching-the-target-unlocks", () => {
  let s = run(initialState(P), record("jumps", 99));
  assert.deepEqual(s.unlocked, ["first-jump"]);
  s = run(s, record("jumps", 1));
  assert.deepEqual(s.unlocked, ["first-jump", "jumper"]);
  assert.equal(valueOf(s, "jumps"), 100);
});

test("total-adds-and-best-keeps-the-highest", () => {
  let s = run(initialState(P), record("coins", 30), record("coins", 20));
  assert.equal(valueOf(s, "coins"), 50);
  s = run(s, record("best-combo", 4), record("best-combo", 3));
  assert.equal(valueOf(s, "best-combo"), 4);
  s = run(s, record("best-combo", 6));
  assert.equal(valueOf(s, "best-combo"), 6);
});

test("stats-never-go-down-and-bad-numbers-count-for-nothing", () => {
  const base = run(initialState(P), record("coins", 40), record("best-combo", 4));
  for (const bad of [-5, 0, Number.NaN, Number.POSITIVE_INFINITY]) {
    const s = reduce(base, record("coins", bad), P);
    assert.equal(valueOf(s, "coins"), 40);
    assert.equal(s.outcome, "ignored");
  }
  assert.equal(reduce(base, record("best-combo", 2), P).outcome, "ignored");
  assert.equal(valueOf(reduce(base, record("best-combo", Number.NaN), P), "best-combo"), 4);
});

test("several-unlock-at-once-show-one-after-another", () => {
  const s = run(initialState(P), record("jumps", 100));
  assert.deepEqual(s.unlocked, ["first-jump", "jumper"]);
  assert.equal(s.toast, "first-jump");
  assert.deepEqual(s.queue, ["jumper"]);
  assert.equal(phase(s), "backlog");
});

test("toast-ends-after-its-time", () => {
  let s = run(initialState(P), record("jumps", 100), tick(2.9));
  assert.equal(s.toast, "first-jump");
  near(s.left, 0.1);
  s = run(s, tick(0.1));
  assert.equal(s.toast, "jumper");
  assert.equal(s.left, 3);
  assert.deepEqual(s.queue, []);
  s = run(s, tick(3));
  assert.equal(s.toast, null);
  assert.equal(phase(s), "quiet");
});

test("too-many-toasts-become-a-summary", () => {
  const one = { ...P, queueLimit: 1 };
  let s = reduce(initialState(one, EXAMPLE_DEFS, { jumps: 100, coins: 500, "best-combo": 5 }), check, one);
  assert.equal(s.unlocked.length, 5);
  assert.equal(s.toast, "first-jump");
  assert.deepEqual(s.queue, ["jumper"]);
  assert.equal(s.more, 3);
  s = reduce(s, tick(3), one);
  assert.equal(s.toast, "jumper");
  s = reduce(s, tick(3), one);
  assert.equal(s.toast, MORE);
  assert.equal(s.more, 3);
  assert.equal(phase(s), "showing");
  s = reduce(s, tick(3), one);
  assert.equal(s.toast, null);
  assert.equal(s.more, 0);
  assert.equal(phase(s), "complete");
});

test("collect-them-all-unlocks-in-the-same-moment", () => {
  let s = run(initialState(P), record("jumps", 100), record("best-combo", 5));
  assert.ok(!s.unlocked.includes("all-rounder"));
  s = run(s, record("coins", 500));
  assert.deepEqual(s.unlocked.slice(-2), ["rich", "all-rounder"]);
});

test("hidden-stays-hidden-until-unlocked", () => {
  const before = view(initialState(P)).find((p) => p.id === "combo-5")!;
  assert.deepEqual([before.revealed, before.target, before.have, before.fraction], [false, 0, 0, 0]);
  const progressed = view(run(initialState(P), record("best-combo", 3))).find((p) => p.id === "combo-5")!;
  assert.equal(progressed.revealed, false);
  const after = view(run(initialState(P), record("best-combo", 5))).find((p) => p.id === "combo-5")!;
  assert.deepEqual([after.revealed, after.unlocked, after.have, after.target], [true, true, 5, 5]);
});

test("progress-is-capped-at-the-goal", () => {
  const jumper = (s: State) => view(s).find((p) => p.id === "jumper")!;
  const part = jumper(run(initialState(P), record("jumps", 25)));
  assert.deepEqual([part.have, part.target, part.fraction], [25, 100, 0.25]);
  const over = jumper(run(initialState(P), record("jumps", 250)));
  assert.deepEqual([over.have, over.fraction], [100, 1]);
});

test("check-unlocks-what-is-already-met", () => {
  const s = reduce(initialState(P, EXAMPLE_DEFS, { coins: 500 }), check, P);
  assert.deepEqual(s.unlocked, ["rich"]);
  assert.equal(s.toast, "rich");
});

test("unknown-stat-is-ignored", () => {
  const s = reduce(initialState(P), record("swims", 3), P);
  assert.equal(s.outcome, "ignored");
  assert.deepEqual(s.stats, {});
});

test("edge-it-unlocks-every-time-the-goal-is-true", () => {
  let s = initialState(P);
  for (let n = 0; n < 30; n++) s = run(s, record("jumps", 1), tick(5));
  assert.equal(s.unlocked.filter((id) => id === "first-jump").length, 1);
  assert.equal(s.unlocked.length, 1);
});

test("edge-a-negative-or-broken-count-takes-progress-away", () => {
  const s = run(initialState(P), record("jumps", 10), record("jumps", -4), record("jumps", Number.NaN));
  assert.equal(valueOf(s, "jumps"), 10);
});

test("edge-an-old-save-floods-the-screen", () => {
  const s = reduce(initialState(P, EXAMPLE_DEFS, { jumps: 1000, coins: 1000, "best-combo": 9 }), check, P);
  assert.equal(s.unlocked.length, 5);
  assert.ok(s.queue.length <= P.queueLimit);
});

test("edge-a-dropped-pop-up-loses-the-unlock", () => {
  const one = { ...P, queueLimit: 1 };
  const s = reduce(initialState(one, EXAMPLE_DEFS, { jumps: 100, coins: 500, "best-combo": 5 }), check, one);
  assert.equal(s.queue.length + 1 + s.more, s.unlocked.length);
  assert.ok(s.unlocked.includes("all-rounder"));
});

test("a-summary-tells-each-unlock-once", () => {
  // Found by the TLA+ check: a summary that ended while the line still had a pop-up kept its count,
  // so the next summary told the same unlocks again.
  const one = { ...P, queueLimit: 1 };
  const defs: Defs = { stats: { n: "total" }, achievements: [1, 2, 3, 4, 5, 6].map((t) => ({ id: `g${t}`, when: { kind: "stat" as const, stat: "n", target: t } })) };
  let s = reduce(initialState(one, defs), record("n", 4), one);
  s = reduce(reduce(s, tick(3), one), tick(3), one);
  assert.equal(s.toast, MORE);
  assert.equal(s.more, 2);
  s = reduce(s, record("n", 2), one);
  assert.deepEqual([s.queue, s.more], [["g5"], 3]);
  s = reduce(s, tick(3), one);
  assert.equal(s.toast, "g5");
  assert.equal(s.more, 0);
  s = reduce(s, tick(3), one);
  assert.equal(s.toast, null);
  assert.equal(phase(s), "complete");
});

test("edge-a-secret-goal-shows-its-progress", () => {
  const secret = view(run(initialState(P), record("best-combo", 4))).find((p) => p.id === "combo-5")!;
  assert.equal(secret.have, 0);
  assert.equal(secret.target, 0);
});

test("edge-a-best-counter-is-added-up", () => {
  const s = run(initialState(P), record("best-combo", 3), record("best-combo", 3));
  assert.equal(valueOf(s, "best-combo"), 3);
  assert.ok(!s.unlocked.includes("combo-5"));
});

test("edge-a-goal-with-a-target-of-zero-or-less", () => {
  const defs = { stats: { steps: "total" as const }, achievements: [{ id: "welcome", when: { kind: "stat" as const, stat: "steps", target: 0 } }] };
  const s = unlockWhatIsMet(initialState(P, defs), P);
  assert.deepEqual(s.unlocked, ["welcome"]);
  assert.equal(view(s)[0].fraction, 1);
});

test("edge-a-collect-them-all-goal-that-names-a-missing-goal", () => {
  const defs = { stats: {}, achievements: [{ id: "all", when: { kind: "all" as const, of: ["nothing-here"] } }] };
  const s = unlockWhatIsMet(initialState(P, defs), P);
  assert.deepEqual(s.unlocked, []);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), Math.round(real(r, min, max))])]);
  return Object.fromEntries(values);
}

function anyAction(r: Rng): Action {
  const stat = pick(r, ["jumps", "coins", "best-combo", "unknown"]);
  const value = pick(r, [1, 3, 25, 120, 600, real(r, -5, 400), Number.NaN]);
  return pick<Action>(r, [record(stat, value), record(stat, value), record(stat, value), check, tick(pick(r, [0.5, 3, 4, real(r, 0, 5), -1, Number.NaN])), tick(3), tick(3)]);
}

test("property: an unlock happens once and only when its goal holds", (t) => {
  forAll(t, 141, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      s = reduce(s, anyAction(r), params);
      assert.equal(new Set(s.unlocked).size, s.unlocked.length);
      for (const id of s.unlocked) {
        const a = s.defs.achievements.find((x) => x.id === id)!;
        if (a.when.kind === "stat") assert.ok(valueOf(s, a.when.stat) >= a.when.target);
        else for (const need of a.when.of) assert.ok(s.unlocked.indexOf(need) < s.unlocked.indexOf(id));
      }
    }
  });
});

test("property: counters never go down and unlocks never go away", (t) => {
  forAll(t, 142, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      const before = s;
      s = reduce(s, anyAction(r), params);
      for (const stat of Object.keys(before.stats)) assert.ok(valueOf(s, stat) >= valueOf(before, stat) && Number.isFinite(valueOf(s, stat)));
      assert.deepEqual(s.unlocked.slice(0, before.unlocked.length), before.unlocked);
    }
  });
});

test("property: the line of pop-ups stays short and every unlock is accounted for", (t) => {
  forAll(t, 143, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let shown = 0;
    let folded = 0;
    for (let n = 0; n < 250; n++) {
      const before = s;
      s = reduce(s, anyAction(r), params);
      assert.ok(s.queue.length <= Math.max(1, params.queueLimit));
      assert.ok(s.left >= 0 && (s.toast !== null || s.left === 0));
      if (s.toast !== null && s.toast !== before.toast && s.toast !== MORE) shown++;
      if (s.more > before.more) folded += s.more - before.more;
      if (s.toast === null) assert.deepEqual(s.queue, []);
      // Every unlock was shown, waits in the line, or was folded into the summary. None is lost.
      assert.equal(s.unlocked.length, shown + s.queue.length + folded);
    }
  });
});

/* The diagram in mechanic.json. Staying in the same state is not a move, so only changes count. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  const seen = new Set<string>();
  for (let episode = 0; episode < 120; episode++) {
    // Some games start from a save that already meets many goals.
    const stats: Record<string, number> = episode % 4 === 0 ? { jumps: 100, coins: 500, "best-combo": 5 } : episode % 4 === 1 ? { jumps: 1000 } : {};
    let s = initialState(params, EXAMPLE_DEFS, stats);
    if (episode % 4 < 2 && r() < 0.5) s = reduce(s, check, params);
    seen.add(phase(s));
    for (let n = 0; n < 60; n++) {
      const before = phase(s);
      s = reduce(s, anyAction(r), params);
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
    const { changes, seen } = observe(params, 700 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
