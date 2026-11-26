import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, damageFor, initialState, moveScale, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const nothing: Input = { pressed: false, held: false, hit: false };
const press: Input = { pressed: true, held: true, hit: false };
const hold: Input = { pressed: false, held: true, hit: false };
const release: Input = nothing;
const hit: Input = { pressed: false, held: true, hit: true };

function close(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);
}

/** Press, then hold for `seconds`, in ticks of `dt`. */
function chargedFor(seconds: number, params: Params = P, dt = DT): State {
  let s = step(initialState(), press, params, dt);
  for (let t = 0; t + dt <= seconds + 1e-9; t += dt) s = step(s, hold, params, dt);
  return s;
}

test("a-tap-is-an-ordinary-attack", () => {
  const s = step(chargedFor(0.1), release, P, DT);
  assert.equal(s.damage, P.baseDamage);
  assert.equal(s.phase, "recovery");
});

test("a-longer-hold-hits-harder-in-a-straight-line", () => {
  const half = step(chargedFor(0.6), release, P, DT);
  close(half.damage, 25, 1e-6);
  const third = step(chargedFor(0.4), release, P, DT);
  close(third.damage, 20, 1e-6);
});

test("a-full-charge-is-the-most-and-holding-on-adds-nothing", () => {
  const full = step(chargedFor(P.chargeTime), release, P, DT);
  close(full.damage, P.baseDamage * P.maxMultiplier, 1e-6);
  assert.equal(chargedFor(P.chargeTime).phase, "full");
  const long = step(chargedFor(5), release, P, DT);
  assert.equal(long.damage, full.damage);
});

test("charging-slows-the-character", () => {
  assert.equal(moveScale(initialState(), P), 1);
  assert.equal(moveScale(chargedFor(0.5), P), P.moveShare);
  assert.equal(moveScale(chargedFor(2), P), P.moveShare);
});

test("a-hit-breaks-the-charge", () => {
  const s = step(chargedFor(0.9), hit, P, DT);
  assert.equal(s.phase, "staggered");
  assert.equal(s.damage, 0);
  assert.equal(s.charge, 0);
  let n = 0;
  let t = s;
  while (t.phase === "staggered") {
    t = step(t, nothing, P, DT);
    n++;
  }
  assert.ok(Math.abs(n * DT - P.staggerTime) < 2 * DT, `${n} ticks`);
});

test("a-hit-and-a-release-in-one-tick-are-a-hit", () => {
  const s = step(chargedFor(1), { pressed: false, held: false, hit: true }, P, DT);
  assert.equal(s.phase, "staggered");
  assert.equal(s.damage, 0);
});

test("holding-through-the-recovery-does-not-start-a-new-charge", () => {
  let s = step(chargedFor(0.1), release, P, DT);
  for (let i = 0; i < 120; i++) s = step(s, hold, P, DT);
  assert.equal(s.phase, "ready");
  assert.equal(s.charge, 0);
  s = step(s, press, P, DT);
  assert.equal(s.phase, "charging");
});

test("a-press-during-recovery-or-stagger-is-ignored", () => {
  const recovering = step(chargedFor(0.5), release, P, DT);
  assert.equal(step(recovering, press, P, DT).phase, "recovery");
  const staggered = step(chargedFor(0.5), hit, P, DT);
  assert.equal(step(staggered, press, P, DT).phase, "staggered");
});

test("the-hit-does-not-depend-on-the-tick-length", () => {
  const fine = step(chargedFor(0.6, P, 1 / 120), release, P, 1 / 120);
  const coarse = step(chargedFor(0.6, P, 1 / 10), release, P, 1 / 10);
  close(fine.damage, coarse.damage, 0.5);
});

test("a-tap-recovers-faster-than-a-charged-hit", () => {
  const count = (s: State) => {
    let n = 0;
    while (s.phase === "recovery") {
      s = step(s, nothing, P, DT);
      n++;
    }
    return n;
  };
  const tap = count(step(chargedFor(0.1), release, P, DT));
  const charged = count(step(chargedFor(1), release, P, DT));
  assert.ok(tap < charged);
});

test("a-hit-while-ready-does-nothing-to-the-attack", () => {
  assert.equal(step(initialState(), { ...nothing, hit: true }, P, DT).phase, "ready");
});

function anyParams(r: () => number): Params {
  const chargeTime = real(r, 0.8, 4);
  return {
    chargeTime,
    tapTime: real(r, 0.05, 0.6),
    baseDamage: real(r, 1, 100),
    maxMultiplier: real(r, 1.5, 10),
    recoveryTime: real(r, 0.05, 1.5),
    tapRecovery: real(r, 0.05, 1),
    staggerTime: real(r, 0.1, 1.5),
    moveShare: real(r, 0, 1),
  };
}

function anyInput(r: () => number, held: { on: boolean }): Input {
  const was = held.on;
  if (chance(r, 0.04)) held.on = !held.on;
  return { pressed: held.on && !was, held: held.on, hit: chance(r, 0.03) };
}

test("property: damage never drops below a tap or rises above a full charge", (t) => {
  forAll(t, 301, 500, (r) => {
    const params = anyParams(r);
    for (let i = 0; i < 30; i++) {
      const d = damageFor(real(r, 0, params.chargeTime * 2), params);
      assert.ok(d >= params.baseDamage - 1e-9 && d <= params.baseDamage * params.maxMultiplier + 1e-9, `damage ${d}`);
    }
  });
});

test("property: more charge never hits softer", (t) => {
  forAll(t, 302, 500, (r) => {
    const params = anyParams(r);
    const a = real(r, params.tapTime, params.chargeTime * 1.5);
    const b = real(r, a, params.chargeTime * 1.5);
    assert.ok(damageFor(b, params) >= damageFor(a, params) - 1e-9);
  });
});

test("property: a strike comes only from a release, and the charge stays within its limit", (t) => {
  forAll(t, 303, 400, (r) => {
    const params = anyParams(r);
    const held = { on: false };
    let s = initialState();
    for (let i = 0; i < 400; i++) {
      const before = s;
      const input = anyInput(r, held);
      s = step(s, input, params, real(r, 1 / 240, 1 / 15));
      if (s.damage > 0) {
        assert.ok(before.phase === "charging" || before.phase === "full");
        assert.equal(input.held, false);
        assert.equal(input.hit, false);
      }
      assert.ok(s.charge >= 0 && s.charge <= params.chargeTime + 1e-9);
      if (before.phase === "staggered" || before.phase === "recovery") assert.equal(s.damage, 0);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  const held = { on: false };
  let s = initialState();
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    if (chance(r, 0.01)) held.on = chance(r, 0.5);
    const was = held.on;
    if (chance(r, 0.015)) held.on = !held.on;
    const before = phase(s);
    s = step(s, { pressed: held.on && !was, held: held.on, hit: chance(r, 0.01) }, params, DT);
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
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 6000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
