import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, duration, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const show = (words: number, choices: number, defaultIndex?: number): Action => ({ type: "show", words, choices, defaultIndex });
const shown: Action = { type: "shown" };
const tick = (dt: number): Action => ({ type: "tick", dt });
const choose = (index: number): Action => ({ type: "pick", index });
const pause: Action = { type: "pause" };
const resume: Action = { type: "resume" };
const close: Action = { type: "close" };

function run(actions: Action[], params: Params = P, from: State = initialState(params)): State {
  return actions.reduce((s, a) => reduce(s, a, params), from);
}

/** A 12-word line with three answers, answers on screen: 7 seconds. */
const OPEN: Action[] = [show(12, 3, 1), shown];

test("clock-starts-when-answers-appear", () => {
  const reading = run([show(12, 3, 1)]);
  assert.equal(phase(reading), "reading");
  assert.equal(reading.remaining, 7);
  // Time passing while the line is still being spoken costs nothing.
  const same = reduce(reading, tick(5), P);
  assert.equal(same.outcome, "ignored");
  assert.equal(same.remaining, 7);
  const open = reduce(reading, shown, P);
  assert.equal(phase(open), "open");
  assert.equal(open.remaining, 7);
  assert.equal(reduce(run(OPEN), tick(2), P).remaining, 5);
});

test("longer-line-gives-more-time", () => {
  assert.equal(duration(0, P), 4);
  assert.equal(duration(12, P), 7);
  assert.equal(duration(40, P), 14);
  assert.ok(duration(40, P) > duration(12, P));
});

test("time-has-a-ceiling", () => {
  assert.equal(duration(100, P), 20);
  assert.equal(duration(100000, P), 20);
  // A ceiling under the base wins.
  assert.equal(duration(0, { ...P, baseSeconds: 30, maxSeconds: 5 }), 5);
});

test("running-out-takes-the-default", () => {
  const s = run([...OPEN, tick(6), tick(1)]);
  assert.equal(phase(s), "timedout");
  assert.equal(s.picked, 1);
  assert.equal(s.pickedBy, "time");
  assert.equal(s.remaining, 0);
});

test("running-out-with-no-default-is-silence", () => {
  const s = run([show(12, 3), shown, tick(7)]);
  assert.equal(phase(s), "timedout");
  assert.equal(s.picked, null);
  assert.equal(s.pickedBy, "time");
  // A default that is not one of the answers counts as no default.
  assert.equal(run([show(12, 3, 3), shown, tick(7)]).picked, null);
  assert.equal(run([show(12, 3, -1), shown, tick(7)]).picked, null);
});

test("pick-before-the-end-stops-the-clock", () => {
  const s = run([...OPEN, tick(6.99), choose(2)]);
  assert.equal(phase(s), "chosen");
  assert.equal(s.picked, 2);
  assert.equal(s.pickedBy, "player");
  // More time passing changes nothing: the press on the last frame counts before the clock.
  const later = reduce(s, tick(10), P);
  assert.equal(later.outcome, "ignored");
  assert.equal(later.picked, 2);
});

test("late-pick-is-refused", () => {
  const s = run([...OPEN, tick(7)]);
  assert.equal(phase(s), "timedout");
  const late = reduce(s, choose(0), P);
  assert.equal(late.outcome, "refused");
  assert.equal(late.picked, 1);
  assert.equal(late.pickedBy, "time");
  // Nor while the line is still being spoken.
  assert.equal(reduce(run([show(12, 3)]), choose(0), P).outcome, "refused");
});

test("pause-stops-the-clock", () => {
  const s = run([...OPEN, tick(2), pause]);
  assert.equal(phase(s), "paused");
  const waited = run([tick(100), tick(100)], P, s);
  assert.equal(waited.remaining, 5);
  assert.equal(phase(waited), "paused");
  const back = reduce(waited, resume, P);
  assert.equal(phase(back), "open");
  assert.equal(back.remaining, 5);
  assert.equal(reduce(back, resume, P).outcome, "ignored");
  assert.equal(reduce(run([show(12, 3)]), pause, P).outcome, "ignored");
});

test("answers-cannot-be-picked-while-paused", () => {
  const s = run([...OPEN, pause]);
  const tried = reduce(s, choose(0), P);
  assert.equal(tried.outcome, "refused");
  assert.equal(tried.status, "open");
  assert.equal(tried.picked, null);
});

test("warning-near-the-end", () => {
  // 7 seconds, warning from 1.75 s left.
  const s = run([...OPEN, tick(5)]);
  assert.equal(phase(s), "open");
  assert.equal(phase(reduce(s, tick(0.25), P)), "urgent");
  assert.equal(phase(reduce(s, tick(1), P)), "urgent");
  // Pausing while low and resuming brings back the warning, not a calm clock.
  assert.equal(phase(run([tick(5.5), pause, resume], P, run(OPEN))), "urgent");
  // A warning of zero never shows: the clock goes from open to run out.
  const none = { ...P, warnFraction: 0 };
  assert.equal(phase(run([show(12, 3), shown, tick(6.99)], none)), "open");
});

test("clock-off-waits-forever", () => {
  const params = { ...P, timerOn: 0 };
  const s = run([show(12, 3, 1), shown, tick(1000), tick(1000)], params);
  assert.equal(phase(s), "open");
  assert.equal(s.remaining, 7);
  assert.equal(run([choose(2)], params, s).picked, 2);
});

test("time-scale-stretches-the-time", () => {
  const slow = { ...P, timeScale: 2 };
  assert.equal(duration(12, slow), 14);
  const s = run([show(12, 3), shown, tick(13)], slow);
  assert.equal(phase(s), "urgent");
  assert.equal(phase(reduce(s, tick(1), slow)), "timedout");
  assert.equal(duration(12, { ...P, timeScale: 0.5 }), 3.5);
});

test("broken-input-is-ignored", () => {
  const open = run(OPEN);
  for (const dt of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const after = reduce(open, tick(dt), P);
    assert.equal(after.outcome, "ignored");
    assert.equal(after.remaining, 7);
  }
  for (const index of [-1, 3, 1.5, Number.NaN]) assert.equal(reduce(open, choose(index), P).outcome, "ignored");
  assert.equal(reduce(initialState(), show(5, 0), P).outcome, "ignored");
  assert.equal(reduce(initialState(), show(5, 2.5), P).outcome, "ignored");
  assert.equal(duration(Number.NaN, P), 4);
  assert.equal(duration(-9, P), 4);
  // A new question cannot replace one that is still open.
  assert.equal(reduce(open, show(5, 2), P).outcome, "refused");
  assert.equal(reduce(initialState(), close, P).outcome, "refused");
});

test("one-big-step-ends-it-once", () => {
  const s = run([...OPEN, tick(500)]);
  assert.equal(phase(s), "timedout");
  assert.equal(s.picked, 1);
  const again = reduce(s, tick(500), P);
  assert.equal(again.outcome, "ignored");
  assert.deepEqual({ ...again, outcome: "ok" }, { ...s, outcome: "ok" });
});

test("the-next-question-starts-fresh", () => {
  const s = run([...OPEN, choose(0), show(4, 2), shown]);
  assert.equal(phase(s), "open");
  assert.equal(s.picked, null);
  assert.equal(s.pickedBy, null);
  assert.equal(s.remaining, 5);
  assert.equal(phase(run([close], P, run([...OPEN, choose(0)]))), "idle");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])])) as unknown as Params;
}

function anyAction(r: Rng): Action {
  const k = r();
  if (k < 0.15) return show(int(r, -3, 80), int(r, 0, 4), int(r, -1, 4));
  if (k < 0.3) return shown;
  if (k < 0.6) return tick(pick(r, [real(r, 0, 1), real(r, 0, 10), 0, -1]));
  if (k < 0.75) return choose(int(r, -1, 4));
  if (k < 0.85) return pause;
  if (k < 0.93) return resume;
  return close;
}

test("property: time left stays between zero and the time given, and only falls", (t) => {
  forAll(t, 231, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 150; n++) {
      const before = s;
      const action = anyAction(r);
      s = reduce(s, action, params);
      assert.ok(s.remaining >= 0 && s.remaining <= s.total + 1e-9, `remaining ${s.remaining} of ${s.total}`);
      if (action.type !== "show" && action.type !== "close") assert.ok(s.remaining <= before.remaining + 1e-9);
      if (before.paused && before.status === "open") assert.equal(s.remaining, before.remaining);
      if (s.status === "reading") assert.equal(s.remaining, s.total);
    }
  });
});

test("property: an answer is taken once, and only one of the two ways", (t) => {
  forAll(t, 232, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 150; n++) {
      const before = s;
      s = reduce(s, anyAction(r), params);
      if (before.status === "chosen" || before.status === "timedout") {
        if (s.status === before.status) {
          assert.equal(s.picked, before.picked);
          assert.equal(s.pickedBy, before.pickedBy);
        }
      }
      if (s.status === "chosen") assert.ok(s.pickedBy === "player" && s.picked !== null && s.picked < s.choices);
      if (s.status === "timedout") assert.ok(s.pickedBy === "time" && (s.picked === null || s.picked < s.choices));
      if (s.status === "open" || s.status === "reading") assert.equal(s.pickedBy, null);
    }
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
  const walks: Action[][] = [
    [show(12, 3, 1), shown, tick(1), tick(1000), close], // reading, open, timedout, idle
    [show(12, 3, 1), shown, tick(5.5), choose(1), show(0, 2), shown, pause, resume, pause, tick(1), resume, tick(2), pause, resume, choose(0), close], // urgent, paused
    [show(12, 3, 1), shown, tick(4), pause, resume, tick(1), choose(1)],
  ];
  for (const walk of walks) {
    s = initialState(params);
    walk.forEach(feed);
  }
  for (let run = 0; run < 150; run++) {
    s = initialState(params);
    for (let n = 0; n < 80; n++) feed(anyAction(r));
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
