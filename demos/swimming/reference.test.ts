import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const input = (over: Partial<Input> = {}): Input => ({ dir: 0, swimY: 0, jump: false, floor: -6, waterY: 0, ...over });
const at = (y: number, over: Partial<State> = {}): State => ({ ...initialState(P, y), phase: y > 0 ? "dry" : y === 0 ? "floating" : "diving", ...over });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("buoyancy-brings-a-diver-back-to-the-surface", () => {
  let s = at(-1);
  let ticks = 0;
  while (s.phase !== "floating") {
    s = step(s, input(), P, DT);
    assert.ok(++ticks < 100);
  }
  assert.ok(ticks >= 39 && ticks <= 41, `${ticks} ticks`);
  assert.equal(s.y, 0);
  s = step(s, input(), P, DT);
  assert.equal(s.y, 0);
  assert.equal(s.phase, "floating");
});

test("swimming-up-stops-at-the-surface", () => {
  const s = step(at(-0.01), input({ swimY: 1 }), P, DT);
  assert.equal(s.y, 0);
  assert.equal(s.phase, "floating");
  assert.equal(step(s, input({ swimY: 1 }), P, DT).y, 0);
});

test("diving-goes-down-at-the-dive-speed", () => {
  let s = at(0);
  for (let tick = 0; tick < 60; tick++) s = step(s, input({ swimY: -1 }), P, DT);
  near(s.y, -2.5);
  assert.equal(s.phase, "diving");
});

test("the-floor-stops-a-dive", () => {
  let s = at(-5.99);
  for (let tick = 0; tick < 30; tick++) s = step(s, input({ swimY: -1 }), P, DT);
  assert.equal(s.y, -6);
});

test("breath-drains-under-water", () => {
  let s = at(-2);
  for (let tick = 0; tick < 60; tick++) s = step(s, input({ swimY: -1 }), P, DT);
  near(s.breath, 9);
});

test("breath-refills-at-the-surface-and-never-drains-there", () => {
  let s = at(0, { breath: 5 });
  for (let tick = 0; tick < 30; tick++) s = step(s, input(), P, DT);
  near(s.breath, 7);
  for (let tick = 0; tick < 200; tick++) s = step(s, input(), P, DT);
  assert.equal(s.breath, P.maxBreath);
});

test("empty-breath-drowns-and-hurts-every-tick", () => {
  let s = at(-2, { breath: 0.02 });
  s = step(s, input({ swimY: -1 }), P, DT);
  assert.equal(s.phase, "diving");
  s = step(s, input({ swimY: -1 }), P, DT);
  assert.equal(s.phase, "drowning");
  near(s.damage, 10 / 60);
  s = step(s, input({ swimY: -1 }), P, DT);
  near(s.damage, 10 / 60);
});

test("surfacing-ends-the-drowning-but-leaves-the-breath-low", () => {
  let s = at(-0.02, { phase: "drowning", breath: 0 });
  s = step(s, input({ swimY: 1 }), P, DT);
  assert.equal(s.phase, "floating");
  assert.equal(s.damage, 0);
  assert.ok(s.breath > 0 && s.breath < 0.1);
  let ticks = 0;
  s = step(s, input({ swimY: -1 }), P, DT);
  while (s.phase !== "drowning" && ticks < 100) {
    s = step(s, input({ swimY: -1 }), P, DT);
    ticks++;
  }
  assert.equal(s.phase, "drowning");
  assert.ok(ticks < 10, `${ticks} ticks until drowning again`);
});

test("entering-water-takes-the-speed-of-the-fall-away", () => {
  const s = step(at(0.05, { vy: -15 }), input(), P, DT);
  assert.equal(s.vy, -2.5);
  assert.equal(s.phase, "diving");
});

test("a-slow-entry-floats", () => {
  let s = step(at(0.001, { vy: -0.01 }), input(), P, DT);
  let deepest = s.y;
  let ticks = 0;
  while (s.phase !== "floating") {
    s = step(s, input(), P, DT);
    deepest = Math.min(deepest, s.y);
    assert.ok(++ticks < 20);
  }
  assert.ok(deepest > -0.1, `dipped to ${deepest}`);
  assert.equal(s.y, 0);
});

test("water-slows-sideways-movement", () => {
  const onLand = step(initialState(P, 1.5), input({ dir: 1, floor: 1.5 }), P, DT);
  assert.equal(onLand.phase, "dry");
  assert.equal(onLand.vx, 5);
  const inWater = step(at(-1), input({ dir: 1 }), P, DT);
  assert.equal(inWater.vx, 3);
});

test("a-jump-throws-the-character-out-from-the-surface-only", () => {
  const out = step(at(0), input({ jump: true }), P, DT);
  assert.equal(out.phase, "dry");
  assert.equal(out.vy, 9);
  const deep = step(at(-2), input({ jump: true }), P, DT);
  assert.equal(deep.phase, "diving");
  assert.ok(deep.vy <= P.buoyancy);
});

test("a-jump-out-comes-back-down-into-the-water", () => {
  let s = step(at(0), input({ jump: true }), P, DT);
  let ticks = 0;
  while (s.phase === "dry") {
    s = step(s, input(), P, DT);
    assert.ok(++ticks < 200);
  }
  assert.ok(s.phase === "diving" || s.phase === "floating");
  assert.ok(s.vy >= -P.diveSpeed);
});

test("high-ground-is-dry-and-uses-walking-speed", () => {
  let s = initialState(P, 2);
  for (let tick = 0; tick < 30; tick++) s = step(s, input({ floor: 2, dir: -1 }), P, DT);
  assert.equal(s.phase, "dry");
  assert.equal(s.y, 2);
  assert.equal(s.vx, -5);
});

test("property: the mouth is never below the floor or, in the water, above the surface", (t) => {
  forAll(t, 111, 300, (r) => {
    const params = { ...P, buoyancy: real(r, 0.5, 4), diveSpeed: real(r, 1, 8), jumpOutSpeed: real(r, 4, 20) };
    let s = initialState(params, real(r, -5, 5));
    for (let tick = 0; tick < 300; tick++) {
      s = step(s, input({ swimY: pick(r, [-1, 0, 1]), jump: chance(r, 0.05), dir: pick(r, [-1, 0, 1]) }), params, pick(r, [1 / 120, DT, 1 / 30]));
      assert.ok(s.y >= -6 - 1e-9);
      if (s.phase === "floating" || s.phase === "diving" || s.phase === "drowning") assert.ok(s.y <= 1e-9);
    }
  });
});

test("property: breath only drops under water and stays in range", (t) => {
  forAll(t, 112, 300, (r) => {
    const params = { ...P, maxBreath: real(r, 3, 30), refillRate: real(r, 1, 20) };
    let s = initialState(params, real(r, -5, 3));
    for (let tick = 0; tick < 400; tick++) {
      const before = s;
      s = step(s, input({ swimY: pick(r, [-1, 0, 1]), jump: chance(r, 0.05) }), params, DT);
      assert.ok(s.breath >= 0 && s.breath <= params.maxBreath);
      if (s.phase === "dry" || s.phase === "floating") assert.ok(s.breath >= before.breath);
    }
  });
});

test("property: damage is done only while drowning", (t) => {
  forAll(t, 113, 300, (r) => {
    let s = initialState({ ...P, maxBreath: 3 }, -1);
    for (let tick = 0; tick < 600; tick++) {
      s = step(s, input({ swimY: chance(r, 0.7) ? -1 : 1 }), { ...P, maxBreath: 3 }, DT);
      assert.equal(s.damage > 0, s.phase === "drowning");
    }
  });
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;
const MODEL: { states: { id: string }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

/** The default values, then each value alone at its lowest and at its highest. */
function variants(): Params[] {
  return [P, ...LISTED.flatMap(({ name, min, max }) => [{ ...P, [name]: min }, { ...P, [name]: max }])];
}

function drive(params: Params, seed: number, seen: Set<string>, states: Set<string>) {
  const r = seeded(seed);
  let s = initialState(params);
  let swimY = -1;
  states.add(phase(s));
  for (let tick = 0; tick < 6000; tick++) {
    if (tick % 150 === 0) swimY = pick(r, [-1, -1, -1, 0, 1]);
    const next = step(s, { dir: pick(r, [-1, 0, 1]), swimY, jump: chance(r, 0.02), floor: -6, waterY: 0 }, params, pick(r, [1 / 120, 1 / 60, 1 / 30]));
    states.add(phase(next));
    seen.add(`${phase(s)}>${phase(next)}`);
    s = next;
  }
}

test("model-matches-code", () => {
  const listed = new Set(MODEL.moves.map((m) => `${m.from}>${m.to}`));
  const modelStates = new Set(MODEL.states.map((s) => s.id));
  const everything = new Set<string>();
  const everyState = new Set<string>();
  variants().forEach((params, i) => {
    const seen = new Set<string>();
    const states = new Set<string>();
    for (let seed = 1; seed <= 4; seed++) drive(params, i * 10 + seed, seen, states);
    for (const move of seen) {
      const [from, to] = move.split(">");
      if (from !== to) assert.ok(listed.has(move), `the code makes the move ${move}, which the model does not list`);
      everything.add(move);
    }
    for (const state of states) assert.ok(modelStates.has(state), `the code reaches ${state}, which the model does not list`);
    for (const state of states) everyState.add(state);
  });
  for (const state of modelStates) assert.ok(everyState.has(state), `the model lists ${state}, which never happens`);
  for (const move of listed) assert.ok(everything.has(move), `the model lists the move ${move}, which never happens`);
});
