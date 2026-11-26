import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type Point, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const input = (over: Partial<Input> = {}): Input => ({ x: 0, y: 0, aimX: 1, aimY: 0, hold: false, blocked: false, anchors: [], ...over });
const flying = (over: Partial<State> = {}): State => ({ ...initialState(P), phase: "flying", aimX: 1, aimY: 0, holdWas: true, ...over });
const pulling = (anchor: Point, over: Partial<State> = {}): State => ({
  ...initialState(P), phase: "pulling", tipX: anchor.x, tipY: anchor.y, anchorX: anchor.x, anchorY: anchor.y, holdWas: true, ...over,
});
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("press-fires-the-hook-along-the-aim", () => {
  let s = step(initialState(P), input({ hold: true }), P, DT);
  assert.equal(s.phase, "flying");
  assert.equal(s.tipX, 0);
  s = step(s, input({ hold: true }), P, DT);
  near(s.tipX, 40 / 60);
  assert.equal(s.tipY, 0);
});

test("no-aim-no-shot", () => {
  const s = step(initialState(P), input({ hold: true, aimX: 0, aimY: 0 }), P, DT);
  assert.equal(s.phase, "ready");
});

test("diagonal-or-long-aim-is-not-faster", () => {
  let s = step(initialState(P), input({ hold: true, aimX: 3, aimY: 4 }), P, DT);
  s = step(s, input({ hold: true, aimX: 3, aimY: 4 }), P, DT);
  near(s.tipX, (40 / 60) * 0.6);
  near(s.tipY, (40 / 60) * 0.8);
});

test("the-aim-is-fixed-when-fired", () => {
  let s = step(initialState(P), input({ hold: true }), P, DT);
  s = step(s, input({ hold: true, aimX: 0, aimY: 1 }), P, DT);
  s = step(s, input({ hold: true, aimX: 0, aimY: -1 }), P, DT);
  assert.equal(s.tipY, 0);
  near(s.tipX, (40 / 60) * 2);
});

test("hook-catches-an-anchor-on-its-path", () => {
  let s = flying();
  const anchors = [{ x: 5, y: 0.3 }];
  for (let tick = 0; tick < 30 && s.phase === "flying"; tick++) s = step(s, input({ hold: true, anchors }), P, DT);
  assert.equal(s.phase, "pulling");
  assert.equal(s.anchorX, 5);
  assert.equal(s.anchorY, 0.3);
});

test("a-fast-hook-cannot-skip-an-anchor", () => {
  const params: Params = { ...P, hookSpeed: 120 };
  const s = step(flying(), input({ hold: true, anchors: [{ x: 4, y: 0 }] }), params, 1 / 15);
  assert.equal(s.phase, "pulling");
  assert.equal(s.anchorX, 4);
});

test("the-first-anchor-on-the-path-wins", () => {
  const anchors = [{ x: 5, y: 0 }, { x: 3, y: 0 }];
  const s = step(flying(), input({ hold: true, anchors }), P, 0.25);
  assert.equal(s.phase, "pulling");
  assert.equal(s.anchorX, 3);
});

test("the-anchor-touched-first-wins-at-any-frame-rate", () => {
  // Found by the Z3 check: the code compared where each anchor came closest, not where the hook
  // first came within reach of it. One long step then caught an anchor the hook reached later.
  const params: Params = { ...P, hookRadius: 2 };
  const anchors = [{ x: 4.8, y: 1.99 }, { x: 5, y: 0 }];
  let small = flying();
  for (let tick = 0; tick < 60 && small.phase === "flying"; tick++) small = step(small, input({ hold: true, anchors }), params, DT);
  const long = step(flying(), input({ hold: true, anchors }), params, 0.25);
  assert.deepEqual([small.phase, small.anchorX, small.anchorY], ["pulling", 5, 0]);
  assert.deepEqual([long.phase, long.anchorX, long.anchorY], ["pulling", 5, 0]);
});

test("out-of-range-misses-and-comes-back", () => {
  const anchors = [{ x: 13, y: 0 }];
  let s = flying();
  for (let tick = 0; tick < 100 && s.phase === "flying"; tick++) s = step(s, input({ hold: true, anchors }), P, DT);
  assert.equal(s.phase, "retracting");
  assert.ok(s.tipX >= P.maxRange);
  const inside = step(flying({ tipX: 11.5 }), input({ hold: true, anchors: [{ x: 11.9, y: 0 }] }), P, DT);
  assert.equal(inside.phase, "pulling");
});

test("letting-go-while-flying-brings-the-hook-back", () => {
  const s = step(flying({ tipX: 4 }), input({ hold: false }), P, DT);
  assert.equal(s.phase, "retracting");
  assert.equal(s.drive, false);
  assert.equal(s.tipX, 4);
});

test("pull-sets-the-speed-toward-the-anchor", () => {
  const straight = step(pulling({ x: 10, y: 0 }), input({ hold: true }), P, DT);
  assert.equal(straight.drive, true);
  assert.equal(straight.vx, 14);
  assert.equal(straight.vy, 0);
  const slanted = step(pulling({ x: 3, y: 4 }), input({ hold: true }), P, DT);
  near(slanted.vx, 8.4);
  near(slanted.vy, 11.2);
  near(Math.hypot(slanted.vx, slanted.vy), P.reelSpeed);
});

test("arriving-lets-go-and-keeps-some-speed", () => {
  const s = step(pulling({ x: 10, y: 0 }), input({ x: 9.5, hold: true }), P, DT);
  assert.equal(s.phase, "retracting");
  assert.equal(s.drive, true);
  assert.equal(s.vx, 7);
});

test("letting-go-of-the-button-while-pulling-keeps-some-speed", () => {
  const s = step(pulling({ x: 10, y: 0 }), input({ hold: false }), P, DT);
  assert.equal(s.phase, "retracting");
  assert.equal(s.vx, 7);
});

test("a-blocked-rope-lets-go-without-a-push", () => {
  const s = step(pulling({ x: 10, y: 0 }), input({ hold: true, blocked: true }), P, DT);
  assert.equal(s.phase, "retracting");
  assert.equal(s.drive, false);
  assert.equal(s.vx, 0);
});

test("the-hook-flies-back-and-is-ready", () => {
  let s: State = { ...initialState(P), phase: "retracting", tipX: 10, tipY: 0 };
  let ticks = 0;
  while (s.phase === "retracting") {
    s = step(s, input(), P, DT);
    ticks++;
    assert.ok(ticks <= 10);
  }
  assert.equal(ticks, 10);
  assert.equal(s.phase, "ready");
  assert.equal(s.tipX, 0);
});

test("holding-the-button-does-not-fire-again", () => {
  let s: State = { ...initialState(P), phase: "retracting", tipX: 0.5, holdWas: true };
  s = step(s, input({ hold: true }), P, DT);
  assert.equal(s.phase, "ready");
  s = step(s, input({ hold: true }), P, DT);
  assert.equal(s.phase, "ready");
  s = step(s, input({ hold: false }), P, DT);
  s = step(s, input({ hold: true }), P, DT);
  assert.equal(s.phase, "flying");
});

test("property: a flying hook stays within one step of the range", (t) => {
  forAll(t, 81, 300, (r) => {
    const params = { ...P, maxRange: real(r, 3, 40), hookSpeed: real(r, 10, 120) };
    let s = step(initialState(params), input({ hold: true, aimX: real(r, -1, 1), aimY: real(r, -1, 1) }), params, DT);
    for (let tick = 0; tick < 400 && s.phase === "flying"; tick++) {
      const dt = pick(r, [1 / 120, 1 / 60, 1 / 30]);
      s = step(s, input({ hold: true }), params, dt);
      assert.ok(Math.hypot(s.tipX, s.tipY) <= params.maxRange + params.hookSpeed * dt + 1e-9);
    }
  });
});

test("property: while pulling the speed handed over is always the reel speed", (t) => {
  forAll(t, 82, 300, (r) => {
    const params = { ...P, reelSpeed: real(r, 4, 40), arriveDistance: real(r, 0.3, 3) };
    const anchor = { x: real(r, -10, 10), y: real(r, -10, 10) };
    const x = real(r, -10, 10);
    const y = real(r, -10, 10);
    const s = step(pulling(anchor), input({ x, y, hold: true }), params, DT);
    if (s.phase === "pulling") near(Math.hypot(s.vx, s.vy), params.reelSpeed);
  });
});

test("property: a new shot always needs a fresh press", (t) => {
  forAll(t, 83, 300, (r) => {
    let s = initialState(P);
    let hold = false;
    for (let tick = 0; tick < 300; tick++) {
      const next = step(s, input({ hold: (hold = chance(r, hold ? 0.9 : 0.2)), aimX: real(r, -1, 1), aimY: real(r, -1, 1) }), P, DT);
      if (s.phase === "ready" && next.phase === "flying") assert.ok(hold && !s.holdWas);
      s = next;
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
  const anchors = [{ x: 6, y: 1 }, { x: -5, y: 4 }, { x: 2, y: -8 }, { x: 20, y: 0 }];
  let s = initialState(params);
  let px = 0;
  let py = 0;
  let hold = false;
  states.add(phase(s));
  for (let tick = 0; tick < 3000; tick++) {
    if (tick % 400 === 0) {
      px = 0;
      py = 0;
    }
    hold = chance(r, hold ? 0.97 : 0.2);
    const angle = real(r, 0, 2 * Math.PI);
    const dt = pick(r, [1 / 120, 1 / 60, 1 / 30]);
    const next = step(s, { x: px, y: py, aimX: Math.cos(angle), aimY: Math.sin(angle), hold, blocked: chance(r, 0.02), anchors }, params, dt);
    if (next.drive) {
      px += next.vx * dt;
      py += next.vy * dt;
    }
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
