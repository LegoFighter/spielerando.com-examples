import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, NOTHING, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const DT = 1 / 60;
const hit = (poiseDamage: number): Input => ({ poiseDamage });
const near = (a: number, b: number, why = "") => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b} ${why}`);
/** A character whose poise is already worn down, still inside the wait. */
const at = (over: Partial<State>): State => ({ ...initialState(P), delayLeft: (over.poise ?? P.maxPoise) < P.maxPoise ? P.regenDelay : 0, ...over });

/** Idle ticks for the given seconds. */
function wait(state: State, seconds: number, params: Params = P): State {
  let s = state;
  for (let i = 0; i < Math.round(seconds / DT); i++) s = step(s, NOTHING, params, DT);
  return s;
}

test("small-hits-wear-poise-down", () => {
  let s = initialState(P);
  for (let i = 0; i < 3; i++) s = step(s, hit(10), P, DT);
  assert.equal(s.poise, 10);
  assert.equal(s.broke, false);
  assert.equal(phase(s, P), "worn");
});

test("poise-breaks-into-a-stagger", () => {
  const s = step(at({ poise: 10 }), hit(12), P, DT);
  assert.equal(s.broke, true);
  assert.equal(s.staggerLeft, P.staggerTime);
  assert.equal(phase(s, P), "staggered");
});

test("a-hit-equal-to-the-poise-left-breaks-it", () => {
  const s = step(at({ poise: 10 }), hit(10), P, DT);
  assert.equal(s.broke, true);
  const heavy = step(initialState(P), hit(P.maxPoise), P, DT);
  assert.equal(heavy.broke, true, "one heavy hit of the full size breaks a full bar");
  assert.equal(step(initialState(P), hit(P.maxPoise - 0.5), P, DT).broke, false);
});

test("poise-comes-back-after-the-wait", () => {
  let s = step(at({ poise: 20 }), hit(10), P, DT);
  s = wait(s, 1.9);
  near(s.poise, 10, "(still waiting)");
  s = wait(s, 1.1);
  assert.ok(s.poise > 10 && s.poise < 40, `poise ${s.poise}`);
  s = wait(s, 5);
  assert.equal(s.poise, P.maxPoise);
  assert.equal(phase(s, P), "steady");
});

test("a-hit-restarts-the-wait", () => {
  let s = step(at({ poise: 30 }), hit(5), P, DT);
  s = wait(s, 1.5);
  s = step(s, hit(5), P, DT);
  s = wait(s, 1.5);
  near(s.poise, 20, "(the wait did not start over)");
});

test("hits-on-a-staggered-character-change-nothing", () => {
  const first = step(at({ poise: 5 }), hit(10), P, DT);
  const second = step(first, hit(100), P, 0.5);
  assert.equal(second.broke, false);
  near(second.staggerLeft, P.staggerTime - 0.5);
  assert.equal(second.poise, 0);
});

test("poise-is-full-after-a-stagger", () => {
  let s = step(at({ poise: 5 }), hit(10), P, DT);
  s = wait(s, P.staggerTime + 0.1);
  assert.equal(s.staggerLeft, 0);
  assert.equal(s.poise, P.maxPoise);
  assert.equal(phase(s, P), "braced");
});

test("the-brace-after-a-reel-stops-a-chain", () => {
  let s = step(at({ poise: 5 }), hit(10), P, DT);
  s = wait(s, P.staggerTime + 0.1);
  const heavy = step(s, hit(500), P, DT);
  assert.equal(heavy.broke, false);
  assert.equal(heavy.poise, P.maxPoise);
  const later = step(wait(s, P.braceTime), hit(500), P, DT);
  assert.equal(later.broke, true, "after the brace the character can be broken again");
});

test("edge: The wait ends in the middle of a tick", () => {
  const s = step(at({ poise: 10, delayLeft: 0.5 }), NOTHING, P, 1);
  near(s.poise, 10 + P.regenRate * 0.5);
});

test("edge: A hit in the tick the reel ends", () => {
  const first = step(at({ poise: 5 }), hit(10), P, DT);
  const s = step(first, hit(500), P, P.staggerTime);
  assert.equal(s.broke, false);
  assert.equal(phase(s, P), "braced");
});

test("edge: Strange values", () => {
  for (const bad of [Number.NaN, -5, Number.POSITIVE_INFINITY, 0]) {
    const s = step(initialState(P), hit(bad), P, DT);
    assert.equal(s.poise, P.maxPoise);
    assert.equal(s.delayLeft, 0);
  }
  const frozen = step(at({ poise: 10, delayLeft: 1 }), NOTHING, P, Number.NaN);
  assert.equal(frozen.poise, 10);
  assert.equal(frozen.delayLeft, 1);
});

test("edge: A long tick", () => {
  const s = step(at({ poise: 1, delayLeft: 2 }), NOTHING, P, 60);
  assert.equal(s.poise, P.maxPoise);
  const reel = step(step(at({ poise: 5 }), hit(10), P, DT), NOTHING, P, 60);
  assert.equal(reel.staggerLeft, 0);
  assert.equal(reel.braceLeft, P.braceTime, "a long tick must not skip the brace");
});

function randomInput(r: Rng): Input {
  return { poiseDamage: chance(r, 0.12) ? pick(r, [3, 8, 15, 40, 120, Number.NaN]) : 0 };
}

test("property: poise stays in range and a reel only starts with a broken bar", (t) => {
  forAll(t, 101, 300, (r) => {
    const params: Params = { maxPoise: real(r, 10, 200), regenRate: real(r, 1, 100), regenDelay: real(r, 0.2, 10), staggerTime: real(r, 0.3, 4), braceTime: real(r, 0.1, 10) };
    let s = initialState(params);
    let sinceBreak = Infinity;
    for (let i = 0; i < 400; i++) {
      const before = s;
      const input = randomInput(r);
      const dt = pick(r, [DT, 0.25, 1, 3]);
      s = step(before, input, params, dt);
      sinceBreak += dt;
      assert.ok(s.poise >= 0 && s.poise <= params.maxPoise, `poise ${s.poise}`);
      assert.ok(s.staggerLeft >= 0 && s.staggerLeft <= params.staggerTime);
      assert.ok(s.braceLeft >= 0 && s.braceLeft <= params.braceTime);
      if (s.staggerLeft > before.staggerLeft) assert.equal(s.broke, true);
      if (s.broke) {
        assert.ok(before.staggerLeft === 0 && before.braceLeft <= dt, "a reel started during a reel or a brace");
        assert.ok(input.poiseDamage >= before.poise, "the bar broke without enough force");
        assert.ok(sinceBreak >= params.staggerTime + params.braceTime - 1e-9, "two reels too close together");
        sinceBreak = 0;
      }
    }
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
    for (let run = 0; run < 40; run++) {
      const r = seeded(k * 1000 + run);
      let s = initialState(params);
      for (let i = 0; i < 400; i++) {
        const before = phase(s, params);
        s = step(s, randomInput(r), params, pick(r, [DT, DT, 0.25, 1, 3]));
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
