import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;

const input = (over: Partial<Input> = {}): Input => ({ pressed: false, floor: 0, ...over });

function inTheAir(over: Partial<State> = {}): State {
  return { y: 10, vy: -3, grounded: false, pound: "none", pauseLeft: 0, recoverLeft: 0, slamFrom: 0, impact: 0, ...over };
}

function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
}

/** Runs until the phase is no longer `name`, and returns the state and how many ticks it took. */
function until(s: State, name: string, make: () => Input, params: Params = P, dt = DT) {
  let ticks = 0;
  while (phase(s) === name && ticks < 1000) {
    s = step(s, make(), params, dt);
    ticks++;
  }
  return { s, ticks };
}

test("pressing-down-in-the-air-pauses-then-slams", () => {
  let s = step(inTheAir({ vy: 7 }), input({ pressed: true }), P, DT);
  assert.equal(phase(s), "pause");
  assert.equal(s.vy, 0);
  const held = s.y;
  const paused = until(s, "pause", () => input(), P);
  assert.equal(paused.s.y, held, "the pause itself does not move the body");
  assert.ok(Math.abs(paused.ticks * DT - P.pauseTime) < 2 * DT, `${paused.ticks} ticks`);
  assert.equal(phase(paused.s), "slam");
  s = step(paused.s, input(), P, DT);
  assert.equal(s.vy, -P.slamSpeed);
  assert.ok(s.y < held);
});

test("the-slam-ignores-the-normal-fall-limit", () => {
  assert.ok(P.slamSpeed > P.maxFallSpeed);
  let s = step(inTheAir(), input({ pressed: true }), P, DT);
  s = until(s, "pause", () => input()).s;
  for (let tick = 0; tick < 5; tick++) {
    s = step(s, input(), P, DT);
    assert.equal(s.vy, -P.slamSpeed);
  }
});

test("landing-from-a-slam-reports-how-far-it-fell", () => {
  let s = step(inTheAir({ y: 12 }), input({ pressed: true }), P, DT);
  s = until(s, "pause", () => input()).s;
  const from = s.slamFrom;
  assert.equal(from, 12);
  while (phase(s) === "slam") s = step(s, input({ floor: 2 }), P, DT);
  assert.equal(s.grounded, true);
  assert.equal(s.y, 2);
  assert.equal(s.impact, 10);
  assert.equal(phase(s), "stunned");
  assert.equal(step(s, input({ floor: 2 }), P, DT).impact, 0, "the impact is reported once");
});

test("a-normal-landing-has-no-impact", () => {
  const s = step(inTheAir({ y: 0.01, vy: -8 }), input(), P, DT);
  assert.equal(s.grounded, true);
  assert.equal(s.impact, 0);
  assert.equal(phase(s), "ground");
});

test("stunned-after-the-slam", () => {
  let s = step(inTheAir({ y: 0.3, vy: 0, pound: "slam", slamFrom: 5 }), input(), P, DT);
  assert.equal(phase(s), "stunned");
  const ticks = until(s, "stunned", () => input({ pressed: true }));
  assert.ok(Math.abs(ticks.ticks * DT - P.recoverTime) < 2 * DT, `${ticks.ticks} ticks`);
  assert.equal(ticks.s.y, 0);
  assert.equal(phase(ticks.s), "ground");
  assert.equal(ticks.s.pound, "none");
  s = step(ticks.s, input(), P, DT);
  assert.equal(phase(s), "ground");
});

test("too-close-to-the-ground-does-nothing", () => {
  const s = step(inTheAir({ y: P.minHeight - 0.1 }), input({ pressed: true }), P, DT);
  assert.equal(phase(s), "air");
  assert.ok(s.vy < -3);
});

test("pressing-on-the-ground-does-nothing", () => {
  const s = step(initialState(P), input({ pressed: true }), P, DT);
  assert.equal(phase(s), "ground");
  assert.equal(s.y, 0);
});

test("a-second-press-does-not-restart-the-slam", () => {
  let s = step(inTheAir(), input({ pressed: true }), P, DT);
  s = step(s, input({ pressed: true }), P, DT);
  assert.equal(phase(s), "pause");
  const left = s.pauseLeft;
  s = step(s, input({ pressed: true }), P, DT);
  assert.ok(s.pauseLeft < left);
  s = until(s, "pause", () => input({ pressed: true })).s;
  const from = s.slamFrom;
  s = step(s, input({ pressed: true }), P, DT);
  assert.equal(s.slamFrom, from);
  assert.equal(s.vy, -P.slamSpeed);
});

test("a-floor-that-is-gone-drops-the-stunned-body", () => {
  const stunned = step(inTheAir({ y: 0.3, pound: "slam", slamFrom: 5 }), input(), P, DT);
  assert.equal(phase(stunned), "stunned");
  let s = step(stunned, input({ floor: -6, pressed: true }), P, DT);
  assert.equal(phase(s), "air");
  for (let tick = 0; tick < 5; tick++) s = step(s, input({ floor: -6 }), P, DT);
  assert.ok(s.vy < 0);
  assert.ok(s.y < 0);
});

test("the-ground-coming-up-ends-the-pause", () => {
  const paused = step(inTheAir({ y: 4 }), input({ pressed: true }), P, DT);
  const s = step(paused, input({ floor: 4.5 }), P, DT);
  assert.equal(phase(s), "ground");
  assert.equal(s.y, 4.5);
  assert.equal(s.impact, 0);
});

// The cases from edgeCases that the tests above do not already hold.

test("edge: the slam sets the speed even after a fast rise or a fast fall", () => {
  for (const vy of [14, -20]) {
    let s = step(inTheAir({ vy }), input({ pressed: true }), P, DT);
    s = until(s, "pause", () => input()).s;
    assert.equal(step(s, input(), P, DT).vy, -P.slamSpeed);
  }
});

test("edge: a long tick cannot push the body below the ground", () => {
  let s = step(inTheAir({ y: 5 }), input({ pressed: true }), P, 0.1);
  s = until(s, "pause", () => input(), P, 0.1).s;
  while (phase(s) === "slam") s = step(s, input({ floor: 1.2 }), P, 0.1);
  assert.equal(s.y, 1.2);
  near(s.impact, 3.8);
});

test("edge: a press on the tick of landing does not start another slam", () => {
  let s = step(inTheAir({ y: 5 }), input({ pressed: true }), P, DT);
  s = until(s, "pause", () => input()).s;
  while (s.y - 28 * DT > 0) s = step(s, input({ pressed: true }), P, DT);
  s = step(s, input({ pressed: true }), P, DT);
  assert.equal(phase(s), "stunned");
  assert.equal(s.pound, "none");
});

test("edge: the ground rising above the slam start never gives a negative impact", () => {
  let s = step(inTheAir({ y: 5 }), input({ pressed: true }), P, DT);
  s = until(s, "pause", () => input()).s;
  s = step(s, input({ floor: 7 }), P, DT);
  assert.equal(s.impact, 0);
  assert.equal(s.y, 7);
});

test("edge: a pause time of zero still slams, one tick later", () => {
  const params = { ...P, pauseTime: 0 };
  let s = step(inTheAir(), input({ pressed: true }), params, DT);
  assert.equal(phase(s), "pause");
  s = step(s, input(), params, DT);
  assert.equal(phase(s), "slam");
});

const MECHANIC = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const LISTED: { name: keyof Params; min: number; max: number }[] = MECHANIC.spec.parameters;

/** The defaults, then every parameter at its lowest and at its highest with the rest left alone. */
function parameterSets(): Params[] {
  const sets: Params[] = [DEFAULT_PARAMS];
  for (const { name, min, max } of LISTED) for (const value of [min, max]) sets.push({ ...DEFAULT_PARAMS, [name]: value });
  return sets;
}

/** One body driven by seeded random input: the ground drops away, comes back up and sometimes comes
    up through a pause or a stun. Every change of phase is added to `seen` as "from>to". */
function drive(params: Params, r: Rng, ticks: number, seen: Set<string>, visited: Set<string>) {
  let floor = 0;
  let s = initialState(params, floor);
  visited.add(phase(s));
  for (let tick = 0; tick < ticks; tick++) {
    if (chance(r, 0.025)) floor = pick(r, [0, 0, -3, -8, -15, s.y + 0.5, s.y - 0.5]);
    const before = phase(s);
    s = step(s, { pressed: chance(r, 0.1), floor }, params, pick(r, [DT, DT, 1 / 30]));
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
    for (let episode = 0; episode < 100; episode++) drive(params, seeded(1000 * i + episode), 500, seen, visited);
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

test("property: a slam falls at exactly the slam speed and reports the drop once", (t) => {
  forAll(t, 101, 400, (r) => {
    const params = { ...P, slamSpeed: real(r, 5, 60), pauseTime: real(r, 0, 0.4), minHeight: real(r, 0.2, 4) };
    let s = inTheAir({ y: real(r, 5, 40), vy: real(r, -20, 10) });
    const floor = 0;
    for (let tick = 0; tick < 300; tick++) {
      const before = s;
      s = step(s, { pressed: chance(r, 0.2), floor }, params, real(r, 1 / 240, 1 / 10));
      if (phase(before) === "slam" && phase(s) === "slam") assert.equal(s.vy, -params.slamSpeed);
      if (phase(before) === "slam" && phase(s) === "stunned") {
        assert.ok(s.impact >= 0);
        near(s.impact, Math.max(0, before.slamFrom - floor));
      } else assert.equal(s.impact, 0);
      if (phase(s) === "stunned" && chance(r, 0.02)) s = inTheAir({ y: real(r, 5, 40), vy: 0 });
    }
  });
});

test("property: a slam only starts high enough above the ground", (t) => {
  forAll(t, 102, 500, (r) => {
    const params = { ...P, minHeight: real(r, 0.2, 4) };
    let s = inTheAir({ y: real(r, 0, 10), vy: real(r, -10, 10) });
    for (let tick = 0; tick < 100; tick++) {
      const before = s;
      const floor = 0;
      s = step(s, { pressed: chance(r, 0.3), floor }, params, DT);
      if (phase(before) === "air" && phase(s) === "pause") assert.ok(before.y - floor >= params.minHeight);
      if (phase(s) === "ground" && chance(r, 0.5)) s = inTheAir({ y: real(r, 0, 10), vy: real(r, -10, 10) });
    }
  });
});

test("property: the body never ends a tick below the ground it lands on", (t) => {
  forAll(t, 103, 500, (r) => {
    let s = inTheAir({ y: real(r, 1, 50), vy: real(r, -20, 10) });
    for (let tick = 0; tick < 200; tick++) {
      const floor = 0;
      s = step(s, { pressed: chance(r, 0.15), floor }, P, real(r, 1 / 240, 1 / 10));
      if (s.grounded) assert.ok(s.y >= floor);
      if (s.grounded && chance(r, 0.3)) s = inTheAir({ y: real(r, 1, 50), vy: real(r, -20, 10) });
    }
  });
});
