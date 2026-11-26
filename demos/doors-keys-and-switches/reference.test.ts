import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, NOTHING, type Input, type Params, type State, initialState, keysNeeded, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const use: Input = { ...NOTHING, use: true };
const flip: Input = { ...NOTHING, flip: true };

function run(state: State, input: Input, seconds: number, params: Params = P): State {
  let s = state;
  for (let i = 0; i < Math.round(seconds / DT); i++) s = step(s, input, params, DT);
  return s;
}

/** A door that is already fully open by hand, with its wait just started. */
function openDoor(over: Partial<State> = {}): State {
  return { ...initialState(P), openness: 1, holdLeft: P.holdOpen, ...over };
}

test("key-unlocks-and-opens", () => {
  const s = step(initialState(P, true, 1), use, P, DT);
  assert.equal(s.locked, false);
  assert.equal(s.keys, 0);
  assert.equal(s.event, "unlocked");
  assert.ok(s.openness > 0);
  assert.equal(phase(s), "opening");
});

test("no-key-rattles", () => {
  const s = step(initialState(P, true, 0), use, P, DT);
  assert.equal(s.locked, true);
  assert.equal(s.event, "rattled");
  assert.equal(s.openness, 0);
  assert.equal(phase(s), "locked");
});

test("a-reusable-key-is-kept", () => {
  const params = { ...P, keyCost: 0 };
  assert.equal(keysNeeded(params), 1);
  const s = step(initialState(params, true, 1), use, params, DT);
  assert.equal(s.locked, false);
  assert.equal(s.keys, 1);
  assert.equal(step(initialState(params, true, 0), use, params, DT).locked, true);
});

test("a-press-on-an-unlocked-door-keeps-the-keys", () => {
  const s = step(initialState(P, false, 2), use, P, DT);
  assert.equal(s.keys, 2);
  assert.equal(s.event, "none");
  assert.ok(s.openness > 0);
});

test("door-closes-after-the-wait", () => {
  let s = run(initialState(P), use, DT);
  s = run(s, NOTHING, P.openTime + 0.2);
  assert.equal(s.openness, 1);
  s = run(s, NOTHING, P.holdOpen - 0.5);
  assert.equal(s.openness, 1);
  s = run(s, NOTHING, 0.5 + P.openTime + 0.2);
  assert.equal(s.openness, 0);
});

test("a-press-closes-an-open-door", () => {
  const s = run(step(openDoor(), use, P, DT), NOTHING, P.openTime + 0.1);
  assert.equal(s.openness, 0);
  assert.equal(s.holdLeft, 0);
});

test("double-press-does-not-close", () => {
  let s = step(initialState(P), use, P, DT);
  s = step(s, NOTHING, P, DT);
  s = step(s, use, P, DT);
  assert.equal(s.moving, 1);
  s = run(s, NOTHING, P.openTime + 0.1);
  assert.equal(s.openness, 1);
});

test("doorway-blocked-door-reopens", () => {
  let s = openDoor({ holdLeft: 0 });
  s = step(s, NOTHING, P, DT);
  assert.equal(phase(s), "closing");
  const blocked: Input = { ...NOTHING, blocked: true };
  const before = s.openness;
  s = step(s, blocked, P, DT);
  assert.ok(s.openness > before);
  s = run(s, blocked, 2);
  assert.equal(s.openness, 1);
  s = run(s, NOTHING, P.openTime + 0.1);
  assert.equal(s.openness, 0);
});

test("a-closed-door-ignores-the-doorway", () => {
  const s = run(initialState(P), { ...NOTHING, blocked: true }, 1);
  assert.equal(s.openness, 0);
});

test("lever-holds-door-open", () => {
  let s = step(initialState(P), flip, P, DT);
  s = run(s, NOTHING, P.holdOpen + 5);
  assert.equal(s.openness, 1);
  s = step(s, flip, P, DT);
  s = run(s, NOTHING, P.openTime + 0.1);
  assert.equal(s.openness, 0);
});

test("lever-opens-locked-door-without-unlocking", () => {
  let s = run(step(initialState(P, true, 0), flip, P, DT), NOTHING, P.openTime + 0.1);
  assert.equal(s.openness, 1);
  assert.equal(s.locked, true);
  s = step(s, flip, P, DT);
  s = run(s, NOTHING, P.openTime + 0.1);
  assert.equal(s.openness, 0);
  assert.equal(s.locked, true);
  assert.equal(phase(s), "locked");
});

test("a-press-does-nothing-while-the-lever-holds-it", () => {
  let s = run(step(initialState(P), flip, P, DT), NOTHING, 1.5);
  s = run(s, use, 1);
  assert.equal(s.openness, 1);
  assert.equal(s.holdLeft, 0);
});

test("a-short-wait-and-a-slow-swing-still-add-up", () => {
  const params = { ...P, openTime: 3, holdOpen: 0.5 };
  let s = run(initialState(params), use, DT, params);
  s = run(s, NOTHING, 1, params);
  assert.ok(s.openness > 0.3 && s.openness < 0.4, `opened to ${s.openness}`);
  assert.equal(s.moving, 1);
  s = run(s, NOTHING, 2.05, params);
  assert.equal(s.openness, 1);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])]);
  return Object.fromEntries(values);
}

/** Inputs that stay the same for a while, so waiting and holding happen as well as presses. */
function inputs(r: Rng): () => Input {
  let blocked = false;
  return () => {
    if (chance(r, 0.02)) blocked = !blocked;
    return { use: chance(r, 0.03), flip: chance(r, 0.01), pickup: chance(r, 0.01), blocked };
  };
}

test("property: the door stays between closed and open and keys never go below zero", (t) => {
  forAll(t, 71, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params, chance(r, 0.5), 0);
    const next = inputs(r);
    for (let i = 0; i < 600; i++) {
      s = step(s, next(), params, real(r, 1 / 240, 1 / 10));
      assert.ok(s.openness >= 0 && s.openness <= 1);
      assert.ok(s.keys >= 0);
    }
  });
});

test("property: a lock opens only with enough keys, and never closes again", (t) => {
  forAll(t, 72, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params, true, 0);
    const next = inputs(r);
    for (let i = 0; i < 600; i++) {
      const input = next();
      const before = s;
      s = step(s, input, params, DT);
      if (before.locked && !s.locked) {
        assert.ok(input.use);
        assert.ok(before.keys + (input.pickup ? 1 : 0) >= keysNeeded(params));
        assert.equal(s.keys, before.keys + (input.pickup ? 1 : 0) - params.keyCost);
      }
      if (!before.locked) assert.equal(s.locked, false);
    }
  });
});

test("property: the door never shuts on someone and never lets go of the lever", (t) => {
  forAll(t, 73, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params, false, 0);
    const next = inputs(r);
    for (let i = 0; i < 600; i++) {
      const input = next();
      const before = s;
      s = step(s, input, params, DT);
      if (input.blocked && before.openness > 0) assert.ok(s.openness >= before.openness, "closed on someone");
      if (s.powered) assert.ok(s.openness >= before.openness, "closed with the lever on");
    }
  });
});

test("model-matches-code", () => {
  const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
  const states = new Set<string>(spec.model.states.map((s: { id: string }) => s.id));
  const listed = new Set<string>(spec.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = spec.model.states.find((s: { start?: boolean }) => s.start).id;
  assert.equal(phase(initialState(P, true)), "locked");
  assert.equal(start, "locked");

  const sets: Params[] = [P];
  for (const p of spec.spec.parameters as { name: keyof Params; min: number; max: number }[]) {
    sets.push({ ...P, [p.name]: p.min }, { ...P, [p.name]: p.max });
  }
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>([start]);
  sets.forEach((params, k) => {
    for (let run = 0; run < 30; run++) {
      const r = seeded(k * 1000 + run);
      let s = initialState(params, chance(r, 0.7), pick(r, [0, 0, 1, 2]));
      const next = inputs(r);
      for (let i = 0; i < 1500; i++) {
        const before = phase(s);
        // A step of at most 1/20 s, so even the quickest swing (0.1 s) takes at least two steps.
        s = step(s, next(), params, pick(r, [DT, DT, 1 / 30, 1 / 20]));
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
