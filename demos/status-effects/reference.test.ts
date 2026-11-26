import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Kind, type Params, type State, canAct, initialState, phase, speedScale, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const nothing: Input = { apply: [], cleanse: false, damage: 0 };
const apply = (...kinds: Kind[]): Input => ({ ...nothing, apply: kinds });

/** Run `seconds` of nothing, in ticks of `dt`. */
function wait(s: State, seconds: number, params: Params = P, dt = DT): State {
  for (let t = 0; t + dt <= seconds + 1e-9; t += dt) s = step(s, nothing, params, dt);
  return s;
}

/** The total poison damage since `s`, over `seconds`. */
function poisonSince(s: State, seconds: number, params: Params = P, dt = DT): number {
  let total = 0;
  for (let t = 0; t + dt <= seconds + 1e-9; t += dt) {
    s = step(s, nothing, params, dt);
    total += s.dotDamage;
  }
  return total;
}

test("poison-hurts-in-steps-at-a-steady-rhythm", () => {
  let s = step(initialState(), apply("poison"), P, DT);
  assert.equal(s.health, 100);
  s = wait(s, 0.9);
  assert.equal(s.health, 100);
  s = wait(s, 0.2);
  assert.equal(s.health, 97);
});

test("poison-lasts-its-time-and-no-longer", () => {
  const start = step(initialState(), apply("poison"), P, DT);
  const total = poisonSince(start, 10);
  assert.equal(total, P.poisonDamage * Math.floor(P.poisonTime / P.tickInterval));
  assert.equal(wait(start, 10).poisonLeft, 0);
  assert.equal(phase(wait(start, 10)), "clear");
});

test("poison-stacks-up-to-a-limit-and-hurts-more-per-stack", () => {
  let s = step(initialState(), apply("poison"), P, DT);
  for (let i = 0; i < 6; i++) s = step(s, apply("poison"), P, DT);
  assert.equal(s.stacks, P.maxStacks);
  const before = s.health;
  s = wait(s, 1.1);
  assert.equal(before - s.health, P.poisonDamage * P.maxStacks);
});

test("applying-poison-again-resets-its-time-but-not-its-rhythm", () => {
  let s = step(initialState(), apply("poison"), P, DT);
  let steps = 0;
  for (let i = 0; i < 60 * 6; i++) {
    s = step(s, i % 20 === 0 ? apply("poison") : nothing, { ...P, maxStacks: 1 }, DT);
    if (s.dotDamage > 0) steps++;
  }
  assert.ok(steps >= 5, `${steps} steps`);
  assert.ok(s.poisonLeft > P.poisonTime - 0.5);
});

test("poison-cannot-take-health-below-its-floor", () => {
  let s = { ...initialState(), health: 4 };
  s = step(s, apply("poison"), P, DT);
  s = wait(s, 8);
  assert.equal(s.health, P.poisonFloor);
  const hurt = step(s, { ...nothing, damage: 50 }, P, DT);
  assert.equal(hurt.health, 0);
});

test("slow-holds-the-speed-down-for-its-time", () => {
  let s = step(initialState(), apply("slow"), P, DT);
  assert.equal(speedScale(s, P), P.slowFactor);
  s = wait(s, P.slowTime + 0.1);
  assert.equal(speedScale(s, P), 1);
});

test("slow-again-starts-its-time-over-and-does-not-stack", () => {
  let s = step(initialState(), apply("slow"), P, DT);
  s = wait(s, 2);
  s = step(s, apply("slow"), P, DT);
  assert.ok(s.slowLeft > P.slowTime - 0.1);
  assert.equal(speedScale(s, P), P.slowFactor);
});

test("stun-takes-away-all-action-for-its-time", () => {
  let s = step(initialState(), apply("stun"), P, DT);
  assert.equal(canAct(s), false);
  assert.equal(speedScale(s, P), 0);
  s = wait(s, P.stunTime + 0.1);
  assert.equal(canAct(s), true);
});

test("a-stun-does-not-chain-or-extend", () => {
  let s = step(initialState(), apply("stun"), P, DT);
  s = wait(s, 0.5);
  const left = s.stunLeft;
  s = step(s, apply("stun"), P, DT);
  assert.ok(s.stunLeft < left);
});

test("a-new-stun-does-nothing-just-after-one-ends", () => {
  let s = step(initialState(), apply("stun"), P, DT);
  s = wait(s, P.stunTime + 0.05);
  assert.equal(phase(s), "resisting");
  s = step(s, apply("stun"), P, DT);
  assert.equal(canAct(s), true);
  s = wait(s, P.stunImmunity + 0.1);
  assert.equal(phase(s), "clear");
  s = step(s, apply("stun"), P, DT);
  assert.equal(canAct(s), false);
});

test("a-cleanse-takes-off-poison-and-slow-but-not-stun", () => {
  let s = step(initialState(), apply("poison", "slow", "stun"), P, DT);
  s = step(s, { ...nothing, cleanse: true }, P, DT);
  assert.equal(s.poisonLeft, 0);
  assert.equal(s.stacks, 0);
  assert.equal(s.slowLeft, 0);
  assert.ok(s.stunLeft > 0);
});

test("a-cleanse-does-not-stop-an-effect-that-lands-with-it", () => {
  const s = step(initialState(), { apply: ["poison"], cleanse: true, damage: 0 }, P, DT);
  assert.equal(s.stacks, 1);
});

test("a-long-tick-still-counts-every-poison-step", () => {
  let s = step(initialState(), apply("poison"), P, 0.001);
  s = step(s, nothing, P, 2.5);
  assert.equal(s.health, 100 - 2 * P.poisonDamage);
  assert.equal(s.dotDamage, 2 * P.poisonDamage);
});

test("effects-run-side-by-side", () => {
  let s = step(initialState(), apply("poison", "slow"), P, DT);
  assert.equal(phase(s), "afflicted");
  s = wait(s, P.slowTime + 0.2);
  assert.equal(speedScale(s, P), 1);
  assert.equal(phase(s), "afflicted");
  assert.ok(s.poisonLeft > 0);
});

test("an-effect-that-runs-out-this-tick-still-takes-a-new-stack", () => {
  const ending = { ...initialState(), poisonLeft: DT / 2, stacks: 1, tickLeft: 0.5 };
  const s = step(ending, apply("poison"), P, DT);
  assert.equal(s.stacks, 2);
  assert.equal(s.poisonLeft, P.poisonTime - DT);
});

function anyParams(r: () => number): Params {
  return {
    maxHealth: real(r, 20, 500),
    poisonDamage: real(r, 0.5, 20),
    tickInterval: real(r, 0.25, 2),
    poisonTime: real(r, 1, 20),
    maxStacks: int(r, 1, 10),
    poisonFloor: real(r, 0, 10),
    slowFactor: real(r, 0.1, 1),
    slowTime: real(r, 0.5, 15),
    stunTime: real(r, 0.2, 4),
    stunImmunity: real(r, 0.1, 5),
  };
}

function anyInput(r: () => number): Input {
  const apply: Kind[] = [];
  for (const k of ["poison", "slow", "stun"] as const) if (chance(r, 0.02)) apply.push(k);
  return { apply, cleanse: chance(r, 0.005), damage: chance(r, 0.01) ? real(r, 0, 30) : 0 };
}

test("property: health stays in range and poison alone never takes it below the floor", (t) => {
  forAll(t, 501, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < 500; i++) {
      const input = anyInput(r);
      const before = s;
      s = step(s, input, params, real(r, 1 / 240, 1 / 15));
      assert.ok(s.health >= 0 && s.health <= params.maxHealth);
      assert.ok(s.health <= before.health);
      if (input.damage === 0 && before.health >= params.poisonFloor) assert.ok(s.health >= params.poisonFloor - 1e-9);
      assert.ok(s.stacks >= 0 && s.stacks <= params.maxStacks);
      assert.equal(s.stacks > 0, s.poisonLeft > 0);
    }
  });
});

test("property: timers stay inside their limits and a stun never lasts longer than it was set", (t) => {
  forAll(t, 502, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < 500; i++) {
      const before = s;
      s = step(s, anyInput(r), params, real(r, 1 / 240, 1 / 15));
      assert.ok(s.poisonLeft >= 0 && s.poisonLeft <= params.poisonTime);
      assert.ok(s.slowLeft >= 0 && s.slowLeft <= params.slowTime);
      assert.ok(s.stunLeft >= 0 && s.stunLeft <= params.stunTime);
      assert.ok(s.immuneLeft >= 0 && s.immuneLeft <= params.stunImmunity);
      if (before.stunLeft > 0 && s.stunLeft > 0) assert.ok(s.stunLeft < before.stunLeft);
    }
  });
});

test("property: poison does the same damage however the time is cut", (t) => {
  forAll(t, 503, 300, (r) => {
    const params = { ...P, maxHealth: 1e6, poisonFloor: 0, tickInterval: pick(r, [0.5, 1, 2, 0.75]), poisonTime: 6, poisonDamage: real(r, 1, 9) };
    let s = step(initialState(params), apply("poison"), params, 1e-6);
    let total = 0;
    let left = 8;
    while (left > 0) {
      const dt = Math.min(left, real(r, 1 / 240, 0.4));
      s = step(s, nothing, params, dt);
      total += s.dotDamage;
      left -= dt;
    }
    assert.ok(Math.abs(total - params.poisonDamage * Math.floor(6 / params.tickInterval + 1e-6)) < 1e-6, `total ${total}`);
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    const before = phase(s);
    s = step(s, anyInput(r), params, DT);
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
