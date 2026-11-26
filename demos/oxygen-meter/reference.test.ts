import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

// 0.25 is exact in binary, so the numbers below add up without rounding.
const DT = 0.25;
const under: Input = { submerged: true };
const air: Input = { submerged: false };

/** A state as it would be some time into a dive. */
function diving(oxygen: number, over: Partial<State> = {}): State {
  return { oxygen, underFor: 10, hurtLeft: 1, damage: 0, submerged: true, low: oxygen <= 25, ...over };
}

function run(state: State, input: Input, ticks: number, params: Params = DEFAULT_PARAMS, dt = DT): State {
  let s = state;
  for (let i = 0; i < ticks; i++) s = step(s, input, params, dt);
  return s;
}

test("drains-after-the-grace", () => {
  // 3 s under water, of which the first 0.5 s is grace: 2.5 s of draining at 5 per second.
  assert.equal(run(initialState(), under, 12).oxygen, 87.5);
});

test("quick-dip-costs-nothing", () => {
  let s = run(initialState(), under, 2);
  assert.equal(s.oxygen, 100);
  s = run(s, air, 1);
  s = run(s, under, 2);
  assert.equal(s.oxygen, 100);
});

test("refills-at-the-surface", () => {
  const s = run(diving(40), air, 4);
  assert.equal(s.oxygen, 90);
  assert.equal(s.submerged, false);
});

test("refill-stops-at-full", () => {
  assert.equal(run(diving(90), air, 3).oxygen, 100);
});

test("warning-at-a-quarter", () => {
  assert.equal(step(diving(26), under, DEFAULT_PARAMS, DT).low, true);
  assert.equal(step(diving(30), under, DEFAULT_PARAMS, DT).low, false);
});

test("meter-stops-at-zero", () => {
  const s = step(diving(1), under, DEFAULT_PARAMS, DT);
  assert.equal(s.oxygen, 0);
  assert.equal(phase(s), "drown");
});

test("first-hit-waits-a-full-beat", () => {
  let s = step(diving(1.25), under, DEFAULT_PARAMS, DT);
  assert.equal(s.oxygen, 0);
  assert.equal(s.damage, 0);
  for (let i = 0; i < 3; i++) {
    s = step(s, under, DEFAULT_PARAMS, DT);
    assert.equal(s.damage, 0);
  }
  s = step(s, under, DEFAULT_PARAMS, DT);
  assert.equal(s.damage, 10);
});

test("the-beat-starts-when-the-air-runs-out-at-any-frame-rate", () => {
  // Found by the TLA+ check: the beat started at the end of the tick in which the air ran out, so
  // on a slow frame rate the first hit came almost a whole frame late. All numbers here are exact
  // in binary: the air runs out 0.0625 s into the dive, so the first hit is due at 1.0625 s.
  for (const dt of [0.0625, 0.375]) {
    let s = diving(0.3125);
    let total = 0;
    for (let time = 0; time < 1.125 - 1e-9; time += dt) {
      s = step(s, under, DEFAULT_PARAMS, dt);
      total += s.damage;
    }
    assert.equal(total, 10, `dt ${dt}`);
  }
});

test("drowning-hurts-on-the-beat", () => {
  let s = diving(0);
  let total = 0;
  const hitTicks: number[] = [];
  for (let tick = 1; tick <= 12; tick++) {
    s = step(s, under, DEFAULT_PARAMS, DT);
    total += s.damage;
    if (s.damage > 0) hitTicks.push(tick);
  }
  assert.deepEqual(hitTicks, [4, 8, 12]);
  assert.equal(total, 30);
});

test("surfacing-stops-the-damage", () => {
  const s = step(diving(0, { hurtLeft: 0.25 }), air, DEFAULT_PARAMS, DT);
  assert.equal(s.damage, 0);
  assert.equal(s.oxygen, 12.5);
  assert.equal(s.hurtLeft, 1);
  // Going back down does not hurt at once.
  assert.equal(step(s, under, DEFAULT_PARAMS, DT).damage, 0);
});

test("long-frame-still-hurts-twice", () => {
  const s = step(diving(0), under, DEFAULT_PARAMS, 2.5);
  assert.equal(s.damage, 20);
  assert.equal(s.hurtLeft, 0.5);
});

// The cases from edgeCases.

test("edge-waves-flicker-the-meter", () => {
  let s = initialState();
  for (let i = 0; i < 80; i++) s = step(s, i % 2 === 0 ? under : air, DEFAULT_PARAMS, DT);
  assert.equal(s.oxygen, 100);
  assert.equal(s.damage, 0);
});

test("edge-damage-does-not-depend-on-the-frame-rate", () => {
  for (const dt of [1 / 60, 1 / 15, 0.25, 0.5]) {
    let s = diving(0);
    let total = 0;
    for (let t = 0; t < 4.5 - 1e-9; t += dt) {
      s = step(s, under, DEFAULT_PARAMS, dt);
      total += s.damage;
    }
    assert.equal(total, 40, `dt ${dt}`);
  }
});

test("edge-a-warning-comes-before-drowning", () => {
  let s = initialState();
  let warnedAt = -1;
  let t = 0;
  while (s.oxygen > 0) {
    s = step(s, under, DEFAULT_PARAMS, DT);
    t += DT;
    if (s.low && warnedAt < 0) warnedAt = t;
  }
  // At least four seconds of warning on the default values (25 units at 5 per second is 5 s).
  assert.ok(t - warnedAt >= 4, `warned ${t - warnedAt} s before empty`);
});

test("edge-wading-does-not-drain", () => {
  // Feet in the water but the head in the air counts as the air.
  assert.equal(run(diving(60), air, 8).oxygen, 100);
  assert.equal(run(initialState(), air, 40).oxygen, 100);
});

test("edge-a-smaller-meter-than-the-air-held", () => {
  const small: Params = { ...DEFAULT_PARAMS, maxOxygen: 50 };
  assert.equal(step(diving(100), air, small, DT).oxygen, 50);
  assert.ok(step(diving(100), under, small, DT).oxygen <= 50);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

test("property: the meter stays between zero and full, and moves only the way the head does", (t) => {
  forAll(t, 71, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 400; tick++) {
      const before = s;
      s = step(s, { submerged: chance(r, 0.7) }, params, real(r, 1 / 240, 1 / 15));
      assert.ok(s.oxygen >= 0 && s.oxygen <= params.maxOxygen, `oxygen ${s.oxygen}`);
      if (s.submerged) assert.ok(s.oxygen <= before.oxygen);
      else assert.ok(s.oxygen >= before.oxygen);
    }
  });
});

test("property: damage only comes with an empty meter under water", (t) => {
  forAll(t, 72, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 600; tick++) {
      s = step(s, { submerged: chance(r, 0.85) }, params, real(r, 1 / 240, 1 / 15));
      if (s.damage > 0) {
        assert.equal(s.oxygen, 0);
        assert.equal(s.submerged, true);
        assert.equal(s.damage % params.hurtDamage, 0);
      }
    }
  });
});

test("property: a fully drained player takes the same damage at any frame rate", (t) => {
  forAll(t, 73, 200, (r) => {
    const params = anyParams(r);
    const seconds = params.hurtInterval * 5 + 0.123;
    const totals = [1 / 240, 1 / 60, 1 / 15].map((dt) => {
      let s: State = { oxygen: 0, underFor: 99, hurtLeft: params.hurtInterval, damage: 0, submerged: true, low: true };
      let total = 0;
      for (let time = 0; time < seconds - 1e-9; time += dt) {
        s = step(s, under, params, dt);
        total += s.damage;
      }
      return total / params.hurtDamage;
    });
    for (const hits of totals) assert.ok(Math.abs(hits - 5) <= 1, `hits ${totals.join(", ")}`);
  });
});

/* The diagram in mechanic.json. Moves that stay in the same state are not moves, so only changes are
   compared. */
const MODEL: { states: { id: string }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

/** The state changes seen while a seeded player dives, drowns, surfaces and bobs about. */
function observe(params: Params, seed: number, dt = 1 / 30): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const dive = params.diveGrace + params.maxOxygen / params.drainRate + params.hurtInterval * 3 + 1;
  const script: boolean[] = [];
  const hold = (submerged: boolean, seconds: number) => {
    for (let i = 0; i < Math.ceil(seconds / dt); i++) script.push(submerged);
  };
  // Dive until drowning, come up, dive only until the meter is low, come up, then wander.
  hold(true, dive);
  hold(false, params.maxOxygen / params.refillRate + 1);
  hold(true, params.diveGrace + params.maxOxygen * (1 - params.warnFraction) / params.drainRate + 0.3);
  hold(false, 0.2);
  hold(true, dive);
  hold(true, 1);
  hold(false, 0.1);
  hold(true, dive);
  script.push(false);
  hold(true, 0.6);
  for (let i = 0; i < 6000; i++) script.push(chance(r, i % 400 < 300 ? 0.97 : 0.4));
  let s = initialState(params);
  const changes = new Set<string>();
  const seen = new Set([phase(s)]);
  for (const submerged of script) {
    const before = phase(s);
    s = step(s, { submerged }, params, dt);
    const after = phase(s);
    seen.add(after);
    if (after !== before) changes.add(`${before}>${after}`);
  }
  return { changes, seen };
}

test("model-matches-code", () => {
  assert.equal(phase(initialState()), MODEL.states.find((s) => (s as { start?: boolean }).start)?.id);
  const listed = new Set(MODEL.moves.map((m) => `${m.from}>${m.to}`));
  const ids = new Set(MODEL.states.map((s) => s.id));
  const cases: Params[] = [DEFAULT_PARAMS];
  for (const { name, min, max } of LISTED) for (const value of [min, max]) cases.push({ ...DEFAULT_PARAMS, [name]: value });
  // A small, fast-draining meter on a slow frame can skip the warning altogether.
  // No grace, and a breath of one tick that is exactly what one tick of diving takes back.
  cases.push({ ...DEFAULT_PARAMS, diveGrace: 0, refillRate: 5 });
  const fast = { ...DEFAULT_PARAMS, drainRate: 20, warnFraction: 0.1 };
  const slow = new Set<Params>();
  for (let k = 0; k < 20; k++) {
    const p = { ...fast, maxOxygen: 10 + k * 0.1 };
    slow.add(p);
    cases.push(p);
  }
  const allChanges = new Set<string>();
  const allSeen = new Set<string>();
  cases.forEach((params, i) => {
    const { changes, seen } = observe(params, 900 + i, slow.has(params) ? 1 / 15 : 1 / 30);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
