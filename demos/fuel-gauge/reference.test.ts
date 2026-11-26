import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, IDLE, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

// 0.25 is exact in binary, so the numbers below add up without rounding.
const DT = 0.25;
const P = DEFAULT_PARAMS;
const near = (a: number, b: number, message?: string) => assert.ok(Math.abs(a - b) < 1e-9, message ?? `${a} is not ${b}`);
const input = (over: Partial<Input> = {}): Input => ({ ...IDLE, ...over });

function tank(fuel: number, over: Partial<State> = {}): State {
  return { fuel, running: true, reserve: fuel <= 9, burned: 0, accepted: 0, power: 0, ...over };
}

function run(state: State, i: Input, ticks: number, params: Params = P, dt = DT): State {
  let s = state;
  for (let n = 0; n < ticks; n++) s = step(s, i, params, dt);
  return s;
}

test("burns-with-the-throttle", () => {
  // One second at full throttle: 4 for the throttle and 0.2 for running.
  near(run(tank(60), input({ throttle: 1 }), 4).fuel, 55.8);
  near(run(tank(60), input({ throttle: 0.5 }), 4).fuel, 57.8);
});

test("idling-burns-a-little", () => {
  near(run(tank(60), input(), 16).fuel, 59.2);
});

test("nothing-burns-while-off", () => {
  const s = run(tank(30, { running: false }), input({ throttle: 1 }), 40);
  assert.equal(s.fuel, 30);
  assert.equal(s.power, 0);
});

test("reserve-limits-the-power", () => {
  assert.equal(step(tank(9), input({ throttle: 1 }), P, DT).power, 0.6);
  assert.equal(step(tank(9.5), input({ throttle: 1 }), P, DT).power, 1);
  assert.equal(step(tank(9), input({ throttle: 0.3 }), P, DT).power, 0.3);
});

test("empty-cuts-the-engine", () => {
  const s = step(tank(0.5), input({ throttle: 1 }), P, DT);
  assert.equal(s.fuel, 0);
  assert.equal(s.running, false);
  assert.equal(phase(s), "dry");
  // It asked for 0.65 and got 0.5, so only part of the push is given.
  near(s.power, (0.6 * 0.5) / 0.65);
});

test("no-restart-on-its-own", () => {
  let s = tank(0, { running: false });
  s = step(s, input({ refuel: 30, throttle: 1 }), P, DT);
  assert.equal(s.fuel, 30);
  assert.equal(s.running, false);
  assert.equal(s.power, 0);
  s = step(s, input({ start: true }), P, DT);
  assert.equal(s.running, true);
});

test("cannot-start-on-an-empty-tank", () => {
  const s = step(tank(0, { running: false }), input({ start: true }), P, DT);
  assert.equal(s.running, false);
  assert.equal(phase(s), "dry");
});

test("refuel-stops-at-full", () => {
  const s = step(tank(55, { running: false }), input({ refuel: 20 }), P, DT);
  assert.equal(s.fuel, 60);
  assert.equal(s.accepted, 5);
});

test("negative-refuel-is-ignored", () => {
  for (const refuel of [-10, Number.NaN, 0]) {
    const s = step(tank(30, { running: false }), input({ refuel }), P, DT);
    assert.equal(s.fuel, 30);
    assert.equal(s.accepted, 0);
  }
});

test("stop-wins-over-start", () => {
  const s = step(tank(30), input({ start: true, stop: true, throttle: 1 }), P, DT);
  assert.equal(s.running, false);
  assert.equal(s.fuel, 30);
});

// The cases from edgeCases.

test("edge-no-free-thrust-on-the-last-drop", () => {
  const s = step(tank(0.1), input({ throttle: 1 }), P, DT);
  assert.ok(s.power < 0.6 * 0.2, `power ${s.power}`);
  assert.equal(s.fuel, 0);
});

test("edge-fuel-never-goes-below-zero", () => {
  const s = step(tank(1), input({ throttle: 1 }), P, 5);
  assert.equal(s.fuel, 0);
  assert.equal(s.burned, 1);
});

test("edge-an-engine-does-not-restart-by-itself", () => {
  let s = run(tank(2), input({ throttle: 1 }), 10);
  assert.equal(phase(s), "dry");
  s = run(s, input({ refuel: 5, throttle: 1 }), 3);
  assert.equal(s.running, false);
  assert.equal(s.power, 0);
});

test("edge-a-pickup-is-only-used-as-far-as-it-fits", () => {
  const s = step(tank(58, { running: false }), input({ refuel: 10 }), P, DT);
  assert.equal(s.accepted, 2);
  assert.equal(s.fuel, 60);
});

test("edge-the-reserve-comes-before-the-engine-dies", () => {
  let s = step(initialState(), input({ start: true, throttle: 1 }), P, DT);
  let t = 0;
  let reserveAt = -1;
  while (s.running) {
    s = step(s, input({ throttle: 1 }), P, DT);
    t += DT;
    if (s.reserve && reserveAt < 0) reserveAt = t;
  }
  assert.ok(reserveAt > 0 && t - reserveAt >= 2, `${t - reserveAt} s of reserve`);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyInput(r: Rng, params: Params): Input {
  return {
    start: chance(r, 0.1),
    stop: chance(r, 0.03),
    throttle: pick(r, [0, 1, real(r, -0.5, 1.5)]),
    refuel: chance(r, 0.05) ? real(r, -params.tankSize, params.tankSize * 1.5) : 0,
  };
}

test("property: fuel stays between zero and the tank size", (t) => {
  forAll(t, 81, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 400; tick++) {
      s = step(s, anyInput(r, params), params, real(r, 1 / 240, 1 / 15));
      assert.ok(s.fuel >= 0 && s.fuel <= params.tankSize, `fuel ${s.fuel}`);
    }
  });
});

test("property: fuel only goes down by burning and only goes up by what was accepted", (t) => {
  forAll(t, 82, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 300; tick++) {
      const before = s;
      const i = anyInput(r, params);
      s = step(s, i, params, real(r, 1 / 240, 1 / 15));
      near(s.fuel, before.fuel + s.accepted - s.burned);
      assert.ok(s.accepted >= 0 && s.burned >= 0);
      if (!before.running && !i.start) assert.equal(s.burned, 0);
    }
  });
});

test("property: power needs fuel and respects the reserve", (t) => {
  forAll(t, 83, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 300; tick++) {
      const before = s;
      s = step(s, anyInput(r, params), params, real(r, 1 / 240, 1 / 15));
      assert.ok(s.power >= 0 && s.power <= 1);
      if (s.power > 0) assert.ok(s.burned > 0);
      if (!s.running && before.fuel === 0 && s.accepted === 0) assert.equal(s.power, 0);
    }
  });
});

/* The diagram in mechanic.json. Moves that stay in the same state are not moves, so only changes are
   compared. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

/** The state changes seen with a scripted run that goes through every situation, then a seeded wander. */
function observe(params: Params, seed: number, dt = 1 / 30): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const script: Input[] = [];
  const hold = (i: Input, seconds: number) => {
    for (let n = 0; n < Math.ceil(seconds / dt); n++) script.push(i);
  };
  const empty = params.tankSize / params.burnRate + 3;
  const level = (share: number) => params.tankSize * share;
  hold(input({ start: true, throttle: 1 }), 0.1);
  hold(input({ throttle: 1 }), empty); // runs, reserve, dry
  hold(input({ refuel: level(0.9) }), dt); // dry to off
  hold(input({ start: true }), dt); // off to run
  hold(input({ stop: true }), dt); // run to off
  hold(input({ start: true, throttle: 1 }), empty); // run, reserve, dry again
  hold(input({ refuel: level(0.02) }), dt); // dry to off, low
  hold(input({ start: true }), dt); // off to reserve
  hold(input({ refuel: level(0.9) }), dt); // reserve to run
  hold(input({ throttle: 1 }), empty * 0.8);
  hold(input({ throttle: 1 }), empty);
  hold(input({ refuel: level(0.03) }), dt);
  hold(input({ start: true }), dt);
  hold(input({ stop: true }), dt); // reserve to off
  hold(input({ refuel: 1e-9 }), dt); // a drop
  hold(input({ start: true, throttle: 1 }), dt); // off to dry in one tick
  hold(input({ refuel: level(1) }), dt);
  for (let n = 0; n < 4000; n++) script.push(anyInput(r, params));

  let s = initialState(params);
  const changes = new Set<string>();
  const seen = new Set([phase(s)]);
  for (const i of script) {
    const before = phase(s);
    s = step(s, i, params, dt);
    const after = phase(s);
    seen.add(after);
    if (after !== before) changes.add(`${before}>${after}`);
  }
  return { changes, seen };
}

test("model-matches-code", () => {
  assert.equal(phase(initialState()), MODEL.states.find((s) => s.start)?.id);
  const listed = new Set(MODEL.moves.map((m) => `${m.from}>${m.to}`));
  const ids = new Set(MODEL.states.map((s) => s.id));
  const cases: { params: Params; dt: number }[] = [{ params: P, dt: 1 / 30 }];
  for (const { name, min, max } of LISTED) for (const value of [min, max]) cases.push({ params: { ...P, [name]: value }, dt: 1 / 30 });
  // A small tank that burns fast, on a slow frame, can jump over the reserve altogether.
  for (let k = 0; k < 20; k++) cases.push({ params: { ...P, tankSize: 10 + k * 0.1, burnRate: 30, reserveFraction: 0.05 }, dt: 1 / 15 });
  const allChanges = new Set<string>();
  const allSeen = new Set<string>();
  cases.forEach(({ params, dt }, i) => {
    const { changes, seen } = observe(params, 700 + i, dt);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
