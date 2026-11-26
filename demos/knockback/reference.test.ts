import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Hit, type Input, type Params, type State, initialState, phase, pushOf, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const idle: Input = { moveX: 0, moveY: 0, hit: null };
const hitFrom = (fromX: number, fromY: number, power = 1): Input => ({ moveX: 0, moveY: 0, hit: { fromX, fromY, power } });

function run(s: State, ticks: number, input: Input = idle, params: Params = P): State {
  let next = s;
  for (let i = 0; i < ticks; i++) next = step(next, input, params, DT);
  return next;
}

/** Hit from the left, on a character at the origin. */
const launched = (params: Params = P) => step(initialState(params), hitFrom(-2, 0), params, DT);

test("push-points-away-from-the-hit", () => {
  const side = launched();
  assert.equal(side.vx, 9);
  assert.equal(side.vy, 0);
  const diagonal = step(initialState(P), hitFrom(-3, -4), P, DT);
  assert.ok(Math.abs(diagonal.vx - 5.4) < 1e-9);
  assert.ok(Math.abs(diagonal.vy - 7.2) < 1e-9);
});

test("push-sets-the-speed-it-does-not-add", () => {
  const running: State = { ...initialState(P), vx: -5 };
  const toward = step(running, hitFrom(-2, 0), P, DT);
  const standing = launched();
  assert.equal(toward.vx, standing.vx);
  assert.equal(toward.vx, 9);
});

test("stronger-hits-push-harder", () => {
  assert.equal(step(initialState(P), hitFrom(-2, 0, 2), P, DT).vx, 18);
  assert.equal(step(initialState(P), hitFrom(-2, 0, 0.5), P, DT).vx, 4.5);
});

test("input-is-ignored-while-launched", () => {
  const against = step(launched(), { moveX: 1, moveY: 0, hit: null }, P, DT);
  const alone = step(launched(), idle, P, DT);
  assert.equal(against.vx, alone.vx);
  assert.ok(against.vx > 0);
});

test("control-returns-after-the-stun", () => {
  let s = launched();
  let ticks = 0;
  while (phase(s) === "launched") {
    s = step(s, idle, P, DT);
    ticks++;
    assert.ok(ticks < 60);
  }
  assert.ok(ticks >= 14 && ticks <= 16, `control came back after ${ticks} ticks`);
  const steering = step(s, { moveX: 1, moveY: 0, hit: null }, P, DT);
  assert.equal(steering.vx, P.runSpeed);
});

test("push-fades-to-zero-as-control-returns", () => {
  let s = launched();
  s = run(s, 5);
  assert.ok(Math.abs(s.vx - 6) < 0.01, `speed ${s.vx}`);
  while (phase(s) === "launched") s = step(s, idle, P, DT);
  assert.equal(s.vx, 0);
});

test("hit-during-protection-does-nothing", () => {
  const protectedOne = run(launched(), 20);
  assert.equal(phase(protectedOne), "recovering");
  const again = step(protectedOne, hitFrom(-2, 0), P, DT);
  const without = step(protectedOne, idle, P, DT);
  assert.deepEqual(again, without);
});

test("protection-ends-and-hits-work-again", () => {
  const waited = run(launched(), 60);
  assert.equal(phase(waited), "free");
  const hitAgain = step(waited, hitFrom(-2, 0), P, DT);
  assert.equal(phase(hitAgain), "launched");
  assert.equal(hitAgain.vx, 9);
});

test("hit-on-the-same-spot-still-pushes", () => {
  const s = step(initialState(P, 3, 4), hitFrom(3, 4), P, DT);
  assert.equal(s.vx, 0);
  assert.equal(s.vy, 9);
  assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y));
});

test("resistance-shrinks-the-push", () => {
  const half = { ...P, resistance: 0.5 };
  assert.equal(launched(half).vx, 4.5);
  const all = { ...P, resistance: 1 };
  const s = launched(all);
  assert.equal(s.vx, 0);
  assert.equal(phase(s), "launched");
});

test("huge-hit-is-capped", () => {
  const s = step(initialState(P), hitFrom(-2, 0, 100), P, DT);
  assert.equal(s.vx, P.maxPushSpeed);
});

test("zero-power-hit-does-nothing", () => {
  const s = step(initialState(P), hitFrom(-2, 0, 0), P, DT);
  assert.equal(phase(s), "free");
  assert.equal(s.vx, 0);
  const negative = step(initialState(P), hitFrom(-2, 0, -3), P, DT);
  assert.equal(phase(negative), "free");
});

test("edge: a long time step ends the push, it does not turn it around", () => {
  const s = step(launched(), idle, P, 0.4);
  assert.equal(s.vx, 0);
  assert.equal(s.vy, 0);
  assert.equal(phase(s), "recovering");
});

test("edge: a hit that lands exactly as protection runs out still works", () => {
  let s = launched();
  while (s.protectLeft > 0) s = step(s, idle, P, DT);
  assert.equal(phase(step(s, hitFrom(-2, 0), P, DT)), "launched");
});

test("edge: moving diagonally is no faster than moving straight", () => {
  const s = step(initialState(P), { moveX: 1, moveY: 1, hit: null }, P, DT);
  assert.ok(Math.abs(Math.hypot(s.vx, s.vy) - P.runSpeed) < 1e-9);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

/** Any values from the ranges mechanic.json lists, each now and then at its lowest or highest. */
function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyInput(r: Rng): Input {
  const hit: Hit | null = chance(r, 0.06) ? { fromX: pick(r, [0, real(r, -5, 5)]), fromY: pick(r, [0, real(r, -5, 5)]), power: pick(r, [0, -1, real(r, 0, 3), 100]) } : null;
  return { moveX: real(r, -1.5, 1.5), moveY: real(r, -1.5, 1.5), hit };
}

test("property: nothing is ever faster than the cap or the player's own speed, and nothing is not a number", (t) => {
  forAll(t, 71, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 300; tick++) {
      s = step(s, anyInput(r), params, real(r, 1 / 240, 1 / 15));
      const speed = Math.hypot(s.vx, s.vy);
      assert.ok(Number.isFinite(speed) && Number.isFinite(s.x) && Number.isFinite(s.y));
      assert.ok(speed <= Math.max(params.maxPushSpeed, params.runSpeed) + 1e-9, `speed ${speed}`);
    }
  });
});

test("property: with no new hit, a push only gets slower and keeps its direction", (t) => {
  forAll(t, 72, 400, (r) => {
    const params = anyParams(r);
    let s = step(initialState(params), hitFrom(real(r, -5, 5), real(r, -5, 5), real(r, 0.2, 3)), params, DT);
    while (phase(s) === "launched") {
      const before = s;
      s = step(s, { moveX: real(r, -1, 1), moveY: real(r, -1, 1), hit: null }, params, real(r, 1 / 240, 1 / 15));
      assert.ok(Math.hypot(s.vx, s.vy) <= Math.hypot(before.vx, before.vy) + 1e-9);
      assert.ok(s.vx * before.vx >= -1e-12 && s.vy * before.vy >= -1e-12, "the push turned around");
    }
  });
});

test("property: a hit inside protection changes nothing", (t) => {
  forAll(t, 73, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 200; tick++) {
      const input = anyInput(r);
      const dt = real(r, 1 / 240, 1 / 15);
      const next = step(s, input, params, dt);
      if (s.protectLeft > 0) assert.deepEqual(next, step(s, { ...input, hit: null }, params, dt));
      assert.ok(next.protectLeft >= next.stunLeft);
      s = next;
    }
  });
});

test("model-matches-code", () => {
  const { model } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
  const listed = new Set<string>(model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const states = new Set<string>(model.states.map((s: { id: string }) => s.id));
  const start = model.states.find((s: { start?: boolean }) => s.start).id;
  const sets: Params[] = [P, ...LISTED.flatMap(({ name, min, max }) => [{ ...P, [name]: min }, { ...P, [name]: max }])];
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>();
  for (const [index, params] of sets.entries()) {
    for (let run = 0; run < 12; run++) {
      const r = seeded(9000 + index * 100 + run);
      let s = initialState(params);
      let before = phase(s);
      assert.equal(before, start);
      seenStates.add(before);
      for (let tick = 0; tick < 500; tick++) {
        s = step(s, anyInput(r), params, DT);
        const after = phase(s);
        assert.ok(states.has(after), `the code reached "${after}", which the model does not list`);
        seenStates.add(after);
        if (after !== before) {
          const key = `${before}>${after}`;
          assert.ok(listed.has(key), `the code moved ${key}, which the model does not list`);
          seenMoves.add(key);
        }
        before = after;
      }
    }
  }
  for (const id of states) assert.ok(seenStates.has(id), `the code never reached "${id}"`);
  for (const key of listed) assert.ok(seenMoves.has(key), `the code never made the move ${key}`);
});
