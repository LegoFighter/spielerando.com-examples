import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, highest, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const none: Input = { damage: [0, 0, 0], healing: [0, 0, 0], alive: [true, true, true], taunt: -1 };
const damage = (...d: number[]): Input => ({ ...none, damage: d });
const heal = (...h: number[]): Input => ({ ...none, healing: h });
const taunt = (who: number): Input => ({ ...none, taunt: who });
const dead = (...gone: number[]): Input => ({ ...none, alive: [0, 1, 2].map((i) => !gone.includes(i)) });

function close(actual: number, expected: number, message?: string, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, message ?? `${actual} is not ${expected}`);
}

/** An enemy that is attacking target 0 with the given threat on each target. */
function locked(...threat: number[]): State {
  return { phase: "locked", threat, target: 0, timer: 0, tauntBy: -1 };
}

function run(s: State, input: Input, seconds: number, params: Params = P): State {
  for (let t = 0; t < seconds - 1e-9; t += DT) s = step(s, input, params, DT);
  return s;
}

test("damage-adds-threat", () => {
  const s = step(initialState(), damage(10, 0, 0), P, DT);
  assert.equal(s.threat[0], 10);
  assert.equal(phase(s), "locked");
  assert.equal(s.target, 0);
});

test("healing-adds-a-share", () => {
  const s = step(initialState(), heal(0, 10, 0), P, DT);
  assert.equal(s.threat[1], 5);
  assert.equal(s.target, 1);
});

test("highest-threat-is-attacked", () => {
  const s = step(initialState(), damage(10, 30, 20), P, DT);
  assert.equal(s.target, 1);
  assert.equal(phase(s), "locked");
});

test("rival-needs-to-pass-by-the-margin", () => {
  let s = locked(100, 0, 0);
  s = step(s, damage(0, 105, 0), P, 0);
  assert.equal(phase(s), "locked", "105 is not more than 110");
  assert.equal(s.target, 0);
  s = step(s, damage(0, 6, 0), P, 0);
  assert.equal(phase(s), "turning", "111 is");
  assert.equal(s.target, 0, "still attacking the old target while it turns");
});

test("equal-threat-keeps-the-current-target", () => {
  const params = { ...P, switchMargin: 1 };
  const s = step(locked(50, 0, 0), damage(0, 50, 0), params, 0);
  assert.equal(phase(s), "locked");
  assert.equal(s.target, 0);
  assert.equal(highest([5, 5, 1]), 0, "a tie between others goes to the lower number");
});

test("switch-takes-a-moment", () => {
  let s = step(locked(100, 0, 0), damage(0, 200, 0), P, DT);
  assert.equal(phase(s), "turning");
  let waited = 0;
  while (phase(s) === "turning") {
    s = step(s, none, P, DT);
    waited += DT;
    assert.ok(waited < 2);
  }
  assert.equal(s.target, 1);
  assert.equal(phase(s), "locked");
  assert.ok(waited >= P.switchDelay - DT && waited <= P.switchDelay + DT, `waited ${waited}`);
});

test("switch-is-cancelled-if-the-lead-is-gone", () => {
  let s = step(locked(100, 0, 0), damage(0, 200, 0), P, DT);
  assert.equal(phase(s), "turning");
  s = step(s, damage(300, 0, 0), P, DT);
  s = run(s, none, 1);
  assert.equal(phase(s), "locked");
  assert.equal(s.target, 0, "the old target is still the target");
});

test("dead-target-is-dropped", () => {
  let s = locked(100, 40, 10);
  s = step(s, dead(0), P, DT);
  assert.equal(s.target, 1, "the next in line at once, with no turning");
  assert.equal(phase(s), "locked");
  assert.equal(s.threat[0], 0);
  s = step(s, none, P, DT);
  assert.equal(s.threat[0], 0, "back alive, starting from nothing");
});

test("taunt-forces-the-target", () => {
  let s = step(locked(100, 0, 0), taunt(2), P, DT);
  assert.equal(phase(s), "taunted");
  assert.equal(s.target, 2);
  s = run(s, damage(500, 0, 0), 1);
  assert.equal(s.target, 2, "damage cannot take the enemy away during a taunt");
  assert.equal(phase(s), "taunted");
});

test("taunt-sets-threat-to-the-top", () => {
  const s = step(locked(100, 30, 5), taunt(2), P, 0);
  assert.equal(s.threat[2], 100);
  const again = step(locked(100, 30, 500), taunt(2), P, 0);
  assert.equal(again.threat[2], 500, "a taunter who is already above does not lose threat");
});

test("taunt-ends-and-keeps-the-lead", () => {
  let s = step(locked(100, 0, 0), taunt(2), P, DT);
  s = run(s, none, P.tauntTime + 0.1);
  assert.equal(phase(s), "locked");
  assert.equal(s.target, 2);
  s = step(s, damage(0, s.threat[2] * 1.05, 0), P, 0);
  assert.equal(phase(s), "locked", "a rival at 105 percent does not pull the enemy away");
});

test("dead-taunter-ends-the-taunt", () => {
  let s = step(locked(100, 60, 0), taunt(2), P, DT);
  s = step(s, dead(2), P, DT);
  assert.equal(phase(s), "locked");
  assert.equal(s.target, 0);
});

test("threat-fades-with-time", () => {
  const s = run(locked(50, 30, 0), none, 1);
  close(s.threat[0], 50 - P.decayRate, "first target", 1e-6);
  close(s.threat[1], 30 - P.decayRate, "second target", 1e-6);
  assert.equal(s.threat[2], 0);
});

test("all-threat-gone-goes-idle", () => {
  let s = locked(1, 0.5, 0);
  s = run(s, none, 1);
  assert.equal(phase(s), "idle");
  assert.equal(s.target, -1);
  assert.deepEqual(s.threat, [0, 0, 0]);
  s = step(s, dead(0, 1, 2), P, DT);
  assert.equal(phase(s), "idle");
});

test("bad-numbers-add-nothing", () => {
  const s = step(initialState(), { ...none, damage: [Number.NaN, -5, Number.POSITIVE_INFINITY], healing: [-1, Number.NaN, 0] }, P, DT);
  assert.deepEqual(s.threat, [0, 0, 0]);
  assert.equal(phase(s), "idle");
});

test("edge: two close attackers do not make the enemy flip back and forth", () => {
  // Target 0 and 1 take turns hitting, every half second, for almost the same amount.
  const fight = (params: Params): number => {
    let s = initialState();
    let flips = 0;
    let last = -1;
    for (let i = 0; i < 1800; i++) {
      const block = Math.floor(i / 30);
      const input = i % 30 !== 0 ? none : block % 2 === 0 ? damage(10, 0, 0) : damage(0, 10.5, 0);
      s = step(s, input, params, DT);
      if (s.target !== last) {
        if (last >= 0) flips += 1;
        last = s.target;
      }
    }
    return flips;
  };
  const calm = fight({ ...P, decayRate: 0 });
  const sloppy = fight({ ...P, decayRate: 0, switchMargin: 1, switchDelay: 0 });
  assert.equal(calm, 0);
  assert.ok(sloppy > 20, `${sloppy} flips without a margin`);
});

test("edge: a taunt on a target who is not there is ignored", () => {
  for (const who of [-1, 3, 7, 1.5, Number.NaN]) {
    const s = step(locked(10, 0, 0), taunt(who), P, DT);
    assert.equal(phase(s), "locked", `taunt ${who}`);
  }
  const s = step(locked(10, 0, 0), { ...dead(2), taunt: 2 }, P, DT);
  assert.equal(phase(s), "locked");
});

test("edge: a taunt with nobody having threat still holds the enemy", () => {
  let s = step(initialState(), taunt(1), P, DT);
  assert.equal(phase(s), "taunted");
  assert.equal(s.target, 1);
  s = run(s, none, P.tauntTime + 0.1);
  assert.equal(phase(s), "idle", "the taunter has no threat, so the enemy has nobody to keep");
});

test("edge: the target dies while the enemy is turning", () => {
  let s = step(locked(100, 0, 0), damage(0, 200, 0), P, DT);
  assert.equal(phase(s), "turning");
  s = step(s, dead(0), P, DT);
  assert.equal(phase(s), "locked");
  assert.equal(s.target, 1);
});

test("edge: a hit always counts in full on the tick it lands, however small", () => {
  const s = step(initialState(), damage(0.001, 0, 0), P, 1);
  assert.equal(s.threat[0], 0.001);
  assert.equal(s.target, 0);
});

test("property: threat is never negative and a dead target has none", (t) => {
  forAll(t, 401, 300, (r) => {
    let s = initialState();
    for (let i = 0; i < 200; i++) {
      const input: Input = {
        damage: [0, 1, 2].map(() => (chance(r, 0.1) ? real(r, -5, 40) : 0)),
        healing: [0, 1, 2].map(() => (chance(r, 0.05) ? real(r, 0, 40) : 0)),
        alive: [0, 1, 2].map(() => chance(r, 0.9)),
        taunt: chance(r, 0.03) ? int(r, -1, 3) : -1,
      };
      s = step(s, input, P, real(r, 1 / 240, 1 / 15));
      s.threat.forEach((value, k) => {
        assert.ok(value >= 0 && Number.isFinite(value));
        if (!input.alive[k]) assert.equal(value, 0);
      });
    }
  });
});

test("property: the enemy never targets someone who is not alive", (t) => {
  forAll(t, 402, 300, (r) => {
    let s = initialState();
    for (let i = 0; i < 200; i++) {
      const input: Input = {
        damage: [0, 1, 2].map(() => (chance(r, 0.1) ? real(r, 1, 40) : 0)),
        healing: [0, 0, 0],
        alive: [0, 1, 2].map(() => chance(r, 0.8)),
        taunt: chance(r, 0.03) ? int(r, 0, 2) : -1,
      };
      s = step(s, input, P, DT);
      if (s.target >= 0) assert.ok(input.alive[s.target], "targets the dead");
      assert.equal(s.target < 0, phase(s) === "idle");
    }
  });
});

test("property: a rival who does not pass the margin never takes the enemy away", (t) => {
  forAll(t, 403, 300, (r) => {
    const params = { ...P, switchMargin: real(r, 1, 3), switchDelay: pick(r, [0, 0.1, 0.5]), decayRate: 0 };
    let s = locked(100, 0, 0);
    for (let i = 0; i < 200; i++) {
      const before = s;
      s = step(s, damage(0, chance(r, 0.2) ? real(r, 0, 10) : 0, chance(r, 0.2) ? real(r, 0, 10) : 0), params, DT);
      if (s.target !== before.target) {
        assert.equal(before.phase, "turning", "the target only changes at the end of a turn");
        assert.ok(s.threat[s.target] > s.threat[before.target] * params.switchMargin, "the new target passed the old by the margin");
      }
      if (s.phase === "locked" && before.phase === "locked") assert.equal(s.target, before.target);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState();
  const alive = [true, true, true];
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    for (let k = 0; k < 3; k++) alive[k] = alive[k] ? !chance(r, 0.01) : chance(r, 0.05);
    const busy = Math.floor(i / 100) % 2 === 0;
    const input: Input = {
      damage: [0, 1, 2].map(() => (busy && chance(r, 0.06) ? real(r, 5, 40) : 0)),
      healing: [0, 1, 2].map(() => (busy && chance(r, 0.02) ? real(r, 5, 40) : 0)),
      alive: [...alive],
      taunt: chance(r, 0.01) ? int(r, 0, 2) : -1,
    };
    const before = phase(s);
    s = step(s, input, params, DT);
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
  }
}

test("model-matches-code", () => {
  const specs = mechanic.spec.parameters as { name: keyof Params; min: number; max: number }[];
  const variants: Params[] = [P];
  for (const p of specs) for (const v of [p.min, p.max]) variants.push({ ...P, [p.name]: v });
  const moves = new Set<string>();
  const visited = new Set<string>();
  variants.forEach((params, n) => {
    const here = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 4000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
