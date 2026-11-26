import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { type Box, DEFAULT_PARAMS, type Input, type Params, type State, attackBox, initialState, overlaps, phase, step, totalTime } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const box = (id: number, x: number, y = 0, w = 0.6, h = 1): Box => ({ id, x, y, w, h });
const frame = (attack: boolean, targets: Box[], facing = 1, x = 0, y = 0): Input => ({ attack, x, y, facing, targets });

/** Runs a swing frame by frame. `targetsAt(n)` gives the boxes on frame n, counted from 1. */
function swing(targetsAt: (n: number) => Box[], facingAt: (n: number) => number = () => 1, params: Params = P, dt = DT): { frames: number[][]; state: State } {
  let s = initialState();
  const frames: number[][] = [];
  for (let n = 1; n <= 200; n++) {
    s = step(s, frame(n === 1, targetsAt(n), facingAt(n)), params, dt);
    frames.push(s.landed);
    if (!s.swinging) break;
  }
  return { frames, state: s };
}

const hitsOf = (frames: number[][], id: number): number[] => frames.flatMap((landed, i) => (landed.includes(id) ? [i + 1] : []));

test("hit-lands-in-the-active-window", () => {
  const { frames } = swing(() => [box(1, 1)]);
  assert.deepEqual(hitsOf(frames, 1), [8]);
});

test("no-hit-in-wind-up-or-recovery", () => {
  const early = swing((n) => (n <= 7 ? [box(1, 1)] : []));
  assert.deepEqual(hitsOf(early.frames, 1), []);
  const late = swing((n) => (n >= 15 ? [box(2, 1)] : []));
  assert.deepEqual(hitsOf(late.frames, 2), []);
  // The frames on either side of the window do hit.
  assert.deepEqual(hitsOf(swing((n) => (n === 8 ? [box(3, 1)] : [])).frames, 3), [8]);
  assert.deepEqual(hitsOf(swing((n) => (n === 13 ? [box(3, 1)] : [])).frames, 3), [13]);
});

test("one-hit-per-target-per-swing", () => {
  const { frames } = swing(() => [box(1, 1)]);
  assert.equal(hitsOf(frames, 1).length, 1);
});

test("two-targets-both-hit", () => {
  const { frames } = swing(() => [box(1, 0.8), box(2, 1.4)]);
  assert.deepEqual(hitsOf(frames, 1), [8]);
  assert.deepEqual(hitsOf(frames, 2), [8]);
  // The same id twice in the list still counts once.
  assert.deepEqual(hitsOf(swing(() => [box(5, 1), box(5, 1.1)]).frames, 5), [8]);
});

test("box-mirrors-with-facing", () => {
  const both = (): Box[] => [box(1, 1), box(2, -1)];
  const right = swing(both, () => 1);
  assert.deepEqual([hitsOf(right.frames, 1).length, hitsOf(right.frames, 2).length], [1, 0]);
  const left = swing(both, () => -1);
  assert.deepEqual([hitsOf(left.frames, 1).length, hitsOf(left.frames, 2).length], [0, 1]);
});

test("side-is-fixed-for-the-swing", () => {
  const both = (): Box[] => [box(1, 1), box(2, -1)];
  const { frames } = swing(both, (n) => (n === 1 ? 1 : -1));
  assert.equal(hitsOf(frames, 1).length, 1);
  assert.equal(hitsOf(frames, 2).length, 0);
});

test("touching-is-a-miss", () => {
  // Sizes that add up exactly in floating point, so "exactly touching" really is exact.
  const exact = { ...P, offset: 0.25, reach: 1.5, hitHeight: 1 };
  const hits = (target: Box): number => swing(() => [target], () => 1, exact).frames.flat().length;
  // The attack box runs from 0.25 to 1.75 and from -0.5 to 0.5 in height.
  assert.equal(hits(box(1, 2.25, 0, 1, 1)), 0);
  assert.equal(hits(box(1, 1, 1, 0.6, 1)), 0);
  assert.equal(hits(box(1, 2.2, 0, 1, 1)), 1);
  assert.equal(hits(box(1, 1, 0.9, 0.6, 1)), 1);
});

test("long-frame-cannot-skip-the-window", () => {
  const s = step(initialState(), frame(true, [box(1, 1)]), P, 1);
  assert.deepEqual(s.landed, [1]);
  assert.equal(s.swinging, false);
  // A frame that jumps from the wind-up over the whole window.
  let t = step(initialState(), frame(true, [box(2, 1)]), P, 0.05);
  assert.deepEqual(t.landed, []);
  t = step(t, frame(false, [box(2, 1)]), P, 0.2);
  assert.deepEqual(t.landed, [2]);
});

test("new-swing-hits-again", () => {
  let s = initialState();
  let hits = 0;
  for (let round = 0; round < 3; round++) {
    s = step(s, frame(true, [box(1, 1)]), P, DT);
    hits += s.landed.length;
    while (s.swinging) {
      s = step(s, frame(false, [box(1, 1)]), P, DT);
      hits += s.landed.length;
    }
  }
  assert.equal(hits, 3);
});

test("press-during-swing-is-ignored", () => {
  let s = initialState();
  let hits = 0;
  for (let n = 1; n <= 20; n++) {
    s = step(s, frame(true, [box(1, 1)]), P, DT);
    hits += s.landed.length;
  }
  // The button went down on every frame, yet the first swing ran its course: one hit in the window.
  assert.equal(hits, 1);
  assert.equal(s.swinging, true);
});

test("box-without-size-is-never-hit", () => {
  for (const target of [box(1, 1, 0, 0, 1), box(2, 1, 0, 1, 0), box(3, 1, 0, -1, 1), box(4, 1, 0, 1, -1)]) {
    assert.equal(swing(() => [target]).frames.flat().length, 0, `box ${target.id}`);
  }
});

test("edge: the attack box follows the attacker during the swing", () => {
  let s = step(initialState(), frame(true, [box(1, 5)], 1, 0), P, DT);
  for (let n = 2; n <= 7; n++) s = step(s, frame(false, [box(1, 5)], 1, 4), P, DT);
  s = step(s, frame(false, [box(1, 5)], 1, 4), P, DT);
  assert.deepEqual(s.landed, [1]);
});

test("edge: the attacker's side comes back to the state after the swing", () => {
  const { state } = swing(() => [], () => -1);
  assert.equal(state.swinging, false);
  assert.deepEqual(state.hit, []);
});

test("edge: without a press nothing starts", () => {
  const s = step(initialState(), frame(false, [box(1, 1)]), P, DT);
  assert.equal(s.swinging, false);
  assert.deepEqual(s.landed, []);
});

test("edge: boxes overlap on both axes and only then", () => {
  assert.equal(overlaps(box(1, 0), box(2, 0.5)), true);
  assert.equal(overlaps(box(1, 0), box(2, 0.6)), false);
  assert.equal(overlaps(box(1, 0, 0), box(2, 0, 0.99)), true);
  assert.equal(overlaps(box(1, 0, 0), box(2, 0, 1)), false);
  assert.equal(overlaps(box(1, 0), box(2, 5, 5)), false);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: () => number): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyTargets(r: () => number): Box[] {
  return Array.from({ length: int(r, 0, 4) }, (_, i) => ({ id: i, x: real(r, -4, 4), y: real(r, -2, 2), w: real(r, -0.2, 2), h: real(r, -0.2, 2) }));
}

test("property: a hit is a real overlap in the active window, and a target is hit once per swing", (t) => {
  forAll(t, 101, 300, (r) => {
    const params = anyParams(r);
    let s = initialState();
    const counts = new Map<number, number>();
    for (let i = 0; i < 400; i++) {
      const dt = pick(r, [DT, DT, real(r, 0.001, 0.5)]);
      const input = frame(chance(r, 0.3), anyTargets(r), pick(r, [-1, 1]), real(r, -3, 3), real(r, -1, 1));
      const before = s;
      s = step(s, input, params, dt);
      if (!before.swinging) counts.clear();
      const facing = before.swinging ? before.facing : input.facing < 0 ? -1 : 1;
      const started = before.swinging || input.attack;
      for (const id of s.landed) {
        assert.ok(started, "a hit without a swing");
        const target = input.targets.find((x) => x.id === id) as Box;
        assert.ok(overlaps(attackBox(input.x, input.y, facing, params), target), "hit without overlap");
        const from = before.swinging ? before.time : 0;
        assert.ok(from < params.startupTime + params.activeTime && from + dt > params.startupTime, "hit outside the window");
        counts.set(id, (counts.get(id) ?? 0) + 1);
        assert.ok(counts.get(id) === 1, `target ${id} hit twice in one swing`);
      }
      if (!s.swinging) counts.clear();
    }
  });
});

test("property: a swing keeps its side and always ends", (t) => {
  forAll(t, 102, 300, (r) => {
    const params = anyParams(r);
    let s = step(initialState(), frame(true, anyTargets(r), pick(r, [-1, 1])), params, DT);
    const facing = s.facing;
    const limit = Math.ceil(totalTime(params) / DT) + 3;
    for (let i = 0; i < limit && s.swinging; i++) {
      s = step(s, frame(chance(r, 0.5), anyTargets(r), pick(r, [-1, 1])), params, DT);
      assert.equal(s.facing, facing);
    }
    assert.equal(s.swinging, false, `still swinging after ${limit} frames`);
    assert.deepEqual(s.hit, []);
  });
});

test("property: however long the frames, a target inside the reach is hit once per swing", (t) => {
  forAll(t, 103, 300, (r) => {
    const params = anyParams(r);
    const x = params.offset + params.reach / 2;
    const target = box(1, x, 0, params.reach * 0.5, params.hitHeight * 0.5);
    let s = initialState();
    let hits = 0;
    let first = true;
    for (let i = 0; i < 400 && (first || s.swinging); i++) {
      s = step(s, frame(first, [target]), params, pick(r, [DT, 0.05, 0.3, 2]));
      first = false;
      hits += s.landed.length;
    }
    assert.equal(hits, 1);
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState();
  visited.add(phase(s, params));
  for (let i = 0; i < ticks; i++) {
    const before = phase(s, params);
    s = step(s, frame(chance(r, 0.04), anyTargets(r), pick(r, [-1, 1])), params, DT);
    const after = phase(s, params);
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
