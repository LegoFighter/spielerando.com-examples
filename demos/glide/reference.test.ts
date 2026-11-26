import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;

const input = (over: Partial<Input> = {}): Input => ({ pressed: false, held: false, floor: 0, ...over });
const press = input({ pressed: true, held: true });
const hold = input({ held: true });

function inTheAir(over: Partial<State> = {}): State {
  return { y: 500, vy: -10, grounded: false, gliding: false, glideLeft: P.glideTime, ...over };
}

function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
}

test("glide-slows-the-fall", () => {
  let s = step(inTheAir({ vy: -10 }), press, P, DT);
  assert.equal(phase(s), "glide");
  for (let tick = 0; tick < 60; tick++) s = step(s, hold, P, DT);
  assert.equal(s.vy, -P.glideFall);
  assert.equal(phase(s), "glide");
});

test("holding-from-the-jump-does-not-glide", () => {
  const s = step(inTheAir({ vy: -2 }), hold, P, DT);
  assert.equal(s.gliding, false);
  near(s.vy, -2 - P.gravity * DT);
});

test("press-while-rising-does-not-glide", () => {
  const s = step(inTheAir({ vy: 6 }), press, P, DT);
  assert.equal(s.gliding, false);
  near(s.vy, 6 - P.gravity * DT);
});

test("glide-eases-in-instead-of-snapping", () => {
  let s = step(inTheAir({ vy: -18 }), press, P, DT);
  near(s.vy, -18 + P.brake * DT);
  let last = s.vy;
  for (let tick = 0; tick < 60; tick++) {
    s = step(s, hold, P, DT);
    assert.ok(s.vy >= last - 1e-9 && s.vy >= -18);
    last = s.vy;
  }
  assert.equal(s.vy, -P.glideFall);
});

test("releasing-ends-the-glide", () => {
  let s = step(inTheAir(), press, P, DT);
  for (let tick = 0; tick < 20; tick++) s = step(s, hold, P, DT);
  s = step(s, input(), P, DT);
  assert.equal(phase(s), "air");
  const before = s.vy;
  for (let tick = 0; tick < 30; tick++) s = step(s, input(), P, DT);
  assert.ok(s.vy < before - 5);
});

test("glide-time-runs-out", () => {
  let s = step(inTheAir({ y: 1e6, vy: -3 }), press, P, DT);
  let ticks = 1;
  while (phase(s) === "glide" && ticks < 1000) {
    s = step(s, hold, P, DT);
    ticks++;
  }
  assert.equal(phase(s), "spent");
  assert.ok(Math.abs(ticks * DT - P.glideTime) < 2 * DT, `${ticks} ticks`);
  for (let tick = 0; tick < 30; tick++) s = step(s, hold, P, DT);
  assert.ok(s.vy < -P.glideFall);
});

test("landing-refills-the-glide-time", () => {
  const s = step(inTheAir({ y: 0.01, vy: -3, gliding: true, glideLeft: 0.4 }), hold, P, DT);
  assert.equal(s.grounded, true);
  assert.equal(s.glideLeft, P.glideTime);
  assert.equal(phase(s), "ground");
});

test("letting-go-keeps-the-time-left", () => {
  let s = step(inTheAir({ vy: -3 }), press, P, DT);
  for (let tick = 0; tick < 29; tick++) s = step(s, hold, P, DT);
  const left = s.glideLeft;
  near(left, P.glideTime - 30 * DT);
  for (let tick = 0; tick < 40; tick++) s = step(s, input(), P, DT);
  assert.equal(s.glideLeft, left);
});

test("glide-never-lifts", () => {
  let s = inTheAir({ vy: 0 });
  s = step(s, press, P, DT);
  for (let tick = 0; tick < 100; tick++) {
    s = step(s, hold, P, DT);
    assert.ok(s.vy <= 0);
  }
});

// The cases from edgeCases that the tests above do not already hold.

test("edge: a fall slower than the glide speed is not sped up to it", () => {
  const s = step(inTheAir({ vy: -1 }), press, P, DT);
  near(s.vy, -1 - P.gravity * DT);
});

test("edge: a new press after letting go glides again with the time that is left", () => {
  let s = step(inTheAir({ vy: -3 }), press, P, DT);
  s = step(s, input(), P, DT);
  assert.equal(phase(s), "air");
  s = step(s, press, P, DT);
  assert.equal(phase(s), "glide");
});

test("edge: a press once the glide time is used up does nothing", () => {
  const s = step(inTheAir({ glideLeft: 0 }), press, P, DT);
  assert.equal(phase(s), "spent");
  assert.ok(s.vy < -10);
});

test("edge: a press on the tick of stepping off an edge does not glide", () => {
  const s = step(initialState(P, 5), { pressed: true, held: true, floor: 0 }, P, DT);
  assert.equal(phase(s), "air");
});

test("edge: a long tick cannot push the body below the ground", () => {
  const s = step(inTheAir({ y: 0.2, vy: -3, gliding: true }), hold, P, 0.5);
  assert.equal(s.y, 0);
  assert.equal(s.grounded, true);
});

const MECHANIC = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const LISTED: { name: keyof Params; min: number; max: number }[] = MECHANIC.spec.parameters;

/** The defaults, then every parameter at its lowest and at its highest with the rest left alone. */
function parameterSets(): Params[] {
  const sets: Params[] = [DEFAULT_PARAMS];
  for (const { name, min, max } of LISTED) for (const value of [min, max]) sets.push({ ...DEFAULT_PARAMS, [name]: value });
  return sets;
}

/** One body driven by seeded random input: the ground drops away and comes back up, the button is
    pressed and held and let go. Every change of phase is added to `seen` as "from>to". */
function drive(params: Params, r: Rng, ticks: number, seen: Set<string>, visited: Set<string>) {
  let floor = 0;
  let held = false;
  let s = initialState(params, floor);
  visited.add(phase(s));
  for (let tick = 0; tick < ticks; tick++) {
    if (chance(r, 0.01)) floor = pick(r, [0, 0, -10, -40, -120]);
    const wasHeld = held;
    if (chance(r, held ? 0.04 : 0.08)) held = !held;
    const before = phase(s);
    s = step(s, { pressed: held && !wasHeld, held, floor }, params, pick(r, [DT, DT, 1 / 30]));
    const after = phase(s);
    visited.add(after);
    if (after !== before) seen.add(`${before}>${after}`);
  }
}

test("model-matches-code", () => {
  const states = new Set<string>(MECHANIC.model.states.map((x: { id: string }) => x.id));
  const moves = new Set<string>(MECHANIC.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = MECHANIC.model.states.find((x: { start?: boolean }) => x.start).id;
  assert.equal(phase(initialState(DEFAULT_PARAMS)), start);

  const everySeen = new Set<string>();
  const everyVisited = new Set<string>();
  parameterSets().forEach((params, i) => {
    const seen = new Set<string>();
    const visited = new Set<string>();
    for (let episode = 0; episode < 100; episode++) drive(params, seeded(1000 * i + episode), 600, seen, visited);
    // Nothing happens that the model does not list.
    for (const move of seen) assert.ok(moves.has(move), `the code makes the move ${move}, which the model does not list`);
    for (const id of visited) assert.ok(states.has(id), `the code reaches ${id}, which the model does not list`);
    seen.forEach((m) => everySeen.add(m));
    visited.forEach((v) => everyVisited.add(v));
  });
  // Everything the model lists happens.
  for (const move of moves) assert.ok(everySeen.has(move), `the move ${move} never happens`);
  for (const id of states) assert.ok(everyVisited.has(id), `the state ${id} is never reached`);
});

test("property: a glide never lifts and never falls faster than it started or the glide speed", (t) => {
  forAll(t, 111, 400, (r) => {
    const params = { ...P, glideFall: real(r, 0.5, 10), brake: real(r, 10, 400) };
    let s = inTheAir({ y: 1e6, vy: real(r, -20, 8) });
    for (let tick = 0; tick < 200; tick++) {
      const before = s;
      s = step(s, { pressed: chance(r, 0.2), held: chance(r, 0.8), floor: -1e9 }, params, real(r, 1 / 240, 1 / 15));
      if (before.gliding && s.gliding) {
        assert.ok(s.vy <= 0);
        assert.ok(s.vy >= Math.min(before.vy, -params.glideFall) - 1e-9, "no faster than before or the glide speed");
      }
    }
  });
});

test("property: only gliding uses the glide time, and it never goes below zero or above the full time", (t) => {
  forAll(t, 112, 400, (r) => {
    const params = { ...P, glideTime: real(r, 0.5, 10) };
    let s = inTheAir({ y: 1e6, vy: 0, glideLeft: params.glideTime });
    for (let tick = 0; tick < 300; tick++) {
      const before = s;
      s = step(s, { pressed: chance(r, 0.2), held: chance(r, 0.6), floor: -1e9 }, params, real(r, 1 / 240, 1 / 15));
      assert.ok(s.glideLeft >= 0 && s.glideLeft <= params.glideTime);
      if (!before.gliding && !s.gliding && s.glideLeft > 0) assert.equal(s.glideLeft, before.glideLeft);
      assert.ok(s.glideLeft <= before.glideLeft);
    }
  });
});

test("property: a button held since before the fall never starts a glide", (t) => {
  forAll(t, 113, 300, (r) => {
    let s = inTheAir({ y: 1e6, vy: real(r, -20, 8) });
    for (let tick = 0; tick < 100; tick++) {
      s = step(s, { pressed: false, held: true, floor: -1e9 }, P, real(r, 1 / 240, 1 / 15));
      assert.equal(s.gliding, false);
    }
  });
});
