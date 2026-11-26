import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, allDown, initialState, loadOf, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const on = (...loads: number[]): Input => ({ loads });

function run(state: State, input: Input, seconds: number, params: Params = P): State {
  let s = state;
  for (let i = 0; i < Math.round(seconds / DT); i++) s = step(s, input, params, DT);
  return s;
}

test("a-plate-needs-enough-weight", () => {
  assert.equal(step(initialState(P, 1), on(0.99), P, DT).plates[0].pressed, false);
  assert.equal(step(initialState(P, 1), on(1), P, DT).plates[0].pressed, true);
  assert.equal(step(initialState(P, 1), on(5), P, DT).plates[0].pressed, true);
});

test("small-weights-add-up", () => {
  assert.equal(loadOf([0.5, 0.5]), 1);
  assert.equal(step(initialState(P, 1), on(loadOf([0.5, 0.5])), P, DT).plates[0].pressed, true);
  assert.equal(step(initialState(P, 1), on(loadOf([0.5, -3, Number.NaN])), P, DT).plates[0].pressed, false);
});

test("every-plate-opens-the-target", () => {
  const s = step(initialState(P, 3), on(1, 2, 1), P, DT);
  assert.equal(allDown(s), true);
  assert.equal(s.open, true);
  assert.equal(phase(s), "open");
});

test("one-missing-plate-keeps-it-shut", () => {
  const s = run(initialState(P, 3), on(1, 1, 0), 5);
  assert.equal(s.open, false);
  assert.equal(phase(s), "partial");
  assert.equal(run(initialState(P, 3), on(1, 1), 1).open, false, "a missing entry is no load");
});

test("a-quick-step-off-does-not-lift-the-plate", () => {
  let s = step(initialState(P, 1), on(1), P, DT);
  s = run(s, on(0), P.releaseDelay - 0.1);
  assert.equal(s.plates[0].pressed, true);
  s = step(s, on(1), P, DT);
  s = run(s, on(0), P.releaseDelay - 0.1);
  assert.equal(s.plates[0].pressed, true);
});

test("the-plate-lifts-after-the-delay", () => {
  let s = step(initialState(P, 1), on(1), P, DT);
  s = run(s, on(0), P.releaseDelay + 0.1);
  assert.equal(s.plates[0].pressed, false);
  assert.equal(phase(s), "grace");
});

test("the-target-stays-open-for-the-hold-time", () => {
  let s = step(initialState(P, 1), on(1), P, DT);
  s = run(s, on(0), P.releaseDelay + P.holdTime - 0.2);
  assert.equal(s.open, true);
  s = run(s, on(0), 0.5);
  assert.equal(s.open, false);
  assert.equal(phase(s), "idle");
});

test("the-hold-starts-again-when-solved-again", () => {
  let s = step(initialState(P, 1), on(1), P, DT);
  s = run(s, on(0), P.releaseDelay + P.holdTime - 0.2);
  s = step(s, on(1), P, DT);
  s = run(s, on(0), P.releaseDelay + P.holdTime - 0.2);
  assert.equal(s.open, true);
});

test("no-plates-never-opens", () => {
  const s = run(initialState(P, 0), on(5, 5), 3);
  assert.equal(s.open, false);
  assert.equal(allDown(s), false);
  assert.equal(phase(s), "idle");
});

test("no-wait-means-the-target-follows-the-plates", () => {
  const params = { ...P, releaseDelay: 0, holdTime: 0 };
  let s = step(initialState(params, 2), on(1, 1), params, DT);
  assert.equal(s.open, true);
  s = step(s, on(1, 0), params, DT);
  assert.equal(s.open, false);
  assert.equal(phase(s), "partial");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])]);
  return Object.fromEntries(values);
}

/** Loads that change now and then: everything on, everything off, or each plate on its own. */
function loads(r: Rng, count: number): () => Input {
  let current = Array.from({ length: count }, () => 0);
  return () => {
    if (chance(r, 0.04)) {
      const kind = int(r, 0, 2);
      current = Array.from({ length: count }, () => (kind === 0 ? 2 : kind === 1 ? 0 : pick(r, [0, 0.5, 1, 2])));
    }
    return { loads: current };
  };
}

test("property: the target is open only while every plate is down or the hold runs", (t) => {
  forAll(t, 81, 300, (r) => {
    const params = anyParams(r);
    const count = int(r, 0, 5);
    let s = initialState(params, count);
    const next = loads(r, count);
    for (let i = 0; i < 500; i++) {
      s = step(s, next(), params, real(r, 1 / 240, 1 / 10));
      if (s.open) assert.ok(allDown(s) || s.holdLeft > 0);
      if (count === 0) assert.equal(s.open, false);
      assert.ok(s.holdLeft >= 0 && s.holdLeft <= params.holdTime);
    }
  });
});

test("property: a plate is down only with a load on it or inside its release delay", (t) => {
  forAll(t, 82, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params, 3);
    const next = loads(r, 3);
    for (let i = 0; i < 500; i++) {
      const input = next();
      s = step(s, input, params, real(r, 1 / 240, 1 / 10));
      s.plates.forEach((p, k) => {
        if (p.pressed && input.loads[k] < params.pressWeight) assert.ok(p.releaseLeft > 0 && p.releaseLeft <= params.releaseDelay);
        if (input.loads[k] >= params.pressWeight) assert.equal(p.pressed, true);
      });
    }
  });
});

test("model-matches-code", () => {
  const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
  const states = new Set<string>(spec.model.states.map((s: { id: string }) => s.id));
  const listed = new Set<string>(spec.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = spec.model.states.find((s: { start?: boolean }) => s.start).id;
  assert.equal(phase(initialState(P)), start);

  const sets: Params[] = [P];
  for (const p of spec.spec.parameters as { name: keyof Params; min: number; max: number }[]) {
    sets.push({ ...P, [p.name]: p.min }, { ...P, [p.name]: p.max });
  }
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>([start]);
  sets.forEach((params, k) => {
    for (let run = 0; run < 40; run++) {
      const r = seeded(k * 1000 + run);
      let s = initialState(params, 3);
      const next = loads(r, 3);
      for (let i = 0; i < 800; i++) {
        const before = phase(s);
        s = step(s, next(), params, pick(r, [DT, DT, 1 / 30, 0.1]));
        const after = phase(s);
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
