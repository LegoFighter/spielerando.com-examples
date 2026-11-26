import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;

function hold(s: State, targetX: number, targetY: number, ticks: number, params: Params = P, dt = DT): State {
  let next = s;
  for (let i = 0; i < ticks; i++) next = step(next, { targetX, targetY }, params, dt);
  return next;
}

test("inside-the-zone-the-camera-stays-still", () => {
  const s = hold(initialState(0, 0), 1.9, -1.1, 120);
  assert.equal(s.x, 0);
  assert.equal(s.y, 0);
  assert.equal(s.mode, "resting");
});

test("leaving-the-zone-moves-the-camera-only-by-the-excess", () => {
  const s = step(initialState(0, 0), { targetX: 5, targetY: 0 }, P, DT);
  const excess = 5 - P.deadHalfX;
  const expected = excess * (1 - Math.exp(-P.catchUp * DT));
  assert.ok(Math.abs(s.x - expected) < 1e-12, `moved ${s.x}`);
  assert.ok(s.x < excess);
  assert.equal(s.mode, "following");
});

test("the-camera-settles-with-the-target-on-the-zone-edge", () => {
  let s = hold(initialState(0, 0), 5, 0, 180);
  assert.ok(Math.abs(s.x - 3) < 1e-9, `camera at ${s.x}`);
  assert.equal(s.mode, "resting");
  const later = step(s, { targetX: 5, targetY: 0 }, P, DT);
  assert.equal(later.x, s.x);
  s = hold(initialState(0, 0), 0, -4, 180);
  assert.ok(Math.abs(s.y - -2.8) < 1e-9);
});

test("target-never-leaves-the-screen-edge", () => {
  let s = initialState(0, 0);
  let pinned = 0;
  for (let tick = 0; tick < 120; tick++) {
    const targetX = tick * (40 * DT);
    s = step(s, { targetX, targetY: 0 }, P, DT);
    assert.ok(targetX - s.x <= P.hardHalfX + 1e-9, `gap ${targetX - s.x}`);
    if (s.mode === "pinned") pinned++;
  }
  assert.ok(pinned > 0);
});

test("far-jump-pins-the-target-to-the-edge", () => {
  const s = step(initialState(0, 0), { targetX: 50, targetY: -30 }, P, DT);
  assert.equal(s.mode, "pinned");
  assert.equal(s.x, 50 - P.hardHalfX);
  assert.equal(s.y, -30 + P.hardHalfY);
});

test("zero-zone-follows-every-move", () => {
  const params = { ...P, deadHalfX: 0, deadHalfY: 0 };
  const s = hold(initialState(0, 0), 0.5, -0.5, 240, params);
  assert.ok(Math.abs(s.x - 0.5) < 1e-9 && Math.abs(s.y + 0.5) < 1e-9);
  const moved = step(initialState(0, 0), { targetX: 0.01, targetY: 0 }, params, DT);
  assert.ok(moved.x > 0);
});

test("each-direction-works-on-its-own", () => {
  const s = hold(initialState(0, 0), 5, 0.5, 60);
  assert.equal(s.y, 0);
  assert.ok(s.x > 0);
  const t = hold(initialState(0, 0), 1, 3, 60);
  assert.equal(t.x, 0);
  assert.ok(t.y > 0);
});

test("edge: the camera catches up at the same speed at any frame rate", () => {
  const fine = hold(initialState(0, 0), 6, 0, 60, P, 1 / 60);
  const coarse = hold(initialState(0, 0), 6, 0, 30, P, 1 / 30);
  assert.ok(Math.abs(fine.x - coarse.x) < 0.01, `${fine.x} against ${coarse.x}`);
});

test("edge: a camera that is at rest does not creep", () => {
  const s = hold(initialState(0, 0), 2.0004, 0, 10);
  assert.equal(s.x, 0);
  assert.equal(s.mode, "resting");
});

test("edge: a target that walks back into the box stops the camera at once", () => {
  const s = hold(initialState(0, 0), 5, 0, 5);
  const back = step(s, { targetX: s.x + 1, targetY: 0 }, P, DT);
  assert.equal(back.x, s.x);
  assert.equal(back.mode, "resting");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

/** A target that glides at some speed, now and then jumping far, or back to the camera. */
function wanderer(r: Rng): (camera: State) => { targetX: number; targetY: number } {
  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;
  let left = 0;
  return (camera) => {
    if (left-- <= 0) {
      left = 3 + Math.floor(r() * 90);
      vx = pick(r, [0, 0, 3, -3, 12, -25, real(r, -30, 30)]);
      vy = pick(r, [0, 0, 2, -2, 9, real(r, -20, 20)]);
    }
    x += vx * DT;
    y += vy * DT;
    if (chance(r, 0.01)) [x, y] = pick(r, [[x + real(r, -40, 40), y + real(r, -30, 30)], [camera.x, camera.y]]);
    return { targetX: x, targetY: y };
  };
}

test("property: the target never gets further than the hard edge", (t) => {
  forAll(t, 101, 300, (r) => {
    const params = anyParams(r);
    const next = wanderer(r);
    let s = initialState(0, 0);
    for (let tick = 0; tick < 400; tick++) {
      const input = next(s);
      s = step(s, input, params, real(r, 1 / 240, 1 / 15));
      assert.ok(Math.abs(input.targetX - s.x) <= params.hardHalfX + 1e-9);
      assert.ok(Math.abs(input.targetY - s.y) <= params.hardHalfY + 1e-9);
    }
  });
});

test("property: the camera stays still inside the box and never moves away from the target", (t) => {
  forAll(t, 102, 300, (r) => {
    const params = anyParams(r);
    const next = wanderer(r);
    let s = initialState(0, 0);
    for (let tick = 0; tick < 400; tick++) {
      const input = next(s);
      const after = step(s, input, params, DT);
      const insideX = Math.abs(input.targetX - s.x) <= params.deadHalfX;
      const insideY = Math.abs(input.targetY - s.y) <= params.deadHalfY;
      if (insideX) assert.equal(after.x, s.x);
      if (insideY) assert.equal(after.y, s.y);
      assert.ok(Math.abs(input.targetX - after.x) <= Math.abs(input.targetX - s.x) + 1e-12);
      assert.ok(Math.abs(input.targetY - after.y) <= Math.abs(input.targetY - s.y) + 1e-12);
      s = after;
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
      const next = wanderer(r);
      let s = initialState(0, 0);
      let before = phase(s);
      assert.equal(before, start);
      seenStates.add(before);
      for (let tick = 0; tick < 700; tick++) {
        s = step(s, next(s), params, DT);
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
