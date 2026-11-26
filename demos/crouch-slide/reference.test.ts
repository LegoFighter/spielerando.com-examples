import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, isLow, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const input = (over: Partial<Input> = {}): Input => ({ dir: 1, crouch: false, grounded: true, ceilingLow: false, ...over });
const running = (vx: number, over: Partial<State> = {}): State => ({ ...initialState(P), vx, ...over });
const sliding = (vx: number, over: Partial<State> = {}): State => ({ ...initialState(P), phase: "sliding", vx, crouchWas: true, ...over });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("a-fast-press-starts-a-slide-with-a-boost", () => {
  const s = step(running(6), input({ crouch: true }), P, DT);
  assert.equal(s.phase, "sliding");
  assert.equal(s.vx, 7.5);
  assert.equal(isLow(s), true);
});

test("the-slide-boost-is-capped", () => {
  const s = step(running(9), input({ crouch: true }), P, DT);
  assert.equal(s.vx, 9);
});

test("too-slow-for-a-slide-crouches-instead", () => {
  const s = step(running(3), input({ crouch: true }), P, DT);
  assert.equal(s.phase, "crouched");
  assert.ok(s.vx <= 3);
});

test("holding-crouch-before-reaching-speed-does-not-slide", () => {
  const s = step(running(6, { crouchWas: true }), input({ crouch: true }), P, DT);
  assert.equal(s.phase, "crouched");
});

test("a-slide-needs-standing-first", () => {
  const s = step({ ...running(6), phase: "crouched", crouchWas: false }, input({ crouch: true, ceilingLow: true }), P, DT);
  assert.equal(s.phase, "crouched");
});

test("friction-slows-the-slide-and-nothing-steers-it", () => {
  const s = step(sliding(7.5), input({ crouch: true, dir: -1 }), P, DT);
  near(s.vx, 7.35);
  assert.equal(s.phase, "sliding");
});

test("a-slow-slide-ends-as-a-crouch", () => {
  let s = step(running(6), input({ crouch: true }), P, DT);
  let ticks = 0;
  while (s.phase === "sliding") {
    s = step(s, input({ crouch: true }), P, DT);
    ticks++;
    assert.ok(ticks < 200);
  }
  assert.equal(s.phase, "crouched");
  assert.ok(ticks >= 36 && ticks <= 38, `${ticks} ticks`);
  assert.equal(s.vx, P.crouchSpeed);
  assert.equal(s.cooldownLeft, P.slideCooldown);
});

test("letting-go-stands-up-where-there-is-room", () => {
  const s = step(sliding(7.5), input({ crouch: false }), P, DT);
  assert.equal(s.phase, "upright");
  assert.ok(s.vx > P.runSpeed - 1e-9, "the speed is not thrown away");
});

test("a-low-ceiling-keeps-the-character-low", () => {
  let s = sliding(7.5);
  const under = input({ crouch: false, ceilingLow: true });
  s = step(s, under, P, DT);
  assert.equal(s.phase, "sliding");
  for (let tick = 0; tick < 100 && s.phase === "sliding"; tick++) s = step(s, under, P, DT);
  assert.equal(s.phase, "crouched");
  for (let tick = 0; tick < 30; tick++) s = step(s, under, P, DT);
  assert.equal(s.phase, "crouched");
  s = step(s, input({ crouch: false, ceilingLow: false }), P, DT);
  assert.equal(s.phase, "upright");
});

test("the-cooldown-blocks-a-second-slide", () => {
  const blocked = step(running(6, { cooldownLeft: 0.3 }), input({ crouch: true }), P, DT);
  assert.equal(blocked.phase, "crouched");
  const ready = step(running(6, { cooldownLeft: DT / 2 }), input({ crouch: true }), P, DT);
  assert.equal(ready.phase, "sliding");
});

test("sliding-off-an-edge-keeps-the-speed-and-starts-the-cooldown", () => {
  const s = step(sliding(7), input({ crouch: true, grounded: false }), P, DT);
  assert.equal(s.phase, "air");
  assert.equal(s.vx, 7);
  assert.equal(s.cooldownLeft, P.slideCooldown);
});

test("landing-with-crouch-held-crouches", () => {
  const air: State = { ...running(6), phase: "air", crouchWas: true };
  const s = step(air, input({ crouch: true }), P, DT);
  assert.equal(s.phase, "crouched");
});

test("a-press-on-landing-slides", () => {
  const air: State = { ...running(6), phase: "air" };
  const s = step(air, input({ crouch: true }), P, DT);
  assert.equal(s.phase, "sliding");
  assert.equal(s.vx, 7.5);
});

test("chained-slides-cannot-stack-speed", () => {
  let s = step(running(6), input({ crouch: true }), P, DT);
  let fastest = s.vx;
  for (let tick = 0; tick < 600; tick++) {
    s = step(s, input({ crouch: tick % 2 === 0 }), P, DT);
    fastest = Math.max(fastest, Math.abs(s.vx));
  }
  assert.ok(fastest <= P.slideMaxSpeed);
});

test("property: a slide never goes faster than its cap and never speeds up", (t) => {
  forAll(t, 91, 400, (r) => {
    const params = { ...P, slideBoost: real(r, 1, 2), slideMaxSpeed: real(r, 4, 20), slideFriction: real(r, 2, 40) };
    let s = running(real(r, -14, 14));
    for (let tick = 0; tick < 300; tick++) {
      const before = s;
      s = step(s, input({ dir: pick(r, [-1, 0, 1]), crouch: chance(r, 0.5), grounded: chance(r, 0.95), ceilingLow: chance(r, 0.1) }), params, DT);
      if (before.phase === "sliding" && s.phase === "sliding") assert.ok(Math.abs(s.vx) <= Math.abs(before.vx) + 1e-9);
      if (before.phase !== "sliding" && s.phase === "sliding") assert.ok(Math.abs(s.vx) <= params.slideMaxSpeed + 1e-9);
    }
  });
});

test("property: a slide only starts from a fresh press, at speed, after the cooldown", (t) => {
  forAll(t, 92, 400, (r) => {
    let s = running(real(r, 0, 10));
    for (let tick = 0; tick < 300; tick++) {
      const before = s;
      const i = input({ crouch: chance(r, 0.5), grounded: chance(r, 0.9), dir: 1 });
      s = step(s, i, P, DT);
      if (before.phase !== "sliding" && s.phase === "sliding") {
        assert.ok(i.crouch && !before.crouchWas);
        assert.ok(Math.abs(before.vx) >= P.minSlideSpeed);
        assert.ok(before.cooldownLeft - DT <= 1e-9);
      }
    }
  });
});

test("property: a slide ends by itself", (t) => {
  forAll(t, 93, 300, (r) => {
    const params = { ...P, slideFriction: real(r, 2, 40), slideMaxSpeed: real(r, 4, 20) };
    let s = sliding(real(r, 4, params.slideMaxSpeed));
    const longest = Math.ceil(params.slideMaxSpeed / params.slideFriction / DT) + 3;
    for (let tick = 0; tick < longest && s.phase === "sliding"; tick++) s = step(s, input({ crouch: true, dir: pick(r, [-1, 0, 1]) }), params, DT);
    assert.notEqual(s.phase, "sliding");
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
  let dir = 1;
  let crouch = false;
  let grounded = true;
  let ceilingLow = false;
  states.add(phase(s));
  for (let tick = 0; tick < 4000; tick++) {
    if (chance(r, 0.01)) dir = pick(r, [-1, 0, 1, 1]);
    if (chance(r, crouch ? 0.1 : 0.04)) crouch = !crouch;
    if (chance(r, grounded ? 0.01 : 0.1)) grounded = !grounded;
    if (chance(r, ceilingLow ? 0.05 : 0.01)) ceilingLow = !ceilingLow;
    const next = step(s, { dir, crouch, grounded, ceilingLow }, params, pick(r, [1 / 120, 1 / 60, 1 / 30]));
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
