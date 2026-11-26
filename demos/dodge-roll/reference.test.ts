import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, covered, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const nothing: Input = { pressed: false, move: 0, hit: false };
const roll = (move = 0): Input => ({ pressed: true, move, hit: false });
const hit: Input = { ...nothing, hit: true };

function close(actual: number, expected: number, message?: string, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, message ?? `${actual} is not ${expected}`);
}

/** Ticks of nothing until the roll is over. */
function finishRoll(s: State, params: Params = P, dt = DT): State {
  for (let i = 0; i < 5000 && (s.phase === "startup" || s.phase === "evading" || s.phase === "recovery"); i++) s = step(s, nothing, params, dt);
  return s;
}

/** A roll that has run for `seconds`, with nothing else going on. */
function rollFor(seconds: number, params: Params = P, dt = DT): State {
  let s = step(initialState(), roll(1), params, dt);
  for (let t = 0; t + dt <= seconds + 1e-9; t += dt) s = step(s, nothing, params, dt);
  return s;
}

test("roll-covers-the-roll-distance", () => {
  const s = finishRoll(step(initialState(), roll(1), P, DT));
  assert.equal(phase(s), "tired");
  close(s.x, P.rollDistance);
});

test("roll-goes-the-way-the-player-pushed", () => {
  assert.ok(finishRoll(step(initialState(), roll(-1), P, DT)).x < 0);
  assert.ok(finishRoll(step(initialState(), roll(1), P, DT)).x > 0);
});

test("roll-with-no-direction-goes-the-way-it-faces", () => {
  let s = step(initialState(), { ...nothing, move: -1 }, P, DT);
  s = step(s, nothing, P, DT);
  s = finishRoll(step(s, roll(0), P, DT));
  close(s.x, -P.rollDistance);
});

test("roll-slows-towards-the-end", () => {
  const half = rollFor(P.rollTime / 2);
  assert.ok(half.x > P.rollDistance * 0.6, "more than half the distance in the first half");
});

test("hit-during-the-protected-window-does-no-harm", () => {
  let s = rollFor(0.2);
  assert.equal(phase(s), "evading");
  s = step(s, hit, P, DT);
  assert.equal(s.hurtCount, 0);
  assert.equal(s.dodgedCount, 1);
  assert.notEqual(phase(s), "hurt");
});

test("hit-before-the-window-hurts", () => {
  const s = step(step(initialState(), roll(1), P, DT), hit, P, DT);
  assert.equal(phase(s), "hurt");
  assert.equal(s.hurtCount, 1);
});

test("hit-after-the-window-hurts", () => {
  let s = rollFor(0.4);
  assert.equal(phase(s), "recovery");
  s = step(s, hit, P, DT);
  assert.equal(phase(s), "hurt");
});

test("hit-while-ready-hurts", () => {
  assert.equal(phase(step(initialState(), hit, P, DT)), "hurt");
});

test("hit-and-press-in-one-tick-is-a-hit", () => {
  const s = step(initialState(), { pressed: true, move: 1, hit: true }, P, DT);
  assert.equal(phase(s), "hurt");
  assert.equal(s.hurtCount, 1);
});

test("hurt-cancels-the-roll", () => {
  const before = step(initialState(), roll(1), P, DT);
  const s = step(before, hit, P, DT);
  assert.equal(phase(s), "hurt");
  assert.equal(s.x, before.x, "no further roll after the hit");
});

test("press-during-a-roll-does-nothing", () => {
  let s = step(initialState(), roll(1), P, DT);
  s = step(s, roll(-1), P, DT);
  assert.equal(s.dir, 1);
  assert.equal(phase(s), "startup");
});

test("press-during-the-cooldown-does-nothing", () => {
  let s = finishRoll(step(initialState(), roll(1), P, DT));
  s = step(s, roll(1), P, DT);
  assert.equal(phase(s), "tired");
});

test("roll-works-again-after-the-cooldown", () => {
  let s = finishRoll(step(initialState(), roll(1), P, DT));
  for (let i = 0; i < 100 && phase(s) !== "ready"; i++) s = step(s, nothing, P, DT);
  assert.equal(phase(s), "ready");
  s = step(s, roll(1), P, DT);
  assert.equal(phase(s), "startup");
});

test("hit-while-hurt-is-not-counted-again", () => {
  let s = step(initialState(), hit, P, DT);
  s = step(s, hit, P, DT);
  assert.equal(s.hurtCount, 1);
});

test("hurt-wears-off", () => {
  let s = step(initialState(), hit, P, DT);
  for (let i = 0; i < 200 && phase(s) === "hurt"; i++) s = step(s, nothing, P, DT);
  assert.equal(phase(s), "ready");
});

test("long-tick-cannot-step-over-the-protected-window", () => {
  // One tick of 0.3 s covers the start, all of the window and some of the recovery.
  let s = step(initialState(), roll(1), P, 0.3);
  s = step(s, hit, P, 0.3);
  assert.equal(s.hurtCount, 0);
  assert.equal(s.dodgedCount, 1);
});

test("roll-distance-does-not-depend-on-frame-rate", () => {
  for (const dt of [1 / 15, 1 / 30, 1 / 60, 1 / 144, 1 / 240]) {
    const s = finishRoll(step(initialState(), roll(1), P, dt), P, dt);
    close(s.x, P.rollDistance, `at ${dt}`);
  }
});

test("edge: the protection ends before the roll does", () => {
  const params = { ...P, protectEnd: 0.9 };
  const s = rollFor(params.rollTime * 0.95, params);
  assert.equal(phase(s), "recovery");
});

test("edge: a hit exactly as the roll ends in recovery still hurts", () => {
  let s = rollFor(0.49);
  s = step(s, hit, P, DT);
  assert.equal(phase(s), "hurt");
});

test("property: the covered share is between nothing and all, and only grows", (t) => {
  forAll(t, 101, 300, (r) => {
    const a = real(r, -0.5, 1.5);
    const b = a + real(r, 0, 1);
    assert.ok(covered(a) >= 0 && covered(b) <= 1);
    assert.ok(covered(b) >= covered(a) - 1e-12);
  });
});

test("property: a hit is taken by the protection exactly when the window overlaps the tick", (t) => {
  forAll(t, 102, 500, (r) => {
    const params = { ...P, rollTime: real(r, 0.2, 1.2), protectStart: real(r, 0.05, 0.4), protectEnd: real(r, 0.5, 0.9) };
    const dt = real(r, 1 / 240, 0.2);
    let s = step(initialState(), roll(1), params, dt);
    for (let i = 0; i < 50 && (s.phase === "startup" || s.phase === "evading" || s.phase === "recovery"); i++) {
      const t0 = s.t;
      const t1 = Math.min(t0 + dt, params.rollTime);
      const protectedNow = t0 < params.protectEnd * params.rollTime && t1 > params.protectStart * params.rollTime;
      const after = step(s, chance(r, 0.5) ? hit : nothing, params, dt);
      if (after.hurtCount > s.hurtCount) assert.equal(protectedNow, false);
      if (after.dodgedCount > s.dodgedCount) assert.equal(protectedNow, true);
      s = after.phase === "hurt" ? after : step(s, nothing, params, dt);
    }
  });
});

test("property: no roll goes farther than its distance", (t) => {
  forAll(t, 103, 300, (r) => {
    const params = { ...P, rollDistance: real(r, 1, 10), rollTime: real(r, 0.2, 1.2) };
    let s = initialState();
    s = step(s, roll(pick(r, [-1, 1])), params, real(r, 1 / 240, 0.2));
    for (let i = 0; i < 400 && s.phase !== "tired"; i++) s = step(s, nothing, params, real(r, 1 / 240, 0.2));
    assert.ok(Math.abs(s.x) <= params.rollDistance + 1e-9);
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState();
  let move = 0;
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    if (chance(r, 0.05)) move = pick(r, [-1, 0, 1]);
    const before = phase(s);
    // Now and then a slow tick, which can step over the window or past the end of the roll.
    const dt = chance(r, 0.02) ? pick(r, [0.4, 0.6, 1.3]) : DT;
    s = step(s, { pressed: chance(r, 0.08), move, hit: chance(r, 0.04) }, params, dt);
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
