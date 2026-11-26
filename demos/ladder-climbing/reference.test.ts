import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Ladder, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const LADDER: Ladder = { x: 5, bottom: 0, top: 6 };
const input = (over: Partial<Input> = {}): Input => ({ x: 5, y: 3, ladder: LADDER, axis: 0, dir: 0, jump: false, ...over });
const on = (phase: State["phase"], over: Partial<State> = {}): State => ({ ...initialState(P), phase, ...over });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("walking-past-a-ladder-does-not-grab", () => {
  const s = step(initialState(P), input({ axis: 0, dir: 1 }), P, DT);
  assert.equal(s.phase, "free");
  assert.equal(step(initialState(P), input({ axis: 1, ladder: null }), P, DT).phase, "free");
});

test("grabbing-from-below-the-bottom-starts-at-the-bottom", () => {
  // Found by the TLA+ check: the body may touch the ladder with its feet below the ladder's foot. The
  // grab then climbed and hung below the bottom, off the ladder's ends.
  const s = step(initialState(P), input({ y: -0.5, axis: 1 }), P, DT);
  assert.equal(s.phase, "climbing");
  near(s.y, LADDER.bottom + 3 / 60);
  const hung = step(s, input({ y: -0.5, axis: 0 }), P, DT);
  assert.equal(hung.phase, "hanging");
  assert.equal(hung.y, LADDER.bottom);
});

test("pressing-up-next-to-a-ladder-grabs-it", () => {
  const s = step(initialState(P), input({ y: 1, axis: 1 }), P, DT);
  assert.equal(s.phase, "climbing");
  near(s.y, 1 + 3 / 60);
});

test("climbing-speed-is-steady", () => {
  let s = on("climbing", { y: 0, x: 5 });
  let y = 0;
  for (let tick = 0; tick < 60; tick++) {
    s = step(s, input({ x: s.x, y, axis: 1 }), P, DT);
    y = s.y;
  }
  near(y, 3);
  assert.equal(s.phase, "climbing");
});

test("climbing-speed-does-not-depend-on-the-frame-rate", () => {
  for (const dt of [1 / 30, 1 / 60, 1 / 240]) {
    let s = on("climbing", { y: 0 });
    let y = 0;
    for (let t = 0; t < 1 - 1e-9; t += dt) {
      s = step(s, input({ y, axis: 1 }), P, dt);
      y = s.y;
    }
    near(y, 3);
  }
});

test("grabbing-slides-onto-the-middle-without-overshooting", () => {
  let s = step(initialState(P), input({ x: 5.5, y: 2, axis: 1 }), P, DT);
  near(s.x, 5.5 - 10 / 60);
  for (let tick = 0; tick < 10; tick++) {
    s = step(s, input({ x: s.x, y: s.y, axis: 1 }), P, DT);
    assert.ok(s.x >= 5);
  }
  assert.equal(s.x, 5);
});

test("letting-go-of-the-keys-hangs-in-place", () => {
  const s = step(on("climbing"), input({ y: 3.2, axis: 0 }), P, DT);
  assert.equal(s.phase, "hanging");
  assert.equal(s.y, 3.2);
});

test("climbing-past-the-top-steps-off-at-the-top", () => {
  const s = step(on("climbing"), input({ y: 5.99, axis: 1 }), P, DT);
  assert.equal(s.phase, "free");
  assert.equal(s.y, 6);
});

test("climbing-past-the-bottom-steps-off-at-the-bottom", () => {
  const s = step(on("climbing"), input({ y: 0.01, axis: -1 }), P, DT);
  assert.equal(s.phase, "free");
  assert.equal(s.y, 0);
});

test("pressing-down-at-the-top-climbs-down-onto-the-ladder", () => {
  const s = step(initialState(P), input({ y: 6, axis: -1 }), P, DT);
  assert.equal(s.phase, "climbing");
  near(s.y, 6 - 3 / 60);
});

test("pressing-toward-the-end-you-stand-at-does-not-grab", () => {
  assert.equal(step(initialState(P), input({ y: 0, axis: -1 }), P, DT).phase, "free");
  assert.equal(step(initialState(P), input({ y: 6, axis: 1 }), P, DT).phase, "free");
});

test("jumping-off-pushes-away-from-the-ladder", () => {
  const s = step(on("climbing"), input({ axis: 1, dir: -1, jump: true }), P, DT);
  assert.equal(s.phase, "leaping");
  assert.equal(s.launchVx, -5);
  assert.equal(s.launchVy, 4);
  assert.equal(s.lockLeft, 0.25);
});

test("jumping-without-a-direction-goes-straight-up", () => {
  const s = step(on("hanging"), input({ jump: true }), P, DT);
  assert.equal(s.launchVx, 0);
  assert.equal(s.launchVy, 4);
});

test("the-ladder-cannot-be-grabbed-again-at-once", () => {
  let s = step(on("climbing"), input({ axis: 1, jump: true }), P, DT);
  for (let tick = 0; tick < 10; tick++) {
    s = step(s, input({ axis: 1 }), P, DT);
    assert.equal(s.phase, "leaping");
    assert.equal(s.launchVy, 0);
  }
  for (let tick = 0; tick < 6 && s.phase === "leaping"; tick++) s = step(s, input({ axis: 1 }), P, DT);
  assert.equal(s.phase, "free");
  s = step(s, input({ axis: 1 }), P, DT);
  assert.equal(s.phase, "climbing");
});

test("a-vanished-ladder-lets-go", () => {
  const s = step(on("climbing"), input({ ladder: null, axis: 1 }), P, DT);
  assert.equal(s.phase, "free");
});

test("a-jump-away-from-a-ladder-is-the-games-own-jump", () => {
  const s = step(initialState(P), input({ jump: true, axis: 0 }), P, DT);
  assert.equal(s.phase, "free");
  assert.equal(s.launchVy, 0);
});

test("property: on the ladder the character stays between its ends", (t) => {
  forAll(t, 101, 400, (r) => {
    const ladder = { x: real(r, -3, 3), bottom: real(r, 0, 2), top: real(r, 3, 10) };
    let s = initialState(P);
    let y = real(r, ladder.bottom, ladder.top);
    let x = ladder.x + real(r, -1, 1);
    for (let tick = 0; tick < 300; tick++) {
      s = step(s, { x, y, ladder, axis: pick(r, [-1, 0, 1]), dir: 0, jump: false }, P, pick(r, [1 / 120, DT, 1 / 30]));
      if (s.phase === "climbing" || s.phase === "hanging") {
        assert.ok(s.y >= ladder.bottom - 1e-9 && s.y <= ladder.top + 1e-9);
        assert.ok(Math.abs(s.x - ladder.x) <= Math.abs(x - ladder.x) + 1e-9);
      }
      x = s.x;
      y = s.y;
    }
  });
});

test("property: a push off only comes on the tick of the jump", (t) => {
  forAll(t, 102, 400, (r) => {
    let s = initialState(P);
    let y = 3;
    for (let tick = 0; tick < 300; tick++) {
      const jump = chance(r, 0.1);
      const before = s;
      s = step(s, input({ y, axis: pick(r, [-1, 0, 1]), dir: pick(r, [-1, 0, 1]), jump, ladder: chance(r, 0.95) ? LADDER : null }), P, DT);
      if (s.launchVy !== 0) {
        assert.ok(jump && (before.phase === "climbing" || before.phase === "hanging") && s.phase === "leaping");
      }
      y = s.phase === "free" || s.phase === "leaping" ? real(r, 0, 6) : s.y;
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
  let s = initialState(params, 5, 0);
  let x = 5;
  let y = 0;
  let vx = 0;
  let vy = 0;
  let axis = 0;
  states.add(phase(s));
  for (let tick = 0; tick < 4000; tick++) {
    if (chance(r, 0.05)) axis = pick(r, [-1, 0, 1, 1]);
    const dt = pick(r, [1 / 120, 1 / 60, 1 / 30]);
    const touching = Math.abs(x - 5) < 0.8 && y >= 0 && y <= 6;
    const ladder = touching && !chance(r, 0.01) ? LADDER : null;
    const next = step(s, { x, y, ladder, axis, dir: pick(r, [-1, 0, 1]), jump: chance(r, 0.03) }, params, dt);
    if (next.phase === "climbing" || next.phase === "hanging") {
      x = next.x;
      y = next.y;
      vx = 0;
      vy = 0;
    } else {
      if (next.launchVy !== 0 || next.launchVx !== 0) {
        vx = next.launchVx;
        vy = next.launchVy;
      }
      vy -= 20 * dt;
      x += vx * dt;
      y = Math.max(0, next.y + vy * dt);
      if (y === 0) vy = 0;
      if (y === 0) vx *= 0.8;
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
