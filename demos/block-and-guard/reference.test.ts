import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const idle: Input = { held: false, hit: 0, front: true };
const hold: Input = { held: true, hit: 0, front: true };
const hitFront = (size: number, held = true): Input => ({ held, hit: size, front: true });

function close(actual: number, expected: number, message?: string, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, message ?? `${actual} is not ${expected}`);
}

/** Holds the guard until it is fully up (past the parry window). */
function guarding(params: Params = P, meter = params.guardMeter): State {
  let s = step(initialState(params), hold, params, DT);
  for (let i = 0; i < 200 && phase(s) !== "guard"; i++) s = step(s, hold, params, DT);
  return { ...s, meter };
}

/** A guard that has just been broken and is held. */
function broken(params: Params = P): State {
  return step(guarding(params, 5), hitFront(20), params, DT);
}

test("guard-takes-the-reduced-damage", () => {
  const s = step(guarding(), hitFront(20), P, DT);
  close(s.damage, 4);
  close(s.meter, P.guardMeter - 20);
  assert.equal(phase(s), "guard");
  assert.equal(s.blockedCount, 1);
});

test("hit-from-behind-ignores-guard", () => {
  const s = step(guarding(), { held: true, hit: 20, front: false }, P, DT);
  assert.equal(s.damage, 20);
  assert.equal(s.meter, P.guardMeter);
  assert.equal(s.blockedCount, 0);
});

test("parry-takes-no-damage", () => {
  const up = step(initialState(), hold, P, DT);
  assert.equal(phase(up), "parry");
  const s = step(up, hitFront(40), P, DT);
  assert.equal(s.damage, 0);
  assert.equal(s.meter, P.guardMeter);
  assert.equal(s.parriedCount, 1);
});

test("parry-window-ends", () => {
  let s = step(initialState(), hold, P, DT);
  let ticks = 0;
  while (phase(s) === "parry") {
    s = step(s, hold, P, DT);
    ticks += 1;
  }
  assert.equal(phase(s), "guard");
  close(ticks * DT, P.parryWindow, "the window lasts about parryWindow", DT);
  const hit = step(s, hitFront(20), P, DT);
  assert.equal(hit.parriedCount, 0);
  close(hit.damage, 4);
});

test("hit-before-guard-goes-up-hurts-in-full", () => {
  const s = step(initialState(), hitFront(20), P, DT);
  assert.equal(s.damage, 20);
  assert.equal(phase(s), "parry", "the guard goes up, but after the hit");
  assert.equal(s.parriedCount, 0);
});

test("short-meter-breaks-the-guard", () => {
  const s = step(guarding(P, 10), hitFront(20), P, DT);
  assert.equal(s.damage, 20, "the hit goes through in full, not reduced");
  assert.equal(phase(s), "broken");
  assert.equal(s.meter, 0);
  assert.equal(s.brokenCount, 1);
});

test("meter-that-exactly-pays-does-not-break", () => {
  const s = step(guarding(P, 20), hitFront(20), P, DT);
  assert.equal(phase(s), "guard");
  assert.equal(s.meter, 0);
  assert.equal(step(s, hitFront(1), P, DT).brokenCount, 1);
});

test("broken-guard-takes-full-hits-and-cannot-guard", () => {
  let s = broken();
  s = step(s, hitFront(20), P, DT);
  assert.equal(s.damage, 20);
  assert.equal(phase(s), "broken");
  assert.equal(s.brokenCount, 1, "a hit while broken does not break it again");
});

test("holding-through-the-break-needs-a-new-press", () => {
  let s = broken();
  for (let i = 0; i < 500 && phase(s) === "broken"; i++) s = step(s, hold, P, DT);
  assert.equal(phase(s), "open");
  for (let i = 0; i < 30; i++) s = step(s, hold, P, DT);
  assert.equal(phase(s), "open", "still holding, still no guard");
  s = step(s, idle, P, DT);
  s = step(s, hold, P, DT);
  assert.equal(phase(s), "parry");
});

test("release-then-press-waits-for-the-delay", () => {
  let s = guarding();
  s = step(s, idle, P, DT);
  assert.equal(phase(s), "lowering");
  let waited = 0;
  while (phase(s) !== "parry") {
    s = step(s, hold, P, DT);
    waited += DT;
    assert.ok(waited < 5);
  }
  assert.ok(waited >= P.lowerTime - DT, `waited ${waited}`);
});

test("meter-refills-when-not-guarding", () => {
  let s = { ...initialState(), meter: 10 };
  for (let i = 0; i < 60; i++) s = step(s, idle, P, DT);
  close(s.meter, 10 + P.meterRegen, "one second of rest", 1e-6);
  for (let i = 0; i < 600; i++) s = step(s, idle, P, DT);
  assert.equal(s.meter, P.guardMeter);
});

test("zero-or-bad-hit-does-nothing", () => {
  for (const size of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const s = step(guarding(), hitFront(size), P, DT);
    assert.equal(s.damage, 0);
    assert.equal(s.meter, P.guardMeter);
    assert.equal(s.blockedCount, 0);
  }
});

test("edge: a hit and the release in the same tick still counts as guarded", () => {
  const s = step(guarding(), hitFront(20, false), P, DT);
  close(s.damage, 4);
  assert.equal(phase(s), "lowering");
});

test("edge: a hit that breaks the guard while the button is let go", () => {
  const s = step(guarding(P, 5), hitFront(20, false), P, DT);
  assert.equal(phase(s), "broken");
  assert.equal(s.damage, 20);
});

test("edge: a hit while the guard is lowering is not guarded", () => {
  const s = step(step(guarding(), idle, P, DT), hitFront(20, false), P, DT);
  assert.equal(phase(s), "lowering");
  assert.equal(s.damage, 20);
});

test("edge: tapping the button fast never opens two parry windows closer than the delay", () => {
  let s = initialState();
  let lastOpened = -Infinity;
  let now = 0;
  let parries = 0;
  for (let i = 0; i < 600; i++) {
    const before = phase(s);
    s = step(s, { held: i % 6 < 3, hit: 0, front: true }, P, DT);
    now += DT;
    if (before !== "parry" && phase(s) === "parry") {
      parries += 1;
      if (parries > 1) assert.ok(now - lastOpened >= P.lowerTime - 1e-9, `${now - lastOpened}`);
      lastOpened = now;
    }
  }
  assert.ok(parries > 3);
});

test("edge: a hit while the guard is up at full reduction costs only meter", () => {
  const params = { ...P, guardReduction: 1 };
  const s = step(guarding(params), hitFront(20), params, DT);
  assert.equal(s.damage, 0);
  close(s.meter, params.guardMeter - 20);
});

test("edge: a very short parry window still lasts for one tick", () => {
  const params = { ...P, parryWindow: 0.05 };
  let s = step(initialState(params), hold, params, 0.2);
  assert.equal(phase(s), "parry");
  s = step(s, hitFront(30), params, 0.2);
  assert.equal(s.parriedCount, 1);
  assert.equal(phase(s), "guard");
});

test("property: a hit never does more than it is worth and never less than nothing", (t) => {
  forAll(t, 201, 400, (r) => {
    let s = initialState();
    for (let i = 0; i < 300; i++) {
      const size = chance(r, 0.3) ? real(r, 0, 80) : 0;
      s = step(s, { held: chance(r, 0.7), hit: size, front: chance(r, 0.8) }, P, real(r, 1 / 240, 1 / 15));
      assert.ok(s.damage >= 0 && s.damage <= size + 1e-9, `${s.damage} of ${size}`);
    }
  });
});

test("property: the meter stays between empty and full", (t) => {
  forAll(t, 202, 400, (r) => {
    let s = initialState();
    for (let i = 0; i < 300; i++) {
      s = step(s, { held: chance(r, 0.7), hit: chance(r, 0.3) ? real(r, 0, 80) : 0, front: chance(r, 0.8) }, P, real(r, 1 / 240, 1 / 15));
      assert.ok(s.meter >= 0 && s.meter <= P.guardMeter, `${s.meter}`);
    }
  });
});

test("property: the guard breaks only when the meter could not pay", (t) => {
  forAll(t, 203, 400, (r) => {
    let s = initialState();
    for (let i = 0; i < 300; i++) {
      const before = s;
      const input = { held: chance(r, 0.7), hit: chance(r, 0.3) ? real(r, 0.1, 80) : 0, front: chance(r, 0.8) };
      s = step(s, input, P, DT);
      if (s.brokenCount > before.brokenCount) {
        assert.equal(before.phase, "guard");
        assert.ok(input.front && before.meter < input.hit);
        assert.equal(s.damage, input.hit);
      }
    }
  });
});

test("property: a hit from behind always goes through in full", (t) => {
  forAll(t, 204, 400, (r) => {
    let s = initialState();
    for (let i = 0; i < 200; i++) {
      const size = chance(r, 0.3) ? real(r, 0.1, 80) : 0;
      const before = s;
      s = step(s, { held: chance(r, 0.7), hit: size, front: false }, P, DT);
      assert.equal(s.damage, size);
      assert.equal(s.blockedCount + s.parriedCount, before.blockedCount + before.parriedCount);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  let held = false;
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    if (chance(r, 0.04)) held = !held;
    const before = phase(s);
    s = step(s, { held, hit: chance(r, 0.05) ? real(r, 5, 30) : 0, front: chance(r, 0.8) }, params, DT);
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
  }
}

test("model-matches-code", () => {
  const specs = mechanic.spec.parameters as { name: keyof Params; min: number; max: number }[];
  const variants: Params[] = [P];
  for (const p of specs) for (const v of [p.min, p.max]) variants.push({ ...P, [p.name]: v });
  const moves = new Set<string>();
  const visited = new Set<string>();
  variants.forEach((params, n) => {
    const here = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 4000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
