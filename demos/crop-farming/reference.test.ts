import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Action, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const act = (action: Action, rain = false): Input => ({ action, rain });
const idle = act("none");

function close(actual: number, expected: number, message?: string, tolerance = 1e-6): void {
  assert.ok(Math.abs(actual - expected) < tolerance, message ?? `${actual} is not ${expected}`);
}

function run(s: State, input: Input, seconds: number, params: Params = P, dt = 1): State {
  for (let t = 0; t < seconds - 1e-9; t += dt) s = step(s, input, params, dt);
  return s;
}

/** A plot with a young crop and wet soil, as if it was planted and watered just now. */
function watered(params: Params = P): State {
  return step(step(initialState(), act("plant"), params, 0), act("water"), params, 0);
}

test("plant-on-empty-plot", () => {
  const s = step(initialState(), act("plant"), P, 1);
  assert.equal(phase(s), "growing");
  assert.equal(s.planted, true);
  assert.equal(step(s, idle, P, 1).planted, false);
});

test("planting-in-a-long-step-starts-at-zero", () => {
  const params = { ...P, growTime: 10 };
  const s = step(initialState(), act("plant"), params, 500);
  assert.equal(phase(s), "growing");
  assert.equal(s.growth, 0);
});

test("plant-on-busy-plot-does-nothing", () => {
  const grown = run(watered(), idle, 50);
  const s = step(grown, act("plant"), P, 1);
  assert.equal(s.planted, false);
  close(s.growth, grown.growth + 1);
  assert.equal(step({ ...initialState(), plot: "wilted" }, act("plant"), P, 1).planted, false);
});

test("growth-only-while-wet", () => {
  let s = run(watered(), idle, 90);
  close(s.growth, 90);
  s = run(s, idle, 30);
  close(s.growth, 90, "no growth on dry soil");
  assert.equal(phase(s), "growing");
  s = step(s, act("water"), P, 1);
  close(s.growth, 91);
});

test("water-before-planting-counts", () => {
  let s = step(initialState(), act("water"), P, 10);
  close(s.wetLeft, 80);
  s = step(s, act("plant"), P, 10);
  close(s.growth, 0, "the seed starts to grow on the next tick");
  s = step(s, idle, P, 10);
  close(s.growth, 10, "the soil was already wet");
});

test("ripe-after-grow-time", () => {
  let s = watered();
  s = run(s, idle, 89);
  s = step(s, act("water"), P, 1);
  s = run(s, idle, 29);
  assert.equal(phase(s), "growing");
  close(s.growth, 119);
  s = step(s, idle, P, 1);
  assert.equal(phase(s), "ripe");
  close(s.ripeFor, 0);
});

test("dry-too-long-wilts", () => {
  let s = run(watered(), idle, 90);
  s = run(s, idle, 59);
  assert.equal(phase(s), "growing");
  s = step(s, idle, P, 1);
  assert.equal(phase(s), "wilted");
});

test("watering-in-time-saves-the-plant", () => {
  const slow = { ...P, growTime: 600 };
  let s = run(watered(slow), idle, 90 + 59, slow);
  assert.equal(phase(s), "growing");
  s = step(s, act("water"), slow, 1);
  assert.equal(phase(s), "growing");
  close(s.dryFor, 0);
  s = run(s, idle, 89, slow);
  s = run(s, idle, 59, slow);
  assert.equal(phase(s), "growing", "the dry count started over");
});

test("harvest-ripe-gives-yield", () => {
  const ripe: State = { ...initialState(), plot: "ripe", growth: 120 };
  const s = step(ripe, act("harvest"), P, 1);
  assert.equal(s.harvested, 3);
  assert.equal(phase(s), "empty");
  assert.equal(step(s, idle, P, 1).harvested, 0);
});

test("harvest-unripe-gives-nothing", () => {
  const young = run(watered(), idle, 50);
  const s = step(young, act("harvest"), P, 1);
  assert.equal(s.harvested, 0);
  assert.equal(phase(s), "growing");
  close(s.growth, 51);
  assert.equal(step({ ...initialState(), plot: "wilted" }, act("harvest"), P, 1).harvested, 0);
});

test("ripe-left-too-long-rots", () => {
  let s: State = { ...initialState(), plot: "ripe", growth: 120 };
  s = run(s, idle, 179);
  assert.equal(phase(s), "ripe");
  s = step(s, idle, P, 1);
  assert.equal(phase(s), "wilted");
  assert.equal(step(s, act("harvest"), P, 1).harvested, 0);
});

test("clear-wilted-plot", () => {
  const s = step({ ...initialState(), plot: "wilted", growth: 40 }, act("clear"), P, 1);
  assert.equal(phase(s), "empty");
  assert.equal(s.growth, 0);
});

test("clear-only-wilted", () => {
  const young = run(watered(), idle, 30);
  assert.equal(phase(step(young, act("clear"), P, 1)), "growing");
  assert.equal(phase(step({ ...initialState(), plot: "ripe" }, act("clear"), P, 1)), "ripe");
});

test("rain-waters", () => {
  let s = step(initialState(), act("plant"), P, 1);
  s = run(s, act("none", true), 120);
  assert.equal(phase(s), "ripe");
});

test("long-gap-gives-same-result", () => {
  const start = watered();
  let many = start;
  for (let i = 0; i < 100; i++) many = step(many, idle, P, 1);
  const one = step(start, idle, P, 100);
  assert.equal(one.plot, many.plot);
  close(one.growth, many.growth);
  close(one.dryFor, many.dryFor);
  close(one.growth, 90);
  close(one.dryFor, 10);
});

test("ripe-in-the-middle-of-a-long-gap", () => {
  const params = { ...P, growTime: 30 };
  const start = watered(params);
  const ripe = step(start, idle, params, 100);
  assert.equal(phase(ripe), "ripe");
  close(ripe.ripeFor, 70);
  const rotten = step(start, idle, params, 250);
  assert.equal(phase(rotten), "wilted", "ripe at 30 seconds, then 220 seconds ripe is more than 180");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: ReturnType<typeof seeded>): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])])) as unknown as Params;
}

function anyInput(r: ReturnType<typeof seeded>): Input {
  return { action: pick(r, ["none", "none", "plant", "water", "water", "harvest", "clear"] as const), rain: chance(r, 0.03) };
}

test("property: growth stays in range, wilting never undoes itself and harvests are whole", (t) => {
  forAll(t, 101, 400, (r) => {
    const params = anyParams(r);
    let s = initialState();
    for (let tick = 0; tick < 300; tick++) {
      const before = s;
      const input = anyInput(r);
      s = step(s, input, params, pick(r, [0.5, 1, 5, 40, 500]));
      assert.ok(s.growth >= 0 && s.growth <= params.growTime + 1e-9, `growth ${s.growth}`);
      assert.ok(s.wetLeft >= 0 && s.wetLeft <= params.wetTime);
      if (before.plot === "wilted" && input.action !== "clear") assert.equal(s.plot, "wilted");
      assert.ok(s.harvested === 0 || (s.harvested === params.harvestAmount && before.plot === "ripe"));
      if (s.planted) assert.equal(before.plot, "empty");
      if (s.plot === "ripe") assert.ok(s.growth === params.growTime);
    }
  });
});

test("property: a crop never wilts or grows while the soil is in the wrong state", (t) => {
  forAll(t, 102, 400, (r) => {
    const params = anyParams(r);
    let s = initialState();
    for (let tick = 0; tick < 300; tick++) {
      const before = s;
      const input = anyInput(r);
      const dt = pick(r, [0.5, 1, 5]);
      s = step(s, input, params, dt);
      const wetNow = input.rain || input.action === "water" ? params.wetTime : before.wetLeft;
      if (before.plot === "growing" && s.plot === "growing" && wetNow <= 1e-9) assert.equal(s.growth, before.growth, "grew on dry soil");
      if (before.plot === "growing" && s.plot === "wilted") assert.ok(s.dryFor >= params.witherAfter - 1e-6 || s.ripeFor >= params.rotAfter - 1e-6);
    }
  });
});

test("property: one long step equals many short ones when nothing is done in between", (t) => {
  forAll(t, 103, 400, (r) => {
    const params = anyParams(r);
    let start = step(step(initialState(), act("plant"), params, 0), act("water"), params, real(r, 0, params.wetTime));
    if (chance(r, 0.3)) start = { ...start, growth: real(r, 0, params.growTime * 0.9) };
    const total = real(r, 0.1, 1500);
    const pieces = int(r, 2, 40);
    let many = start;
    for (let i = 0; i < pieces; i++) many = step(many, idle, params, total / pieces);
    const one = step(start, idle, params, total);
    assert.equal(one.plot, many.plot, `after ${total} seconds in ${pieces} pieces`);
    if (one.plot === "growing") close(one.growth, many.growth, "growth", 1e-6);
    if (one.plot === "ripe") close(one.ripeFor, many.ripeFor, "ripeFor", 1e-6);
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
    const action = chance(r, 0.4) ? pick(r, ["plant", "water", "water", "harvest", "clear"] as const) : "none";
    s = step(s, { action, rain: chance(r, 0.005) }, params, pick(r, [1, 5, 30]));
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
