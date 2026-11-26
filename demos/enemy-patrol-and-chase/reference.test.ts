import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, canSee, initialState, phase, ranges, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const DT = 1 / 60;
const away: Input = { playerX: 1000, hidden: false };
const player = (playerX: number, hidden = false): Input => ({ playerX, hidden });
const at = (over: Partial<State>): State => ({ ...initialState(P), ...over });
const near = (a: number, b: number, why = "") => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b} ${why}`);

/** Ticks for the given seconds with the same input. */
function run(state: State, input: Input, seconds: number, params: Params = P): State {
  let s = state;
  for (let i = 0; i < Math.round(seconds / DT); i++) s = step(s, input, params, DT);
  return s;
}

test("patrols-between-its-two-ends", () => {
  let s = initialState(P);
  let low = 0;
  let high = 0;
  for (let i = 0; i < 20 * 60; i++) {
    s = step(s, away, P, DT);
    low = Math.min(low, s.x);
    high = Math.max(high, s.x);
    assert.equal(s.mode, "patrol");
  }
  near(low, -P.patrolRadius);
  near(high, P.patrolRadius);
});

test("turns-around-at-each-end", () => {
  let s = run(initialState(P), away, P.patrolRadius / P.patrolSpeed + 0.1);
  assert.equal(s.facing, -1);
  assert.ok(s.x < P.patrolRadius, "it did not walk back");
  s = run(s, away, 2 * (P.patrolRadius / P.patrolSpeed) + 0.2);
  assert.equal(s.facing, 1);
  assert.ok(s.x > -P.patrolRadius);
});

test("notices-the-player-in-front-after-a-pause", () => {
  let s = step(initialState(P), player(6), P, DT);
  assert.equal(phase(s), "noticing");
  const standing = s.x;
  s = run(s, player(6), 0.4);
  assert.equal(phase(s), "noticing");
  assert.equal(s.x, standing, "it walks while it is noticing");
  s = run(s, player(6), 0.15);
  assert.equal(phase(s), "chasing");
});

test("does-not-see-behind-except-very-close", () => {
  assert.equal(phase(step(initialState(P), player(-6), P, DT)), "patrol");
  assert.equal(phase(step(initialState(P), player(-2.5), P, DT)), "patrol");
  assert.equal(phase(step(initialState(P), player(-1.5), P, DT)), "noticing");
});

test("walls-block-sight", () => {
  const s = run(initialState(P), player(3, true), 2);
  assert.equal(phase(s), "patrol");
  assert.equal(canSee(initialState(P), player(0.5, true), P), false, "even a player right next to it is hidden by a wall");
});

test("keeps-chasing-past-the-notice-range", () => {
  const chasing = at({ mode: "chasing" });
  assert.equal(canSee(chasing, player(9), P), true);
  assert.equal(canSee(at({ mode: "patrol" }), player(9), P), false);
  assert.equal(phase(step(chasing, player(9), P, DT)), "chasing");
  assert.equal(phase(step(chasing, player(12), P, DT)), "searching");
});

test("searches-the-last-seen-place-then-gives-up-and-returns", () => {
  let s = at({ x: 4, mode: "chasing", facing: 1 });
  s = step(s, player(8), P, DT);
  assert.equal(s.lastSeenX, 8);
  s = step(s, away, P, DT);
  assert.equal(phase(s), "searching");
  s = run(s, away, 1.5);
  assert.equal(s.x, 8, "it did not go to the last place it saw the player");
  assert.equal(phase(s), "searching");
  s = run(s, away, 1.6);
  assert.equal(phase(s), "returning");
  let ticks = 0;
  while (phase(s) === "returning" && ticks++ < 60 * 10) s = step(s, away, P, DT);
  assert.equal(phase(s), "patrol");
  assert.equal(s.x, 0, "it went back on the route somewhere other than home");
});

test("a-player-seen-again-while-searching-is-chased-at-once", () => {
  const s = step(at({ x: 8, mode: "searching", timer: 2, lastSeenX: 8, facing: 1 }), player(12), P, DT);
  assert.equal(phase(s), "chasing");
});

test("stays-inside-the-leash", () => {
  let s = at({ mode: "chasing" });
  let x = 10;
  for (let i = 0; i < 60 * 30; i++) {
    x += 6 * DT;
    s = step(s, player(x), P, DT);
    assert.ok(Math.abs(s.x - s.home) <= ranges(P).leash + 1e-9, `at ${s.x}`);
  }
  assert.notEqual(phase(s), "chasing", "a player outside the leash must be given up");
});

test("chase-does-not-overshoot-the-player", () => {
  const s = step(at({ mode: "chasing" }), player(3), P, 1);
  assert.equal(s.x, 3);
  const again = step(s, player(3), P, 1);
  assert.equal(again.x, 3, "it must stand on the player and not jitter around it");
});

test("edge: Standing on the edge of sight", () => {
  // Noticed at 7, kept up to 11: moving the player between 7 and 11 never flips the enemy between modes.
  let s = step(initialState(P), player(6.9), P, DT);
  s = run(s, player(6.9), 0.6);
  assert.equal(phase(s), "chasing");
  for (const x of [7.1, 8, 10.9, 7.01]) assert.equal(phase(step(s, player(x), P, DT)), "chasing");
});

test("edge: A lose range smaller than the notice range", () => {
  const params = { ...P, loseRange: 3, sightRange: 7 };
  assert.equal(ranges(params).lose, 7);
  assert.equal(canSee(at({ mode: "chasing" }), player(6.5), params), true);
});

test("edge: Placed outside its own route", () => {
  const s = run(at({ x: 9, facing: 1 }), away, 2.6);
  assert.ok(s.x <= P.patrolRadius + 1e-9, `still at ${s.x}`);
  assert.equal(s.mode, "patrol");
});

test("edge: Strange values", () => {
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const s = step(initialState(P), player(bad), P, DT);
    assert.equal(s.mode, "patrol");
    assert.ok(Number.isFinite(s.x));
  }
  const still = step(initialState(P), away, P, Number.NaN);
  assert.equal(still.x, 0);
});

test("edge: The player vanishes while the enemy is noticing", () => {
  const s = step(at({ mode: "noticing", timer: 0.3, facing: 1 }), away, P, DT);
  assert.equal(phase(s), "patrol");
});

function randomInput(r: Rng, previous: Input): Input {
  return {
    playerX: chance(r, 0.04) ? real(r, -30, 30) : previous.playerX,
    hidden: chance(r, 0.03) ? !previous.hidden : previous.hidden,
  };
}

function randomParams(r: Rng): Params {
  return {
    patrolSpeed: real(r, 0.5, 8),
    chaseSpeed: real(r, 1, 15),
    patrolRadius: real(r, 1, 30),
    sightRange: real(r, 2, 30),
    loseRange: real(r, 3, 50),
    senseRange: real(r, 0.5, 6),
    noticeTime: real(r, 0.1, 3),
    searchTime: real(r, 0.5, 10),
    leashRange: real(r, 5, 100),
  };
}

test("property: stays inside the leash and never moves faster than its speed", (t) => {
  forAll(t, 111, 300, (r) => {
    const params = randomParams(r);
    const { leash } = ranges(params);
    let s = initialState(params);
    let input: Input = { playerX: real(r, -30, 30), hidden: false };
    for (let i = 0; i < 500; i++) {
      input = randomInput(r, input);
      const dt = pick(r, [DT, 0.1, 0.5]);
      const before = s;
      s = step(before, input, params, dt);
      assert.ok(Math.abs(s.x - s.home) <= leash + 1e-9, `at ${s.x}`);
      assert.ok(Math.abs(s.x - before.x) <= Math.max(params.chaseSpeed, params.patrolSpeed) * dt + 1e-9, "moved too fast");
      if (before.mode === "noticing" && s.mode === "noticing") assert.equal(s.x, before.x);
      if (s.mode === "chasing" && before.mode === "noticing") assert.ok(canSee(before, input, params), "chased without seeing");
    }
  });
});

test("model-matches-code", () => {
  const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
  const states = new Set<string>(spec.model.states.map((s: { id: string }) => s.id));
  const listed = new Set<string>(spec.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = spec.model.states.find((s: { start?: boolean }) => s.start).id;
  assert.equal(phase(initialState(P)), start);

  const sets: Params[] = [P];
  for (const p of spec.spec.parameters as { name: keyof Params; min: number; max: number }[]) {
    sets.push({ ...P, [p.name]: p.min }, { ...P, [p.name]: p.max });
  }
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>([start]);
  sets.forEach((params, k) => {
    for (let run = 0; run < 40; run++) {
      const r = seeded(k * 1000 + run);
      let s = initialState(params);
      let input: Input = { playerX: real(r, -30, 30), hidden: false };
      for (let i = 0; i < 600; i++) {
        input = randomInput(r, input);
        const before = phase(s);
        s = step(s, input, params, pick(r, [DT, DT, 0.1, 0.5]));
        const after = phase(s);
        seenStates.add(after);
        seenMoves.add(`${before}>${after}`);
      }
    }
  });
  for (const move of seenMoves) assert.ok(listed.has(move), `the code does ${move}, the model does not list it`);
  for (const move of listed) assert.ok(seenMoves.has(move), `the model lists ${move}, the code never does it`);
  for (const id of states) assert.ok(seenStates.has(id), `state ${id} never happens`);
  for (const id of seenStates) assert.ok(states.has(id), `state ${id} is not in the model`);
});
