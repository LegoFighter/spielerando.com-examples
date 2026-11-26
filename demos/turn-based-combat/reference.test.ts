import assert from "node:assert/strict";
import test from "node:test";
import { forAll, int, pick, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, EXAMPLE_UNITS, type Params, type State, type Unit, damageOf, initialState, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;

function fighter(id: string, side: 0 | 1, over: Partial<Unit> = {}): Unit {
  return { id, side, hp: 10, maxHp: 10, attack: 5, defense: 0, speed: 1, guarding: false, ...over };
}

const firstEnemy = (s: State) => s.units.find((u) => u.side !== s.units.find((a) => a.id === s.current)!.side && u.hp > 0)!;
const attackFirst = (s: State, params: Params = P) => reduce(s, { type: "attack", target: firstEnemy(s).id }, params);

test("faster-units-act-first", () => {
  const s = initialState(P, [fighter("slow", 0, { speed: 1 }), fighter("fast", 1, { speed: 5 })]);
  assert.equal(s.current, "fast");
  assert.deepEqual(s.order, ["fast", "slow"]);
});

test("ties-keep-their-listed-order", () => {
  const s = initialState(P, [fighter("a", 0), fighter("b", 1), fighter("c", 0)]);
  assert.deepEqual(s.order, ["a", "b", "c"]);
});

test("each-unit-acts-once-then-the-round-turns", () => {
  let s = initialState(P, [fighter("a", 0), fighter("b", 1)]);
  s = reduce(s, { type: "wait" }, P);
  assert.equal(s.current, "b");
  assert.equal(s.round, 1);
  s = reduce(s, { type: "wait" }, P);
  assert.equal(s.current, "a");
  assert.equal(s.round, 2);
  assert.deepEqual(s.acted, []);
});

test("a-unit-killed-before-its-turn-loses-it", () => {
  let s = initialState(P, [fighter("a", 0, { attack: 99 }), fighter("b", 1), fighter("c", 1)]);
  s = reduce(s, { type: "attack", target: "b" }, P);
  assert.equal(s.units[1].hp, 0);
  assert.equal(s.current, "c");
});

test("the-last-unit-of-a-round-dying-still-turns-the-round", () => {
  let s = initialState(P, [fighter("a", 0, { speed: 3, attack: 99 }), fighter("b", 1, { speed: 2 }), fighter("c", 1, { speed: 1 })]);
  s = reduce(s, { type: "wait" }, P);
  s = reduce(s, { type: "wait" }, P);
  assert.equal(s.current, "c");
  s = reduce(s, { type: "attack", target: "a" }, { ...P, minDamage: 1 });
  assert.equal(s.round, 2);
  assert.equal(s.current, "a");
});

test("cannot-attack-the-fallen-or-your-own-side", () => {
  const start = initialState(P, [fighter("a", 0), fighter("ally", 0), fighter("gone", 1, { hp: 0 }), fighter("b", 1)]);
  assert.equal(reduce(start, { type: "attack", target: "gone" }, P), start);
  assert.equal(reduce(start, { type: "attack", target: "ally" }, P), start);
  assert.equal(reduce(start, { type: "attack", target: "nobody" }, P), start);
});

test("the-battle-ends-when-a-side-falls", () => {
  let s = initialState(P, [fighter("a", 0, { attack: 99 }), fighter("b", 1)]);
  s = reduce(s, { type: "attack", target: "b" }, P);
  assert.equal(s.winner, 0);
  assert.equal(s.current, null);
});

test("nothing-happens-after-the-end", () => {
  let s = initialState(P, [fighter("a", 0, { attack: 99 }), fighter("b", 1)]);
  s = reduce(s, { type: "attack", target: "b" }, P);
  assert.equal(reduce(s, { type: "wait" }, P), s);
  assert.equal(reduce(s, { type: "attack", target: "a" }, P), s);
});

test("a-hit-always-does-the-minimum", () => {
  assert.equal(damageOf(fighter("a", 0, { attack: 1 }), fighter("b", 1, { defense: 50 }), P), 1);
  assert.equal(damageOf(fighter("a", 0, { attack: 1 }), fighter("b", 1, { defense: 50, guarding: true }), P), 1);
});

test("guarding-halves-a-hit-until-the-next-turn", () => {
  let s = initialState(P, [fighter("a", 0, { speed: 2 }), fighter("b", 1, { speed: 1, attack: 8 })]);
  s = reduce(s, { type: "guard" }, P);
  assert.equal(s.units[0].guarding, true);
  s = reduce(s, { type: "attack", target: "a" }, P);
  assert.equal(s.units[0].hp, 6);
  assert.equal(s.units[0].guarding, false);
});

test("two-walls-draw-at-the-round-limit", () => {
  const params = { ...P, maxRounds: 3 };
  let s = initialState(params, [fighter("a", 0), fighter("b", 1)]);
  for (let turn = 0; s.winner === null && turn < 5000; turn++) s = reduce(s, { type: "guard" }, params);
  assert.equal(s.winner, "draw");
  assert.equal(s.round, 4);
});

test("a-side-that-starts-empty-has-lost", () => {
  const s = initialState(P, [fighter("a", 0), fighter("b", 1, { hp: 0 })]);
  assert.equal(s.winner, 0);
  assert.equal(s.current, null);
});

function anyUnits(r: Rng): Unit[] {
  const count = int(r, 2, 6);
  return Array.from({ length: count }, (_, i) => fighter(`u${i}`, i === 0 ? 0 : i === 1 ? 1 : (int(r, 0, 1) as 0 | 1), { hp: int(r, 1, 30), maxHp: 30, attack: int(r, 0, 12), defense: int(r, 0, 8), speed: int(r, 0, 5) }));
}

function anyAction(r: Rng, s: State): Action {
  const actor = s.units.find((u) => u.id === s.current)!;
  const enemies = s.units.filter((u) => u.side !== actor.side && u.hp > 0);
  return pick<Action>(r, [{ type: "attack", target: pick(r, enemies).id }, { type: "attack", target: pick(r, enemies).id }, { type: "guard" }, { type: "wait" }]);
}

test("property: only the living act, and each unit acts once a round", (t) => {
  forAll(t, 111, 500, (r) => {
    const units = anyUnits(r);
    const params = { ...P, maxRounds: int(r, 1, 12) };
    let s = initialState(params, units);
    const actedThisRound = new Set<string>();
    for (let turn = 0; s.winner === null; turn++) {
      assert.ok(turn < 5000, "the battle did not end");
      const actor = s.units.find((u) => u.id === s.current)!;
      assert.ok(actor.hp > 0, "a fallen unit got a turn");
      assert.ok(!actedThisRound.has(actor.id), "a unit acted twice in a round");
      actedThisRound.add(actor.id);
      const round = s.round;
      s = reduce(s, anyAction(r, s), params);
      if (s.round !== round) actedThisRound.clear();
    }
    assert.equal(s.current, null);
  });
});

test("property: every living unit gets its turn before the round turns", (t) => {
  forAll(t, 112, 500, (r) => {
    const params = { ...P, maxRounds: 8 };
    let s = initialState(params, anyUnits(r));
    for (let turn = 0; s.winner === null; turn++) {
      assert.ok(turn < 5000, "the battle did not end");
      const round = s.round;
      const before = s;
      s = reduce(s, anyAction(r, s), params);
      if (s.round !== round && s.winner === null) {
        const acted = new Set([...before.acted, before.current]);
        for (const u of s.units) if (u.hp > 0) assert.ok(acted.has(u.id), `${u.id} was skipped`);
      }
    }
  });
});

test("property: every battle ends within the round limit", (t) => {
  forAll(t, 113, 500, (r) => {
    const params = { ...P, maxRounds: int(r, 1, 20) };
    let s = initialState(params, anyUnits(r));
    const limit = (params.maxRounds + 1) * s.units.length;
    let steps = 0;
    for (let turn = 0; s.winner === null; turn++) {
      assert.ok(turn < 5000, "the battle did not end");
      s = reduce(s, anyAction(r, s), params);
      assert.ok(++steps <= limit, "the battle did not end");
    }
    assert.ok(s.round <= params.maxRounds + 1);
  });
});

test("property: health stays in range and a win means the other side has fallen", (t) => {
  forAll(t, 114, 500, (r) => {
    let s = initialState(P, anyUnits(r));
    for (let turn = 0; s.winner === null; turn++) {
      assert.ok(turn < 5000, "the battle did not end");
      s = reduce(s, anyAction(r, s), P);
      for (const u of s.units) assert.ok(u.hp >= 0 && u.hp <= u.maxHp);
    }
    if (s.winner !== "draw") {
      assert.ok(s.units.every((u) => (u.side === s.winner ? true : u.hp === 0)));
      assert.ok(s.units.some((u) => u.side === s.winner && u.hp > 0));
    }
  });
});

test("the example battle runs to an end", () => {
  let s = initialState(P, EXAMPLE_UNITS);
  for (let turn = 0; s.winner === null && turn < 5000; turn++) s = attackFirst(s);
  assert.notEqual(s.winner, null);
});
