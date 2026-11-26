import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, LIMIT, type Params, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const deed = (amount: number): Input => ({ kind: "deed", amount });
const days = (count: number): Input => ({ kind: "days", count });
const at = (value: number, over: Partial<State> = {}): State => ({ value, gainedToday: 0, contactToday: false, tier: "neutral", applied: 0, ...over });
const run = (s: State, inputs: Input[], params: Params = P) => inputs.reduce((acc, i) => step(acc, i, params), s);

test("a-kind-deed-raises-the-meter", () => {
  const s = step(initialState(P), deed(8), P);
  assert.equal(s.value, 8);
  assert.equal(s.applied, 8);
  assert.equal(s.tier, "neutral");
});

test("gains-stop-at-the-daily-limit", () => {
  let s = initialState(P);
  for (let i = 0; i < 10; i++) s = step(s, deed(5), P);
  assert.equal(s.value, 15);
  assert.equal(s.gainedToday, 15);
  assert.equal(s.applied, 0);
});

test("a-new-day-brings-a-new-allowance", () => {
  let s = run(initialState(P), [deed(20), days(1), deed(20)]);
  assert.equal(s.value, 30);
  assert.equal(s.gainedToday, 15);
});

test("losses-are-never-capped-by-the-limit", () => {
  const s = run(at(10, { gainedToday: 15 }), [deed(-40)]);
  assert.equal(s.value, -30);
  assert.equal(s.applied, -40);
});

test("the-meter-stays-between-the-ends", () => {
  const params = { ...P, dailyGainLimit: 100 };
  assert.equal(step(at(95), deed(50), params).value, LIMIT);
  assert.equal(step(at(-95), deed(-50), params).value, -LIMIT);
  assert.equal(step(at(100), deed(5), params).applied, 0);
});

test("a-level-is-entered-at-the-line", () => {
  const params = { ...P, dailyGainLimit: 100 };
  assert.equal(step(at(29), deed(1), params).tier, "friendly");
  assert.equal(step(at(28), deed(1), params).tier, "neutral");
  assert.equal(step(at(-29), deed(-1), params).tier, "unfriendly");
});

test("a-level-holds-inside-the-gap", () => {
  const friendly = at(30, { tier: "friendly" });
  assert.equal(step(friendly, deed(-6), P).tier, "friendly");
  assert.equal(step(friendly, deed(-6), P).value, 24);
  assert.equal(step(at(20, { tier: "friendly" }), deed(-1), P).tier, "neutral");
  assert.equal(step(at(-24, { tier: "unfriendly" }), deed(1), P).tier, "unfriendly");
  assert.equal(step(at(-20, { tier: "unfriendly" }), deed(1), P).tier, "neutral");
});

test("neglect-fades-the-meter-toward-neutral", () => {
  assert.equal(step(at(10), days(1), P).value, 8);
  assert.equal(step(at(-10), days(3), P).value, -4);
});

test("a-day-of-contact-pauses-the-fade-once", () => {
  assert.equal(run(at(10), [deed(0.5), days(1)]).value, 10.5);
  assert.equal(run(at(10), [deed(-0.5), days(4)]).value, 9.5 - 6);
});

test("the-fade-never-crosses-neutral", () => {
  assert.equal(step(at(1), days(1), P).value, 0);
  assert.equal(step(at(-1), days(30), P).value, 0);
  assert.equal(Object.is(step(at(0), days(5), P).value, 0), true);
});

test("a-refused-gift-still-counts-as-contact", () => {
  const spent = at(10, { gainedToday: 15 });
  const s = step(spent, deed(5), P);
  assert.equal(s.applied, 0);
  assert.equal(s.contactToday, true);
  assert.equal(step(s, days(1), P).value, 10);
});

test("a-deed-that-is-not-a-number-is-ignored", () => {
  for (const amount of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0]) {
    const s = step(at(10), deed(amount), P);
    assert.equal(s.value, 10);
    assert.equal(s.contactToday, false);
  }
  assert.equal(step(at(10), days(0), P).value, 10);
  assert.equal(step(at(10), days(1.5), P).value, 10);
});

test("a-jump-over-the-middle-level-is-allowed", () => {
  const params = { ...P, dailyGainLimit: 100 };
  assert.equal(step(at(-40, { tier: "unfriendly" }), deed(80), params).tier, "friendly");
});

const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const LISTED: { name: keyof Params; min: number; max: number }[] = spec.spec.parameters;

function anyParams(r: () => number): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])])) as unknown as Params;
}

function anyInput(r: () => number): Input {
  return pick<Input>(r, [deed(real(r, -60, 60)), deed(real(r, -5, 5)), deed(pick(r, [Number.NaN, 0, 250, -250])), days(pick(r, [1, 1, 2, 7, 0, 1.5]))]);
}

test("property: the meter stays in range, gains stay under the limit, and the level fits the value", (t) => {
  forAll(t, 91, 400, (r) => {
    const params = anyParams(r);
    const leaveAt = params.enterAt - params.tierGap;
    let s = initialState(params);
    for (let i = 0; i < 200; i++) {
      s = step(s, anyInput(r), params);
      assert.ok(s.value >= -LIMIT && s.value <= LIMIT, `value ${s.value}`);
      assert.ok(s.gainedToday >= 0 && s.gainedToday <= params.dailyGainLimit + 1e-9);
      if (s.tier === "friendly") assert.ok(s.value >= leaveAt);
      if (s.tier === "unfriendly") assert.ok(s.value <= -leaveAt);
      if (s.tier === "neutral") assert.ok(Math.abs(s.value) < params.enterAt);
    }
  });
});

test("property: a fade never changes the sign of the value or raises its size", (t) => {
  forAll(t, 92, 400, (r) => {
    const params = anyParams(r);
    const s = at(real(r, -LIMIT, LIMIT), { tier: "neutral" });
    const after = step(s, days(pick(r, [1, 2, 9, 40])), params);
    assert.ok(Math.abs(after.value) <= Math.abs(s.value));
    assert.ok(after.value === 0 || Math.sign(after.value) === Math.sign(s.value));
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
        s = step(s, anyInput(r), params);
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
