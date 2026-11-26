import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, candidates, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const DT = 1 / 60;
const POOL = [10, 11, 12, 13, 14];
const go = (over: Partial<Input> = {}): Input => ({ trigger: true, pool: POOL, roll: 0.1, pick: 0, ...over });
const idle: Input = { trigger: false, pool: POOL, roll: 0.9, pick: 0 };
/** Lets `seconds` pass in steps of one tick with nothing happening. */
function wait(s: State, seconds: number, params: Params = P): State {
  for (let t = 0; t < seconds; t += DT) s = step(s, idle, params, DT);
  return s;
}
/** Says one line and lets it end, so the next one is only held back by the silence. */
function sayAndFinish(s: State, input: Input, params: Params = P): State {
  s = step(s, input, params, DT);
  return wait(s, params.lineDuration + params.cooldown + 0.2, params);
}

test("a-trigger-starts-a-line", () => {
  const s = step(initialState(P), go({ roll: 0.1, pick: 0.5 }), P, DT);
  assert.equal(s.started, true);
  assert.equal(s.line, 12);
  assert.equal(s.lineLeft, P.lineDuration);
  assert.equal(phase(s), "speaking");
});

test("a-failed-roll-stays-quiet-and-waits", () => {
  let s = step(initialState(P), go({ roll: 0.9 }), P, DT);
  assert.equal(s.line, null);
  assert.equal(phase(s), "cooldown");
  assert.equal(s.cooldownLeft, P.retryDelay);
  // The event fires every frame: with the wait running, no new roll is made, even a lucky one.
  for (let i = 0; i < 60; i++) s = step(s, go({ roll: 0 }), P, DT);
  assert.equal(s.line, null);
  s = wait(s, P.retryDelay, P);
  assert.equal(step(s, go({ roll: 0 }), P, DT).started, true);
});

test("one-line-at-a-time", () => {
  let s = step(initialState(P), go({ pick: 0 }), P, DT);
  const first = s.line;
  s = step(s, go({ pick: 0.99 }), P, DT);
  assert.equal(s.line, first);
  assert.equal(s.started, false);
  assert.deepEqual(s.recent, [first]);
});

test("silence-after-a-line", () => {
  let s = step(initialState(P), go(), P, DT);
  s = wait(s, P.lineDuration + 0.1);
  assert.equal(phase(s), "cooldown");
  assert.ok(s.cooldownLeft > P.cooldown - 0.2);
  s = wait(s, P.cooldown - 0.5);
  assert.equal(step(s, go(), P, DT).started, false);
  s = wait(s, 1);
  assert.equal(phase(s), "ready");
  assert.equal(step(s, go(), P, DT).started, true);
});

test("recent-lines-are-not-repeated", () => {
  let s = initialState(P);
  const said: (number | null)[] = [];
  for (let i = 0; i < 4; i++) {
    s = sayAndFinish(s, go({ pick: 0 }));
    said.push(s.recent.at(-1) ?? null);
  }
  assert.deepEqual(said, [10, 11, 12, 13]);
  s = sayAndFinish(s, go({ pick: 0 }));
  assert.equal(s.recent.at(-1), 10);
  assert.deepEqual(s.recent, [12, 13, 10]);
});

test("a-small-pool-never-says-the-same-line-twice-in-a-row", () => {
  const params = { ...P, memory: 6 };
  let s = initialState(params);
  const said: number[] = [];
  for (let i = 0; i < 6; i++) {
    s = sayAndFinish(s, go({ pool: [7, 8], pick: 0 }), params);
    said.push(s.recent.at(-1) as number);
  }
  assert.deepEqual(said, [7, 8, 7, 8, 7, 8]);
});

test("a-pool-of-one-line-may-repeat", () => {
  let s = initialState(P);
  for (let i = 0; i < 3; i++) {
    s = sayAndFinish(s, go({ pool: [5] }));
    assert.equal(s.recent.at(-1), 5);
  }
  assert.deepEqual(candidates([5], [5]), [5]);
});

test("an-empty-pool-says-nothing-and-costs-nothing", () => {
  const before = initialState(P);
  const s = step(before, go({ pool: [] }), P, DT);
  assert.deepEqual(s, before);
  assert.equal(phase(s), "ready");
});

test("the-edges-of-the-roll-and-the-pick", () => {
  assert.equal(step(initialState(P), go({ roll: 0 }), P, DT).started, true);
  assert.equal(step(initialState(P), go({ roll: P.talkChance }), P, DT).started, false);
  assert.equal(step(initialState(P), go({ pick: 1 }), P, DT).line, 14);
  assert.equal(step(initialState(P), go({ pick: 0.9999999 }), P, DT).line, 14);
  assert.equal(step(initialState(P), go({ pick: -3 }), P, DT).line, 10);
});

test("a-roll-that-is-not-a-number-says-nothing", () => {
  for (const roll of [Number.NaN, Number.POSITIVE_INFINITY]) {
    const s = step(initialState(P), go({ roll }), P, DT);
    assert.equal(s.started, false);
    assert.equal(phase(s), "ready");
  }
  assert.equal(step(initialState(P), go({ pick: Number.NaN }), P, DT).line, 10);
});

test("lines-from-another-pool-are-still-remembered", () => {
  let s = sayAndFinish(initialState(P), go({ pool: [1, 2, 3], pick: 0 }));
  assert.equal(s.recent.at(-1), 1);
  s = sayAndFinish(s, go({ pool: [1, 9], pick: 0 }));
  assert.equal(s.recent.at(-1), 9);
});

test("a-zero-memory-keeps-no-list", () => {
  const params = { ...P, memory: 0 };
  const s = sayAndFinish(initialState(params), go({ pick: 0 }), params);
  assert.deepEqual(s.recent, []);
});

const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const LISTED: { name: keyof Params; min: number; max: number }[] = spec.spec.parameters;

function anyParams(r: () => number): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, name === "memory" ? int(r, min, max) : real(r, min, max)])])) as unknown as Params;
}

function anyInput(r: () => number): Input {
  const pools = [POOL, [10, 11], [5], [], [11, 12, 99]];
  return { trigger: r() < 0.6, pool: pick(r, pools), roll: pick(r, [r(), r(), 0, Number.NaN]), pick: pick(r, [r(), r(), 0, 1]) };
}
const anyDt = (r: () => number) => pick(r, [DT, DT, 0.2, 1, 6]);

test("property: one line at a time, only from the pool, never in silence, never a recent repeat", (t) => {
  forAll(t, 101, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < 250; i++) {
      const input = anyInput(r);
      const before = s;
      s = step(s, input, params, anyDt(r));
      assert.ok(s.recent.length <= params.memory);
      if (s.started) {
        assert.equal(before.line, null, "a line began while another was showing");
        assert.ok(input.trigger && input.pool.includes(s.line as number), "line is from the pool");
        assert.ok(Number.isFinite(input.roll) && input.roll < params.talkChance);
        const earlier = params.memory > 0 ? before.recent.slice(-params.memory) : [];
        const room = [...new Set(input.pool)].filter((id) => !earlier.includes(id)).length > 0;
        if (room) assert.ok(!earlier.includes(s.line as number), "a recent line came back");
        else if (new Set(input.pool).size > 1) assert.notEqual(s.line, before.recent.at(-1));
      }
      if (before.line !== null && !s.started) assert.ok(s.line === before.line || s.line === null);
      if (s.line !== null) assert.ok(s.lineLeft > 0 && s.cooldownLeft === 0);
    }
  });
});

test("model-matches-code", () => {
  const states = new Set<string>(spec.model.states.map((x: { id: string }) => x.id));
  const listed = new Set<string>(spec.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = spec.model.states.find((x: { start?: boolean }) => x.start).id;
  assert.equal(phase(initialState(P)), start);

  const sets: Params[] = [P];
  for (const p of LISTED) sets.push({ ...P, [p.name]: p.min }, { ...P, [p.name]: p.max });
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>([start]);
  sets.forEach((params, k) => {
    for (let round = 0; round < 40; round++) {
      const r = seeded(k * 1000 + round);
      let s = initialState(params);
      for (let i = 0; i < 300; i++) {
        const before = phase(s);
        s = step(s, anyInput(r), params, anyDt(r));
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
