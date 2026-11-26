import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const DT = 1 / 60;
const IN: Input = { inZone: true, conditionMet: true, skip: false };
const OUT: Input = { inZone: false, conditionMet: true, skip: false };
const SKIP: Input = { ...IN, skip: true };

/** Runs ticks of `input` until `seconds` have passed. */
function run(s: State, input: Input, seconds: number, params: Params = P, dt = DT): State {
  for (let t = 0; t < seconds - 1e-9; t += dt) s = step(s, input, params, dt);
  return s;
}
/** Starts a scene and lets it run to the end while the player stays in the zone. */
function playThrough(s: State, params: Params = P): State {
  s = step(s, IN, params, DT);
  assert.equal(s.playing, true);
  return run(s, IN, params.length + 0.1, params);
}

test("entering-the-zone-starts-the-scene", () => {
  const s = step(initialState(P), IN, P, DT);
  assert.equal(s.outcome, "started");
  assert.equal(s.playing, true);
  assert.equal(phase(s, P), "playing");
});

test("a-missing-condition-waits-and-starts-when-it-holds", () => {
  let s = run(initialState(P), { ...IN, conditionMet: false }, 2);
  assert.equal(s.playing, false);
  assert.equal(phase(s, P), "armed");
  s = step(s, IN, P, DT);
  assert.equal(s.outcome, "started");
  assert.equal(step(initialState(P), { ...OUT, conditionMet: true }, P, DT).playing, false);
});

test("the-scene-ends-after-its-length", () => {
  let s = step(initialState(P), IN, P, DT);
  s = run(s, IN, P.length - 0.5);
  assert.equal(s.playing, true);
  s = run(s, IN, 1);
  assert.equal(s.playing, false);
  assert.equal(s.played, 1);
  assert.equal(phase(s, P), "done");
});

test("the-finishing-tick-says-finished-once", () => {
  let s = step(initialState(P), IN, P, DT);
  const outcomes: string[] = [];
  for (let i = 0; i < 6 * 60 + 30; i++) {
    s = step(s, IN, P, DT);
    if (s.outcome !== "none") outcomes.push(s.outcome);
  }
  assert.deepEqual(outcomes, ["finished"]);
});

test("a-once-only-scene-never-starts-again", () => {
  let s = playThrough(initialState(P));
  s = run(s, OUT, 1);
  s = run(s, IN, 3);
  assert.equal(s.playing, false);
  assert.equal(s.played, 1);
});

test("a-skip-that-comes-too-early-is-ignored", () => {
  let s = step(initialState(P), IN, P, DT);
  s = run(s, SKIP, 0.5);
  assert.equal(s.playing, true);
  // The early press is not remembered: it has to be pressed again once skipping is allowed.
  s = run(s, IN, 1);
  assert.equal(s.playing, true);
});

test("a-skip-ends-the-scene-and-counts-as-played", () => {
  let s = step(initialState(P), IN, P, DT);
  s = run(s, IN, 1.5);
  s = step(s, SKIP, P, DT);
  assert.equal(s.outcome, "skipped");
  assert.equal(s.playing, false);
  assert.equal(s.played, 1);
  assert.equal(phase(s, P), "done");
});

test("a-repeatable-scene-needs-the-player-to-leave-first", () => {
  const params = { ...P, maxPlays: 2 };
  let s = playThrough(initialState(params), params);
  assert.equal(phase(s, params), "spent");
  s = run(s, IN, 3, params);
  assert.equal(s.playing, false);
  s = step(s, OUT, params, DT);
  assert.equal(phase(s, params), "armed");
  s = step(s, IN, params, DT);
  assert.equal(s.outcome, "started");
});

test("a-repeatable-scene-stops-after-its-last-play", () => {
  const params = { ...P, maxPlays: 2 };
  let s = playThrough(initialState(params), params);
  s = step(s, OUT, params, DT);
  s = playThrough(s, params);
  assert.equal(s.played, 2);
  assert.equal(phase(s, params), "done");
  s = run(run(s, OUT, 1, params), IN, 1, params);
  assert.equal(s.playing, false);
});

test("leaving-the-zone-does-not-stop-the-scene", () => {
  let s = step(initialState(P), IN, P, DT);
  s = run(s, OUT, 2);
  assert.equal(s.playing, true);
  s = run(s, { inZone: false, conditionMet: false, skip: false }, P.length);
  assert.equal(s.playing, false);
  assert.equal(s.played, 1);
  assert.equal(s.needLeave, false);
});

test("a-big-time-step-never-starts-and-ends-in-one-tick", () => {
  let s = step(initialState(P), IN, P, 30);
  assert.equal(s.outcome, "started");
  assert.equal(s.playing, true);
  s = step(s, IN, P, 30);
  assert.equal(s.outcome, "finished");
  assert.equal(s.playing, false);
});

test("a-saved-game-remembers-finished-plays-only", () => {
  let s = initialState(P, 1);
  assert.equal(phase(s, P), "done");
  assert.equal(step(s, IN, P, DT).playing, false);
  // Saved in the middle of a scene: only `played` is kept, which has not counted it yet.
  s = step(initialState(P), IN, P, DT);
  s = run(s, IN, 3);
  const loaded = initialState(P, s.played);
  assert.equal(loaded.played, 0);
  assert.equal(step(loaded, IN, P, DT).outcome, "started");
});

test("a-skip-on-the-last-tick-counts-as-finished", () => {
  let s = step(initialState(P), IN, P, DT);
  s = run(s, IN, P.length - 0.05);
  s = step(s, SKIP, P, 0.1);
  assert.equal(s.outcome, "finished");
  assert.equal(s.played, 1);
});

const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const LISTED: { name: keyof Params; min: number; max: number }[] = spec.spec.parameters;

function anyParams(r: () => number): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, name === "maxPlays" ? int(r, min, max) : real(r, min, max)])])) as unknown as Params;
}
const anyInput = (r: () => number): Input => ({ inZone: chance(r, 0.5), conditionMet: chance(r, 0.7), skip: chance(r, 0.15) });
const anyDt = (r: () => number) => pick(r, [DT, DT, 0.1, 0.5, 3]);

test("property: control always comes back, each scene counts once, plays never pass the limit", (t) => {
  forAll(t, 111, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < 300; i++) {
      const before = s;
      const dt = anyDt(r);
      s = step(s, anyInput(r), params, dt);
      assert.ok(s.played <= params.maxPlays && s.played >= before.played);
      if (s.outcome === "started") assert.equal(before.playing, false);
      if (s.outcome === "finished" || s.outcome === "skipped") {
        assert.equal(before.playing, true);
        assert.equal(s.played, before.played + 1);
        assert.equal(s.playing, false);
      } else assert.equal(s.played, before.played);
      if (s.outcome === "skipped") assert.ok(before.elapsed + dt >= params.skipAfter - 1e-9);
      if (s.playing) assert.ok(s.elapsed < params.length, "a scene ran past its length");
    }
  });
});

test("model-matches-code", () => {
  const states = new Set<string>(spec.model.states.map((x: { id: string }) => x.id));
  const listed = new Set<string>(spec.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = spec.model.states.find((x: { start?: boolean }) => x.start).id;
  assert.equal(phase(initialState(P), P), start);

  const sets: Params[] = [P];
  for (const p of LISTED) sets.push({ ...P, [p.name]: p.min }, { ...P, [p.name]: p.max });
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>([start]);
  sets.forEach((params, k) => {
    for (let round = 0; round < 40; round++) {
      const r = seeded(k * 1000 + round);
      let s = initialState(params);
      for (let i = 0; i < 300; i++) {
        const before = phase(s, params);
        s = step(s, anyInput(r), params, anyDt(r));
        const after = phase(s, params);
        seenStates.add(after);
        seenMoves.add(`${before}>${after}`);
      }
    }
  });
  for (const move of seenMoves) assert.ok(listed.has(move), `the code does ${move}, the model does not list it`);
  for (const move of listed) assert.ok(seenMoves.has(move), `the model lists ${move}, the code never does it`);
  for (const id of states) assert.ok(seenStates.has(id), `state ${id} never happens`);
  for (const id of seenStates) assert.ok(states.has(id), `state ${id} is not in the model`);
});
