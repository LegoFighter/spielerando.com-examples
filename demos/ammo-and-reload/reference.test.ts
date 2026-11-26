import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, NOTHING, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const fire: Input = { ...NOTHING, fire: true };
const reload: Input = { ...NOTHING, reload: true };
const at = (magazine: number, reserve: number, over: Partial<State> = {}): State => ({
  magazine, reserve, reloadLeft: 0, cooldownLeft: 0, fired: false, dryClick: false, leftOver: 0, ...over,
});

/** Runs ticks for the given seconds, with the same input each tick. */
function run(state: State, input: Input, seconds: number, params: Params = P): State {
  let s = state;
  for (let i = 0; i < Math.round(seconds / DT); i++) s = step(s, input, params, DT);
  return s;
}

test("firing-uses-one-round", () => {
  const s = step(initialState(P), fire, P, DT);
  assert.equal(s.magazine, 11);
  assert.equal(s.fired, true);
  assert.equal(s.reserve, P.reserveMax);
});

test("fire-rate-limits-shots", () => {
  let s = initialState(P);
  let shots = 0;
  for (let i = 0; i < 60; i++) {
    s = step(s, fire, P, DT);
    if (s.fired) shots++;
  }
  assert.equal(shots, 4);
});

test("pulling-the-trigger-with-no-ammo-clicks", () => {
  const s = step(at(0, 0), fire, P, DT);
  assert.equal(s.fired, false);
  assert.equal(s.dryClick, true);
  assert.equal(phase(s), "dry");
});

test("firing-on-an-empty-magazine-starts-a-reload", () => {
  const s = step(at(0, 50), fire, P, DT);
  assert.equal(phase(s), "reloading");
  assert.equal(s.fired, false);
  assert.equal(s.dryClick, false);
});

test("rounds-move-when-the-reload-ends", () => {
  let s = step(at(2, 100), reload, P, DT);
  s = run(s, NOTHING, P.reloadTime - 0.1);
  assert.equal(s.magazine, 2, "rounds moved too early");
  s = run(s, NOTHING, 0.3);
  assert.equal(s.magazine, 12);
  assert.equal(s.reserve, 90);
  assert.equal(phase(s), "ready");
});

test("reload-only-moves-what-is-there", () => {
  let s = step(at(0, 5), reload, P, DT);
  s = run(s, NOTHING, P.reloadTime + 0.2);
  assert.equal(s.magazine, 5);
  assert.equal(s.reserve, 0);
});

test("reload-on-a-full-magazine-does-nothing", () => {
  const s = step(initialState(P), reload, P, DT);
  assert.equal(phase(s), "ready");
  assert.equal(s.reloadLeft, 0);
});

test("cancelling-a-reload-loses-nothing", () => {
  let s = step(at(3, 40), reload, P, DT);
  s = run(s, NOTHING, 1);
  s = step(s, { ...NOTHING, cancel: true }, P, DT);
  assert.equal(s.magazine, 3);
  assert.equal(s.reserve, 40);
  assert.equal(phase(s), "ready");
});

test("no-firing-while-reloading", () => {
  let s = step(at(3, 40), reload, P, DT);
  s = run(s, fire, 1);
  assert.equal(s.magazine, 3);
  assert.equal(s.fired, false);
});

test("pickup-stops-at-the-reserve-limit", () => {
  const s = step(at(12, 115), { ...NOTHING, pickup: 30 }, P, DT);
  assert.equal(s.reserve, 120);
  assert.equal(s.leftOver, 25);
});

test("edge: Rounds move at the start of a reload", () => {
  let s = step(at(4, 40), reload, P, DT);
  assert.equal(s.magazine + s.reserve, 44);
  assert.equal(s.magazine, 4);
  s = step(s, { ...NOTHING, cancel: true }, P, DT);
  assert.equal(s.magazine + s.reserve, 44);
});

test("edge: A reload throws away the rounds still in the weapon", () => {
  for (const start of [1, 5, 11]) {
    let s = step(at(start, 60), reload, P, DT);
    s = run(s, NOTHING, P.reloadTime + 0.2);
    assert.equal(s.magazine + s.reserve, start + 60, `rounds lost with ${start} in the weapon`);
    assert.equal(s.magazine, 12);
  }
});

test("edge: A held trigger fires on every tick", () => {
  let s = at(12, 0);
  s = step(s, fire, P, DT);
  s = step(s, fire, P, DT);
  assert.equal(s.fired, false);
  assert.equal(s.magazine, 11);
  const quick = { ...P, fireInterval: 0.02 };
  let q = at(12, 0);
  q = step(q, fire, quick, 0.5);
  assert.equal(q.magazine, 11, "a long tick fired more than once");
});

test("a held trigger fires every fire interval, not one frame later", () => {
  // 0.25 s is 15 frames at 60 a second and 30 at 120, so ten seconds hold 40 shots at either rate.
  for (const fps of [60, 120]) {
    let s = initialState(P, 0);
    s = { ...s, magazine: 100 };
    const big = { ...P, magazineSize: 100 };
    let shots = 0;
    for (let i = 0; i < 10 * fps; i++) {
      s = step(s, fire, big, 1 / fps);
      if (s.fired) shots++;
    }
    assert.equal(shots, 40, `at ${fps} frames a second`);
  }
});

test("edge: Rounds picked up beyond the limit vanish", () => {
  const s = step(at(12, 120), { ...NOTHING, pickup: 40 }, P, DT);
  assert.equal(s.reserve, 120);
  assert.equal(s.leftOver, 40);
  const fraction = step(at(12, 10), { ...NOTHING, pickup: 2.9 }, P, DT);
  assert.equal(fraction.reserve, 12);
});

test("edge: A pickup during a reload", () => {
  let s = step(at(0, 3), reload, P, DT);
  s = step(s, { ...NOTHING, pickup: 20 }, P, DT);
  s = run(s, NOTHING, P.reloadTime + 0.2);
  assert.equal(s.magazine, 12);
  assert.equal(s.reserve, 11);
});

test("edge: Pressing reload again during a reload", () => {
  let s = step(at(0, 50), reload, P, DT);
  s = run(s, NOTHING, 1);
  const left = s.reloadLeft;
  s = step(s, reload, P, DT);
  assert.ok(s.reloadLeft < left, "the timer was reset");
  s = run(s, reload, P.reloadTime, P);
  assert.equal(s.magazine, 12);
});

test("edge: A trigger pull with no ammo does nothing", () => {
  const s = step(at(0, 0), fire, P, DT);
  assert.equal(s.dryClick, true);
  assert.equal(s.magazine, 0);
  const strange = step(at(5, 5), { ...NOTHING, pickup: Number.NaN }, P, DT);
  assert.equal(strange.reserve, 5);
});

function randomInput(r: Rng): Input {
  return {
    fire: chance(r, 0.5),
    reload: chance(r, 0.05),
    cancel: chance(r, 0.04),
    pickup: chance(r, 0.04) ? pick(r, [1, 7, 30, 500, -3, 2.5]) : 0,
  };
}

function randomParams(r: Rng): Params {
  return { magazineSize: int(r, 1, 200), reserveMax: int(r, 0, 999), reloadTime: real(r, 0.1, 10), fireInterval: real(r, 0.02, 2) };
}

test("property: rounds are never created and never go negative", (t) => {
  forAll(t, 91, 300, (r) => {
    const params = randomParams(r);
    let s = initialState(params);
    for (let i = 0; i < 500; i++) {
      const before = s;
      const input = randomInput(r);
      s = step(before, input, params, real(r, 0.001, 0.2));
      assert.ok(s.magazine >= 0 && s.magazine <= params.magazineSize, `magazine ${s.magazine}`);
      assert.ok(s.reserve >= 0 && s.reserve <= params.reserveMax, `reserve ${s.reserve}`);
      const gained = before.reserve + before.magazine + (Number.isFinite(input.pickup) && input.pickup > 0 ? Math.floor(input.pickup) : 0) - s.leftOver;
      assert.equal(s.magazine + s.reserve + (s.fired ? 1 : 0), gained, "rounds appeared or vanished");
    }
  });
});

test("property: nothing fires during a reload or faster than the interval", (t) => {
  forAll(t, 92, 300, (r) => {
    const params = randomParams(r);
    let s = initialState(params);
    let sinceShot = Infinity;
    for (let i = 0; i < 500; i++) {
      const before = s;
      const dt = real(r, 0.001, 0.2);
      s = step(before, randomInput(r), params, dt);
      sinceShot += dt;
      if (s.fired) {
        assert.ok(phase(before) !== "reloading", "fired during a reload");
        assert.ok(sinceShot >= params.fireInterval - 1e-9, "fired too soon");
        sinceShot = 0;
      }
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
      let s = initialState(params, chance(r, 0.5) ? params.reserveMax : int(r, 0, Math.min(params.reserveMax, 3)));
      for (let i = 0; i < 400; i++) {
        const before = phase(s);
        s = step(s, randomInput(r), params, pick(r, [DT, DT, 0.05, 0.3]));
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
