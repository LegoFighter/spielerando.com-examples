import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Params, type State, type Target, damageAt, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const DT = 1 / 60;
const body = (id: number, x: number, over: Partial<Target> = {}): Target => ({ id, x, y: 0, radius: 0, covered: false, ally: false, ...over });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
/** A zone that has just gone off, about to deliver its first hit. */
const active = (params: Params = P): State => ({ ...initialState(params), phase: "active", timeLeft: 0 });
const damageTo = (state: State, id: number) => state.hits.find((h) => h.id === id)?.damage ?? 0;

test("center-takes-full-damage", () => {
  const s = step(active(), { targets: [body(1, 0)] }, P, DT);
  assert.equal(damageTo(s, 1), 30);
});

test("damage-falls-off-toward-the-edge", () => {
  const s = step(active(), { targets: [body(1, 2), body(2, 4), body(3, 1)] }, P, DT);
  near(damageTo(s, 1), 21);
  near(damageTo(s, 2), 12);
  assert.ok(damageTo(s, 3) > damageTo(s, 1) && damageTo(s, 3) < 30);
});

test("outside-the-radius-takes-nothing", () => {
  const s = step(active(), { targets: [body(1, 4.01), body(2, -9)] }, P, DT);
  assert.deepEqual(s.hits, []);
});

test("the-size-of-a-body-counts", () => {
  // The middle of this body is outside the zone, its edge is inside.
  const s = step(active(), { targets: [body(1, 4.8, { radius: 1 })] }, P, DT);
  near(damageTo(s, 1), 30 * (1 - 0.6 * (3.8 / 4)));
  const centreOut = step(active(), { targets: [body(2, 4.8)] }, P, DT);
  assert.equal(damageTo(centreOut, 2), 0);
});

test("cover-cuts-damage", () => {
  const s = step(active(), { targets: [body(1, 0, { covered: true })] }, P, DT);
  near(damageTo(s, 1), 7.5);
});

test("allies-take-their-share", () => {
  const harmless = step(active(), { targets: [body(1, 0, { ally: true })] }, P, DT);
  assert.deepEqual(harmless.hits, [], "allies are not hurt by default");
  const params = { ...P, allyShare: 0.5 };
  const half = step(active(params), { targets: [body(1, 0, { ally: true })] }, params, DT);
  near(damageTo(half, 1), 15);
});

test("one-body-with-several-parts-is-hit-once", () => {
  const s = step(active(), { targets: [body(7, 3), body(7, 1), body(7, 2)] }, P, DT);
  assert.equal(s.hits.length, 1);
  near(damageTo(s, 7), 30 * (1 - 0.6 * 0.25));
});

test("nothing-happens-during-the-warning", () => {
  let s = initialState(P);
  for (let i = 0; i < 0.7 * 60; i++) {
    s = step(s, { targets: [body(1, 0)] }, P, DT);
    assert.deepEqual(s.hits, []);
  }
  assert.equal(phase(s), "warning");
  s = step(s, { targets: [body(1, 0)] }, P, 0.2);
  assert.equal(phase(s), "active");
  assert.equal(damageTo(s, 1), 30, "it goes off in the same tick the warning ends");
});

test("ticks-repeat-while-it-lasts", () => {
  let s = initialState(P);
  let hits = 0;
  let total = 0;
  for (let i = 0; i < 4.5 * 60; i++) {
    s = step(s, { targets: [body(1, 0)] }, P, DT);
    if (s.hits.length > 0) hits++;
    total += damageTo(s, 1);
  }
  assert.equal(hits, 6, "3 seconds at one hit per half second");
  assert.equal(total, 180);
  assert.equal(phase(s), "over");
});

test("a-long-step-still-delivers-every-tick", () => {
  const s = step(active(), { targets: [body(1, 0)] }, P, 10);
  assert.equal(damageTo(s, 1), 180);
  assert.equal(phase(s), "over");
  const fromStart = step(initialState(P), { targets: [body(1, 0)] }, P, 10);
  assert.equal(damageTo(fromStart, 1), 180, "even a step that covers the warning too");
});

test("the-zone-ends", () => {
  const over = step(active(), { targets: [] }, P, 10);
  const later = step(over, { targets: [body(1, 0)] }, P, 1);
  assert.deepEqual(later.hits, []);
  assert.equal(phase(later), "over");
});

test("edge: A body exactly on the edge", () => {
  near(damageTo(step(active(), { targets: [body(1, 4)] }, P, DT), 1), 12);
});

test("edge: A blast shorter than one tick", () => {
  const params = { ...P, duration: 0.1, tickInterval: 5 };
  const s = step(active(params), { targets: [body(1, 0)] }, params, 1);
  assert.equal(damageTo(s, 1), 30, "exactly one hit");
  assert.equal(phase(s), "over");
});

test("edge: Strange values", () => {
  const s = step(active(), { targets: [body(1, Number.NaN), body(2, 0, { radius: -3 }), body(3, 1, { radius: Number.NaN })] }, P, DT);
  assert.deepEqual(s.hits.map((h) => h.id), [2, 3]);
  const frozen = step(initialState(P), { targets: [body(1, 0)] }, P, Number.NaN);
  assert.equal(frozen.timeLeft, P.warnTime);
  assert.deepEqual(frozen.hits, []);
});

test("edge: No warning at all", () => {
  const params = { ...P, warnTime: 0 };
  const s = step(initialState(params), { targets: [body(1, 0)] }, params, DT);
  assert.equal(damageTo(s, 1), 30);
});

function randomParams(r: () => number): Params {
  return {
    radius: real(r, 0.5, 20),
    damage: real(r, 1, 200),
    edgeShare: real(r, 0, 1),
    coverShare: real(r, 0, 1),
    allyShare: real(r, 0, 1),
    warnTime: real(r, 0, 5),
    duration: real(r, 0.1, 20),
    tickInterval: real(r, 0.05, 5),
  };
}

test("property: the number of hits does not depend on the size of the steps", (t) => {
  forAll(t, 131, 300, (r) => {
    const params = randomParams(r);
    let s = initialState(params);
    let total = 0;
    const targets = [body(1, 0)];
    for (let i = 0; i < 100000 && phase(s) !== "over"; i++) {
      s = step(s, { targets }, params, pick(r, [DT, 0.05, 0.3, 2, 9]));
      total += damageTo(s, 1);
    }
    assert.equal(phase(s), "over");
    const ticks = Math.ceil(params.duration / params.tickInterval - 1e-9);
    assert.ok(Math.abs(total - ticks * params.damage) < 1e-6, `${total} is not ${ticks} hits of ${params.damage}`);
  });
});

test("property: damage never grows with distance and stays between zero and the full damage", (t) => {
  forAll(t, 132, 300, (r) => {
    const params = randomParams(r);
    let last = Infinity;
    for (let i = 0; i <= 40; i++) {
      const edge = (i / 40) * params.radius * 1.2;
      const damage = damageAt(edge, params);
      assert.ok(damage >= 0 && damage <= params.damage + 1e-9);
      if (edge <= params.radius) {
        assert.ok(damage <= last + 1e-9, "damage grew farther out");
        assert.ok(damage >= params.damage * params.edgeShare - 1e-9);
      } else assert.equal(damage, 0);
      last = damage;
    }
    assert.ok(damageAt(0, params, { covered: true }) <= damageAt(0, params) + 1e-9);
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
    for (let run = 0; run < 60; run++) {
      const r = seeded(k * 1000 + run);
      let s = initialState(params);
      for (let i = 0; i < 400; i++) {
        const targets = [body(1, real(r, -6, 6), { radius: real(r, 0, 1), covered: chance(r, 0.3), ally: chance(r, 0.2) }), body(2, real(r, -6, 6))];
        const before = phase(s);
        s = step(s, { targets }, params, pick(r, [DT, DT, DT, 0.1, 0.5, 3]));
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
