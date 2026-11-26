import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const TOP = 3;
const world = (over: Partial<Input> = {}): Input => ({ pressed: false, down: false, ground: 0, platform: TOP, ...over });
const air = (y: number, vy: number, over: Partial<State> = {}): State => ({ y, vy, grounded: false, onPlatform: false, dropping: false, ...over });
const onTop: State = { y: TOP, vy: 0, grounded: true, onPlatform: true, dropping: false };

function runUntil(s: State, input: Input, stop: (s: State) => boolean, params: Params = P, dt = DT, max = 2000): State {
  for (let i = 0; i < max && !stop(s); i++) s = step(s, input, params, dt);
  return s;
}

test("jump-up-through-from-below-lands-on-top", () => {
  // From the ground, a jump strong enough to clear the platform passes up through it and comes down onto it.
  const params = { ...P, jumpSpeed: 14 };
  let s = step(initialState(params), world({ pressed: true }), params, DT);
  let rose = false;
  for (let i = 0; i < 600 && !s.grounded; i++) {
    s = step(s, world(), params, DT);
    if (s.y > TOP) rose = true;
  }
  assert.equal(rose, true, "the body went up through the platform");
  assert.equal(s.onPlatform, true);
  assert.equal(s.y, TOP);
});

test("rising-body-passes-through", () => {
  const s = step(air(TOP - 0.05, 8), world(), P, DT);
  assert.equal(s.grounded, false);
  assert.ok(s.y > TOP - 0.05 && s.vy > 0);
});

test("falling-body-lands-on-top", () => {
  const s = step(air(TOP + 0.05, -6), world(), P, DT);
  assert.equal(s.grounded, true);
  assert.equal(s.onPlatform, true);
  assert.equal(s.y, TOP);
  assert.equal(s.vy, 0);
});

test("feet-just-below-the-top-are-not-lifted-onto-it", () => {
  // At the top of a jump the feet stop just under the platform. They must not snap up.
  const s = step(air(TOP - 0.01, 0), world(), P, DT);
  assert.equal(s.grounded, false);
  assert.ok(s.y < TOP);
});

test("down-plus-jump-drops-through", () => {
  const s = step(onTop, world({ pressed: true, down: true }), P, DT);
  assert.equal(phase(s), "dropping");
  assert.ok(s.vy < 0);
  const after = runUntil(s, world({ down: true }), (x) => x.grounded);
  assert.equal(after.onPlatform, false);
  assert.equal(after.y, 0, "it ended on the ground, not on the platform");
});

test("down-without-jump-does-nothing", () => {
  const s = step(onTop, world({ down: true }), P, DT);
  assert.equal(phase(s), "platform");
  assert.equal(s.y, TOP);
});

test("jump-without-down-jumps-normally", () => {
  const s = step(onTop, world({ pressed: true }), P, DT);
  assert.equal(phase(s), "air");
  assert.ok(s.vy > 0);
});

test("down-plus-jump-on-solid-ground-is-a-normal-jump", () => {
  const s = step(initialState(P), world({ pressed: true, down: true }), P, DT);
  assert.equal(phase(s), "air");
  assert.ok(s.vy > 0);
});

test("platform-counts-again-after-the-feet-are-clear", () => {
  let s = step(onTop, world({ pressed: true, down: true }), P, DT);
  s = runUntil(s, world(), (x) => !x.dropping);
  assert.equal(s.dropping, false);
  assert.ok(s.y < TOP - P.dropDepth);
  // From the ground it can be jumped up onto again.
  const params = { ...P, jumpSpeed: 14 };
  let t = step(initialState(params), world({ pressed: true }), params, DT);
  t = runUntil(t, world(), (x) => x.grounded, params);
  assert.equal(t.onPlatform, true);
});

test("fast-fall-does-not-skip-the-platform", () => {
  const params = { ...P, maxFallSpeed: 60 };
  const s = step(air(TOP + 0.5, -60), world(), params, 1 / 30);
  assert.equal(s.onPlatform, true);
  assert.equal(s.y, TOP);
});

test("walking-off-the-side-makes-it-fall", () => {
  const s = step(onTop, world({ platform: null }), P, DT);
  assert.equal(phase(s), "air");
  assert.ok(s.vy < 0);
});

test("edge: feet exactly at the top still land", () => {
  const s = step(air(TOP, -1), world(), P, DT);
  assert.equal(s.onPlatform, true);
});

test("edge: a platform right above the ground ends the drop on the ground", () => {
  const low = 0.2;
  let s: State = { y: low, vy: 0, grounded: true, onPlatform: true, dropping: false };
  s = step(s, world({ platform: low, pressed: true, down: true }), P, DT);
  s = runUntil(s, world({ platform: low }), (x) => x.grounded);
  assert.equal(phase(s), "ground");
  assert.equal(s.dropping, false);
});

test("edge: dropping with a drop speed of zero still gets through", () => {
  const params = { ...P, dropSpeed: 0 };
  let s = step(onTop, world({ pressed: true, down: true }), params, DT);
  s = runUntil(s, world(), (x) => x.grounded, params);
  assert.equal(s.onPlatform, false);
});

test("property: a body above the platform never ends the tick below it unless it dropped", (t) => {
  forAll(t, 71, 500, (r) => {
    const params = { ...P, maxFallSpeed: real(r, 5, 60), gravity: real(r, 5, 120) };
    let s = air(TOP + real(r, 0, 6), real(r, -60, 10));
    for (let i = 0; i < 200; i++) {
      const before = s;
      s = step(s, world({ ground: -1000 }), params, real(r, 1 / 240, 1 / 30));
      if (before.y >= TOP && before.vy <= 0) assert.ok(s.y >= TOP - 1e-9, `fell through: ${before.y} to ${s.y}`);
      if (s.grounded) break;
    }
  });
});

test("property: nothing lands on the platform while rising", (t) => {
  forAll(t, 72, 500, (r) => {
    const before = air(real(r, -5, 8), real(r, 0.01, 30));
    const s = step(before, world(), P, real(r, 1 / 240, 1 / 30));
    assert.equal(s.onPlatform, false);
  });
});

test("property: only down plus jump from the platform starts a drop", (t) => {
  forAll(t, 73, 400, (r) => {
    let s = initialState(P);
    for (let i = 0; i < 300; i++) {
      const input = world({ pressed: chance(r, 0.1), down: chance(r, 0.4), platform: chance(r, 0.9) ? TOP : null });
      const before = s;
      s = step(s, input, P, DT);
      if (s.dropping && !before.dropping) assert.ok(before.onPlatform && input.pressed && input.down);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  // A platform lower than one tick of a drop lands the drop on the floor at once (found by TLC).
  const top = pick(r, [TOP, TOP, 0.2, 0.03]);
  // Half the runs start standing on the platform, since the jump alone cannot always reach it.
  let s: State = seed % 2 === 0 ? { y: top, vy: 0, grounded: true, onPlatform: true, dropping: false } : initialState(params);
  let over = seed % 2 === 0 || chance(r, 0.5);
  let down = false;
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    if (chance(r, 0.02)) over = !over;
    if (chance(r, 0.05)) down = !down;
    const before = phase(s);
    s = step(s, { pressed: chance(r, 0.06), down, ground: 0, platform: over ? top : null }, params, DT);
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
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 3000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
