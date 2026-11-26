import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 0.1;
const P = DEFAULT_PARAMS;
const hold: Input = { gathering: true, tier: 1, roll: 0.9 };
const rest: Input = { gathering: false, tier: 1, roll: 0.9 };

function close(actual: number, expected: number, message?: string, tolerance = 1e-6): void {
  assert.ok(Math.abs(actual - expected) < tolerance, message ?? `${actual} is not ${expected}`);
}

function run(s: State, input: Input, ticks: number, params: Params = P, dt = DT): State {
  for (let i = 0; i < ticks; i++) s = step(s, input, params, dt);
  return s;
}

/** Holds until a picking is taken. Returns the state and the ticks it took. */
function untilGain(s: State, input: Input = hold, params: Params = P, dt = DT): [State, number] {
  for (let ticks = 1; ticks < 5000; ticks++) {
    s = step(s, input, params, dt);
    if (s.gained > 0) return [s, ticks];
  }
  throw new Error("no picking");
}

const at = (over: Partial<State>): State => ({ ...initialState(P), ...over });

test("gathering-takes-time", () => {
  const s = run(initialState(P), hold, 19);
  assert.equal(s.gained, 0);
  assert.equal(s.charges, 3);
  const [done, ticks] = untilGain(initialState(P));
  assert.equal(ticks, 20, "two seconds");
  assert.equal(done.gained, 1);
  assert.equal(done.charges, 2);
});

test("release-loses-progress", () => {
  let s = run(initialState(P), hold, 15);
  s = step(s, rest, P, DT);
  assert.equal(s.progress, 0);
  s = run(s, hold, 19);
  assert.equal(s.gained, 0);
  s = step(s, hold, P, DT);
  assert.equal(s.gained, 1);
});

test("last-charge-depletes", () => {
  let s = initialState(P);
  for (let i = 0; i < 3; i++) [s] = untilGain(s);
  assert.equal(phase(s), "depleted");
  assert.equal(s.charges, 0);
  close(s.respawnLeft, 60);
});

test("depleted-gives-nothing", () => {
  let s = at({ charges: 0, respawnLeft: 30 });
  s = run(s, hold, 50);
  assert.equal(s.gained, 0);
  assert.equal(s.progress, 0);
  assert.equal(s.charges, 0);
});

test("node-comes-back-full", () => {
  let s = at({ charges: 0, respawnLeft: 60 });
  s = run(s, rest, 599);
  assert.equal(phase(s, P), "depleted");
  s = step(s, rest, P, DT);
  assert.equal(phase(s), "full");
  assert.equal(s.charges, 3);
});

test("coming-back-and-gathering-need-two-ticks", () => {
  const s = step(at({ charges: 0, respawnLeft: 0.05 }), hold, P, DT);
  assert.equal(s.charges, 3);
  assert.equal(s.progress, 0);
});

test("charges-regrow-one-by-one", () => {
  let s = at({ charges: 1, regrowLeft: 20 });
  s = run(s, rest, 199);
  assert.equal(s.charges, 1);
  s = step(s, rest, P, DT);
  assert.equal(s.charges, 2);
  s = run(s, rest, 199);
  assert.equal(s.charges, 2);
  s = step(s, rest, P, DT);
  assert.equal(phase(s), "full");
  assert.equal(s.regrowLeft, 0);
});

test("first-take-starts-the-regrow-timer", () => {
  const [s] = untilGain(initialState(P));
  assert.equal(s.regrowLeft, 20);
});

test("regrow-timer-keeps-running-while-gathering", () => {
  let [s] = untilGain(initialState(P));
  const [second] = untilGain(s);
  assert.equal(second.charges, 1);
  assert.ok(second.regrowLeft < 20 - 1.9, `timer ${second.regrowLeft}`);
});

test("tool-too-weak-is-refused", () => {
  const s = run(initialState(P), { ...hold, tier: 0 }, 100);
  assert.equal(s.refused, true);
  assert.equal(s.gained, 0);
  assert.equal(s.progress, 0);
  assert.equal(s.charges, 3);
});

test("right-tool-works", () => {
  assert.equal(untilGain(initialState(P), { ...hold, tier: 1 })[0].refused, false);
  assert.equal(untilGain(initialState(P), { ...hold, tier: 4 })[0].gained, 1);
  const bare = { ...P, requiredTier: 0 };
  assert.equal(untilGain(initialState(bare), { ...hold, tier: 0 }, bare)[0].gained, 1);
});

test("bonus-uses-the-roll", () => {
  assert.equal(untilGain(initialState(P), { ...hold, roll: 0.1 })[0].gained, 2);
  assert.equal(untilGain(initialState(P), { ...hold, roll: 0.15 })[0].gained, 1, "a roll equal to the chance is not enough");
  assert.equal(untilGain(initialState({ ...P, bonusChance: 0 }), { ...hold, roll: 0 }, { ...P, bonusChance: 0 })[0].gained, 1);
  const always = { ...P, bonusChance: 1 };
  assert.equal(untilGain(initialState(always), { ...hold, roll: 0.999999 }, always)[0].gained, 2);
});

test("bonus-takes-no-extra-charge", () => {
  const [s] = untilGain(initialState(P), { ...hold, roll: 0 });
  assert.equal(s.gained, 2);
  assert.equal(s.charges, 2);
});

test("a-slow-frame-keeps-leftover-time", () => {
  let s = step(initialState(P), hold, P, 3);
  assert.equal(s.gained, 1);
  close(s.progress, 1);
  s = step(s, hold, P, 1);
  assert.equal(s.gained, 1);
  assert.equal(s.charges, 1);
});

test("at-most-one-picking-per-tick", () => {
  const s = step(initialState(P), hold, P, 100);
  assert.equal(s.gained, 1);
  assert.equal(s.charges, 2);
});

test("the-last-picking-clears-leftover-time", () => {
  const s = step(at({ charges: 1, regrowLeft: 20 }), hold, P, 5);
  assert.equal(s.gained, 1);
  assert.equal(phase(s), "depleted");
  assert.equal(s.progress, 0);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: ReturnType<typeof seeded>): Params {
  const params = Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])])) as unknown as Params;
  params.maxCharges = Math.round(params.maxCharges);
  params.requiredTier = Math.round(params.requiredTier);
  return params;
}

function anyInput(r: ReturnType<typeof seeded>): Input {
  return { gathering: chance(r, 0.7), tier: pick(r, [0, 1, 2, 5]), roll: r() };
}

test("property: pickings stay in range and nothing is taken from an empty or weakly tooled node", (t) => {
  forAll(t, 111, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 500; tick++) {
      const before = s;
      const input = anyInput(r);
      s = step(s, input, params, real(r, 0.01, 3));
      assert.ok(s.charges >= 0 && s.charges <= params.maxCharges, `charges ${s.charges}`);
      if (before.charges === 0) assert.equal(s.gained, 0);
      if (input.tier < params.requiredTier) assert.equal(s.gained, 0);
      if (!input.gathering) assert.equal(s.gained, 0);
      assert.ok(s.gained === 0 || s.gained === 1 || s.gained === 2);
      if (s.regrowLeft > 0) assert.ok(s.charges > 0 && s.charges < params.maxCharges);
    }
  });
});

test("property: pickings never come faster than holding time allows, and a node never comes back early", (t) => {
  forAll(t, 112, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let held = 0;
    let gains = 0;
    let clock = 0;
    let emptied = -1;
    for (let tick = 0; tick < 600; tick++) {
      const before = s;
      const input = anyInput(r);
      const dt = real(r, 0.01, 3);
      s = step(s, input, params, dt);
      clock += dt;
      if (input.gathering && input.tier >= params.requiredTier && before.charges > 0) held += dt;
      if (s.gained > 0) gains++;
      assert.ok(gains * params.gatherTime <= held + 1e-6, "more pickings than the holding time allows");
      if (before.charges > 0 && s.charges === 0) emptied = clock;
      if (before.charges === 0 && s.charges > 0) {
        assert.ok(clock - emptied >= params.respawnTime - 1e-6, "came back too early");
        assert.equal(s.charges, params.maxCharges);
        emptied = -1;
      }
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
  let holding = true;
  visited.add(phase(s, params));
  for (let i = 0; i < ticks; i++) {
    if (chance(r, 0.01)) holding = !holding;
    const before = phase(s, params);
    s = step(s, { gathering: holding, tier: params.requiredTier, roll: r() }, params, DT);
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
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 20000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
