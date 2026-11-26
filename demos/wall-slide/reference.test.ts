import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const FLOOR = 0;
const press: Input = { wall: true, push: true, floor: FLOOR };
const free: Input = { wall: true, push: false, floor: FLOOR };
const open: Input = { wall: false, push: false, floor: FLOOR };

function inTheAir(over: Partial<State> = {}): State {
  return { y: 30, vy: -10, grounded: false, sliding: false, releaseLeft: 0, ...over };
}

function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
}

test("falling-against-a-wall-slows-the-fall", () => {
  let s = step(inTheAir({ vy: -15 }), press, DEFAULT_PARAMS, DT);
  assert.equal(s.sliding, true);
  for (let tick = 0; tick < 30; tick++) {
    assert.equal(s.vy, -DEFAULT_PARAMS.slideSpeed);
    s = step(s, press, DEFAULT_PARAMS, DT);
  }
});

test("no-push-no-slide", () => {
  const s = step(inTheAir({ vy: -15 }), free, DEFAULT_PARAMS, DT);
  assert.equal(s.sliding, false);
  near(s.vy, -15 - DEFAULT_PARAMS.gravity * DT);
});

test("a-slower-fall-is-not-sped-up", () => {
  const s = step(inTheAir({ vy: -1 }), press, DEFAULT_PARAMS, DT);
  assert.equal(s.sliding, true);
  near(s.vy, -1 - DEFAULT_PARAMS.gravity * DT);
});

test("rising-is-not-slowed", () => {
  const s = step(inTheAir({ vy: 8 }), press, DEFAULT_PARAMS, DT);
  assert.equal(s.sliding, false);
  near(s.vy, 8 - DEFAULT_PARAMS.gravity * DT);
  near(s.y, 30 + 8 * DT);
});

test("a-short-let-go-keeps-the-slide", () => {
  let s = step(inTheAir({ vy: -15 }), press, DEFAULT_PARAMS, DT);
  for (let tick = 0; tick < 5; tick++) {
    s = step(s, free, DEFAULT_PARAMS, DT);
    assert.equal(s.sliding, true);
    assert.equal(s.vy, -DEFAULT_PARAMS.slideSpeed);
  }
});

test("a-long-let-go-ends-the-slide", () => {
  let s = step(inTheAir({ vy: -15 }), press, DEFAULT_PARAMS, DT);
  for (let tick = 0; tick < 12; tick++) s = step(s, free, DEFAULT_PARAMS, DT);
  assert.equal(s.sliding, false);
  for (let tick = 0; tick < 30; tick++) s = step(s, free, DEFAULT_PARAMS, DT);
  assert.ok(s.vy < -DEFAULT_PARAMS.slideSpeed);
});

test("a-wall-that-ends-ends-the-slide", () => {
  const sliding = step(inTheAir({ vy: -15 }), press, DEFAULT_PARAMS, DT);
  const s = step(sliding, { ...press, wall: false }, DEFAULT_PARAMS, DT);
  assert.equal(s.sliding, false);
  assert.ok(s.vy < -DEFAULT_PARAMS.slideSpeed);
});

test("landing-ends-the-slide", () => {
  const s = step(inTheAir({ y: 0.01, vy: -4, sliding: true, releaseLeft: 0.12 }), press, DEFAULT_PARAMS, DT);
  assert.equal(s.grounded, true);
  assert.equal(s.sliding, false);
  assert.equal(s.y, FLOOR);
  assert.equal(s.vy, 0);
});

test("standing-by-a-wall-does-not-slide", () => {
  const s = step(initialState(DEFAULT_PARAMS), press, DEFAULT_PARAMS, DT);
  assert.equal(s.grounded, true);
  assert.equal(s.sliding, false);
  assert.equal(phase(s), "ground");
});

// The cases from edgeCases that the tests above do not already hold.

test("edge: the cap lowers a fall that is too fast but never raises one", () => {
  for (const vy of [-0.5, -3.9, -4, -4.1, -19]) {
    const s = step(inTheAir({ vy }), press, DEFAULT_PARAMS, DT);
    assert.ok(s.vy >= Math.min(vy, -DEFAULT_PARAMS.slideSpeed) - 1e-9, `${vy} became ${s.vy}`);
    assert.ok(s.vy >= -DEFAULT_PARAMS.slideSpeed - 1e-9);
  }
});

test("edge: a push that flickers for one tick does not drop the body", () => {
  let s = step(inTheAir({ vy: -15 }), press, DEFAULT_PARAMS, DT);
  for (const push of [false, true, false, false, true, true, false]) {
    s = step(s, { wall: true, push, floor: FLOOR }, DEFAULT_PARAMS, DT);
    assert.equal(s.sliding, true);
  }
});

test("edge: with a let-go time of zero the slide stops the moment the push does", () => {
  const params = { ...DEFAULT_PARAMS, letGoTime: 0 };
  let s = step(inTheAir({ vy: -15 }), press, params, DT);
  assert.equal(s.sliding, true);
  s = step(s, free, params, DT);
  assert.equal(s.sliding, false);
});

test("edge: a body that slides off the bottom of the wall falls on at full speed", () => {
  let s = step(inTheAir({ vy: -15 }), press, DEFAULT_PARAMS, DT);
  for (let tick = 0; tick < 5; tick++) s = step(s, press, DEFAULT_PARAMS, DT);
  for (let tick = 0; tick < 60; tick++) s = step(s, { wall: false, push: true, floor: FLOOR }, DEFAULT_PARAMS, DT);
  assert.equal(s.vy, -DEFAULT_PARAMS.maxFallSpeed);
});

const MECHANIC = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const LISTED: { name: keyof Params; min: number; max: number }[] = MECHANIC.spec.parameters;

/** The defaults, then every parameter at its lowest and at its highest with the rest left alone. */
function parameterSets(): Params[] {
  const sets: Params[] = [DEFAULT_PARAMS];
  for (const { name, min, max } of LISTED) for (const value of [min, max]) sets.push({ ...DEFAULT_PARAMS, [name]: value });
  return sets;
}

/** One body driven by seeded random input, with the ground dropping away and rising again. Every
    change of phase it goes through is returned as "from>to". */
function drive(params: Params, r: Rng, ticks: number, seen: Set<string>, visited: Set<string>) {
  const floors = [0, -3, -9, -20];
  let floor = 0;
  let wall = false;
  let push = false;
  let s = initialState(params, floor);
  visited.add(phase(s));
  for (let tick = 0; tick < ticks; tick++) {
    if (chance(r, 0.015)) floor = pick(r, floors);
    if (chance(r, 0.05)) wall = !wall;
    if (chance(r, 0.12)) push = !push;
    const before = phase(s);
    s = step(s, { wall, push, floor }, params, pick(r, [DT, DT, 1 / 30]));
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
    for (let episode = 0; episode < 60; episode++) drive(params, seeded(1000 * i + episode), 400, seen, visited);
    // Nothing happens that the model does not list.
    for (const move of seen) assert.ok(moves.has(move), `the code makes the move ${move}, which the model does not list`);
    for (const id of visited) assert.ok(states.has(id), `the code reaches ${id}, which the model does not list`);
    if (i === 0) {
      for (const move of moves) assert.ok(seen.has(move), `at the default values the move ${move} never happens`);
    }
    seen.forEach((m) => everySeen.add(m));
    visited.forEach((v) => everyVisited.add(v));
  });
  // Everything the model lists happens.
  for (const move of moves) assert.ok(everySeen.has(move), `the move ${move} never happens`);
  for (const id of states) assert.ok(everyVisited.has(id), `the state ${id} is never reached`);
});

test("property: a slide never falls faster than the slide speed", (t) => {
  forAll(t, 71, 400, (r) => {
    const params = { ...DEFAULT_PARAMS, slideSpeed: real(r, 1, 12), letGoTime: real(r, 0, 0.5) };
    let s = inTheAir({ y: 5000, vy: real(r, -30, 5) });
    for (let tick = 0; tick < 200; tick++) {
      s = step(s, { wall: chance(r, 0.9), push: chance(r, 0.6), floor: -1e9 }, params, real(r, 1 / 240, 1 / 15));
      if (s.sliding) assert.ok(s.vy >= -Math.min(params.slideSpeed, params.maxFallSpeed) - 1e-9, `vy ${s.vy}`);
      assert.ok(s.vy >= -params.maxFallSpeed - 1e-9);
    }
  });
});

test("property: a slide only goes on with a wall and never on the ground", (t) => {
  forAll(t, 72, 400, (r) => {
    let s = initialState(DEFAULT_PARAMS);
    for (let tick = 0; tick < 300; tick++) {
      const input = { wall: chance(r, 0.5), push: chance(r, 0.5), floor: pick(r, [0, -5, -12]) };
      s = step(s, input, DEFAULT_PARAMS, DT);
      if (s.sliding) assert.ok(input.wall && !s.grounded);
      if (s.grounded) assert.ok(!s.sliding && s.y >= input.floor);
    }
  });
});

test("property: the slide never turns a fall into a rise or a rise into a fall", (t) => {
  forAll(t, 73, 400, (r) => {
    let s = inTheAir({ y: 5000, vy: real(r, -25, 12) });
    for (let tick = 0; tick < 150; tick++) {
      const before = s;
      s = step(s, { wall: chance(r, 0.8), push: chance(r, 0.8), floor: -1e9 }, DEFAULT_PARAMS, DT);
      if (before.vy <= 0) assert.ok(s.vy <= 0);
      if (before.vy > 0) near(s.vy, before.vy - DEFAULT_PARAMS.gravity * DT);
    }
  });
});
