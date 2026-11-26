import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, crossesGrabZone, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const TOP = 10;

const input = (over: Partial<Input> = {}): Input => ({ up: false, down: false, ledge: TOP, floor: 0, ...over });

function inTheAir(over: Partial<State> = {}): State {
  return { y: TOP - P.handHeight + 0.2, vy: -15, grounded: false, anchor: null, climbLeft: 0, regrabLeft: 0, ...over };
}

function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
}

/** A body that has just caught the ledge at TOP. */
function hanging(): State {
  const s = step(inTheAir(), input(), P, DT);
  assert.equal(phase(s), "hang");
  return s;
}

test("falling-past-a-ledge-grabs-it", () => {
  const s = step(inTheAir(), input(), P, DT);
  assert.equal(s.anchor, TOP);
  near(s.y, TOP - P.handHeight);
  assert.equal(s.vy, 0);
  assert.equal(phase(s), "hang");
});

test("rising-past-a-ledge-does-not-grab", () => {
  const s = step(inTheAir({ y: TOP - P.handHeight - 0.2, vy: 10 }), input(), P, DT);
  assert.equal(phase(s), "air");
  assert.ok(s.vy > 0);
});

test("a-fast-fall-cannot-skip-the-ledge", () => {
  const fast = inTheAir({ y: TOP - P.handHeight + 0.5, vy: -20 });
  const dt = 0.1;
  const to = fast.y + fast.vy * dt + P.handHeight;
  assert.ok(fast.y + P.handHeight > TOP && to < TOP - P.reach, "the hands start above the zone and end below it");
  const s = step(fast, input(), P, dt);
  assert.equal(phase(s), "hang");
  near(s.y, TOP - P.handHeight);
});

test("hanging-holds-still", () => {
  let s = hanging();
  const held = s.y;
  for (let tick = 0; tick < 300; tick++) {
    s = step(s, input(), P, DT);
    assert.equal(s.y, held);
    assert.equal(s.vy, 0);
    assert.equal(phase(s), "hang");
  }
});

test("up-climbs-onto-the-ledge", () => {
  let s = step(hanging(), input({ up: true }), P, DT);
  assert.equal(phase(s), "climb");
  let ticks = 0;
  while (phase(s) === "climb" && ticks < 200) {
    const before = s.y;
    s = step(s, input({ floor: TOP }), P, DT);
    ticks++;
    assert.ok(s.y >= before);
  }
  assert.equal(phase(s), "ground");
  assert.equal(s.y, TOP);
  assert.equal(s.grounded, true);
  assert.ok(Math.abs(ticks * DT - P.climbTime) < 2 * DT, `${ticks} ticks`);
});

test("down-lets-go-and-falls", () => {
  let s = step(hanging(), input({ down: true }), P, DT);
  assert.equal(phase(s), "air");
  const letGoAt = s.y;
  for (let tick = 0; tick < 10; tick++) s = step(s, input({ ledge: null }), P, DT);
  assert.ok(s.y < letGoAt);
  assert.ok(s.vy < 0);
});

test("no-instant-regrab", () => {
  const dropped = step(hanging(), input({ down: true }), P, DT);
  // The hands are still exactly at the corner, and the ledge is still there.
  const s = step(dropped, input(), P, DT);
  assert.equal(phase(s), "air");
  // After the wait, a ledge at the hands is caught again.
  let w = dropped;
  for (let tick = 0; tick < 30; tick++) w = step(w, input({ ledge: null }), P, DT);
  const ledge = w.y + P.handHeight + 0.2;
  assert.equal(phase(step(w, input({ ledge }), P, DT)), "hang");
  // Before the wait is over, the same ledge is ignored.
  let early = dropped;
  for (let tick = 0; tick < 5; tick++) early = step(early, input({ ledge: null }), P, DT);
  assert.equal(phase(step(early, input({ ledge: early.y + P.handHeight + 0.2 }), P, DT)), "air");
});

test("a-ledge-that-vanishes-lets-go", () => {
  let s = step(hanging(), input({ ledge: null }), P, DT);
  assert.equal(phase(s), "air");
  for (let tick = 0; tick < 5; tick++) s = step(s, input({ ledge: null }), P, DT);
  assert.ok(s.vy < 0);
});

test("landing-beats-grabbing", () => {
  const s = step(inTheAir({ y: 0.1, vy: -15 }), input({ ledge: 1.5 }), P, DT);
  assert.equal(s.grounded, true);
  assert.equal(s.anchor, null);
  assert.equal(s.y, 0);
});

test("a-ledge-out-of-reach-is-not-grabbed", () => {
  // The hands are already below the zone: that ledge is behind them.
  const below = step(inTheAir({ y: TOP - P.handHeight - P.reach - 1, vy: -5 }), input(), P, DT);
  assert.equal(phase(below), "air");
  // The hands are still far above it.
  const above = step(inTheAir({ y: TOP - P.handHeight + 3, vy: -5 }), input(), P, DT);
  assert.equal(phase(above), "air");
});

// The cases from edgeCases that the tests above do not already hold.

test("edge: a climb cannot be cancelled by letting go", () => {
  let s = step(hanging(), input({ up: true }), P, DT);
  s = step(s, input({ down: true, floor: TOP }), P, DT);
  assert.equal(phase(s), "climb");
});

test("edge: up and down together climb", () => {
  assert.equal(phase(step(hanging(), input({ up: true, down: true }), P, DT)), "climb");
});

test("edge: if the floor is not raised after a climb the body falls off again", () => {
  let s = step(hanging(), input({ up: true }), P, DT);
  while (phase(s) === "climb") s = step(s, input({ floor: 0 }), P, DT);
  assert.equal(phase(s), "ground");
  s = step(s, input({ floor: 0, ledge: null }), P, DT);
  assert.equal(phase(s), "air");
  // With the floor raised to the ledge, it stands.
  let t = step(hanging(), input({ up: true }), P, DT);
  while (phase(t) === "climb") t = step(t, input({ floor: TOP }), P, DT);
  assert.equal(phase(step(t, input({ floor: TOP, ledge: null }), P, DT)), "ground");
});

test("edge: stepping off one ledge with the hands at the next one catches it", () => {
  const s = step(initialState(P, 8.3), input({ floor: 0 }), P, DT);
  assert.equal(phase(s), "hang");
});

test("edge: the grab zone test sees a stretch, not a point", () => {
  assert.equal(crossesGrabZone(12, 5, 10, 0.6), true);
  assert.equal(crossesGrabZone(9.2, 9.0, 10, 0.6), false);
  assert.equal(crossesGrabZone(10.4, 10.2, 10, 0.6), false);
  assert.equal(crossesGrabZone(10, 10, 10, 0.6), true);
});

const MECHANIC = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const LISTED: { name: keyof Params; min: number; max: number }[] = MECHANIC.spec.parameters;

/** The defaults, then every parameter at its lowest and at its highest with the rest left alone. */
function parameterSets(): Params[] {
  const sets: Params[] = [DEFAULT_PARAMS];
  for (const { name, min, max } of LISTED) for (const value of [min, max]) sets.push({ ...DEFAULT_PARAMS, [name]: value });
  return sets;
}

/** One body driven by seeded random input: it starts in the air, on the ground or hanging, the ground
    drops away, ledges turn up near its hands and the player asks to climb or let go. After a climb the
    ground is raised to the ledge, as the game must do. Every change of phase is added to `seen`. */
function drive(params: Params, r: Rng, ticks: number, seen: Set<string>, visited: Set<string>) {
  let floor = pick(r, [0, 0, -20]);
  let s: State = chance(r, 0.5) ? initialState(params, floor) : { y: real(r, 5, 25), vy: real(r, -10, 6), grounded: false, anchor: null, climbLeft: 0, regrabLeft: 0 };
  let ledge: number | null = null;
  visited.add(phase(s));
  for (let tick = 0; tick < ticks; tick++) {
    if (chance(r, 0.03)) floor = pick(r, [floor, floor, 0, -20, s.y - 0.4, s.y + 0.3 - 1]);
    if (chance(r, 0.15)) ledge = chance(r, 0.15) ? null : s.y + params.handHeight + real(r, -0.5, 2.5);
    const before = phase(s);
    s = step(s, { up: chance(r, 0.04), down: chance(r, 0.02), ledge, floor }, params, pick(r, [DT, DT, 1 / 30]));
    const after = phase(s);
    visited.add(after);
    if (before === "climb" && after === "ground") floor = s.y;
    if (after !== before) seen.add(`${before}>${after}`);
  }
}

test("model-matches-code", () => {
  const states = new Set<string>(MECHANIC.model.states.map((x: { id: string }) => x.id));
  const moves = new Set<string>(MECHANIC.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = MECHANIC.model.states.find((x: { start?: boolean }) => x.start).id;
  assert.equal(phase(initialState(DEFAULT_PARAMS)), start);

  const everySeen = new Set<string>();
  const everyVisited = new Set<string>();
  parameterSets().forEach((params, i) => {
    const seen = new Set<string>();
    const visited = new Set<string>();
    for (let episode = 0; episode < 150; episode++) drive(params, seeded(1000 * i + episode), 400, seen, visited);
    // Nothing happens that the model does not list.
    for (const move of seen) assert.ok(moves.has(move), `the code makes the move ${move}, which the model does not list`);
    for (const id of visited) assert.ok(states.has(id), `the code reaches ${id}, which the model does not list`);
    seen.forEach((m) => everySeen.add(m));
    visited.forEach((v) => everyVisited.add(v));
  });
  // Everything the model lists happens.
  for (const move of moves) assert.ok(everySeen.has(move), `the move ${move} never happens`);
  for (const id of states) assert.ok(everyVisited.has(id), `the state ${id} is never reached`);
});

test("property: only a body that is not rising ever grabs, and the hands end on the corner", (t) => {
  forAll(t, 91, 500, (r) => {
    let s: State = { y: real(r, 5, 40), vy: real(r, -20, 12), grounded: false, anchor: null, climbLeft: 0, regrabLeft: 0 };
    for (let tick = 0; tick < 150; tick++) {
      const before = s;
      s = step(s, { up: false, down: chance(r, 0.05), ledge: chance(r, 0.6) ? s.y + P.handHeight + real(r, -1, 3) : null, floor: -1e9 }, P, real(r, 1 / 240, 1 / 10));
      if (phase(before) === "air" && phase(s) === "hang") {
        assert.ok(before.vy <= 0, `grabbed while rising at ${before.vy}`);
        near(s.y + P.handHeight, s.anchor as number);
      }
    }
  });
});

test("property: a hanging body does not move", (t) => {
  forAll(t, 92, 400, (r) => {
    let s = hanging();
    for (let tick = 0; tick < 100; tick++) {
      const before = s;
      s = step(s, { up: false, down: false, ledge: TOP, floor: real(r, -50, 0) }, P, real(r, 1 / 240, 1 / 10));
      assert.equal(s.y, before.y);
      assert.equal(s.vy, 0);
    }
  });
});

test("property: after letting go, the next grab waits for the regrab time", (t) => {
  forAll(t, 93, 400, (r) => {
    const params = { ...P, regrabTime: real(r, 0, 1) };
    let s: State = { y: 200, vy: 0, grounded: false, anchor: null, climbLeft: 0, regrabLeft: 0 };
    let since = Infinity;
    for (let tick = 0; tick < 400; tick++) {
      const before = s;
      const dt = real(r, 1 / 240, 1 / 30);
      s = step(s, { up: false, down: chance(r, 0.3), ledge: s.y + params.handHeight + real(r, -0.5, 1), floor: -1e9 }, params, dt);
      since += dt;
      if (phase(before) === "hang" && phase(s) === "air") since = 0;
      if (phase(before) === "air" && phase(s) === "hang") {
        assert.ok(since >= params.regrabTime - 1e-6, `grabbed again after ${since}s`);
      }
    }
  });
});
