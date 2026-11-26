import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, NOTHING, type Input, type Params, type State, initialState, phase, shown, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const DT = 1 / 60;
const hit = (damage = 1, pierce = false): Input => ({ hit: damage, pierce, heal: 0 });

/** Idle ticks for the given seconds. */
function wait(state: State, seconds: number, dt = DT, params: Params = P): State {
  let s = state;
  for (let i = 0; i < Math.round(seconds / dt); i++) s = step(s, NOTHING, params, dt);
  return s;
}

test("first-hit-hurts-and-starts-protection", () => {
  const s = step(initialState(P), hit(2), P, DT);
  assert.equal(s.health, 4);
  assert.equal(s.hurt, 2);
  assert.equal(s.protectLeft, P.protectTime);
  assert.equal(phase(s), "protected");
});

test("hit-while-protected-changes-nothing", () => {
  const first = step(initialState(P), hit(2), P, DT);
  const second = step(first, hit(3), P, 0.25);
  assert.equal(second.health, 4);
  assert.equal(second.hurt, 0);
  assert.equal(second.protectLeft, 0.75);
});

test("protection-ends-after-the-set-time", () => {
  let s = step(initialState(P), hit(1), P, DT);
  s = step(s, NOTHING, P, 0.5);
  assert.equal(phase(s), "protected");
  s = step(s, NOTHING, P, 0.5);
  assert.equal(phase(s), "vulnerable");
  s = step(s, hit(1), P, DT);
  assert.equal(s.health, 4);
});

test("ignored-hit-does-not-extend-the-window", () => {
  // A hazard that touches every tick must hurt once per window, not stay glued to the character.
  let s = step(initialState(P), hit(1), P, 0.25);
  const times: number[] = [];
  for (let i = 1; i <= 16; i++) {
    s = step(s, hit(1), P, 0.25);
    if (s.hurt > 0) times.push(i * 0.25);
  }
  assert.deepEqual(times, [1, 2, 3, 4]);
});

test("piercing-hit-ignores-protection", () => {
  const first = step(initialState(P), hit(1), P, DT);
  const pit = step(first, hit(2, true), P, 0.25);
  assert.equal(pit.health, 3);
  assert.equal(pit.hurt, 2);
  assert.equal(pit.protectLeft, 0.75, "a piercing hit must not restart the window");
  const killed = step(pit, hit(50, true), P, DT);
  assert.equal(phase(killed), "down");
});

test("flicker-never-decides-who-can-be-hit", () => {
  let s = step(initialState(P), hit(1), P, DT);
  let hidden = 0;
  let visible = 0;
  while (s.protectLeft > 0.05) {
    s = step(s, NOTHING, P, DT);
    if (shown(s, P)) visible++;
    else hidden++;
    const tried = step(s, hit(1), P, 0);
    assert.equal(tried.hurt, 0, "a hit landed during protection");
  }
  assert.ok(hidden > 0 && visible > 0, "the picture should flicker");
  const open = step(s, NOTHING, P, 1);
  assert.equal(shown(open, P), true);
  assert.equal(step(open, hit(1), P, 0).hurt, 1);
});

test("same-protection-at-any-frame-rate", () => {
  // A hazard touching every tick for 3.5 seconds hurts four times, on a slow or a fast screen.
  for (const rate of [30, 60, 144, 240]) {
    let s = initialState(P);
    let landed = 0;
    for (let i = 0; i < 3.5 * rate; i++) {
      s = step(s, hit(0.5), P, 1 / rate);
      if (s.hurt > 0) landed++;
    }
    assert.equal(landed, 4, `${rate} per second`);
  }
});

test("health-never-goes-below-zero", () => {
  const s = step(initialState({ ...P, maxHealth: 2 }), hit(900), P, DT);
  assert.equal(s.health, 0);
  assert.equal(s.hurt, 2, "overkill is not damage dealt");
  assert.equal(phase(s), "down");
  const after = step(s, { hit: 5, pierce: true, heal: 3 }, P, DT);
  assert.equal(after.health, 0, "a character that is down stays down");
});

test("edge: A hit in the tick the window ends", () => {
  const first = step(initialState(P), hit(1), P, DT);
  assert.equal(step(first, hit(1), P, 0.99).hurt, 0);
  assert.equal(step(first, hit(1), P, 1).hurt, 1, "time passes first, so this hit lands");
});

test("edge: Strange values", () => {
  for (const bad of [Number.NaN, -3, Number.POSITIVE_INFINITY, 0]) {
    const s = step(initialState(P), { hit: bad, pierce: false, heal: bad }, P, DT);
    assert.equal(s.health, P.maxHealth);
    assert.equal(s.protectLeft, 0);
  }
  const frozen = step(step(initialState(P), hit(1), P, DT), NOTHING, P, Number.NaN);
  assert.equal(frozen.protectLeft, P.protectTime);
});

test("edge: Healing while protected", () => {
  const hurt = step(initialState(P), hit(3), P, DT);
  const healed = step(hurt, { hit: 0, pierce: false, heal: 10 }, P, DT);
  assert.equal(healed.health, P.maxHealth);
  assert.ok(healed.protectLeft > 0);
});

test("edge: A heal and a hit in one tick", () => {
  const hurt = step(initialState(P), hit(3), P, DT);
  const s = step(step(hurt, NOTHING, P, 2), { hit: 2, pierce: false, heal: 1 }, P, DT);
  assert.equal(s.health, 3 + 1 - 2);
});

function randomInput(r: Rng): Input {
  return { hit: chance(r, 0.3) ? real(r, 0.5, 3) : 0, pierce: chance(r, 0.1), heal: chance(r, 0.05) ? real(r, 0.5, 2) : 0 };
}

test("property: health stays in range, protection stays under the limit, ignored hits cost nothing", (t) => {
  forAll(t, 91, 300, (r) => {
    const params: Params = { maxHealth: real(r, 1, 30), protectTime: real(r, 0.1, 5), flickerRate: real(r, 2, 30) };
    let s = initialState(params);
    for (let i = 0; i < 300; i++) {
      const before = s;
      const input = randomInput(r);
      const dt = pick(r, [DT, 0.25, 1.5]);
      s = step(before, input, params, dt);
      assert.ok(s.health >= 0 && s.health <= params.maxHealth, `health ${s.health}`);
      assert.ok(s.protectLeft >= 0 && s.protectLeft <= params.protectTime, `protectLeft ${s.protectLeft}`);
      assert.ok(s.hurt >= 0 && s.hurt <= input.hit + 1e-9);
      if (before.health <= 0) assert.equal(s.health, 0);
      if (!input.pierce && before.protectLeft - dt > 0) assert.equal(s.hurt, 0, "a hit went through protection");
      if (before.health > 0) assert.ok(Math.abs(Math.min(params.maxHealth, before.health + input.heal) - s.hurt - s.health) < 1e-9, "health does not add up");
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
      let s = initialState(params);
      for (let i = 0; i < 300; i++) {
        const before = phase(s);
        s = step(s, randomInput(r), params, pick(r, [DT, DT, 0.25, 1.5]));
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
