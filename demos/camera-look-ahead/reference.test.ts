import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const WIDE = { limitLeft: -1000, limitRight: 1000 };

/** Moves a target at `speed` for `seconds`, the camera following. Returns the state and the target. */
function walk(s: State, target: number, speed: number, seconds: number, params: Params = P, dt = DT): { s: State; target: number } {
  let next = s;
  let at = target;
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    at += speed * dt;
    next = step(next, { target: at, speed, ...WIDE }, params, dt);
  }
  return { s: next, target: at };
}

test("camera-looks-ahead-of-a-moving-target", () => {
  const { s, target } = walk(initialState(0), 0, 5, 3);
  assert.equal(s.mode, "leading");
  assert.ok(Math.abs(s.offset - 3) < 0.01, `offset ${s.offset}`);
  assert.ok(s.camera - target > 2, `the camera is ${s.camera - target} ahead`);
});

test("camera-looks-the-other-way-when-going-left", () => {
  const { s, target } = walk(initialState(0), 0, -5, 3);
  assert.ok(Math.abs(s.offset + 3) < 0.01);
  assert.ok(target - s.camera > 2);
});

test("stopping-keeps-the-look-for-the-hold-time", () => {
  const moving = walk(initialState(0), 0, 5, 3);
  let s = moving.s;
  for (let t = 0; t < P.holdTime - 3 * DT; t += DT) {
    s = step(s, { target: moving.target, speed: 0, ...WIDE }, P, DT);
    assert.ok(s.mode === "holding");
    assert.ok(Math.abs(s.offset - P.lookDistance) < 0.01, "the look slid back too early");
  }
});

test("the-look-returns-to-the-middle-and-ends-there", () => {
  const moving = walk(initialState(0), 0, 5, 3);
  let s = moving.s;
  for (let tick = 0; tick < 60 * 8; tick++) s = step(s, { target: moving.target, speed: 0, ...WIDE }, P, DT);
  assert.equal(s.mode, "centred");
  assert.equal(s.offset, 0);
  assert.ok(Math.abs(s.camera - moving.target) < 1e-3);
});

test("a-quick-tap-back-does-not-swing-the-camera", () => {
  const first = walk(initialState(0), 0, 5, 2);
  const tap = walk(first.s, first.target, -5, 0.1);
  assert.equal(tap.s.direction, 1);
  const again = walk(tap.s, tap.target, 5, 0.5);
  assert.equal(again.s.direction, 1);
  assert.ok(again.s.offset > 2.9);
  const held = walk(first.s, first.target, -5, 0.3);
  assert.equal(held.s.direction, -1);
});

test("slow-drift-counts-as-standing-still", () => {
  const { s } = walk(initialState(0), 0, 0.3, 2);
  assert.equal(s.mode, "centred");
  assert.equal(s.offset, 0);
});

test("camera-stays-inside-the-limits", () => {
  let s = initialState(9);
  for (let tick = 0; tick < 300; tick++) {
    s = step(s, { target: 9 + tick * 0.1, speed: 6, limitLeft: -5, limitRight: 10 }, P, DT);
    assert.ok(s.camera <= 10 && s.camera >= -5);
  }
  assert.equal(s.camera > 9.99, true);
  const narrow = step(initialState(0), { target: 0, speed: 0, limitLeft: 4, limitRight: 2 }, P, DT);
  assert.equal(narrow.camera, 3);
});

test("edge: the camera follows at the same speed at any frame rate", () => {
  const params = { ...P, lookDistance: 0 };
  const run = (dt: number) => {
    let s = initialState(0);
    for (let t = 0; t < 1 - 1e-9; t += dt) s = step(s, { target: 10, speed: 0, ...WIDE }, params, dt);
    return s.camera;
  };
  assert.ok(Math.abs(run(1 / 60) - run(1 / 30)) < 1e-9);
  assert.ok(Math.abs(run(1 / 60) - 10 * (1 - Math.exp(-params.followRate))) < 1e-9);
});

test("edge: a stop is not a turn", () => {
  const first = walk(initialState(0), 0, 5, 2);
  const stopped = walk(first.s, first.target, 0, 1);
  assert.equal(stopped.s.direction, 1);
  const again = walk(stopped.s, stopped.target, 5, 0.1);
  assert.equal(again.s.mode, "leading");
  assert.equal(again.s.direction, 1);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

/** A target that holds one speed for a while, as a walking player does. */
function walker(r: Rng): () => number {
  let left = 0;
  let speed = 0;
  return () => {
    if (left-- <= 0) {
      left = 3 + Math.floor(r() * 150);
      speed = pick(r, [0, 0, 5, -5, 0.3, 8, -0.2, real(r, -9, 9)]);
    }
    return speed;
  };
}

test("property: the camera stays inside the limits and every number stays valid", (t) => {
  forAll(t, 91, 300, (r) => {
    const params = anyParams(r);
    const next = walker(r);
    const left = real(r, -30, 0);
    const right = real(r, 0, 30);
    let target = 0;
    let s = initialState(0);
    for (let tick = 0; tick < 400; tick++) {
      const speed = next();
      const dt = real(r, 1 / 240, 1 / 15);
      target += speed * dt;
      s = step(s, { target, speed, limitLeft: left, limitRight: right }, params, dt);
      assert.ok(Number.isFinite(s.camera + s.offset));
      assert.ok(s.camera >= left - 1e-9 && s.camera <= right + 1e-9);
      assert.ok(Math.abs(s.offset) <= params.lookDistance + 1e-9);
    }
  });
});

test("property: the look turns round only after the target has gone the new way for the flip delay", (t) => {
  forAll(t, 92, 300, (r) => {
    const params = anyParams(r);
    const next = walker(r);
    let s = initialState(0);
    let against = 0;
    for (let tick = 0; tick < 400; tick++) {
      const speed = next();
      const before = s;
      s = step(s, { target: 0, speed, ...WIDE }, params, DT);
      if (before.direction !== 0 && s.direction !== 0 && s.direction !== before.direction) {
        assert.ok(Math.abs(speed) >= params.minSpeed);
        assert.ok(against * DT + DT >= params.flipDelay - 1e-6, `turned after ${against} ticks`);
      }
      against = Math.abs(speed) >= params.minSpeed && s.direction !== Math.sign(speed) ? against + 1 : 0;
    }
  });
});

test("model-matches-code", () => {
  const { model } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
  const listed = new Set<string>(model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const states = new Set<string>(model.states.map((s: { id: string }) => s.id));
  const start = model.states.find((s: { start?: boolean }) => s.start).id;
  const sets: Params[] = [P, ...LISTED.flatMap(({ name, min, max }) => [{ ...P, [name]: min }, { ...P, [name]: max }])];
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>();
  for (const [index, params] of sets.entries()) {
    for (let runNumber = 0; runNumber < 12; runNumber++) {
      const r = seeded(9000 + index * 100 + runNumber);
      const next = walker(r);
      let s = initialState(0);
      let target = 0;
      let before = phase(s);
      assert.equal(before, start);
      seenStates.add(before);
      for (let tick = 0; tick < 700; tick++) {
        const speed = next();
        target += speed * DT;
        s = step(s, { target, speed, ...WIDE }, params, DT);
        const after = phase(s);
        assert.ok(states.has(after), `the code reached "${after}", which the model does not list`);
        seenStates.add(after);
        if (after !== before) {
          const key = `${before}>${after}`;
          assert.ok(listed.has(key), `the code moved ${key}, which the model does not list`);
          seenMoves.add(key);
        }
        before = after;
      }
    }
  }
  for (const id of states) assert.ok(seenStates.has(id), `the code never reached "${id}"`);
  for (const key of listed) assert.ok(seenMoves.has(key), `the code never made the move ${key}`);
});
