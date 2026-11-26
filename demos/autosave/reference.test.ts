import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 0.1;
const P = DEFAULT_PARAMS;
const calm: Input = { changed: false, safe: true, leaving: false, result: "none" };
const change: Input = { ...calm, changed: true };
const busy: Input = { ...calm, safe: false };
const ok: Input = { ...calm, result: "ok" };
const failed: Input = { ...calm, result: "failed" };
const leave: Input = { ...calm, leaving: true };

function run(s: State, input: Input, ticks: number, params: Params = P, dt = DT): State {
  for (let i = 0; i < ticks; i++) s = step(s, input, params, dt);
  return s;
}

/** Ticks until a write starts, or -1 if none does within `max` ticks. */
function ticksUntilWrite(s: State, input: Input, max: number, params: Params = P, dt = DT): number {
  for (let i = 1; i <= max; i++) {
    s = step(s, input, params, dt);
    if (s.write) return i;
  }
  return -1;
}

/** A state in the middle of a write that started just now. */
function writing(params: Params = P): State {
  return step(step(initialState(), change, { ...params, settleTime: 0 }, DT), calm, params, DT);
}

test("waits-for-quiet", () => {
  const s = step(initialState(), change, P, DT);
  assert.equal(s.write, false);
  assert.equal(phase(s), "dirty");
  const n = ticksUntilWrite(s, calm, 100);
  assert.equal(n, 30, "three seconds of quiet");
});

test("keeps-waiting-while-changing-but-not-forever", () => {
  let s = initialState();
  let ticks = 0;
  while (!s.write && ticks < 2000) {
    s = step(s, change, P, DT);
    ticks++;
  }
  assert.equal(ticks, 601, "the first change, then sixty seconds at 0.1 per tick");
  assert.equal(phase(s), "saving");
});

test("no-write-at-unsafe-moment", () => {
  let s = step(initialState(), change, P, DT);
  s = run(s, busy, 1500);
  assert.equal(s.saves, 0);
  assert.equal(phase(s), "dirty");
  assert.equal(step(s, calm, P, DT).write, true);
});

test("leaving-saves-at-once", () => {
  const s = step(step(initialState(), change, P, DT), { ...leave, safe: false }, P, DT);
  assert.equal(s.write, true);
});

test("nothing-to-save-writes-nothing", () => {
  const s = step(initialState(), leave, P, DT);
  assert.equal(s.write, false);
  assert.equal(phase(s), "clean");
});

test("one-write-at-a-time", () => {
  let s = writing();
  assert.equal(phase(s), "saving");
  for (let i = 0; i < 50; i++) {
    s = step(s, i % 2 ? change : leave, P, DT);
    assert.equal(s.write, false);
  }
});

test("good-write-makes-it-clean", () => {
  const s = step(writing(), ok, P, DT);
  assert.equal(phase(s), "clean");
  assert.equal(s.saves, 1);
});

test("change-during-write-stays-unsaved", () => {
  let s = step(writing(), change, P, DT);
  s = step(s, ok, P, DT);
  assert.equal(phase(s), "dirty");
  assert.equal(s.saves, 1);
  assert.ok(Math.abs(s.unsavedFor - DT) < 1e-9, "the change made during the write has waited one tick");
});

test("change-during-a-slow-write-waits-no-longer-than-the-limit", () => {
  // Found by TLC (proof/Autosave.clock.cfg): the clock of the longest wait started again at zero
  // when the write ended, so a change made during a slow write waited the write and then the
  // whole limit on top. A busy player, a write of three seconds, a limit of five.
  const params = { ...P, settleTime: 30, maxUnsaved: 5 };
  let s = step(writing(params), change, params, DT);
  let waited = 0;
  for (let i = 0; i < 29; i++, waited += DT) s = step(s, change, params, DT);
  s = step(s, { ...change, result: "ok" }, params, DT);
  waited += DT;
  assert.equal(s.saves, 1);
  while (!s.write && waited < 20) {
    s = step(s, change, params, DT);
    waited += DT;
  }
  assert.ok(s.write && waited <= params.maxUnsaved + DT, `the change waited ${waited.toFixed(1)} s`);
});

test("change-on-the-tick-the-write-ends-stays-unsaved", () => {
  const s = step(writing(), { ...change, result: "ok" }, P, DT);
  assert.equal(s.dirty, true);
  assert.equal(s.saves, 1);
});

test("failed-write-stays-unsaved-and-retries", () => {
  let s = step(writing(), failed, P, DT);
  assert.equal(phase(s), "retrying");
  assert.equal(s.dirty, true);
  assert.equal(s.saves, 0);
  const n = ticksUntilWrite(s, calm, 200);
  assert.equal(n, 50, "five seconds");
});

test("retry-wait-grows-and-stops-growing", () => {
  let s = writing();
  const waits: number[] = [];
  for (let i = 0; i < 8; i++) {
    s = step(s, failed, P, DT);
    waits.push(Math.round(s.retryLeft * 100) / 100);
    s = run(s, leave, 1);
    assert.equal(phase(s), "saving");
  }
  assert.deepEqual(waits, [5, 10, 15, 20, 25, 30, 30, 30]);
});

test("hanging-write-times-out", () => {
  let s = writing();
  s = run(s, calm, 98);
  assert.equal(phase(s), "saving");
  s = step(s, calm, P, DT);
  assert.equal(phase(s), "retrying");
  assert.equal(s.failures, 1);
});

test("good-write-clears-failures", () => {
  let s = step(writing(), failed, P, DT);
  s = step(run(s, calm, 60), ok, P, DT);
  assert.equal(s.failures, 0);
  assert.equal(phase(s), "clean");
});

test("late-result-is-ignored", () => {
  const s = step(initialState(), ok, P, DT);
  assert.equal(s.saves, 0);
  assert.equal(step(initialState(), failed, P, DT).failures, 0);
});

test("leaving-ignores-the-retry-wait", () => {
  const s = step(step(writing(), failed, P, DT), leave, P, DT);
  assert.equal(s.write, true);
});

test("a-long-frame-counts-the-time", () => {
  let s = step(initialState(), change, P, DT);
  s = step(s, calm, P, 5);
  assert.equal(s.write, true);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: ReturnType<typeof seeded>): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])])) as unknown as Params;
}

function anyInput(r: ReturnType<typeof seeded>): Input {
  return { changed: chance(r, 0.05), safe: chance(r, 0.6), leaving: chance(r, 0.01), result: pick(r, ["none", "none", "none", "ok", "failed"] as const) };
}

test("property: the data is only called clean when the last good write holds everything", (t) => {
  forAll(t, 81, 400, (r) => {
    const params = anyParams(r);
    let s = initialState();
    let unsaved = false;
    let newSince = false;
    let flying = false;
    for (let tick = 0; tick < 800; tick++) {
      const input = anyInput(r);
      const before = s;
      s = step(s, input, params, real(r, 0.01, 1));
      if (flying) {
        if (input.result === "ok") {
          flying = false;
          unsaved = newSince;
          newSince = false;
        } else if (s.failures > before.failures) {
          flying = false;
          newSince = false;
        }
      }
      if (input.changed) {
        unsaved = true;
        if (flying) newSince = true;
      }
      if (s.write) {
        flying = true;
        newSince = false;
      }
      assert.equal(s.dirty, unsaved, `tick ${tick}`);
      assert.equal(s.saving, flying);
    }
  });
});

test("property: one write at a time, and only at a calm moment or when leaving", (t) => {
  forAll(t, 82, 400, (r) => {
    const params = anyParams(r);
    let s = initialState();
    for (let tick = 0; tick < 800; tick++) {
      const input = anyInput(r);
      const before = s;
      const dt = real(r, 0.01, 1);
      s = step(s, input, params, dt);
      if (s.write) {
        assert.ok(!before.saving || input.result !== "none" || before.writeLeft - dt <= 1e-9, "a second write began");
        assert.ok(s.dirty, "wrote with nothing to save");
        if (!input.leaving) assert.ok(input.safe, "wrote at a moment that is not calm");
        if (!input.leaving) assert.ok(s.retryLeft <= 1e-9, "wrote during the retry wait");
      }
    }
  });
});

test("property: with calm moments and good writes nothing waits longer than the limit", (t) => {
  forAll(t, 83, 300, (r) => {
    const params = anyParams(r);
    let s = initialState();
    const dt = real(r, 0.01, 0.5);
    for (let tick = 0; tick < 1500; tick++) {
      const input: Input = { changed: chance(r, 0.5), safe: true, leaving: false, result: s.saving ? "ok" : "none" };
      s = step(s, input, params, dt);
      assert.ok(s.unsavedFor <= params.maxUnsaved + 3 * dt, `unsaved for ${s.unsavedFor}`);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState();
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    const before = phase(s);
    const input: Input = {
      changed: chance(r, 0.03),
      safe: chance(r, 0.7),
      leaving: chance(r, 0.004),
      result: s.saving ? pick(r, ["none", "none", "none", "none", "none", "none", "none", "none", "none", "none", "none", "none", "none", "none", "ok", "ok", "failed"] as const) : "none",
    };
    s = step(s, input, params, DT);
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
  }
}

test("model-matches-code", () => {
  const variants: Params[] = [P];
  for (const p of LISTED) for (const v of [p.min, p.max]) variants.push({ ...P, [p.name]: v });
  const moves = new Set<string>();
  const visited = new Set<string>();
  variants.forEach((params, n) => {
    const here = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 6000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
