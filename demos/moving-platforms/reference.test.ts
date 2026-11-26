import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, advance, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const FLOOR = -30;
const idle = (over: Partial<Input> = {}): Input => ({ pressed: false, move: 0, floor: FLOOR, ...over });

function close(actual: number, expected: number, message?: string, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, message ?? `${actual} is not ${expected}`);
}

function run(s: State, input: Input, ticks: number, params: Params = P, dt = DT): State {
  for (let i = 0; i < ticks; i++) s = step(s, input, params, dt);
  return s;
}

/** Runs until the platform is moving. */
function untilMoving(s: State, params: Params = P): State {
  for (let i = 0; i < 1000 && (s.pvx === 0 && s.pvy === 0); i++) s = step(s, idle(), params, DT);
  return s;
}

const flat: Params = { ...P, travelY: 0, pauseTime: 0 };

test("rider-is-carried-with-the-platform", () => {
  let s = untilMoving(initialState(P));
  const offset = s.x - s.px;
  for (let i = 0; i < 120; i++) {
    s = step(s, idle(), P, DT);
    close(s.x - s.px, offset, `slid off by ${s.x - s.px - offset} on tick ${i}`);
    close(s.y, s.py);
  }
  assert.ok(s.px > 1, "the platform really travelled");
});

test("rider-follows-a-platform-going-up-and-down", () => {
  let s = initialState(P);
  for (let i = 0; i < 1200; i++) {
    s = step(s, idle(), P, DT);
    assert.equal(s.onPlatform, true);
    close(s.y, s.py);
  }
});

test("platform-falling-faster-than-gravity-keeps-the-rider-glued", () => {
  const steep: Params = { ...P, travelX: 0, travelY: -8, platformSpeed: 10, pauseTime: 0 };
  let s = initialState(steep);
  for (let i = 0; i < 40; i++) {
    s = step(s, idle(), steep, DT);
    assert.equal(s.onPlatform, true);
    close(s.y, s.py);
  }
  assert.ok(s.py < -1);
});

test("rider-walks-on-the-platform", () => {
  let s = untilMoving(initialState(P));
  const before = s.x - s.px;
  s = step(s, idle({ move: 1 }), P, DT);
  close(s.x - s.px - before, P.walkSpeed * DT);
});

test("jump-keeps-the-platforms-sideways-speed", () => {
  const s0 = untilMoving(initialState(flat), flat);
  const s = step(s0, idle({ pressed: true }), flat, DT);
  assert.equal(s.grounded, false);
  close(s.vx, flat.platformSpeed);
  const later = run(s, idle(), 10, flat);
  assert.equal(later.grounded, false);
  assert.ok(later.px - s0.px > 0.4, "the platform moved on");
  close(later.x - later.px, s0.x - s0.px, "the rider keeps going the platform's way");
});

test("jump-from-a-rising-platform-adds-its-speed", () => {
  const up: Params = { ...P, travelX: 0, travelY: 8, platformSpeed: 4, pauseTime: 0 };
  const s = step(initialState(up), idle({ pressed: true }), up, DT);
  close(s.vy, up.jumpSpeed + up.platformSpeed - up.gravity * DT);
});

test("jump-with-no-inherited-speed-ignores-the-platform", () => {
  const none: Params = { ...flat, inheritScale: 0 };
  const s0 = untilMoving(initialState(none), none);
  const s = step(s0, idle({ pressed: true }), none, DT);
  close(s.vx, 0);
});

test("stepping-off-the-edge-keeps-the-platforms-speed", () => {
  let s = untilMoving(initialState(flat), flat);
  for (let i = 0; i < 200 && s.onPlatform; i++) s = step(s, idle({ move: -1 }), flat, DT);
  assert.equal(s.onPlatform, false);
  assert.equal(s.grounded, false);
  close(s.vx, flat.platformSpeed);
});

test("landing-on-a-moving-platform-carries-the-rider", () => {
  const s0 = untilMoving(initialState(flat), flat);
  let s: State = { ...s0, y: s0.py + 1, x: s0.px, vx: 0, vy: 0, grounded: false, onPlatform: false };
  s = run(s, idle(), 30, flat);
  assert.equal(s.onPlatform, true);
  const offset = s.x - s.px;
  s = run(s, idle(), 30, flat);
  close(s.x - s.px, offset);
});

test("rising-platform-catches-a-falling-rider-in-the-same-tick", () => {
  const up: Params = { ...P, travelX: 0, travelY: 10, platformSpeed: 10, pauseTime: 0 };
  const s0 = initialState(up);
  // Feet 0.1 above the top, falling a little, while the platform rises 0.167 this tick.
  const before: State = { ...s0, y: 0.1, vy: -1, grounded: false, onPlatform: false };
  const s = step(before, idle(), up, DT);
  assert.equal(s.onPlatform, true);
  close(s.y, s.py);
});

test("rider-below-the-platform-passes-through", () => {
  const up: Params = { ...P, travelX: 0, travelY: 10, platformSpeed: 10, pauseTime: 0 };
  const s0 = initialState(up);
  const before: State = { ...s0, y: -0.5, vy: 2, grounded: false, onPlatform: false };
  const s = step(before, idle(), up, DT);
  assert.equal(s.grounded, false);
});

test("platform-waits-at-each-end", () => {
  let s = initialState(P);
  let still = 0;
  let sawEnd = false;
  for (let i = 0; i < 2000; i++) {
    const before = s;
    s = step(s, idle(), P, DT);
    if (s.pvx === 0 && s.pvy === 0) still++;
    else if (before.pvx === 0 && before.pvy === 0) sawEnd = true;
  }
  assert.equal(sawEnd, true);
  // Three waits fit into 2000 ticks (33 s) of travel: the start, the far end, the start again.
  assert.ok(still >= 3 * Math.floor(P.pauseTime / DT) - 3, `waited ${still} ticks`);
});

test("platform-turns-round-at-the-ends", () => {
  let s = initialState(P);
  let farthest = 0;
  for (let i = 0; i < 3000; i++) {
    s = step(s, idle(), P, DT);
    farthest = Math.max(farthest, Math.hypot(s.px, s.py));
    assert.ok(s.px >= -1e-9 && s.px <= P.travelX + 1e-9);
  }
  close(farthest, Math.hypot(P.travelX, P.travelY));
});

test("edge: a long tick does not lose the time at the turn", () => {
  // One big step, and the same time in small ones, end in the same place.
  const big = advance(0, 1, 0, { ...P, pauseTime: 0.5 }, 7.3);
  let s = 0;
  let dir: 1 | -1 = 1;
  let pause = 0;
  for (let i = 0; i < 730; i++) ({ s, dir, pause } = advance(s, dir, pause, { ...P, pauseTime: 0.5 }, 0.01));
  close(big.s, s, undefined, 1e-6);
  assert.equal(big.dir, dir);
});

test("edge: a platform with no path stands still and keeps its rider", () => {
  const rooted: Params = { ...P, travelX: 0, travelY: 0 };
  let s = initialState(rooted);
  s = run(s, idle(), 100, rooted);
  assert.equal(s.onPlatform, true);
  assert.equal(phase(s), "resting");
  assert.equal(s.px, 0);
});

test("property: the platform's place depends on the time, not on how it was cut", (t) => {
  forAll(t, 81, 300, (r) => {
    const params = { ...P, platformSpeed: real(r, 0.5, 10), pauseTime: real(r, 0, 3), travelX: real(r, 0, 20), travelY: real(r, -10, 10) };
    const total = real(r, 0.1, 40);
    const one = advance(0, 1, params.pauseTime, params, total);
    let s = 0;
    let dir: 1 | -1 = 1;
    let pause = params.pauseTime;
    const pieces = Math.floor(real(r, 5, 400));
    for (let i = 0; i < pieces; i++) ({ s, dir, pause } = advance(s, dir, pause, params, total / pieces));
    close(one.s, s, `${one.s} against ${s}`, 1e-6);
  });
});

test("property: a rider on the platform stays on its top while it stays over it", (t) => {
  forAll(t, 82, 200, (r) => {
    const params = { ...P, platformSpeed: real(r, 0.5, 10), travelX: real(r, 0, 20), travelY: real(r, -10, 10), halfWidth: real(r, 1, 4) };
    let s = initialState(params);
    for (let i = 0; i < 300; i++) {
      s = step(s, idle({ move: pick(r, [0, 0, 1, -1]) }), params, real(r, 1 / 240, 1 / 30));
      if (s.onPlatform) {
        close(s.y, s.py, undefined, 1e-9);
        assert.ok(Math.abs(s.x - s.px) <= params.halfWidth + 1e-9);
      } else break;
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
  let move = 0;
  // The path stays clear of the solid floor, so a step off never lands on it in the same tick.
  const floor = Math.min(0, params.travelY) - 2;
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    if (chance(r, 0.03)) move = pick(r, [-1, 0, 0, 1]);
    const before = phase(s);
    s = step(s, { pressed: chance(r, 0.04), move, floor }, params, DT);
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
