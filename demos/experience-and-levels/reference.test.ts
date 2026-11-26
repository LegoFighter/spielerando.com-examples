import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Params, type State, cleanGain, costOf, initialState, phase, reduce, thresholds } from "./reference.ts";

const P = DEFAULT_PARAMS;
const gain = (amount: number) => ({ type: "gain" as const, amount });
const earn = (state: State, amount: number, params: Params = P) => reduce(state, gain(amount), params);
const TOP = thresholds(P)[P.maxLevel];

test("below-the-line-no-level", () => {
  const s = earn(initialState(P), 99);
  assert.equal(s.level, 1);
  assert.equal(s.intoLevel, 99);
  assert.equal(s.toNext, 1);
  assert.equal(s.levelsGained, 0);
});

test("exact-line-levels-up", () => {
  const s = earn(initialState(P), 100);
  assert.equal(s.level, 2);
  assert.equal(s.intoLevel, 0);
  assert.equal(s.toNext, 264);
  assert.equal(s.levelsGained, 1);
});

test("leftover-carries-over", () => {
  const s = earn(initialState(P), 130);
  assert.equal(s.level, 2);
  assert.equal(s.intoLevel, 30);
  assert.equal(s.toNext, 234);
});

test("one-gain-many-levels", () => {
  const s = earn(initialState(P), 835);
  assert.equal(s.level, 4);
  assert.equal(s.intoLevel, 5);
  assert.equal(s.levelsGained, 3);
});

test("each-level-costs-more", () => {
  assert.deepEqual([1, 2, 3, 4].map((l) => costOf(l, P)), [100, 264, 466, 696]);
  assert.deepEqual(thresholds(P).slice(1, 6), [0, 100, 364, 830, 1526]);
  for (let l = 2; l < P.maxLevel; l++) assert.ok(costOf(l, P) > costOf(l - 1, P));
});

test("the-top-level-keeps-the-bar-full", () => {
  const s = earn(initialState(P), 1e12);
  assert.equal(s.level, 30);
  assert.equal(s.toNext, 0);
  assert.equal(s.totalXp, TOP);
  assert.equal(s.levelsGained, 29);
  const more = earn(s, 500);
  assert.equal(more.totalXp, TOP);
  assert.equal(more.levelsGained, 0);
  assert.equal(earn(initialState(P), Infinity).level, 30);
});

test("bad-gains-change-nothing", () => {
  const s = earn(initialState(P), 250);
  for (const amount of [-50, -Infinity, NaN, 0]) assert.deepEqual(earn(s, amount), { ...s, levelsGained: 0 });
});

test("gains-add-up-the-same-in-pieces", () => {
  let pieces = initialState(P);
  for (const amount of [40, 60, 130, 5]) pieces = earn(pieces, amount);
  const whole = earn(initialState(P), 235);
  assert.equal(pieces.totalXp, whole.totalXp);
  assert.equal(pieces.level, whole.level);
  assert.equal(pieces.intoLevel, whole.intoLevel);
});

test("fractions-are-rounded-once", () => {
  assert.equal(cleanGain(10.4), 10);
  assert.equal(cleanGain(10.5), 11);
  assert.equal(earn(initialState(P), 0.4).totalXp, 0);
  assert.equal(earn(initialState(P), 99.6).level, 2);
});

test("a-level-is-never-free", () => {
  const cheap = { baseXp: 10, growth: 1, maxLevel: 100 };
  assert.ok(thresholds(cheap).every((x, i) => i < 3 || x > thresholds(cheap)[i - 1]));
  assert.equal(costOf(1, { ...cheap, baseXp: 0.1 }), 1);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => {
    const v = pick(r, [min, max, real(r, min, max), real(r, min, max)]);
    return [name, name === "maxLevel" ? Math.round(v) : v];
  });
  return Object.fromEntries(values);
}

function anyGain(r: Rng, params: Params): number {
  return pick(r, [0, -7, NaN, int(r, 1, 50), real(r, 0, 3 * costOf(2, params)), 3 * costOf(5, params), 1e9, Infinity]);
}

test("property: the level always agrees with the total", (t) => {
  forAll(t, 131, 300, (r) => {
    const params = anyParams(r);
    const table = thresholds(params);
    let s = initialState(params);
    for (let i = 0; i < 100; i++) {
      s = reduce(s, gain(anyGain(r, params)), params);
      assert.ok(Number.isInteger(s.totalXp) && s.totalXp >= 0 && s.totalXp <= table[params.maxLevel], `total ${s.totalXp}`);
      assert.ok(s.level >= 1 && s.level <= params.maxLevel);
      assert.ok(s.totalXp >= table[s.level] && (s.level === params.maxLevel || s.totalXp < table[s.level + 1]));
      assert.equal(s.intoLevel, s.totalXp - table[s.level]);
      assert.equal(s.toNext, s.level === params.maxLevel ? 0 : table[s.level + 1] - s.totalXp);
    }
  });
});

test("property: experience and level never go down", (t) => {
  forAll(t, 132, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < 100; i++) {
      const before = s;
      s = reduce(s, gain(anyGain(r, params)), params);
      assert.ok(s.totalXp >= before.totalXp && s.level >= before.level);
      assert.equal(s.levelsGained, s.level - before.level);
    }
  });
});

test("property: the same gains in any split reach the same total", (t) => {
  forAll(t, 133, 300, (r) => {
    const params = { ...anyParams(r), maxLevel: 100 };
    const parts = Array.from({ length: int(r, 1, 8) }, () => int(r, 0, 400));
    let a = initialState(params);
    for (const p of parts) a = reduce(a, gain(p), params);
    const b = reduce(initialState(params), gain(parts.reduce((x, y) => x + y, 0)), params);
    assert.equal(a.totalXp, b.totalXp);
    assert.equal(a.level, b.level);
  });
});

test("model-matches-code", () => {
  const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
  const states = new Set<string>(spec.model.states.map((s: { id: string }) => s.id));
  const listed = new Set<string>(spec.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = spec.model.states.find((s: { start?: boolean }) => s.start).id;
  assert.equal(phase(initialState(P), P), start);

  const sets: Params[] = [P];
  for (const p of spec.spec.parameters as { name: keyof Params; min: number; max: number }[]) {
    sets.push({ ...P, [p.name]: p.min }, { ...P, [p.name]: p.max });
  }
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>([start]);
  sets.forEach((params, k) => {
    for (let run = 0; run < 80; run++) {
      const r = seeded(k * 1000 + run);
      let s = initialState(params);
      for (let i = 0; i < 120; i++) {
        const before = phase(s, params);
        s = reduce(s, gain(anyGain(r, params)), params);
        const after = phase(s, params);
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
