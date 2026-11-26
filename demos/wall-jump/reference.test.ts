import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;

const input = (over: Partial<Input> = {}): Input => ({ pressed: false, wall: 0, move: 0, floor: 0, ...over });

function inTheAir(over: Partial<State> = {}): State {
  return { y: 30, vy: -5, vx: 0, grounded: false, touching: false, wallSide: 0, graceLeft: 0, lockLeft: 0, ...over };
}

function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
}

/** Kicks off a wall on the right and returns the body one tick later. */
function kicked(over: Partial<State> = {}): State {
  return step(inTheAir(over), input({ pressed: true, wall: 1 }), P, DT);
}

test("pressing-jump-on-a-wall-kicks-away", () => {
  const s = kicked();
  assert.equal(s.vx, -P.kickSpeed);
  near(s.vy, P.jumpSpeed - P.gravity * DT);
  assert.equal(s.lockLeft, P.lockTime);
  assert.equal(phase(s), "kicked");
});

test("the-kick-goes-away-from-either-wall", () => {
  const left = step(inTheAir(), input({ pressed: true, wall: -1 }), P, DT);
  const right = step(inTheAir(), input({ pressed: true, wall: 1 }), P, DT);
  assert.equal(left.vx, P.kickSpeed);
  assert.equal(right.vx, -P.kickSpeed);
});

test("kick-sets-the-speed-it-does-not-add", () => {
  const falling = kicked({ vy: -18 });
  const rising = kicked({ vy: 9 });
  assert.equal(falling.vy, rising.vy);
});

test("holding-toward-the-wall-cannot-cancel-the-kick", () => {
  let s = kicked();
  for (let tick = 0; tick < 8; tick++) {
    s = step(s, input({ wall: 1, move: 1 }), P, DT);
    assert.equal(s.vx, -P.kickSpeed);
    assert.equal(phase(s), "kicked");
  }
});

test("control-returns-after-the-lock", () => {
  let s = kicked();
  for (let tick = 0; tick < 14 && phase(s) === "kicked"; tick++) s = step(s, input({ move: 1 }), P, DT);
  assert.notEqual(phase(s), "kicked");
  assert.equal(s.vx, P.runSpeed);
});

test("a-late-press-still-kicks", () => {
  let s = step(inTheAir(), input({ wall: -1 }), P, DT);
  for (let tick = 0; tick < 3; tick++) s = step(s, input(), P, DT);
  s = step(s, input({ pressed: true }), P, DT);
  assert.equal(s.vx, P.kickSpeed);
  assert.ok(s.vy > 0);
});

test("a-press-that-is-too-late-does-nothing", () => {
  let s = step(inTheAir(), input({ wall: -1 }), P, DT);
  for (let tick = 0; tick < 10; tick++) s = step(s, input(), P, DT);
  const before = s;
  s = step(s, input({ pressed: true }), P, DT);
  assert.ok(s.vy < before.vy);
  assert.equal(s.lockLeft, 0);
});

test("no-wall-no-kick", () => {
  const s = step(inTheAir(), input({ pressed: true }), P, DT);
  assert.ok(s.vy < 0);
  assert.equal(s.lockLeft, 0);
});

test("on-the-ground-a-press-is-a-plain-jump", () => {
  const s = step(initialState(P), input({ pressed: true, wall: 1, move: 1 }), P, DT);
  assert.ok(s.vy > 0);
  assert.equal(s.vx, P.runSpeed);
  assert.equal(s.lockLeft, 0);
});

test("no-second-kick-during-the-lock", () => {
  let s = kicked();
  const kickVy = s.vy;
  s = step(s, input({ pressed: true, wall: 1 }), P, DT);
  assert.ok(s.vy < kickVy);
  assert.equal(s.vx, -P.kickSpeed);
  assert.ok(s.lockLeft < P.lockTime);
});

test("landing-ends-the-lock", () => {
  // The ground rises to meet a body that has just been kicked, and the lock is still running at the top of the arc.
  const params = { ...P, lockTime: 0.6 };
  let s = step(inTheAir({ y: -1, vy: 0 }), input({ pressed: true, wall: 1, floor: 3 }), params, DT);
  for (let tick = 0; tick < 200 && !s.grounded; tick++) {
    assert.equal(phase(s), "kicked");
    s = step(s, input({ move: 1, floor: 3 }), params, DT);
  }
  assert.equal(s.grounded, true);
  assert.equal(s.lockLeft, 0);
  assert.equal(phase(s), "ground");
  assert.equal(s.vx, params.runSpeed);
});

// The cases from edgeCases that the tests above do not already hold.

test("edge: pressing fast does not climb a wall faster than the lock allows", () => {
  let s = inTheAir({ y: 500, vy: 0 });
  let kicks = 0;
  let last = -Infinity;
  for (let tick = 0; tick < 240; tick++) {
    const before = s;
    s = step(s, input({ pressed: true, wall: 1 }), P, DT);
    if (s.lockLeft > before.lockLeft) {
      kicks++;
      assert.ok(tick * DT - last >= P.lockTime - 1e-6, `two kicks ${tick * DT - last}s apart`);
      last = tick * DT;
    }
  }
  assert.ok(kicks >= 10, `only ${kicks} kicks`);
});

test("edge: one touch of a wall gives one kick", () => {
  let s = kicked();
  for (let tick = 0; tick < 14; tick++) s = step(s, input(), P, DT);
  assert.notEqual(phase(s), "kicked");
  const before = s;
  s = step(s, input({ pressed: true }), P, DT);
  assert.ok(s.vy < before.vy);
  assert.equal(phase(s), "air");
});

test("edge: a lock time of zero lets the player steer at once", () => {
  const params = { ...P, lockTime: 0 };
  let s = step(inTheAir(), input({ pressed: true, wall: 1 }), params, DT);
  assert.equal(s.vx, -params.kickSpeed);
  s = step(s, input({ wall: 1, move: 1 }), params, DT);
  assert.equal(s.vx, params.runSpeed);
});

test("edge: a wall on the other side during the lock does not turn the kick around", () => {
  let s = kicked();
  s = step(s, input({ wall: -1 }), P, DT);
  assert.equal(s.vx, -P.kickSpeed);
  assert.equal(phase(s), "kicked");
});

const MECHANIC = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const LISTED: { name: keyof Params; min: number; max: number }[] = MECHANIC.spec.parameters;

/** The defaults, then every parameter at its lowest and at its highest with the rest left alone. */
function parameterSets(): Params[] {
  const sets: Params[] = [DEFAULT_PARAMS];
  for (const { name, min, max } of LISTED) for (const value of [min, max]) sets.push({ ...DEFAULT_PARAMS, [name]: value });
  return sets;
}

/** One body driven by seeded random input, with walls coming and going and the ground dropping away
    and rising again. Every change of phase it goes through is added to `seen` as "from>to". */
function drive(params: Params, r: Rng, ticks: number, seen: Set<string>, visited: Set<string>) {
  const floors = [0, -4, -12, -30];
  let floor = 0;
  let wall: -1 | 0 | 1 = 0;
  let move: -1 | 0 | 1 = 0;
  let s = initialState(params, floor);
  visited.add(phase(s));
  for (let tick = 0; tick < ticks; tick++) {
    if (chance(r, 0.02)) floor = pick(r, floors);
    if (chance(r, 0.06)) wall = pick(r, [-1, 0, 0, 1] as const);
    if (chance(r, 0.1)) move = pick(r, [-1, 0, 1] as const);
    const before = phase(s);
    s = step(s, { pressed: chance(r, 0.12), wall, move, floor }, params, pick(r, [DT, DT, 1 / 30]));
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
    for (let episode = 0; episode < 80; episode++) drive(params, seeded(1000 * i + episode), 500, seen, visited);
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

test("property: during the lock the sideways speed does not change", (t) => {
  forAll(t, 81, 400, (r) => {
    const params = { ...P, lockTime: real(r, 0.05, 0.6), kickSpeed: real(r, 2, 20) };
    let s = inTheAir({ y: 5000, vy: 0 });
    for (let tick = 0; tick < 200; tick++) {
      const before = s;
      s = step(s, { pressed: chance(r, 0.3), wall: pick(r, [-1, 0, 1] as const), move: pick(r, [-1, 0, 1] as const), floor: -1e9 }, params, real(r, 1 / 240, 1 / 30));
      const newKick = s.lockLeft > before.lockLeft;
      if (phase(s) === "kicked" && !newKick) assert.equal(s.vx, before.vx);
    }
  });
});

test("property: a kick always points away from the wall and no press rises faster than the jump speed", (t) => {
  forAll(t, 82, 400, (r) => {
    let s = inTheAir({ y: 5000, vy: real(r, -20, 5) });
    for (let tick = 0; tick < 200; tick++) {
      const before = s;
      const side = pick(r, [-1, 0, 1] as const);
      s = step(s, { pressed: chance(r, 0.4), wall: side, move: pick(r, [-1, 0, 1] as const), floor: -1e9 }, P, DT);
      assert.ok(s.vy <= P.jumpSpeed);
      if (s.lockLeft > before.lockLeft) assert.equal(Math.sign(s.vx), -s.wallSide);
    }
  });
});

test("property: kicks in one airtime are at least a lock time apart", (t) => {
  forAll(t, 83, 400, (r) => {
    const params = { ...P, lockTime: real(r, 0.05, 0.5), graceTime: real(r, 0, 0.3) };
    let s = inTheAir({ y: 5000, vy: 0 });
    let since = Infinity;
    for (let tick = 0; tick < 300; tick++) {
      const before = s;
      const dt = real(r, 1 / 240, 1 / 30);
      s = step(s, { pressed: chance(r, 0.5), wall: pick(r, [-1, 0, 1, 1] as const), move: 0, floor: -1e9 }, params, dt);
      since += dt;
      if (s.lockLeft > before.lockLeft) {
        assert.ok(since >= params.lockTime - 1e-6, `kicks ${since}s apart`);
        since = 0;
      }
    }
  });
});
