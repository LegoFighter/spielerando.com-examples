import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, requested, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const ALL = [true, true, true];
const input = (over: Partial<Input> = {}): Input => ({ attack: false, select: null, cycle: 0, owned: ALL, ...over });

/** Ticks of nothing until the weapon is ready or hands are empty, counting them. */
function settle(s: State, params: Params = P, owned = ALL): { s: State; ticks: number } {
  let ticks = 0;
  while ((s.phase === "lowering" || s.phase === "raising") && ticks < 5000) {
    s = step(s, input({ owned }), params, DT);
    ticks++;
  }
  return { s, ticks };
}

test("switching-takes-time-and-the-new-weapon-is-then-in-hand", () => {
  const first = step(initialState(), input({ select: 2 }), P, DT);
  assert.equal(first.phase, "lowering");
  const { s, ticks } = settle(first);
  assert.equal(s.phase, "ready");
  assert.equal(s.current, 2);
  assert.ok(Math.abs((ticks + 1) * DT - (P.lowerTime + P.raiseTime)) < 3 * DT, `${ticks} ticks`);
});

test("no-attack-while-switching", () => {
  let s = step(initialState(), input({ select: 1 }), P, DT);
  while (s.phase !== "ready") {
    s = step(s, input({ attack: true }), P, DT);
    assert.equal(s.attacked, false);
  }
});

test("an-attack-starts-the-weapons-own-wait", () => {
  let s = step(initialState(), input({ attack: true }), P, DT);
  assert.equal(s.attacked, true);
  s = step(s, input({ attack: true }), P, DT);
  assert.equal(s.attacked, false);
  for (let t = 0; t < P.attackTime; t += DT) s = step(s, input(), P, DT);
  s = step(s, input({ attack: true }), P, DT);
  assert.equal(s.attacked, true);
});

test("switching-away-and-back-does-not-skip-the-wait", () => {
  const params = { ...P, attackTime: 3 };
  let s = step(initialState(params), input({ attack: true }), params, DT);
  s = settle(step(s, input({ select: 1 }), params, DT), params).s;
  s = settle(step(s, input({ select: 0 }), params, DT), params).s;
  assert.equal(s.current, 0);
  assert.equal(s.phase, "ready");
  assert.ok(s.cooldowns[0] > 1, `wait left ${s.cooldowns[0]}`);
  assert.equal(step(s, input({ attack: true }), params, DT).attacked, false);
});

test("stepping-skips-empty-slots-and-wraps-around", () => {
  const owned = [true, false, true];
  assert.equal(requested(input({ cycle: 1, owned }), 0, P), 2);
  assert.equal(requested(input({ cycle: 1, owned }), 2, P), 0);
  assert.equal(requested(input({ cycle: -1, owned }), 0, P), 2);
  assert.equal(requested(input({ cycle: 1, owned: [false, false, true] }), 2, P), null);
});

test("quick-steps-go-on-from-where-the-last-one-pointed", () => {
  let s = step(initialState(), input({ cycle: 1 }), P, DT);
  assert.equal(s.target, 1);
  s = step(s, input({ cycle: 1 }), P, DT);
  assert.equal(s.target, 2);
  assert.equal(settle(s).s.current, 2);
});

test("asking-for-the-weapon-in-hand-does-nothing", () => {
  const s = step(initialState(), input({ select: 0 }), P, DT);
  assert.equal(s.phase, "ready");
});

test("an-empty-or-unknown-slot-cannot-be-chosen", () => {
  const owned = [true, false, true];
  assert.equal(step(initialState(), input({ select: 1, owned }), P, DT).phase, "ready");
  assert.equal(step(initialState(), input({ select: 7 }), P, DT).phase, "ready");
  assert.equal(step(initialState(), input({ select: -1 }), P, DT).phase, "ready");
  assert.equal(step(initialState(), input({ select: 0.5 }), P, DT).phase, "ready");
});

test("losing-the-weapon-in-hand-empties-the-hands-and-the-next-one-is-drawn", () => {
  const owned = [false, true, true];
  let s = step(initialState(), input({ owned }), P, DT);
  assert.equal(s.phase, "bare");
  s = step(s, input({ owned }), P, DT);
  assert.equal(s.phase, "raising");
  assert.equal(s.current, 1);
  assert.equal(settle(s, P, owned).s.phase, "ready");
  const none = [false, false, false];
  assert.equal(step(step(initialState(), input({ owned: none }), P, DT), input({ owned: none }), P, DT).phase, "bare");
});

test("a-request-while-drawing-waits-its-turn", () => {
  let t = step(initialState(), input({ select: 1 }), P, DT);
  while (t.phase === "lowering") t = step(t, input(), P, DT);
  assert.equal(t.phase, "raising");
  t = step(t, input({ select: 2 }), P, DT);
  assert.equal(t.queued, 2);
  assert.equal(t.phase, "raising");
  while (t.phase === "raising") t = step(t, input(), P, DT);
  assert.equal(t.phase, "ready");
  assert.equal(t.current, 1);
  t = step(t, input(), P, DT);
  assert.equal(t.phase, "lowering");
  assert.equal(t.target, 2);
});

test("asking-for-the-weapon-being-drawn-cancels-the-waiting-request", () => {
  let t = step(initialState(), input({ select: 1 }), P, DT);
  while (t.phase === "lowering") t = step(t, input(), P, DT);
  t = step(t, input({ select: 2 }), P, DT);
  assert.equal(t.queued, 2);
  t = step(t, input({ select: 1 }), P, DT);
  assert.equal(t.queued, null);
});

test("an-attack-and-a-request-in-one-tick-are-the-attack-first", () => {
  const s = step(initialState(), input({ attack: true, select: 1 }), P, DT);
  assert.equal(s.attacked, true);
  assert.equal(s.phase, "lowering");
  assert.equal(s.cooldowns[0], P.attackTime);
});

test("the-weapon-being-drawn-can-be-lost-at-once", () => {
  let t = step(initialState(), input({ select: 1 }), P, DT);
  while (t.phase === "lowering") t = step(t, input(), P, DT);
  t = step(t, input({ owned: [true, false, true] }), P, DT);
  assert.equal(t.phase, "bare");
});

function anyOwned(r: () => number, slots: number): boolean[] {
  return Array.from({ length: slots }, () => chance(r, 0.75));
}

function anyInput(r: () => number, params: Params, owned: boolean[]): Input {
  return {
    attack: chance(r, 0.1),
    select: chance(r, 0.04) ? int(r, -1, params.slots) : null,
    cycle: chance(r, 0.04) ? pick(r, [-1, 1] as const) : 0,
    owned,
  };
}

function anyParams(r: () => number): Params {
  return { slots: int(r, 2, 6), lowerTime: real(r, 0.05, 1), raiseTime: real(r, 0.05, 1.5), attackTime: real(r, 0.1, 2) };
}

test("property: the weapon in hand is always a real slot and the waits never go below zero", (t) => {
  forAll(t, 401, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let owned = anyOwned(r, params.slots);
    for (let i = 0; i < 400; i++) {
      if (chance(r, 0.03)) owned = anyOwned(r, params.slots);
      s = step(s, anyInput(r, params, owned), params, real(r, 1 / 240, 1 / 15));
      assert.ok(Number.isInteger(s.current) && s.current >= 0 && s.current < params.slots);
      assert.ok(Number.isInteger(s.target) && s.target >= 0 && s.target < params.slots);
      assert.equal(s.cooldowns.length, params.slots);
      for (const c of s.cooldowns) assert.ok(c >= 0 && c <= params.attackTime + 1e-9);
    }
  });
});

test("property: an attack only comes from a ready weapon whose own wait is over", (t) => {
  forAll(t, 402, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let owned = anyOwned(r, params.slots);
    for (let i = 0; i < 400; i++) {
      if (chance(r, 0.03)) owned = anyOwned(r, params.slots);
      const before = s;
      s = step(s, anyInput(r, params, owned), params, DT);
      if (s.attacked) {
        assert.equal(before.phase, "ready");
        assert.ok(before.cooldowns[before.current] <= 1e-9);
        assert.equal(owned[before.current], true);
      }
    }
  });
});

test("property: a switch never gives a weapon a shorter wait than it had", (t) => {
  forAll(t, 403, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    const owned = Array<boolean>(params.slots).fill(true);
    for (let i = 0; i < 400; i++) {
      const before = s;
      const dt = real(r, 1 / 240, 1 / 15);
      s = step(s, anyInput(r, params, owned), params, dt);
      s.cooldowns.forEach((c, slot) => {
        if (!(s.attacked && slot === before.current)) assert.ok(c >= Math.max(0, before.cooldowns[slot] - dt) - 1e-9);
      });
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let owned = Array<boolean>(params.slots).fill(true);
  let s = initialState(params);
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    if (chance(r, 0.01)) owned = anyOwned(r, params.slots);
    const before = phase(s);
    s = step(s, anyInput(r, params, owned), params, DT);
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
