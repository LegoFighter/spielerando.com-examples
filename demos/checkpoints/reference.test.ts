import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const quiet: Input = { touched: null, hit: false, fell: false, pickups: 0 };
const touch = (n: number, pickups = 0): Input => ({ ...quiet, touched: n, pickups });
const hit: Input = { ...quiet, hit: true };
const fall: Input = { ...quiet, fell: true };
const gain = (n: number): Input => ({ ...quiet, pickups: n });

function run(s: State, input: Input, ticks: number, params: Params = P, dt = DT): State {
  for (let i = 0; i < ticks; i++) s = step(s, input, params, dt);
  return s;
}

/** Waits until the character is back and returns the state on that tick. */
function waitForRespawn(s: State, params: Params = P, dt = DT): State {
  for (let i = 0; i < 2000 && s.respawnLeft > 0; i++) s = step(s, quiet, params, dt);
  return s;
}

const at = (over: Partial<State>): State => ({ ...initialState(), ...over });

test("touching-sets-checkpoint", () => {
  const s = step(initialState(), touch(2), P, DT);
  assert.equal(s.checkpoint, 2);
  assert.equal(phase(s), "saved");
});

test("death-returns-to-checkpoint", () => {
  let s = at({ checkpoint: 2 });
  s = step(s, fall, P, DT);
  assert.equal(phase(s), "respawning");
  assert.equal(s.respawnLeft, 1.2);
  assert.equal(s.deaths, 1);
  let backTicks = 0;
  for (let i = 0; i < 200; i++) {
    s = step(s, quiet, P, DT);
    if (s.respawned) backTicks++;
  }
  assert.equal(backTicks, 1);
  assert.equal(s.checkpoint, 2);
});

test("no-checkpoint-means-level-start", () => {
  let s = step(initialState(), fall, P, DT);
  assert.equal(phase(s), "respawning");
  s = waitForRespawn(s);
  assert.equal(s.respawned, true);
  assert.equal(s.checkpoint, -1);
  assert.equal(phase(s), "fresh");
});

test("earlier-checkpoint-never-replaces-later", () => {
  const s = step(at({ checkpoint: 3, banked: 5 }), touch(1, 4), P, DT);
  assert.equal(s.checkpoint, 3);
  assert.equal(s.banked, 5);
  assert.equal(s.pickups, 4);
});

test("touching-again-banks-nothing", () => {
  let s = step(initialState(), touch(1, 2), P, DT);
  assert.equal(s.banked, 2);
  s = step(s, gain(3), P, DT);
  s = step(s, touch(1), P, DT);
  assert.equal(s.banked, 2);
  assert.equal(s.pickups, 3);
});

test("pickups-are-banked-at-checkpoint", () => {
  let s = step(initialState(), gain(4), P, DT);
  s = step(s, touch(0, 1), P, DT);
  assert.equal(s.banked, 5);
  assert.equal(s.pickups, 0);
});

test("pickups-since-checkpoint-are-lost", () => {
  let s = step(initialState(), touch(0, 4), P, DT);
  s = step(s, gain(3), P, DT);
  assert.equal(s.pickups, 3);
  s = waitForRespawn(step(s, fall, P, DT));
  assert.equal(s.pickups, 0);
  assert.equal(s.banked, 4);
});

test("dead-character-cannot-touch-checkpoint", () => {
  let s = step(at({ checkpoint: 1 }), fall, P, DT);
  s = step(s, touch(4, 2), P, DT);
  assert.equal(s.checkpoint, 1);
  assert.equal(s.banked, 0);
  s = waitForRespawn(s);
  assert.equal(s.checkpoint, 1);
  assert.equal(s.pickups, 0);
});

test("grace-ignores-hits", () => {
  let s = waitForRespawn(step(initialState(), fall, P, DT));
  assert.equal(s.graceLeft, 1.5);
  s = run(s, hit, 60);
  assert.equal(phase(s), "fresh");
  assert.equal(s.deaths, 1);
  s = run(s, quiet, 40);
  s = step(s, hit, P, DT);
  assert.equal(phase(s), "respawning");
  assert.equal(s.deaths, 2);
});

test("falling-kills-even-in-grace", () => {
  let s = waitForRespawn(step(initialState(), fall, P, DT));
  s = step(s, fall, P, DT);
  assert.equal(phase(s), "respawning");
  assert.equal(s.deaths, 2);
});

test("death-wins-over-checkpoint-on-same-tick", () => {
  const s = step(initialState(), { touched: 2, hit: true, fell: false, pickups: 3 }, P, DT);
  assert.equal(s.checkpoint, -1);
  assert.equal(s.banked, 0);
  assert.equal(phase(s), "respawning");
});

test("second-hit-while-down-counts-once", () => {
  let s = step(initialState(), hit, P, DT);
  s = run(s, hit, 30);
  s = step(s, fall, P, DT);
  assert.equal(s.deaths, 1);
});

test("no-grace-when-grace-time-is-zero", () => {
  const params = { ...P, graceTime: 0 };
  let s = waitForRespawn(step(initialState(), fall, params, DT), params);
  s = step(s, hit, params, DT);
  assert.equal(phase(s), "respawning");
});

test("a-long-frame-does-not-skip-the-wait", () => {
  let s = step(initialState(), fall, P, DT);
  s = step(s, quiet, P, 0.5);
  assert.equal(s.respawned, false);
  s = step(s, quiet, P, 0.5);
  assert.equal(s.respawned, false);
  s = step(s, quiet, P, 0.5);
  assert.equal(s.respawned, true);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: ReturnType<typeof seeded>): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])])) as unknown as Params;
}

function anyInput(r: ReturnType<typeof seeded>): Input {
  return {
    touched: chance(r, 0.02) ? int(r, -1, 5) : null,
    hit: chance(r, 0.02),
    fell: chance(r, 0.004),
    pickups: chance(r, 0.1) ? int(r, -1, 3) : 0,
  };
}

test("property: the marker only moves forward and the counts never go back", (t) => {
  forAll(t, 71, 400, (r) => {
    const params = anyParams(r);
    let s = initialState();
    let given = 0;
    for (let tick = 0; tick < 600; tick++) {
      const input = anyInput(r);
      const before = s;
      const dt = real(r, 1 / 240, 1 / 15);
      s = step(s, input, params, dt);
      if (before.respawnLeft <= 0) given += Math.max(0, input.pickups);
      assert.ok(s.checkpoint >= before.checkpoint);
      assert.ok(s.banked >= before.banked);
      assert.ok(s.deaths >= before.deaths && s.deaths <= before.deaths + 1);
      assert.ok(s.banked + s.pickups <= given, "more pickups than were ever collected");
      if (s.respawned) assert.equal(s.pickups, 0);
    }
  });
});

test("property: a hit never counts while protected, a fall always does", (t) => {
  forAll(t, 72, 300, (r) => {
    const params = anyParams(r);
    let s = initialState();
    for (let tick = 0; tick < 500; tick++) {
      const input = anyInput(r);
      const before = s;
      s = step(s, input, params, real(r, 1 / 240, 1 / 15));
      const wasUp = before.respawnLeft <= 0;
      if (wasUp && input.fell) assert.equal(s.deaths, before.deaths + 1);
      if (wasUp && !input.fell && s.deaths === before.deaths + 1) assert.ok(input.hit);
      if (!wasUp) assert.equal(s.deaths, before.deaths);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState();
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    const before = phase(s);
    s = step(s, { touched: chance(r, 0.01) ? int(r, 0, 4) : null, hit: chance(r, 0.012), fell: chance(r, 0.003), pickups: chance(r, 0.1) ? int(r, 1, 3) : 0 }, params, DT);
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
  }
}

test("model-matches-code", () => {
  const variants: Params[] = [P];
  for (const p of LISTED) for (const v of [p.min, p.max]) variants.push({ ...P, [p.name]: v });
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
