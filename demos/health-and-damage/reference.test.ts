import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, NOTHING, type Input, type Params, type State, damageAfterArmor, displayHealth, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const hit = (damage: number): Input => ({ ...NOTHING, damage });
const heal = (amount: number): Input => ({ ...NOTHING, heal: amount });
const at = (health: number, over: Partial<State> = {}): State => ({ health, protectedFor: 0, taken: 0, healed: 0, ...over });

test("a-hit-takes-its-damage-minus-armor", () => {
  const s = step(initialState(P), hit(30), P, DT);
  assert.equal(s.health, 72);
  assert.equal(s.taken, 28);
});

test("armor-never-turns-a-hit-into-healing", () => {
  const small = step(initialState(P), hit(1), P, DT);
  assert.equal(small.health, 99);
  assert.equal(small.taken, 1);
  const none = { ...P, armor: 50, minDamage: 0 };
  const absorbed = step(initialState(none), hit(5), none, DT);
  assert.equal(absorbed.health, none.maxHealth);
  assert.equal(absorbed.taken, 0);
});

test("health-stops-at-zero", () => {
  const s = step(at(10), hit(500), P, DT);
  assert.equal(s.health, 0);
  assert.equal(s.taken, 10);
  assert.equal(phase(s), "down");
});

test("protection-ignores-new-hits", () => {
  const first = step(initialState(P), hit(20), P, DT);
  const second = step(first, hit(20), P, DT);
  assert.equal(second.health, first.health);
  assert.equal(second.taken, 0);
});

test("protection-ends-on-time", () => {
  let s = step(initialState(P), hit(10), P, DT);
  let ticks = 0;
  while (s.taken === 0 || ticks === 0) {
    s = step(s, hit(10), P, DT);
    ticks++;
    if (ticks > 1000) assert.fail("protection never ended");
  }
  assert.ok(ticks * DT >= P.protectionTime - 1e-6, `ended too early after ${ticks} ticks`);
  assert.ok(ticks * DT <= P.protectionTime + DT + 1e-6, `ended too late after ${ticks} ticks`);
});

test("healing-stops-at-full", () => {
  const s = step(at(95), heal(40), P, DT);
  assert.equal(s.health, P.maxHealth);
  assert.equal(s.healed, 5);
});

test("the-fallen-cannot-be-healed", () => {
  const s = step(at(0), heal(40), P, DT);
  assert.equal(s.health, 0);
  assert.equal(s.healed, 0);
  assert.equal(phase(s), "down");
});

test("revive-brings-back-with-protection", () => {
  const up = step(at(0), { ...NOTHING, revive: true }, P, DT);
  assert.equal(up.health, P.reviveHealth);
  assert.equal(phase(up), "protected");
  const struck = step(up, hit(30), P, DT);
  assert.equal(struck.health, P.reviveHealth);
});

test("hit-comes-before-potion-in-the-same-tick", () => {
  const s = step(at(10), { damage: 50, heal: 100, revive: false }, P, DT);
  assert.equal(s.health, 0);
  assert.equal(s.healed, 0);
});

test("zero-damage-starts-no-protection", () => {
  const s = step(initialState(P), hit(0), P, DT);
  assert.equal(s.protectedFor, 0);
  const none = { ...P, armor: 50, minDamage: 0 };
  const absorbed = step(initialState(none), hit(5), none, DT);
  assert.equal(phase(absorbed), "healthy");
  assert.equal(step(absorbed, hit(60), none, DT).taken, 10);
});

test("edge: Overkill counts as damage dealt", () => {
  const s = step(at(3), hit(900), P, DT);
  assert.equal(s.taken, 3);
  assert.equal(s.health, 0);
});

test("edge: Armor flips a small hit into healing", () => {
  for (const raw of [0.5, 1, 2, 3]) {
    const s = step(at(50), hit(raw), P, DT);
    assert.ok(s.health <= 50, `a hit of ${raw} raised health to ${s.health}`);
  }
  assert.equal(damageAfterArmor(-30, P), 0);
});

test("edge: A hit and a potion in the same moment", () => {
  const alive = step(at(60), { damage: 30, heal: 30, revive: false }, P, DT);
  assert.equal(alive.health, 60 - 28 + 30);
  const dies = step(at(20), { damage: 30, heal: 30, revive: false }, P, DT);
  assert.equal(dies.health, 0);
});

test("edge: A sliver of health reads as zero", () => {
  const sliver = at(0.0004);
  assert.equal(phase(sliver), "healthy");
  assert.equal(displayHealth(sliver), 1);
  assert.equal(displayHealth(at(0)), 0);
  assert.equal(displayHealth(at(20.000000000000004)), 20);
});

test("edge: Hits right after getting back up", () => {
  const up = step(at(0), { ...NOTHING, revive: true }, P, DT);
  assert.equal(step(up, hit(99), P, DT).taken, 0);
  const free = { ...P, protectionTime: 0 };
  const unprotected = step(at(0), { ...NOTHING, revive: true }, free, DT);
  assert.equal(step(unprotected, hit(99), free, DT).taken, 50);
});

test("edge: Strange numbers in a hit", () => {
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -5]) {
    const s = step(at(40), { damage: bad, heal: bad, revive: false }, P, DT);
    assert.equal(s.health, 40);
    assert.equal(s.taken, 0);
    assert.equal(s.healed, 0);
  }
});

test("edge: Reviving someone who is not down", () => {
  const s = step(at(30), { ...NOTHING, revive: true }, P, DT);
  assert.equal(s.health, 30);
  assert.equal(s.healed, 0);
});

function randomInput(r: Rng, params: Params): Input {
  return {
    damage: chance(r, 0.3) ? pick(r, [0, 1, 3, 12, params.maxHealth, params.maxHealth * 3, -4]) : 0,
    heal: chance(r, 0.15) ? pick(r, [0, 5, 40, params.maxHealth * 2, -3]) : 0,
    revive: chance(r, 0.05),
  };
}

test("property: health stays between zero and full, and numbers add up", (t) => {
  forAll(t, 61, 300, (r) => {
    const params: Params = {
      maxHealth: int(r, 10, 1000),
      protectionTime: real(r, 0, 3),
      armor: real(r, 0, 50),
      minDamage: real(r, 0, 10),
      reviveHealth: int(r, 1, 1000),
    };
    let s = initialState(params);
    for (let i = 0; i < 400; i++) {
      const before = s;
      s = step(before, randomInput(r, params), params, real(r, 0.001, 0.1));
      assert.ok(s.health >= 0 && s.health <= params.maxHealth, `health ${s.health} out of range`);
      assert.ok(s.taken >= 0 && s.taken <= before.health, "took more than there was");
      assert.ok(s.healed >= 0, "negative healing");
      if (before.health <= 0 && s.health > 0) assert.equal(s.healed, s.health, "came back without a revive");
      if (before.health > 0) assert.ok(Math.abs(s.health - (before.health - s.taken + s.healed)) < 1e-9, "health does not add up");
    }
  });
});

test("property: no hit lands during protection and the fallen stay down", (t) => {
  forAll(t, 62, 300, (r) => {
    const params: Params = { ...P, protectionTime: real(r, 0.1, 3), maxHealth: 1000 };
    let s = initialState(params);
    for (let i = 0; i < 300; i++) {
      const before = s;
      s = step(before, { damage: chance(r, 0.5) ? 5 : 0, heal: 0, revive: false }, params, real(r, 0.001, 0.1));
      if (phase(before) === "protected") assert.equal(s.taken, 0, "a hit landed during protection");
    }
    const down = step(at(0), { damage: 5, heal: 5, revive: false }, params, DT);
    assert.equal(down.health, 0);
  });
});

function modelFile() {
  return JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
}

test("model-matches-code", () => {
  const spec = modelFile();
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
      let s = initialState(params);
      for (let i = 0; i < 300; i++) {
        const before = phase(s);
        s = step(s, randomInput(r, params), params, pick(r, [DT, DT, 0.05, 0.3]));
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
