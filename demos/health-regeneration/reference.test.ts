import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { CALM, DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

// 0.25 is exact in binary, so the times below add up without rounding.
const DT = 0.25;
const P = DEFAULT_PARAMS;
const near = (a: number, b: number, message?: string) => assert.ok(Math.abs(a - b) < 1e-9, message ?? `${a} is not ${b}`);
const input = (over: Partial<Input> = {}): Input => ({ ...CALM, ...over });

function at(health: number, over: Partial<State> = {}): State {
  return { health, delayLeft: 0, healingFor: 0, hurt: 0, regained: 0, ...over };
}

function run(state: State, i: Input, ticks: number, params: Params = P, dt = DT): State {
  let s = state;
  for (let n = 0; n < ticks; n++) s = step(s, i, params, dt);
  return s;
}

test("waits-before-healing", () => {
  let s = step(at(100), input({ damage: 40 }), P, DT);
  assert.equal(s.health, 60);
  assert.equal(s.hurt, 40);
  s = run(s, CALM, 16);
  assert.equal(s.health, 60);
  s = step(s, CALM, P, DT);
  assert.ok(s.health > 60);
});

test("eases-up-to-full-speed", () => {
  // Over the first 1.5 s of healing the speed climbs from 0 to 12, so 9 come back. After that, 12 a second.
  const start = at(10);
  near(run(start, CALM, 6).health, 10 + 9);
  near(run(start, CALM, 10).health, 10 + 9 + 12);
});

test("a-hit-restarts-the-wait", () => {
  let s = run(step(at(100), input({ damage: 50 }), P, DT), CALM, 24);
  assert.ok(s.health > 50);
  const before = s.health;
  s = step(s, input({ damage: 5 }), P, DT);
  assert.equal(s.health, before - 5);
  assert.equal(s.delayLeft, 4);
  assert.equal(s.healingFor, 0);
  s = run(s, CALM, 16);
  assert.equal(s.health, before - 5);
});

test("stops-at-the-ceiling", () => {
  const params: Params = { ...P, regenCeiling: 0.5 };
  const s = run(at(40), CALM, 80, params);
  assert.equal(s.health, 50);
  assert.equal(phase(s, params), "full");
});

test("keeps-health-above-the-ceiling", () => {
  const params: Params = { ...P, regenCeiling: 0.5 };
  const s = run(at(80), CALM, 80, params);
  assert.equal(s.health, 80);
  assert.equal(s.regained, 0);
});

test("stops-at-full", () => {
  assert.equal(run(at(95), CALM, 60).health, 100);
});

test("the-dead-stay-dead", () => {
  const s = run(at(0), input({ heal: 50 }), 400);
  assert.equal(s.health, 0);
  assert.equal(phase(s), "down");
});

test("overkill-ends-at-zero", () => {
  const s = step(at(20), input({ damage: 500 }), P, DT);
  assert.equal(s.health, 0);
  assert.equal(s.hurt, 20);
  assert.equal(phase(s), "down");
});

test("zero-damage-does-not-restart-the-wait", () => {
  let s = at(50, { delayLeft: 1 });
  for (const damage of [0, -5, Number.NaN]) s = step(s, input({ damage }), P, DT);
  near(s.delayLeft, 0.25);
  assert.equal(s.health, 50);
});

test("item-heals-during-the-wait", () => {
  const s = step(at(40, { delayLeft: 3 }), input({ heal: 30 }), P, DT);
  assert.equal(s.health, 70);
  near(s.delayLeft, 2.75);
  assert.equal(s.regained, 0);
});

test("same-speed-at-any-frame-rate", () => {
  const totals = [1 / 240, 1 / 60, 1 / 15, 0.25].map((dt) => {
    let s = at(10);
    for (let t = 0; t < 8 - 1e-9; t += dt) s = step(s, CALM, P, dt);
    return s.health;
  });
  // 8 s of healing with the wait over: 9 for the easing, then 6.5 s at 12.
  for (const health of totals) assert.ok(Math.abs(health - (10 + 9 + 78)) < 0.5, totals.join(", "));
});

// The cases from edgeCases.

test("edge-healing-does-not-bring-back-the-dead", () => {
  const s = step(at(0, { delayLeft: 0, healingFor: 5 }), CALM, P, 10);
  assert.equal(s.health, 0);
});

test("edge-no-healing-in-the-tick-of-a-hit", () => {
  const s = step(at(50, { healingFor: 5 }), input({ damage: 10 }), P, DT);
  assert.equal(s.health, 40);
  assert.equal(s.regained, 0);
});

test("edge-a-slow-frame-does-not-heal-more", () => {
  // One 10 s tick against forty 0.25 s ticks.
  const slow = step(at(10, { delayLeft: 4 }), CALM, P, 10);
  const fast = run(at(10, { delayLeft: 4 }), CALM, 40);
  near(slow.health, fast.health);
});

test("edge-items-are-not-cut-back-to-the-ceiling", () => {
  const params: Params = { ...P, regenCeiling: 0.5 };
  assert.equal(step(at(30), input({ heal: 60 }), params, DT).health, 90);
});

test("edge-a-hit-and-an-item-in-one-tick", () => {
  assert.equal(step(at(50), input({ damage: 20, heal: 10 }), P, DT).health, 40);
  // A hit that kills ends it; the item does not save the character.
  assert.equal(step(at(10), input({ damage: 20, heal: 50 }), P, DT).health, 0);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyInput(r: Rng, params: Params): Input {
  return {
    damage: pick(r, [0, 0, 0, 0, 0, 0, real(r, -5, params.maxHealth * 0.3), real(r, 0, params.maxHealth * 1.2)]),
    heal: pick(r, [0, 0, 0, 0, 0, 0, 0, real(r, -5, params.maxHealth * 0.5)]),
  };
}

test("property: health stays between zero and full", (t) => {
  forAll(t, 91, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 400; tick++) {
      s = step(s, anyInput(r, params), params, real(r, 1 / 240, 1 / 15));
      assert.ok(s.health >= 0 && s.health <= params.maxHealth, `health ${s.health}`);
    }
  });
});

test("property: healing never rises past the ceiling, never takes health away, and never revives", (t) => {
  forAll(t, 92, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    const ceiling = params.maxHealth * params.regenCeiling;
    for (let tick = 0; tick < 400; tick++) {
      const before = s;
      const i = anyInput(r, params);
      s = step(s, i, params, real(r, 1 / 240, 1 / 15));
      if (before.health <= 0) assert.equal(s.health, 0);
      if (s.regained > 0) {
        assert.ok(s.health <= ceiling + 1e-9);
        assert.equal(s.hurt, 0);
      }
      if (s.hurt === 0 && i.heal <= 0) assert.ok(s.health >= Math.min(before.health, params.maxHealth));
    }
  });
});

test("property: nothing heals while the wait runs", (t) => {
  forAll(t, 93, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let tick = 0; tick < 400; tick++) {
      const before = s;
      s = step(s, anyInput(r, params), params, real(r, 1 / 240, 1 / 15));
      if (before.delayLeft > 1 / 15 + 1e-9 && s.health > 0) assert.equal(s.regained, 0);
    }
  });
});

/* The diagram in mechanic.json. Moves that stay in the same state are not moves, so only changes are
   compared. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

/** The state changes seen when a seeded player is hit now and then, heals, and is sometimes left alone. */
function observe(params: Params, seed: number, dt = 1 / 30): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const script: Input[] = [];
  const hold = (i: Input, seconds: number) => {
    for (let n = 0; n < Math.ceil(seconds / dt); n++) script.push(i);
  };
  const full = params.maxHealth;
  const calm = params.regenDelay + params.rampTime + full / params.regenRate + 2;
  hold(input({ damage: full * 0.3 }), dt); // full to wait (or heal)
  hold(CALM, calm); // wait to heal to full
  hold(input({ damage: full * 0.3 }), dt);
  hold(CALM, params.regenDelay + params.rampTime + 0.5); // into healing
  hold(input({ damage: full * 0.1 }), dt); // heal to wait
  hold(input({ heal: full }), dt); // an item heals to full
  hold(CALM, 1);
  hold(input({ damage: full * 0.2 }), dt);
  hold(input({ heal: full }), dt); // wait to full
  hold(input({ damage: full * 0.3 }), dt);
  hold(CALM, params.regenDelay + dt * 2 + params.rampTime + 0.5);
  hold(input({ damage: full * 2 }), dt); // heal to down
  hold(CALM, 1);
  // A fresh life: a hit that kills from full, one that kills while waiting.
  let s = initialState(params);
  const changes = new Set<string>();
  const seen = new Set([phase(s, params)]);
  const feed = (i: Input) => {
    const before = phase(s, params);
    s = step(s, i, params, dt);
    const after = phase(s, params);
    seen.add(after);
    if (after !== before) changes.add(`${before}>${after}`);
  };
  for (const i of script) feed(i);
  for (const kill of [(): void => { s = initialState(params); }, (): void => { s = step(initialState(params), input({ damage: full * 0.2 }), params, dt); }, (): void => { s = run(step(initialState(params), input({ damage: full * 0.4 }), params, dt), CALM, Math.ceil((params.regenDelay + params.rampTime) / dt) + 2, params, dt); }]) {
    kill();
    feed(input({ damage: full * 3 }));
  }
  // Then a seeded wander with a living character.
  s = initialState(params);
  for (let n = 0; n < 6000; n++) {
    feed(n % 700 < 350 ? (r() < 0.01 ? input({ damage: full * r() * 0.4 }) : CALM) : r() < 0.15 ? input({ damage: full * r() * 0.15, heal: r() < 0.2 ? full * 0.2 : 0 }) : CALM);
    if (s.health <= 0) s = initialState(params);
  }
  return { changes, seen };
}

test("model-matches-code", () => {
  assert.equal(phase(initialState()), MODEL.states.find((s) => s.start)?.id);
  const listed = new Set(MODEL.moves.map((m) => `${m.from}>${m.to}`));
  const ids = new Set(MODEL.states.map((s) => s.id));
  const cases: { params: Params; dt: number }[] = [{ params: P, dt: 1 / 30 }];
  for (const { name, min, max } of LISTED) for (const value of [min, max]) cases.push({ params: { ...P, [name]: value }, dt: 1 / 30 });
  // With no wait, healing starts in the tick of the hit, and a slow frame can heal everything at once.
  cases.push({ params: { ...P, regenDelay: 0, rampTime: 0, regenRate: 200 }, dt: 1 / 15 });
  const allChanges = new Set<string>();
  const allSeen = new Set<string>();
  cases.forEach(({ params, dt }, i) => {
    const { changes, seen } = observe(params, 500 + i, dt);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
