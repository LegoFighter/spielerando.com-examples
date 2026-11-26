import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const nothing: Input = { pressed: false, move: 0, floor: 0 };
const dash = (move = 0, floor = 0): Input => ({ pressed: true, move, floor });

function close(actual: number, expected: number, message?: string, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, message ?? `${actual} is not ${expected}`);
}

function run(s: State, input: Input, ticks: number, params: Params = P, dt = DT): State {
  for (let i = 0; i < ticks; i++) s = step(s, input, params, dt);
  return s;
}

/** Runs the ticks of one dash and returns the state on the tick it ends. */
function finishDash(s: State, input: Input, params: Params = P, dt = DT): State {
  for (let i = 0; i < 2000 && s.dashing; i++) s = step(s, input, params, dt);
  return s;
}

/** A character in the air with room to fall, not on any ground. */
const flying = (over: Partial<State> = {}): State => ({ ...initialState(P), y: 50, grounded: false, ...over });
const sky: Input = { pressed: false, move: 0, floor: -1000 };

test("dash-covers-dash-speed-times-dash-time", () => {
  let s = step(initialState(P), dash(1), P, DT);
  assert.equal(phase(s), "dashing");
  s = finishDash(s, nothing);
  close(s.x, P.dashSpeed * P.dashTime);
});

test("dash-goes-the-way-the-player-pushed", () => {
  const left = finishDash(step(initialState(P), dash(-1), P, DT), nothing);
  assert.ok(left.x < 0);
  const right = finishDash(step(initialState(P), dash(1), P, DT), nothing);
  assert.ok(right.x > 0);
});

test("dash-without-a-direction-goes-the-way-it-faces", () => {
  let s = run(initialState(P), { ...nothing, move: -1 }, 3);
  s = run(s, nothing, 3);
  assert.equal(s.facing, -1);
  const end = finishDash(step(s, dash(0), P, DT), nothing);
  assert.ok(end.x < s.x);
});

test("dash-keeps-its-direction-when-the-stick-changes", () => {
  let s = step(initialState(P), dash(1), P, DT);
  s = finishDash(s, { ...nothing, move: -1 });
  close(s.x, P.dashSpeed * P.dashTime);
});

test("dash-ignores-gravity", () => {
  let s = flying({ vy: -15 });
  s = step(s, { ...dash(1), floor: -1000 }, P, DT);
  const y = s.y;
  assert.equal(s.vy, 0);
  s = run(s, sky, 3);
  assert.equal(s.y, y, "no fall while dashing");
});

test("fall-speed-starts-over-after-a-dash", () => {
  let s = flying({ vy: -15 });
  s = finishDash(step(s, { ...dash(1), floor: -1000 }, P, DT), sky);
  assert.equal(s.vy, 0);
  s = step(s, sky, P, DT);
  close(s.vy, -P.gravity * DT);
});

test("cooldown-blocks-a-second-dash", () => {
  let s = finishDash(step(initialState(P), dash(1), P, DT), nothing);
  assert.equal(phase(s), "cooling");
  s = step(s, dash(1), P, DT);
  assert.equal(s.dashing, false);
});

test("press-during-a-dash-does-nothing", () => {
  let s = step(initialState(P), dash(1), P, DT);
  const left = s.dashLeft;
  s = step(s, dash(-1), P, DT);
  assert.equal(s.dashDir, 1);
  close(s.dashLeft, left - DT);
});

test("dash-works-again-after-the-cooldown", () => {
  let s = finishDash(step(initialState(P), dash(1), P, DT), nothing);
  s = run(s, nothing, Math.ceil(P.cooldownTime / DT) + 1);
  assert.equal(phase(s), "ready");
  s = step(s, dash(1), P, DT);
  assert.equal(s.dashing, true);
});

test("cooldown-counts-from-the-end-of-the-dash", () => {
  const long = { ...P, dashTime: 0.6, cooldownTime: 0.3 };
  let s = step(initialState(long), dash(1), long, DT);
  s = run(s, nothing, 20, long);
  assert.equal(s.dashing, true, "still dashing after 0.33 s");
  s = finishDash(s, nothing, long);
  close(s.cooldownLeft, long.cooldownTime);
});

test("air-dash-is-used-up-until-landing", () => {
  let s = flying();
  s = finishDash(step(s, { ...dash(1), floor: -1000 }, P, DT), sky);
  s = run(s, sky, Math.ceil(P.cooldownTime / DT) + 2);
  assert.equal(phase(s), "spent");
  s = step(s, { ...dash(1), floor: -1000 }, P, DT);
  assert.equal(s.dashing, false, "no second air dash");
});

test("landing-gives-the-dashes-back", () => {
  let s = flying({ dashesLeft: 0, y: 0.5, vy: -3 });
  s = run(s, nothing, 30);
  assert.equal(s.grounded, true);
  assert.equal(s.dashesLeft, P.dashes);
});

test("running-off-a-ledge-in-a-dash-uses-the-air-dash", () => {
  let s = step(initialState(P, 0), dash(1), P, DT);
  s = finishDash(s, { ...nothing, floor: -5 });
  assert.equal(s.grounded, false);
  assert.equal(s.dashesLeft, P.dashes - 1);
});

test("dash-distance-does-not-depend-on-frame-rate", () => {
  const ends = [1 / 15, 1 / 30, 1 / 60, 1 / 144, 1 / 240].map((dt) => finishDash(step(initialState(P), dash(1), P, dt), nothing, P, dt).x);
  for (const x of ends) close(x, P.dashSpeed * P.dashTime);
});

test("extra-dashes-allow-more-air-dashes", () => {
  const twice = { ...P, dashes: 2 };
  let s = flying({ dashesLeft: 2 });
  for (let n = 0; n < 2; n++) {
    s = step(s, { ...dash(1), floor: -1000 }, twice, DT);
    assert.equal(s.dashing, true, `air dash ${n + 1}`);
    s = run(finishDash(s, sky, twice), sky, Math.ceil(twice.cooldownTime / DT) + 2, twice);
  }
  assert.equal(phase(s), "spent");
});

test("edge: a press on the very tick the cooldown ends is not lost to rounding", () => {
  const slow = { ...P, cooldownTime: 0.1 };
  let s = finishDash(step(initialState(slow), dash(1), slow, 1 / 100), nothing, slow, 1 / 100);
  s = run(s, nothing, 10, slow, 1 / 100);
  assert.equal(phase(s), "ready");
});

test("edge: a floor that rises during a dash lifts the character with it", () => {
  let s = step(initialState(P), dash(1), P, DT);
  s = step(s, { ...nothing, floor: 0.4 }, P, DT);
  assert.equal(s.y, 0.4);
  assert.equal(s.grounded, true);
});

test("property: every dash covers exactly its distance, whatever the frames", (t) => {
  forAll(t, 91, 400, (r) => {
    const params = { ...P, dashSpeed: real(r, 6, 40), dashTime: real(r, 0.05, 0.6) };
    const dir = pick(r, [-1, 1]);
    let s = step(initialState(params), dash(dir), params, real(r, 1 / 240, 1 / 15));
    const x0 = s.x;
    const first = Math.abs(x0);
    for (let i = 0; i < 4000 && s.dashing; i++) s = step(s, nothing, params, real(r, 1 / 240, 1 / 15));
    close(Math.abs(s.x), params.dashSpeed * params.dashTime, undefined, 1e-6);
    assert.ok(first <= params.dashSpeed * params.dashTime + 1e-9);
  });
});

test("property: the character never has more dashes than allowed", (t) => {
  forAll(t, 92, 300, (r) => {
    const params = { ...P, dashes: int(r, 1, 3), cooldownTime: real(r, 0.05, 1) };
    let s = initialState(params);
    let spent = 0;
    for (let i = 0; i < 600; i++) {
      const input: Input = { pressed: chance(r, 0.2), move: pick(r, [-1, 0, 1]), floor: chance(r, 0.5) ? -4 : 0 };
      const before = s;
      s = step(s, input, params, DT);
      if (s.dashing && !before.dashing) spent++;
      if (s.grounded && !s.dashing) spent = 0;
      assert.ok(s.dashesLeft >= 0 && s.dashesLeft <= params.dashes);
      assert.ok(spent <= params.dashes + 1);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  let move = 0;
  let floor = 0;
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    if (chance(r, 0.05)) move = pick(r, [-1, 0, 1]);
    if (chance(r, 0.02)) floor = floor === 0 ? -3 : 0;
    const before = phase(s);
    s = step(s, { pressed: chance(r, 0.05), move, floor }, params, DT);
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
