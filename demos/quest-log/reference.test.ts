import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, QUESTS, type State, activeCount, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const accept = (quest: string): Action => ({ type: "accept", quest });
const event = (name: string, amount?: number): Action => ({ type: "event", name, amount });
const handIn = (quest: string): Action => ({ type: "handIn", quest });
const abandon = (quest: string): Action => ({ type: "abandon", quest });
const fail = (quest: string): Action => ({ type: "fail", quest });
const retry = (quest: string): Action => ({ type: "retry", quest });
const track = (quest: string): Action => ({ type: "track", quest });

function run(actions: Action[], params: Params = P, from: State = initialState(params)): State {
  return actions.reduce((s, a) => reduce(s, a, params), from);
}

const status = (s: State, quest: string) => s.quests[quest].status;
const progress = (s: State, quest: string, goal: string) => s.quests[quest].progress[goal];

test("accepting-starts-the-quest", () => {
  const start = initialState(P);
  assert.equal(status(start, "wolves"), "open");
  const s = reduce(start, accept("wolves"), P);
  assert.equal(s.outcome, "ok");
  assert.equal(phase(s), "active");
  assert.equal(s.tracked, "wolves");
  assert.equal(progress(s, "wolves", "kill"), 0);
  // Taking it twice does nothing the second time.
  assert.equal(reduce(s, accept("wolves"), P).outcome, "refused");
  assert.equal(reduce(s, accept("nothing"), P).outcome, "ignored");
});

test("progress-is-capped-at-the-goal", () => {
  const s = run([accept("bridge"), event("wood-gathered", 7)]);
  assert.equal(progress(s, "bridge", "wood"), 5);
  assert.equal(run([event("wood-gathered", 1), event("wood-gathered", 1)], P, run([accept("bridge")])).quests.bridge.progress.wood, 2);
  // A goal that is already full is not a change.
  assert.equal(reduce(s, event("wood-gathered"), P).outcome, "ignored");
});

test("goals-in-any-order", () => {
  const a = run([accept("bridge"), event("nail-found", 2), event("wood-gathered", 5)]);
  const b = run([accept("bridge"), event("wood-gathered", 5), event("nail-found", 2)]);
  assert.equal(status(a, "bridge"), "done");
  assert.equal(status(b, "bridge"), "done");
  const half = run([accept("bridge"), event("nail-found", 2)]);
  assert.equal(status(half, "bridge"), "active");
});

test("quest-without-hand-in-completes-at-once", () => {
  const s = run([accept("bridge"), event("wood-gathered", 5), event("nail-found", 1)]);
  assert.equal(status(s, "bridge"), "active");
  const done = reduce(s, event("nail-found", 1), P);
  assert.equal(status(done, "bridge"), "done");
  assert.equal(done.tracked, null);
});

test("quest-with-hand-in-waits-for-the-player", () => {
  let s = run([accept("wolves"), event("wolf-killed", 3)]);
  assert.equal(status(s, "wolves"), "ready");
  assert.equal(s.tracked, "wolves");
  assert.equal(reduce(run([accept("wolves")]), handIn("wolves"), P).outcome, "refused");
  s = reduce(s, handIn("wolves"), P);
  assert.equal(status(s, "wolves"), "done");
  assert.equal(s.tracked, null);
});

test("optional-goal-does-not-block", () => {
  // The pelt is optional: three kills are enough.
  assert.equal(status(run([accept("wolves"), event("wolf-killed", 3)]), "wolves"), "ready");
  // And it does not count as a needed goal when it is found first.
  const s = run([accept("wolves"), event("pelt-found")]);
  assert.equal(status(s, "wolves"), "active");
  assert.equal(progress(s, "wolves", "pelt"), 1);
});

test("optional-goal-can-still-be-done-while-waiting", () => {
  const s = run([accept("wolves"), event("wolf-killed", 3), event("pelt-found")]);
  assert.equal(status(s, "wolves"), "ready");
  assert.equal(progress(s, "wolves", "pelt"), 1);
  // A needed goal is not counted past its limit while waiting.
  assert.equal(progress(run([event("wolf-killed", 9)], P, s), "wolves", "kill"), 3);
});

test("event-for-a-quest-not-taken-is-lost", () => {
  const early = run([event("wolf-killed", 2)]);
  assert.equal(early.outcome, "ignored");
  const s = run([accept("wolves")], P, early);
  assert.equal(progress(s, "wolves", "kill"), 0);
});

test("one-event-counts-for-every-quest-that-wants-it", () => {
  const s = run([accept("wolves"), accept("cull"), event("wolf-killed", 2)]);
  assert.equal(progress(s, "wolves", "kill"), 2);
  assert.equal(status(s, "cull"), "done");
});

test("active-limit", () => {
  const params = { ...P, maxActive: 2 };
  let s = run([accept("wolves"), accept("bridge")], params);
  assert.equal(activeCount(s), 2);
  assert.equal(reduce(s, accept("rescue"), params).outcome, "refused");
  // A quest waiting for hand-in still takes a place.
  s = run([event("wolf-killed", 3)], params, s);
  assert.equal(status(s, "wolves"), "ready");
  assert.equal(reduce(s, accept("rescue"), params).outcome, "refused");
  // Handing it in frees the place.
  s = run([handIn("wolves"), accept("rescue")], params, s);
  assert.equal(status(s, "rescue"), "active");
});

test("prerequisite-must-be-done", () => {
  const s = run([accept("message")]);
  assert.equal(s.outcome, "refused");
  assert.equal(status(s, "message"), "open");
  const ready = run([accept("wolves"), event("wolf-killed", 3), accept("message")]);
  assert.equal(ready.outcome, "refused");
  const ok = run([handIn("wolves"), accept("message")], P, run([accept("wolves"), event("wolf-killed", 3)]));
  assert.equal(status(ok, "message"), "active");
});

test("abandon-resets-progress", () => {
  const s = run([accept("bridge"), event("wood-gathered", 3), abandon("bridge")]);
  assert.equal(status(s, "bridge"), "open");
  assert.equal(progress(s, "bridge", "wood"), 0);
  assert.equal(s.tracked, null);
  assert.equal(progress(run([accept("bridge")], P, s), "bridge", "wood"), 0);
  assert.equal(reduce(s, abandon("bridge"), P).outcome, "refused");
});

test("abandon-can-keep-progress", () => {
  const keep = { ...P, keepProgressOnAbandon: 1 };
  const s = run([accept("bridge"), event("wood-gathered", 3), abandon("bridge"), accept("bridge")], keep);
  assert.equal(progress(s, "bridge", "wood"), 3);
  assert.equal(status(s, "bridge"), "active");
  // A quest abandoned while ready comes back ready, not stuck open with everything done.
  const ready = run([accept("wolves"), event("wolf-killed", 3), abandon("wolves"), accept("wolves")], keep);
  assert.equal(status(ready, "wolves"), "ready");
});

test("failed-quest-can-be-retried", () => {
  let s = run([accept("bridge"), event("wood-gathered", 2), fail("bridge")]);
  assert.equal(status(s, "bridge"), "failed");
  assert.equal(s.tracked, null);
  // Nothing counts for a failed quest, and it cannot be taken directly.
  assert.equal(reduce(s, event("wood-gathered", 1), P).outcome, "ignored");
  assert.equal(reduce(s, accept("bridge"), P).outcome, "refused");
  s = run([retry("bridge")], P, s);
  assert.equal(status(s, "bridge"), "open");
  assert.equal(progress(s, "bridge", "wood"), 0);
  assert.equal(status(run([accept("bridge")], P, s), "bridge"), "active");
  assert.equal(reduce(s, retry("bridge"), P).outcome, "refused");
});

test("finished-quest-stays-finished", () => {
  const s = run([accept("bridge"), event("wood-gathered", 5), event("nail-found", 2)]);
  assert.equal(status(s, "bridge"), "done");
  for (const action of [accept("bridge"), abandon("bridge"), fail("bridge"), retry("bridge"), handIn("bridge"), track("bridge"), event("wood-gathered", 1)]) {
    const after = reduce(s, action, P);
    assert.ok(after.outcome !== "ok", `${action.type} changed a finished quest`);
    assert.equal(status(after, "bridge"), "done");
    assert.deepEqual(after.quests, s.quests);
  }
});

test("tracking-follows-the-quests-being-worked-on", () => {
  let s = run([accept("wolves"), accept("bridge")]);
  assert.equal(s.tracked, "wolves");
  s = reduce(s, track("bridge"), P);
  assert.equal(s.tracked, "bridge");
  s = run([event("wood-gathered", 5), event("nail-found", 2)], P, s);
  assert.equal(status(s, "bridge"), "done");
  assert.equal(s.tracked, "wolves");
  assert.equal(reduce(s, track("bridge"), P).outcome, "refused");
  assert.equal(reduce(s, track("rescue"), P).outcome, "refused");
  s = run([fail("wolves")], P, s);
  assert.equal(s.tracked, null);
});

test("broken-events-are-ignored", () => {
  const s = run([accept("bridge")]);
  for (const amount of [0, -3, Number.NaN, Number.POSITIVE_INFINITY, 0.5]) assert.equal(reduce(s, event("wood-gathered", amount), P).outcome, "ignored");
  assert.equal(progress(reduce(s, event("wood-gathered", 2.9), P), "bridge", "wood"), 2);
  assert.equal(progress(reduce(s, event("wood-gathered"), P), "bridge", "wood"), 1);
  assert.equal(reduce(s, event("unknown-event", 1), P).outcome, "ignored");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, max)])])) as unknown as Params;
}

const EVENTS = ["wolf-killed", "pelt-found", "wood-gathered", "nail-found", "letter-delivered", "child-found", "nothing"];

function anyAction(r: Rng): Action {
  const quest = pick(r, [...QUESTS.map((q) => q.id), "ghost"]);
  const k = r();
  if (k < 0.4) return event(pick(r, EVENTS), pick(r, [1, 1, 2, 5, 0, -1, real(r, 0, 3), Number.NaN]));
  if (k < 0.58) return accept(quest);
  if (k < 0.68) return handIn(quest);
  if (k < 0.78) return abandon(quest);
  if (k < 0.86) return fail(quest);
  if (k < 0.92) return retry(quest);
  return track(quest);
}

test("property: progress stays within the goals, the log within its limit and the tracked quest is being worked on", (t) => {
  forAll(t, 241, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      s = reduce(s, anyAction(r), params);
      for (const def of QUESTS) {
        const q = s.quests[def.id];
        for (const g of def.goals) assert.ok(q.progress[g.id] >= 0 && q.progress[g.id] <= g.need, `${def.id}/${g.id} = ${q.progress[g.id]}`);
        if (q.status === "ready" || q.status === "done") assert.ok(def.goals.every((g) => g.optional || q.progress[g.id] === g.need));
        if (def.requires && q.status !== "open") assert.equal(s.quests[def.requires].status, "done", `${def.id} is ${q.status} before ${def.requires} is done`);
      }
      assert.ok(activeCount(s) <= params.maxActive, `${activeCount(s)} active`);
      if (s.tracked) assert.ok(["active", "ready"].includes(s.quests[s.tracked].status));
      else assert.equal(activeCount(s), 0);
    }
  });
});

test("property: a finished quest never changes again, and a failed quest never counts", (t) => {
  forAll(t, 242, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      const before = s;
      s = reduce(s, anyAction(r), params);
      for (const def of QUESTS) {
        const was = before.quests[def.id];
        if (was.status === "done") assert.deepEqual(s.quests[def.id], was);
        if (was.status === "failed" && s.quests[def.id].status === "failed") assert.deepEqual(s.quests[def.id], was);
        if (was.status === "open" && s.quests[def.id].status === "open") assert.deepEqual(s.quests[def.id].progress, was.progress);
      }
    }
  });
});

/* The diagram in mechanic.json. Every quest is watched; the moves are the changes of any quest. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  let s = initialState(params);
  const seen = new Set<string>(QUESTS.map((q) => phase(s, q.id)));
  const feed = (action: Action) => {
    const was = s;
    s = reduce(s, action, params);
    for (const q of QUESTS) {
      const a = phase(was, q.id);
      const b = phase(s, q.id);
      seen.add(b);
      if (a !== b) changes.add(`${a}>${b}`);
    }
  };
  const walks: Action[][] = [
    [accept("wolves"), event("wolf-killed", 3), handIn("wolves")], // open, active, ready, done
    [accept("bridge"), event("wood-gathered", 5), event("nail-found", 2)], // active to done
    [accept("bridge"), abandon("bridge"), accept("bridge"), fail("bridge"), retry("bridge")], // active to open, to failed, to open
    [accept("wolves"), event("wolf-killed", 3), abandon("wolves"), accept("wolves"), fail("wolves")], // ready to open, ready to failed, open to ready
  ];
  for (const walk of walks) {
    s = initialState(params);
    walk.forEach(feed);
  }
  for (let run = 0; run < 150; run++) {
    s = initialState(params);
    for (let n = 0; n < 120; n++) feed(anyAction(r));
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
    const { changes, seen } = observe(params, 800 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
