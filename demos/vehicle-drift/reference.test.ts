import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const coast: Input = { throttle: 0, steer: 0, handbrake: false };
const brake: Input = { throttle: 0, steer: 0, handbrake: true };

/** A vehicle already moving: speed along x, and some across it. */
function moving(forward: number, side = 0, over: Partial<State> = {}): State {
  return { ...initialState(P), vx: forward, vy: side, ...over };
}

function run(s: State, ticks: number, input: Input = coast, params: Params = P): State {
  let next = s;
  for (let i = 0; i < ticks; i++) next = step(next, input, params, DT);
  return next;
}

/** The speed across the nose. */
const across = (s: State) => -s.vx * Math.sin(s.heading) + s.vy * Math.cos(s.heading);

test("holding-the-handbrake-at-speed-starts-a-drift", () => {
  assert.equal(step(moving(15), brake, P, DT).mode, "drift");
});

test("handbrake-too-slow-does-nothing", () => {
  const s = step(moving(5), brake, P, DT);
  assert.equal(s.mode, "grip");
  assert.equal(s.grip, P.gripNormal);
});

test("grip-kills-the-sideways-slide", () => {
  const s = run(moving(15, 6), 60);
  assert.ok(Math.abs(across(s)) < 0.05, `still sliding at ${across(s)}`);
});

test("drift-keeps-sideways-speed", () => {
  const nose = { heading: 0.5 };
  const gripping = run(moving(15, 0, nose), 20);
  const drifting = run(moving(15, 0, nose), 20, brake);
  assert.ok(Math.abs(across(gripping)) < 0.5, `gripping slides ${across(gripping)}`);
  assert.ok(Math.abs(across(drifting)) > 2, `drifting slides only ${across(drifting)}`);
});

test("releasing-lets-grip-return-gradually", () => {
  const drifting = run(moving(15, 0), 30, brake);
  assert.equal(drifting.mode, "drift");
  const released = step(drifting, coast, P, DT);
  assert.equal(released.mode, "regain");
  assert.ok(released.grip > drifting.grip && released.grip < P.gripNormal, `grip ${released.grip}`);
  let s = released;
  let ticks = 0;
  while (s.mode === "regain") {
    s = step(s, coast, P, DT);
    assert.ok(++ticks < 200);
  }
  assert.equal(s.mode, "grip");
  assert.equal(s.grip, P.gripNormal);
});

test("slow-drift-ends-by-itself", () => {
  const slow = moving(3, 0, { mode: "drift", grip: P.gripDrift });
  assert.equal(step(slow, brake, P, DT).mode, "regain");
});

test("no-flicker-at-the-threshold", () => {
  assert.equal(step(moving(6, 0, { mode: "drift", grip: P.gripDrift }), brake, P, DT).mode, "drift");
  assert.equal(step(moving(6), brake, P, DT).mode, "grip");
});

test("speed-never-passes-the-top-speed", () => {
  let s = initialState(P);
  let fastest = 0;
  for (let tick = 0; tick < 900; tick++) {
    s = step(s, { throttle: 1, steer: tick < 300 ? 0 : tick % 200 < 100 ? 1 : -1, handbrake: tick % 300 > 150 }, P, DT);
    const speed = Math.hypot(s.vx, s.vy);
    assert.ok(speed <= P.maxSpeed + 1e-9);
    fastest = Math.max(fastest, speed);
  }
  assert.ok(fastest > P.maxSpeed - 1, `only reached ${fastest}`);
});

test("steering-needs-speed", () => {
  const standing = step(initialState(P), { throttle: 0, steer: 1, handbrake: false }, P, DT);
  assert.equal(standing.heading, 0);
  const rolling = step(moving(15), { throttle: 0, steer: 1, handbrake: false }, P, DT);
  assert.ok(Math.abs(rolling.heading - P.turnRate * DT) < 1e-9);
});

test("steering-flips-when-backing-up", () => {
  const s = step(moving(-4), { throttle: 0, steer: 1, handbrake: false }, P, DT);
  assert.ok(s.heading < 0);
});

test("drifting-turns-the-nose-further", () => {
  const steer = { throttle: 0, steer: 1, handbrake: false };
  const gripping = step(moving(15), steer, P, DT);
  const drifting = step(moving(15), { ...steer, handbrake: true }, P, DT);
  assert.ok(Math.abs(drifting.heading / gripping.heading - P.driftTurnBoost) < 1e-9);
});

test("edge: the slide dies at the same rate at any frame rate", () => {
  const start = moving(15, 6, { mode: "drift", grip: P.gripDrift });
  const fine = run(start, 60, brake);
  let coarse = start;
  for (let i = 0; i < 30; i++) coarse = step(coarse, brake, P, 1 / 30);
  assert.ok(Math.abs(across(fine) - across(coarse)) < 1e-6, `${across(fine)} against ${across(coarse)}`);
});

test("edge: a drift ends below the end speed even when it is set above the start speed", () => {
  const odd = { ...P, driftStartSpeed: 6, driftEndSpeed: 20 };
  const s = step(moving(7, 0, { mode: "drift", grip: P.gripDrift }), brake, odd, DT);
  assert.equal(s.mode, "drift");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

/** A driver who holds each choice for a while, as a person does. */
function driver(r: Rng): () => Input {
  let left = 0;
  let input = coast;
  return () => {
    if (left-- <= 0) {
      left = 5 + Math.floor(r() * 40);
      input = { throttle: pick(r, [1, 1, 0.5, 0, -1]), steer: pick(r, [-1, 0, 1, real(r, -1, 1)]), handbrake: chance(r, 0.45) };
    }
    return input;
  };
}

test("property: the speed stays under the top speed and every number stays valid", (t) => {
  forAll(t, 81, 300, (r) => {
    const params = anyParams(r);
    const next = driver(r);
    let s = initialState(params);
    for (let tick = 0; tick < 400; tick++) {
      s = step(s, next(), params, real(r, 1 / 240, 1 / 20));
      assert.ok(Number.isFinite(s.x + s.y + s.heading + s.vx + s.vy + s.grip));
      assert.ok(Math.hypot(s.vx, s.vy) <= params.maxSpeed + 1e-9);
      assert.ok(s.grip >= Math.min(params.gripDrift, params.gripNormal) - 1e-9 && s.grip <= params.gripNormal + 1e-9);
    }
  });
});

test("property: a drift never starts below the start speed and never goes straight to gripping", (t) => {
  forAll(t, 82, 300, (r) => {
    const params = anyParams(r);
    const next = driver(r);
    let s = initialState(params);
    for (let tick = 0; tick < 400; tick++) {
      const before = s;
      s = step(s, next(), params, DT);
      if (before.mode !== "drift" && s.mode === "drift") assert.ok(Math.hypot(before.vx, before.vy) >= params.driftStartSpeed);
      assert.ok(!(before.mode === "drift" && s.mode === "grip"));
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
      const next = driver(r);
      let s = initialState(params);
      let before = phase(s);
      assert.equal(before, start);
      seenStates.add(before);
      for (let tick = 0; tick < 600; tick++) {
        s = step(s, next(), params, DT);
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
