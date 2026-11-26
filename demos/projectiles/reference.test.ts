import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, type Target, groundTime, initialState, phase, step, sweep } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const STRAIGHT: Params = { ...P, gravity: 0 };
const fire = (angle: number, targets: Target[] = []): Input => ({ fire: angle, targets });
const look = (targets: Target[] = []): Input => ({ fire: null, targets });
const at = (id: number, x: number, y = 1.5, r = 0.5): Target => ({ id, x, y, r });

function close(actual: number, expected: number, message?: string, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, message ?? `${actual} is not ${expected}`);
}

/** Fires at `angle` and flies until the shot ends. */
function flight(params: Params, angle: number, targets: Target[] = [], dt = DT, from = initialState()): State {
  let s = step(from, fire(angle), params, dt);
  for (let i = 0; i < 20000 && phase(s) === "flying"; i++) s = step(s, look(targets), params, dt);
  return s;
}

test("fire-launches-at-the-set-speed", () => {
  const level = step(initialState(), fire(0), P, DT);
  assert.equal(phase(level), "flying");
  close(level.vx, P.speed);
  close(level.vy, 0);
  assert.equal(level.x, 0, "firing only launches: the shot moves on the next tick");
  const up = step(initialState(), fire(Math.PI / 2), P, DT);
  close(up.vx, 0);
  close(up.vy, P.speed);
  const slanted = step(initialState(), fire(Math.PI / 6), P, DT);
  close(Math.hypot(slanted.vx, slanted.vy), P.speed);
});

test("fire-in-the-air-does-nothing", () => {
  let s = step(initialState(), fire(0), P, DT);
  s = step(s, look(), P, DT);
  const again = step(s, fire(1), P, DT);
  assert.equal(again.vx, s.vx);
  assert.ok(again.x > s.x);
  assert.equal(phase(again), "flying");
});

test("arc-does-not-depend-on-frame-rate", () => {
  const angle = 0.6;
  const params = { ...P, lifetime: 10 };
  const vy = P.speed * Math.sin(angle);
  const expected = P.speed * Math.cos(angle) * groundTime(1.5, vy, P.gravity);
  for (const dt of [1 / 15, 1 / 30, 1 / 60, 1 / 144, 1 / 240]) {
    const s = flight(params, angle, [], dt);
    assert.equal(phase(s), "landed", `at ${dt}`);
    close(s.x, expected, `at ${dt}`);
    assert.equal(s.y, 0);
  }
});

test("first-target-on-the-path-is-hit", () => {
  const s = flight(STRAIGHT, 0, [at(1, 10), at(2, 5)]);
  assert.equal(phase(s), "spent");
  assert.deepEqual(s.hits, [2]);
  close(s.x, 5 - 0.5 - P.radius, "stops where it touched", 1e-9);
});

test("fast-shot-does-not-skip-a-thin-target", () => {
  const params = { ...STRAIGHT, speed: 80, radius: 0.02 };
  const s = flight(params, 0, [at(1, 10, 1.5, 0.1)], 1 / 15);
  assert.equal(phase(s), "spent");
  assert.deepEqual(s.hits, [1]);
});

test("target-off-the-path-is-missed", () => {
  const s = flight(STRAIGHT, 0, [at(1, 10, 3.5)]);
  assert.equal(phase(s), "fizzled");
  assert.deepEqual(s.hits, []);
});

test("point-blank-target-is-hit", () => {
  let s = step(initialState(), fire(0), STRAIGHT, DT);
  s = step(s, look([at(1, 0.1, 1.5, 0.5)]), STRAIGHT, DT);
  assert.equal(phase(s), "spent");
  assert.deepEqual(s.hits, [1]);
  assert.equal(s.x, 0);
});

test("pierce-passes-through-targets", () => {
  const params = { ...STRAIGHT, pierce: 2 };
  const s = flight(params, 0, [at(4, 20), at(1, 5), at(3, 15), at(2, 10)]);
  assert.equal(phase(s), "spent");
  assert.deepEqual(s.hits, [1, 2, 3], "in the order along the path, and spent at the third");
});

test("same-target-is-never-hit-twice", () => {
  const params = { ...STRAIGHT, pierce: 3 };
  const s = flight(params, 0, [at(1, 10, 1.5, 3)]);
  assert.deepEqual(s.hits, [1]);
  assert.equal(phase(s), "fizzled");
});

test("shot-lands-on-the-ground", () => {
  const s = flight(P, 0);
  assert.equal(phase(s), "landed");
  assert.equal(s.y, 0);
  close(s.x, P.speed * Math.sqrt((2 * 1.5) / P.gravity));
});

test("shot-fizzles-when-time-is-up", () => {
  for (const dt of [1 / 15, 1 / 60, 1 / 240]) {
    const s = flight(STRAIGHT, 0, [], dt);
    assert.equal(phase(s), "fizzled", `at ${dt}`);
    close(s.age, STRAIGHT.lifetime, `at ${dt}`);
    close(s.x, STRAIGHT.speed * STRAIGHT.lifetime, `at ${dt}`);
  }
});

test("hit-beats-the-end-of-time-in-the-same-tick", () => {
  const near = flight(STRAIGHT, 0, [at(1, 39.9)], 0.5);
  assert.equal(phase(near), "spent");
  const beyond = flight(STRAIGHT, 0, [at(1, 41)], 0.5);
  assert.equal(phase(beyond), "fizzled");
});

test("hit-beats-the-ground-in-the-same-tick", () => {
  const vx = P.speed;
  const fall = Math.sqrt((2 * 1.5) / P.gravity);
  const t = fall - 0.05;
  const target = at(1, vx * t, 1.5 - 0.5 * P.gravity * t * t, 0.05);
  const s = flight(P, 0, [target], 0.3);
  assert.equal(phase(s), "spent");
  assert.deepEqual(s.hits, [1]);
  assert.equal(phase(flight(P, 0, [], 0.3)), "landed");
});

test("bad-aim-or-target-is-ignored", () => {
  for (const aim of [Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(phase(step(initialState(), fire(aim), P, DT)), "ready");
  const broken = [at(1, Number.NaN), at(2, 10, Number.NaN), at(3, 10, 1.5, -1), at(4, 10, 1.5, Number.NaN)];
  const s = flight(STRAIGHT, 0, broken);
  assert.deepEqual(s.hits, []);
  assert.equal(phase(s), "fizzled");
});

test("ended-shot-stays-ended", () => {
  for (const ended of [flight(STRAIGHT, 0, [at(1, 5)]), flight(P, 0), flight(STRAIGHT, 0)]) {
    const s = step(ended, fire(1), P, DT);
    assert.equal(phase(s), phase(ended));
    assert.equal(s.x, ended.x);
    assert.deepEqual(s.lastHits, []);
    assert.equal(phase(step(ended, look([at(9, ended.x, ended.y)]), P, DT)), phase(ended));
  }
});

test("edge: a shot fired from the ground lands at once", () => {
  const s = flight(P, 1, [], DT, initialState({ x: 0, y: 0 }));
  assert.equal(phase(s), "landed");
  assert.equal(s.x, 0);
});

test("edge: a straight shot never lands, only fizzles", () => {
  assert.equal(groundTime(1.5, 0, 0), Number.POSITIVE_INFINITY);
  assert.equal(groundTime(1.5, -3, 0), 0.5);
  assert.equal(phase(flight(STRAIGHT, 0.5)), "fizzled");
});

test("edge: a target on the ground is hit by a shot that lands on it", () => {
  const s = flight(P, 0, [{ id: 1, x: 10.9, y: 0, r: 0.3 }]);
  assert.equal(phase(s), "spent");
});

test("edge: two targets touched in one tick are hit nearest first", () => {
  const params = { ...STRAIGHT, pierce: 1 };
  const s = flight(params, 0, [at(2, 12), at(1, 9)], 1);
  assert.deepEqual(s.hits, [1, 2]);
  assert.deepEqual(s.lastHits, [1, 2]);
});

test("edge: sweep finds a circle only when the path reaches it", () => {
  assert.equal(sweep(0, 0, 10, 0, 5, 0, 1), 0.4);
  assert.equal(sweep(0, 0, 3, 0, 5, 0, 1), null);
  assert.equal(sweep(0, 0, -10, 0, 5, 0, 1), null, "behind the shot");
  assert.equal(sweep(0, 0, 0, 0, 5, 0, 1), null, "no movement");
});

test("property: fast or slow, a thin target on a straight path is always hit", (t) => {
  forAll(t, 501, 500, (r) => {
    const speed = real(r, 4, 80);
    const params: Params = { speed, gravity: 0, lifetime: 2, pierce: 0, radius: real(r, 0.02, 0.3) };
    const angle = real(r, 0, 1.3);
    const distance = real(r, 0.2, speed * 2 - 0.5);
    const target = at(1, distance * Math.cos(angle), 1.5 + distance * Math.sin(angle), real(r, 0, 0.2));
    const s = flight(params, angle, [target], real(r, 1 / 240, 1 / 15));
    assert.deepEqual(s.hits, [1], `speed ${speed}, distance ${distance}`);
  });
});

test("property: no target is hit twice, and no shot hits more than it can pass", (t) => {
  forAll(t, 502, 300, (r) => {
    const params: Params = { speed: real(r, 4, 80), gravity: real(r, 0, 30), lifetime: real(r, 0.2, 5), pierce: int(r, 0, 5), radius: real(r, 0.02, 1) };
    const targets = Array.from({ length: int(r, 0, 8) }, (_, id) => at(id, real(r, 0, 40), real(r, 0, 5), real(r, 0.1, 2)));
    const s = flight(params, real(r, -0.3, 1.4), targets, real(r, 1 / 240, 1 / 15));
    assert.equal(new Set(s.hits).size, s.hits.length);
    assert.ok(s.hits.length <= params.pierce + 1);
    if (phase(s) === "spent") assert.equal(s.hits.length, params.pierce + 1);
    else assert.ok(s.hits.length <= params.pierce);
  });
});

test("property: where a shot lands does not depend on how the frames are cut", (t) => {
  forAll(t, 503, 300, (r) => {
    const params: Params = { ...P, speed: real(r, 4, 40), gravity: real(r, 5, 60), lifetime: 100 };
    const angle = real(r, -0.2, 1.4);
    const a = flight(params, angle, [], real(r, 1 / 240, 1 / 15));
    const b = flight(params, angle, [], real(r, 1 / 240, 1 / 15));
    assert.equal(phase(a), "landed");
    close(a.x, b.x, `${a.x} against ${b.x}`, 1e-7);
  });
});

test("property: a shot in the air is above the ground and inside its time", (t) => {
  forAll(t, 504, 300, (r) => {
    const params: Params = { speed: real(r, 4, 80), gravity: real(r, 0, 60), lifetime: real(r, 0.2, 10), pierce: int(r, 0, 5), radius: 0.15 };
    let s = step(initialState(), fire(real(r, -0.5, 1.5)), params, DT);
    for (let i = 0; i < 600 && phase(s) === "flying"; i++) {
      s = step(s, look(), params, real(r, 1 / 240, 1 / 15));
      if (phase(s) === "flying") assert.ok(s.y > 0 && s.age < params.lifetime);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

/** The same few targets for a stretch of ticks, so that a shot can meet them. */
function targetsFor(tick: number): Target[] {
  const local = seeded(Math.floor(tick / 120));
  if (local() < 0.4) return [];
  return Array.from({ length: 3 }, (_, id) => at(id, real(local, 2, 30), real(local, 0, 4), real(local, 0.2, 1)));
}

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState();
  let angle = 0;
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    if (phase(s) === "ready") angle = real(r, -0.2, 1.4);
    const before = phase(s);
    s = step(s, { fire: chance(r, 0.2) ? angle : null, targets: targetsFor(i + seed) }, params, pick(r, [DT, 1 / 30, 1 / 120]));
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
    // A new shot, now and then.
    if (after !== "ready" && after !== "flying" && chance(r, 0.5)) s = initialState();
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
