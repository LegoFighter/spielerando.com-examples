import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, NOTHING, type Input, type Params, type State, initialState, phase, secondsToNextCharge, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const use = (haste = 1): Input => ({ use: true, haste });
const at = (charges: number, progress = 0): State => ({ charges, progress, used: false });

/** Idle ticks for the given seconds. */
function wait(state: State, seconds: number, haste = 1, params: Params = P): State {
  let s = state;
  for (let i = 0; i < Math.round(seconds / DT); i++) s = step(s, { use: false, haste }, params, DT);
  return s;
}

test("using-spends-a-charge", () => {
  const s = step(initialState(P), use(), P, DT);
  assert.equal(s.used, true);
  assert.equal(s.charges, 1);
});

test("no-charge-no-use", () => {
  const s = step(at(0, 0.1), use(), P, DT);
  assert.equal(s.used, false);
  assert.equal(s.charges, 0);
});

test("a-charge-returns-after-one-cooldown", () => {
  let s = step(initialState(P), use(), P, DT);
  s = wait(s, P.cooldown - 0.5);
  assert.equal(s.charges, 1, "came back too early");
  s = wait(s, 0.7);
  assert.equal(s.charges, 2);
  assert.equal(phase(s, P), "ready");
});

test("using-another-charge-does-not-restart-the-wait", () => {
  let s = step(initialState(P), use(), P, DT);
  s = wait(s, 3);
  const before = s.progress;
  s = step(s, use(), P, DT);
  assert.equal(s.charges, 0);
  assert.ok(s.progress >= before, "the wait started over");
  s = wait(s, 1.2);
  assert.equal(s.charges, 1);
});

test("charges-come-back-one-at-a-time", () => {
  let s = at(0);
  s = wait(s, P.cooldown + 0.3);
  assert.equal(s.charges, 1);
  s = wait(s, P.cooldown);
  assert.equal(s.charges, 2);
});

test("haste-in-the-middle-scales-the-rest-of-the-wait", () => {
  let s = at(1, 0);
  s = wait(s, 2);
  assert.ok(Math.abs(s.progress - 0.5) < 0.02);
  s = wait(s, 1.1, 2);
  assert.equal(s.charges, 2, "the rest of the wait did not run twice as fast");
});

test("zero-haste-freezes-the-wait", () => {
  const s = wait(at(0, 0.4), 10, 0);
  assert.equal(s.charges, 0);
  assert.ok(Math.abs(s.progress - 0.4) < 1e-9);
  assert.equal(secondsToNextCharge(s, P, 0), Infinity);
});

test("a-long-tick-brings-back-several-charges", () => {
  const params = { ...P, maxCharges: 3 };
  const s = step(at(0), NOTHING, params, 2.5 * params.cooldown);
  assert.equal(s.charges, 2);
  assert.ok(Math.abs(s.progress - 0.5) < 1e-9, "the time left over was lost");
});

test("a-charge-arriving-this-tick-can-be-used-this-tick", () => {
  const s = step(at(0, 0.999), use(), P, 0.1);
  assert.equal(s.used, true);
  assert.equal(s.charges, 0);
});

test("edge: Using an ability restarts the wait", () => {
  let s = at(1, 0.9);
  s = step(s, use(), P, DT);
  assert.ok(s.progress >= 0.9, "using it threw away the progress");
});

test("edge: A change of speed restarts the wait", () => {
  const slow = wait(at(1, 0), 1, 1);
  const quick = wait(slow, 0.0001, 3);
  assert.ok(quick.progress >= slow.progress);
  assert.ok(secondsToNextCharge(slow, P, 3) < secondsToNextCharge(slow, P, 1));
});

test("edge: A long frame loses the extra time", () => {
  const all = step(at(0, 0.5), NOTHING, P, 30);
  assert.equal(all.charges, 2);
  assert.equal(all.progress, 0);
  const some = step(at(0, 0.5), NOTHING, { ...P, maxCharges: 4 }, 1.5 * P.cooldown);
  assert.equal(some.charges, 2);
  assert.ok(Math.abs(some.progress) < 1e-9, "the extra time was lost");
});

test("edge: A cooldown of zero", () => {
  const params = { ...P, cooldown: 0.1 };
  const s = step(at(0), NOTHING, params, 1);
  assert.ok(Number.isFinite(s.progress));
  assert.equal(s.charges, params.maxCharges);
});

test("edge: The charge comes back in the same moment as the press", () => {
  const justMissed = step(at(0, 0.95), use(), P, DT);
  assert.equal(justMissed.used, false);
  const justMade = step(at(0, 0.998), use(), P, DT);
  assert.equal(justMade.used, true);
});

test("edge: Strange speeds", () => {
  for (const haste of [Number.NaN, Number.POSITIVE_INFINITY, -4]) {
    const s = step(at(0, 0.2), { use: false, haste }, P, DT);
    assert.ok(Number.isFinite(s.progress));
    assert.ok(s.progress >= 0.2);
    assert.ok(s.progress <= 0.2 + (DT / P.cooldown) * 1 + 1e-9);
  }
});

function randomInput(r: Rng): Input {
  return { use: chance(r, 0.2), haste: chance(r, 0.1) ? pick(r, [0, 0.5, 2, 5, -1, Number.NaN]) : 1 };
}

function randomParams(r: Rng): Params {
  return { cooldown: real(r, 0.1, 120), maxCharges: int(r, 1, 10) };
}

test("property: charges stay in range and a use costs exactly one", (t) => {
  forAll(t, 81, 300, (r) => {
    const params = randomParams(r);
    let s = initialState(params);
    for (let i = 0; i < 400; i++) {
      const before = s;
      const input = randomInput(r);
      const dt = pick(r, [DT, 0.2, 3, 50]);
      s = step(before, input, params, dt);
      const timeOnly = step(before, { ...input, use: false }, params, dt);
      assert.ok(s.charges >= 0 && s.charges <= params.maxCharges, `charges ${s.charges}`);
      assert.ok(s.progress >= 0 && s.progress < 1, `progress ${s.progress}`);
      if (s.charges === params.maxCharges && !s.used) assert.equal(s.progress, 0);
      assert.equal(s.used, input.use && timeOnly.charges >= 1, "a use went wrong");
      assert.equal(s.charges, timeOnly.charges - (s.used ? 1 : 0), "a use did not cost exactly one charge");
    }
  });
});

test("property: waiting alone always brings every charge back", (t) => {
  forAll(t, 82, 200, (r) => {
    const params = randomParams(r);
    let s = at(0);
    for (let i = 0; i < 2000 && s.charges < params.maxCharges; i++) s = step(s, NOTHING, params, params.cooldown / 3);
    assert.equal(s.charges, params.maxCharges);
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
      for (let i = 0; i < 300; i++) {
        const before = phase(s, params);
        s = step(s, randomInput(r), params, pick(r, [DT, DT, 0.2, 1, 6]));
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
