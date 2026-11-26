import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Hit, type Input, type Params, type Phase, type State, initialState, isShielded, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const idle: Input = { takeCover: false, peek: false, fire: false, cover: 1, hit: null };
const hold: Input = { ...idle, takeCover: true };
const peekIn: Input = { ...hold, peek: true };
const hitFrom = (side: 1 | -1, damage: number): Hit => ({ side, damage });

function at(over: Partial<State> = {}): State {
  return { phase: "covered", health: 100, coverHealth: 60, coverSide: 1, timer: 0, fired: false, ...over };
}

/** Ticks of holding the cover button until the character stands behind it. */
function intoCover(s: State = initialState(), params: Params = P): State {
  for (let i = 0; i < 600 && s.phase !== "covered"; i++) s = step(s, hold, params, DT);
  return s;
}

test("a-hit-from-the-shielded-side-goes-into-the-cover", () => {
  const s = step(at(), { ...hold, hit: hitFrom(1, 20) }, P, DT);
  assert.equal(s.health, 100);
  assert.equal(s.coverHealth, 40);
});

test("a-hit-from-the-other-side-ignores-the-cover", () => {
  const s = step(at(), { ...hold, hit: hitFrom(-1, 20) }, P, DT);
  assert.equal(s.health, 80);
  assert.equal(s.coverHealth, 60);
});

test("stepping-in-takes-time-and-is-not-protected", () => {
  let s = step(initialState(), hold, P, DT);
  assert.equal(s.phase, "entering");
  s = step(s, { ...hold, hit: hitFrom(1, 25) }, P, DT);
  assert.equal(s.health, 75);
  assert.equal(s.coverHealth, 60);
  assert.equal(intoCover().phase, "covered");
  let ticks = 0;
  let t = initialState();
  while (t.phase !== "covered") {
    t = step(t, hold, P, DT);
    ticks++;
  }
  assert.ok(Math.abs(ticks * DT - P.enterTime) < 2 * DT, `${ticks} ticks`);
});

test("peeking-is-not-protected", () => {
  let s = step(at(), peekIn, P, DT);
  assert.equal(s.phase, "peeking");
  s = step(s, { ...peekIn, hit: hitFrom(1, 30) }, P, DT);
  assert.equal(s.health, 70);
  assert.equal(s.coverHealth, 60);
});

test("a-break-passes-on-what-the-cover-could-not-take", () => {
  const s = step(at({ coverHealth: 10 }), { ...hold, hit: hitFrom(1, 25) }, P, DT);
  assert.equal(s.coverHealth, 0);
  assert.equal(s.health, 85);
  assert.equal(s.phase, "open");
});

test("broken-cover-cannot-be-used-again", () => {
  let s = step(at({ coverHealth: 10 }), { ...hold, hit: hitFrom(1, 25) }, P, DT);
  for (let i = 0; i < 120; i++) s = step(s, hold, P, DT);
  assert.equal(s.phase, "open");
  assert.equal(isShielded(at({ coverHealth: 0 }), hitFrom(1, 5)), false);
});

test("shooting-needs-a-peek", () => {
  assert.equal(step(at(), { ...hold, fire: true }, P, DT).fired, false);
  assert.equal(step(at({ phase: "peeking", timer: 0.2 }), { ...peekIn, fire: true }, P, DT).fired, true);
  assert.equal(step(initialState(), { ...idle, fire: true }, P, DT).fired, true);
});

test("a-peek-lasts-its-shortest-time", () => {
  let s = step(at(), peekIn, P, DT);
  let ticks = 1;
  while (s.phase === "peeking") {
    s = step(s, hold, P, DT);
    ticks++;
  }
  assert.equal(s.phase, "covered");
  assert.ok(Math.abs(ticks * DT - P.peekTime) < 2 * DT, `${ticks} ticks`);
});

test("a-hit-and-a-peek-in-one-tick-are-judged-from-behind-cover", () => {
  const s = step(at(), { ...peekIn, hit: hitFrom(1, 20) }, P, DT);
  assert.equal(s.coverHealth, 40);
  assert.equal(s.health, 100);
  assert.equal(s.phase, "peeking");
});

test("letting-go-of-the-cover-button-leaves-cover", () => {
  assert.equal(step(at(), idle, P, DT).phase, "open");
  assert.equal(step(at(), { ...hold, cover: -1 }, P, DT).phase, "open");
  assert.equal(step(at({ phase: "entering", timer: 0.2 }), idle, P, DT).phase, "open");
});

test("health-stops-at-zero", () => {
  const s = step(initialState(), { ...idle, hit: hitFrom(1, 500) }, P, DT);
  assert.equal(s.health, 0);
});

test("zero-or-negative-damage-changes-nothing", () => {
  const s = step(at(), { ...hold, hit: hitFrom(1, -30) }, P, DT);
  assert.equal(s.health, 100);
  assert.equal(s.coverHealth, 60);
});

function anyHit(r: () => number, max: number): Hit | null {
  return chance(r, 0.15) ? hitFrom(pick(r, [1, -1] as const), real(r, -5, max)) : null;
}

function anyInput(r: () => number, held: { takeCover: boolean; peek: boolean; cover: -1 | 0 | 1 }, max: number): Input {
  if (chance(r, 0.05)) held.takeCover = !held.takeCover;
  if (chance(r, 0.1)) held.peek = !held.peek;
  if (chance(r, 0.03)) held.cover = pick(r, [0, 1, 1, 1, -1] as const);
  return { ...held, fire: chance(r, 0.1), hit: anyHit(r, max) };
}

test("property: health and cover stay in range and cover never mends", (t) => {
  forAll(t, 201, 400, (r) => {
    const params = { ...P, maxHealth: real(r, 20, 500), coverHealth: real(r, 10, 300) };
    let s = initialState(params);
    const held = { takeCover: true, peek: false, fire: false, cover: 1 as -1 | 0 | 1 };
    for (let i = 0; i < 400; i++) {
      const before = s;
      s = step(s, anyInput(r, held, 200), params, real(r, 1 / 240, 1 / 15));
      assert.ok(s.health >= 0 && s.health <= params.maxHealth);
      assert.ok(s.coverHealth >= 0 && s.coverHealth <= before.coverHealth);
    }
  });
});

test("property: a shielded hit is shared between cover and character, nothing lost or added", (t) => {
  forAll(t, 202, 400, (r) => {
    const params = { ...P, maxHealth: 1e6, coverHealth: real(r, 10, 300) };
    const held = { takeCover: true, peek: false, fire: false, cover: 1 as -1 | 0 | 1 };
    let s = intoCover(initialState(params), params);
    for (let i = 0; i < 100 && s.phase === "covered"; i++) {
      const hit = chance(r, 0.5) ? hitFrom(pick(r, [1, -1] as const), real(r, 1, 100)) : null;
      const before = s;
      s = step(s, { ...held, hit }, params, DT);
      if (hit === null) continue;
      const lost = before.health - s.health + (before.coverHealth - s.coverHealth);
      assert.ok(Math.abs(lost - hit.damage) < 1e-9, `${lost} of ${hit.damage}`);
      if (hit.side !== before.coverSide) assert.equal(s.coverHealth, before.coverHealth);
    }
  });
});

test("property: outside full cover a hit never touches the cover and the character takes all of it", (t) => {
  forAll(t, 203, 400, (r) => {
    const held = { takeCover: true, peek: false, fire: false, cover: 1 as -1 | 0 | 1 };
    let s = initialState(P);
    for (let i = 0; i < 300; i++) {
      const input = anyInput(r, held, 40);
      const before = s;
      s = step(s, input, P, DT);
      if (before.phase !== "covered" && input.hit && input.hit.damage > 0) {
        assert.equal(s.coverHealth, before.coverHealth);
        assert.equal(s.health, Math.max(0, before.health - input.hit.damage));
      }
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  const held = { takeCover: true, peek: false, fire: false, cover: 1 as -1 | 0 | 1 };
  let s = initialState(params);
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    if (i % 200 === 199) s = initialState(params);
    const before: Phase = phase(s);
    s = step(s, anyInput(r, held, params.coverHealth * 0.6), params, DT);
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
