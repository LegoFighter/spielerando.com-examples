import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, sprintSpeed, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const input = (over: Partial<Input> = {}): Input => ({ dir: 1, sprintHeld: false, canSprint: true, grounded: true, blocked: false, ...over });
const moving = (vx: number, ph: State["phase"]): State => ({ phase: ph, x: 0, vx });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

function run(s: State, i: Input, ticks: number, params: Params = P): State {
  for (let tick = 0; tick < ticks; tick++) s = step(s, i, params, DT);
  return s;
}

test("the-button-alone-does-nothing", () => {
  const s = run(initialState(P), input({ dir: 0, sprintHeld: true }), 30);
  assert.equal(s.phase, "still");
  assert.equal(s.vx, 0);
});

test("walking-reaches-the-walking-speed", () => {
  const s = run(initialState(P), input(), 60);
  assert.equal(s.vx, 4);
  assert.equal(s.phase, "walk");
});

test("sprinting-reaches-the-faster-speed", () => {
  const s = run(initialState(P), input({ sprintHeld: true }), 60);
  assert.equal(s.vx, 7);
  assert.equal(s.phase, "sprint");
  near(sprintSpeed(P), 7);
});

test("speed-builds-up-instead-of-jumping", () => {
  const s = step(initialState(P), input({ sprintHeld: true }), P, DT);
  near(s.vx, 0.4);
});

test("holding-the-button-before-moving-still-sprints", () => {
  let s = run(initialState(P), input({ dir: 0, sprintHeld: true }), 20);
  s = step(s, input({ sprintHeld: true }), P, DT);
  assert.equal(s.phase, "sprint");
  assert.ok(s.vx > 0);
});

test("letting-go-slows-down-gradually", () => {
  const s = step(moving(7, "sprint"), input({ sprintHeld: false }), P, DT);
  near(s.vx, 6.5);
  assert.equal(s.phase, "slowing");
  const settled = run(s, input({ sprintHeld: false }), 20);
  assert.equal(settled.vx, 4);
  assert.equal(settled.phase, "walk");
});

test("turning-around-passes-through-standing-still", () => {
  let s = step(moving(7, "sprint"), input({ dir: -1, sprintHeld: true }), P, DT);
  near(s.vx, 6.5);
  let crossed = false;
  for (let tick = 0; tick < 100; tick++) {
    const before = s.vx;
    s = step(s, input({ dir: -1, sprintHeld: true }), P, DT);
    if (before > 0 && s.vx <= 0) crossed = true;
  }
  assert.ok(crossed);
  assert.equal(s.vx, -7);
});

test("a-wall-stops-the-sprint", () => {
  let s = step(moving(7, "sprint"), input({ sprintHeld: true, blocked: true }), P, DT);
  assert.equal(s.vx, 0);
  assert.equal(s.phase, "still");
  s = step(s, input({ sprintHeld: true }), P, DT);
  near(s.vx, 0.4);
});

test("a-tired-body-ends-the-sprint", () => {
  const s = step(moving(7, "sprint"), input({ sprintHeld: true, canSprint: false }), P, DT);
  assert.equal(s.phase, "slowing");
  near(s.vx, 6.5);
  assert.equal(run(s, input({ sprintHeld: true, canSprint: false }), 30).vx, 4);
});

test("the-air-keeps-the-speed-and-the-phase", () => {
  const before = moving(7, "sprint");
  const s = step(before, input({ dir: -1, sprintHeld: false, grounded: false }), P, DT);
  assert.equal(s.vx, 7);
  assert.equal(s.phase, "sprint");
  const walking = step(moving(4, "walk"), input({ sprintHeld: true, grounded: false }), P, DT);
  assert.equal(walking.vx, 4);
  assert.equal(walking.phase, "walk");
});

test("a-sprint-is-always-faster-than-a-walk", () => {
  const params: Params = { ...P, sprintBoost: 1.2, walkSpeed: 10 };
  assert.ok(sprintSpeed(params) > params.walkSpeed);
  const s = run(initialState(params), input({ sprintHeld: true }), 300, params);
  assert.equal(s.vx, 12);
});

test("landing-with-the-button-held-carries-on-sprinting", () => {
  const air = step(moving(7, "sprint"), input({ sprintHeld: true, grounded: false }), P, DT);
  const s = step(air, input({ sprintHeld: true }), P, DT);
  assert.equal(s.phase, "sprint");
  assert.equal(s.vx, 7);
});

test("property: the speed never goes beyond a sprint, and never beyond a walk without one", (t) => {
  forAll(t, 121, 300, (r) => {
    const params = { ...P, walkSpeed: real(r, 1, 10), sprintBoost: real(r, 1.2, 3), accel: real(r, 6, 80), decel: real(r, 6, 100) };
    let s = initialState(params);
    let everSprinted = false;
    for (let tick = 0; tick < 300; tick++) {
      const sprintHeld = chance(r, 0.5);
      s = step(s, input({ dir: pick(r, [-1, 0, 1, 1]), sprintHeld, canSprint: chance(r, 0.8), grounded: chance(r, 0.9), blocked: chance(r, 0.02) }), params, pick(r, [1 / 120, DT, 1 / 30]));
      if (s.phase === "sprint") everSprinted = true;
      assert.ok(Math.abs(s.vx) <= sprintSpeed(params) + 1e-9);
      if (!everSprinted) assert.ok(Math.abs(s.vx) <= params.walkSpeed + 1e-9);
    }
  });
});

test("property: the speed changes by no more than the rates allow", (t) => {
  forAll(t, 122, 300, (r) => {
    const params = { ...P, accel: real(r, 6, 80), decel: real(r, 6, 100) };
    let s = initialState(params);
    for (let tick = 0; tick < 300; tick++) {
      const before = s;
      const dt = pick(r, [1 / 120, DT, 1 / 30]);
      const i = input({ dir: pick(r, [-1, 0, 1]), sprintHeld: chance(r, 0.5), canSprint: chance(r, 0.8), grounded: true, blocked: false });
      s = step(s, i, params, dt);
      assert.ok(Math.abs(s.vx - before.vx) <= Math.max(params.accel, params.decel) * dt + 1e-9);
    }
  });
});

test("property: a sprint never shows without a direction", (t) => {
  forAll(t, 123, 300, (r) => {
    let s = initialState(P);
    for (let tick = 0; tick < 200; tick++) {
      const i = input({ dir: pick(r, [-1, 0, 1]), sprintHeld: chance(r, 0.7), canSprint: chance(r, 0.8) });
      s = step(s, i, P, DT);
      if (s.phase === "sprint") assert.ok(i.dir !== 0 && i.sprintHeld && i.canSprint);
    }
  });
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;
const MODEL: { states: { id: string }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

/** The default values, then each value alone at its lowest and at its highest. */
function variants(): Params[] {
  return [P, ...LISTED.flatMap(({ name, min, max }) => [{ ...P, [name]: min }, { ...P, [name]: max }])];
}

function drive(params: Params, seed: number, seen: Set<string>, states: Set<string>) {
  const r = seeded(seed);
  let s = initialState(params);
  let dir = 1;
  let sprintHeld = false;
  let canSprint = true;
  let grounded = true;
  states.add(phase(s));
  for (let tick = 0; tick < 4000; tick++) {
    if (chance(r, 0.03)) dir = pick(r, [-1, 0, 1, 1]);
    if (chance(r, 0.05)) sprintHeld = !sprintHeld;
    if (chance(r, 0.01)) canSprint = !canSprint;
    if (chance(r, grounded ? 0.01 : 0.1)) grounded = !grounded;
    const next = step(s, { dir, sprintHeld, canSprint, grounded, blocked: chance(r, 0.01) }, params, pick(r, [1 / 120, 1 / 60, 1 / 30]));
    states.add(phase(next));
    seen.add(`${phase(s)}>${phase(next)}`);
    s = next;
  }
}

test("model-matches-code", () => {
  const listed = new Set(MODEL.moves.map((m) => `${m.from}>${m.to}`));
  const modelStates = new Set(MODEL.states.map((s) => s.id));
  const everything = new Set<string>();
  const everyState = new Set<string>();
  variants().forEach((params, i) => {
    const seen = new Set<string>();
    const states = new Set<string>();
    for (let seed = 1; seed <= 4; seed++) drive(params, i * 10 + seed, seen, states);
    for (const move of seen) {
      const [from, to] = move.split(">");
      if (from !== to) assert.ok(listed.has(move), `the code makes the move ${move}, which the model does not list`);
      everything.add(move);
    }
    for (const state of states) assert.ok(modelStates.has(state), `the code reaches ${state}, which the model does not list`);
    for (const state of states) everyState.add(state);
  });
  for (const state of modelStates) assert.ok(everyState.has(state), `the model lists ${state}, which never happens`);
  for (const move of listed) assert.ok(everything.has(move), `the model lists the move ${move}, which never happens`);
});
